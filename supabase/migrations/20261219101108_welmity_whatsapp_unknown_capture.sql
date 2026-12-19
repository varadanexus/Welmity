-- L6.8B: unknown inbound storage only. Both existing and new switches remain unchanged/OFF.
alter table welmity_admin.whatsapp_live_inbox_control
  add column unknown_capture_enabled boolean not null default false;

-- An unknown conversation has its own identity, never an enrolled recipient.
alter table welmity_admin.whatsapp_live_conversations
  alter column recipient_id drop not null,
  add column unknown_contact_id uuid unique references welmity_admin.whatsapp_live_unknown_contacts(id),
  add constraint whatsapp_live_conversation_identity_check check (
    (recipient_id is not null and unknown_contact_id is null)
    or (recipient_id is null and unknown_contact_id is not null
      and last_verified_inbound_at is null and last_verified_inbound_sid is null)
  );

alter table welmity_admin.whatsapp_live_unknown_contacts
  add constraint whatsapp_live_unknown_conversation_unique unique(conversation_id),
  drop constraint whatsapp_live_unknown_contacts_phone_ciphertext_check,
  add constraint whatsapp_live_unknown_contacts_phone_ciphertext_check
    check(phone_ciphertext ~ '^v2[.][0-9a-f]{24}[.]([0-9a-f]{2}){9,16}[.][0-9a-f]{32}$');
-- E.164 has 8–15 digits plus the leading plus sign.
alter table welmity_admin.whatsapp_live_recipients
  drop constraint whatsapp_live_recipients_phone_ciphertext_check,
  add constraint whatsapp_live_recipients_phone_ciphertext_check
    check(phone_ciphertext ~ '^v2[.][0-9a-f]{24}[.]([0-9a-f]{2}){9,16}[.][0-9a-f]{32}$');

alter table welmity_admin.whatsapp_live_unknown_contact_events
  add column receipt_id uuid unique references welmity_admin.whatsapp_live_callback_receipts(id);

revoke all on welmity_admin.whatsapp_live_unknown_contacts,
  welmity_admin.whatsapp_live_unknown_contact_events from public,anon,authenticated,service_role,welmity_admin_runtime;
grant select on welmity_admin.whatsapp_live_unknown_contacts,
  welmity_admin.whatsapp_live_unknown_contact_events to welmity_admin_runtime;

-- Serialize capture against manual enrollment. Explicit conversion is not implemented yet.
create function welmity_admin.whatsapp_live_unknown_enrollment_guard()
returns trigger language plpgsql security definer set search_path='' as $fn$
begin
  perform pg_catalog.pg_advisory_xact_lock(28412,0);
  perform pg_catalog.pg_advisory_xact_lock(28412,pg_catalog.hashtext(new.phone_digest));
  if exists(select 1 from welmity_admin.whatsapp_live_unknown_contacts where key_fingerprint<>new.key_fingerprint)
     or exists(select 1 from welmity_admin.whatsapp_live_recipients where key_fingerprint<>new.key_fingerprint) then
    raise exception 'Recipient key rotation requires reconciliation' using errcode='22023';
  end if;
  if exists(select 1 from welmity_admin.whatsapp_live_unknown_contacts
      where phone_digest=new.phone_digest) then
    raise exception 'Unknown contact requires explicit review and conversion' using errcode='42501';
  end if;
  return new;
end;
$fn$;
revoke all on function welmity_admin.whatsapp_live_unknown_enrollment_guard()
  from public,anon,authenticated,service_role,welmity_admin_runtime;
create trigger whatsapp_live_unknown_enrollment_guard before insert
  on welmity_admin.whatsapp_live_recipients for each row
  execute function welmity_admin.whatsapp_live_unknown_enrollment_guard();

-- This function is called only after the application validates the signed Twilio callback.
-- Known recipients (including archived/unconsented) retain the existing ingestion behavior.
create function welmity_admin.whatsapp_live_ingest_unknown(
 p_sid text,p_event text,p_sender text,p_suffix text,p_media integer,
 p_phone_digest text,p_recipient_key text,p_phone_ciphertext text,
 p_ciphertext text,p_message_key text
) returns text language plpgsql security definer set search_path='' as $fn$
declare
 result text; uid uuid; cid uuid; receipt uuid; received timestamptz;
 v_state text; v_key text; v_suffix text; v_revision integer; new_contact boolean:=false;
 v_capture boolean; v_release boolean; v_callback boolean;
begin
 if p_sid is null or p_sid !~ '^(SM|MM)[0-9a-fA-F]{32}$'
 or p_event is null or p_event !~ '^[0-9a-f]{64}$'
 or p_sender is null or p_sender !~ '^[0-9a-f]{64}$'
 or p_suffix is null or p_suffix !~ '^[0-9]{4}$'
 or p_media is null or p_media not between 0 and 10
 or p_phone_digest is null or p_phone_digest !~ '^[0-9a-f]{64}$'
 or p_recipient_key is null or p_recipient_key !~ '^[0-9a-f]{64}$'
 or p_phone_ciphertext is null or p_phone_ciphertext !~ '^v2[.][0-9a-f]{24}[.]([0-9a-f]{2}){9,16}[.][0-9a-f]{32}$'
 or ((p_ciphertext is null) <> (p_message_key is null))
 or (p_ciphertext is not null and (p_media<>0 or length(p_ciphertext) not between 63 and 32829
     or p_ciphertext !~ '^v1[.][0-9a-f]{24}[.]([0-9a-f]{2})+[.][0-9a-f]{32}$'
     or p_message_key !~ '^[0-9a-f]{64}$')) then
  raise exception 'Invalid inbound envelope' using errcode='22023';
 end if;

 perform pg_catalog.pg_advisory_xact_lock(28412,0);
 perform pg_catalog.pg_advisory_xact_lock(28412,pg_catalog.hashtext(p_phone_digest));
 if exists(select 1 from welmity_admin.whatsapp_live_recipients where phone_digest=p_phone_digest) then
  return welmity_admin.whatsapp_live_ingest_inbox(p_sid,p_event,p_sender,p_suffix,p_media,
      p_phone_digest,p_recipient_key,p_ciphertext,p_message_key);
 end if;

 -- Lock controls through the storage transaction; no change to master switches.
 select (inbound_enabled and real_contacts_enabled) into v_release
   from welmity_admin.whatsapp_live_release_control where singleton for share;
 select inbound_enabled into v_callback from welmity_admin.whatsapp_live_callback_control where singleton for share;
 select (enabled and unknown_capture_enabled) into v_capture
   from welmity_admin.whatsapp_live_inbox_control where singleton for share;
 if v_callback is distinct from true then
   raise exception 'Live inbound disabled' using errcode='42501';
 end if;
 result:=welmity_admin.whatsapp_live_ingest_inbound(p_sid,p_event,p_sender,p_suffix,p_media);
 if result<>'created' then return result; end if;
 if v_capture is distinct from true or v_release is distinct from true then return 'unknown_disabled'; end if;
 if exists(select 1 from welmity_admin.whatsapp_live_unknown_contacts where key_fingerprint<>p_recipient_key)
    or exists(select 1 from welmity_admin.whatsapp_live_recipients where key_fingerprint<>p_recipient_key) then
   raise exception 'Recipient key rotation requires reconciliation' using errcode='22023';
 end if;

 select id,conversation_id,state,key_fingerprint,phone_suffix,revision
 into uid,cid,v_state,v_key,v_suffix,v_revision
 from welmity_admin.whatsapp_live_unknown_contacts
 where phone_digest=p_phone_digest for update;
 if uid is not null then
  if v_key<>p_recipient_key or v_suffix<>p_suffix then
   raise exception 'Unknown contact identity mismatch' using errcode='22023';
  end if;
  if v_state<>'pending' then return 'unknown_not_pending'; end if;
  if cid is null or not exists(select 1 from welmity_admin.whatsapp_live_conversations
    where id=cid and unknown_contact_id=uid and recipient_id is null) then
    raise exception 'Unknown conversation binding invalid';
  end if;
 end if;

 select id,created_at into strict receipt,received
 from welmity_admin.whatsapp_live_callback_receipts
 where kind='inbound' and provider_message_sid=p_sid;

 if uid is null then
  insert into welmity_admin.whatsapp_live_unknown_contacts
    (reference,phone_ciphertext,phone_digest,phone_suffix,key_fingerprint,first_inbound_at,last_inbound_at)
  values('WA-UNK-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,12)),
    p_phone_ciphertext,p_phone_digest,p_suffix,p_recipient_key,received,received)
  returning id,revision into uid,v_revision;
  insert into welmity_admin.whatsapp_live_conversations(unknown_contact_id,last_inbound_at)
    values(uid,received) returning id into cid;
  update welmity_admin.whatsapp_live_unknown_contacts set conversation_id=cid where id=uid;
  new_contact:=true;
 else
  update welmity_admin.whatsapp_live_unknown_contacts
   set last_inbound_at=greatest(last_inbound_at,received), inbound_count=inbound_count+1,
    revision=revision+1,updated_at=now() where id=uid returning revision into v_revision;
  update welmity_admin.whatsapp_live_conversations
   set last_inbound_at=greatest(last_inbound_at,received),updated_at=now() where id=cid;
 end if;

 insert into welmity_admin.whatsapp_live_unknown_contact_events
   (unknown_contact_id,event_type,conversation_id,receipt_id,revision)
 values(uid,case when new_contact then 'created' else 'inbound_seen' end,cid,receipt,v_revision);

 if p_ciphertext is not null then
  insert into welmity_admin.whatsapp_live_messages
   (conversation_id,provider_message_sid,direction,body_ciphertext,key_fingerprint,occurred_at)
  values(cid,p_sid,'inbound',p_ciphertext,p_message_key,received);
  return 'unknown_stored';
 end if;
 return 'unknown_metadata_only';
end;
$fn$;
revoke all on function welmity_admin.whatsapp_live_ingest_unknown(text,text,text,text,integer,text,text,text,text,text)
  from public,anon,authenticated,service_role,welmity_admin_runtime;
grant execute on function welmity_admin.whatsapp_live_ingest_unknown(text,text,text,text,integer,text,text,text,text,text)
  to welmity_admin_runtime;
