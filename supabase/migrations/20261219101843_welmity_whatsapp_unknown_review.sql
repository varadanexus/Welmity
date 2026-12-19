-- L6.8C.1: owner review and atomic conversion; no provider or consent write.
alter table welmity_admin.whatsapp_live_unknown_contacts
 add constraint whatsapp_live_unknown_recipient_unique unique(recipient_id);

-- Private, transaction-bound conversion permit. A GUC alone is not authorization.
create table welmity_admin.whatsapp_live_unknown_conversion_permits (
 transaction_id bigint not null,
 unknown_contact_id uuid not null references welmity_admin.whatsapp_live_unknown_contacts(id),
 recipient_id uuid not null,
 actor_id uuid not null references welmity_admin.users(id),
 primary key(transaction_id,unknown_contact_id)
);
alter table welmity_admin.whatsapp_live_unknown_conversion_permits enable row level security;
revoke all on welmity_admin.whatsapp_live_unknown_conversion_permits
 from public,anon,authenticated,service_role,welmity_admin_runtime;

create or replace function welmity_admin.whatsapp_live_unknown_enrollment_guard()
returns trigger language plpgsql security definer set search_path='' as $fn$
begin
 perform pg_catalog.pg_advisory_xact_lock(28412,0);
 perform pg_catalog.pg_advisory_xact_lock(28412,pg_catalog.hashtext(new.phone_digest));
 if exists(select 1 from welmity_admin.whatsapp_live_unknown_contacts where key_fingerprint<>new.key_fingerprint)
    or exists(select 1 from welmity_admin.whatsapp_live_recipients where key_fingerprint<>new.key_fingerprint) then
   raise exception 'Recipient key rotation requires reconciliation' using errcode='22023';
 end if;
 if exists(select 1 from welmity_admin.whatsapp_live_unknown_contacts where phone_digest=new.phone_digest) and not exists(
   select 1 from welmity_admin.whatsapp_live_unknown_conversion_permits p
   join welmity_admin.whatsapp_live_unknown_contacts u on u.id=p.unknown_contact_id
   where p.transaction_id=pg_catalog.txid_current()
    and p.recipient_id=new.id and p.actor_id=new.created_by and p.actor_id=new.updated_by
    and p.actor_id::text=current_setting('welmity.whatsapp_actor',true)
    and u.state='pending' and u.phone_digest=new.phone_digest
    and u.phone_ciphertext=new.phone_ciphertext and u.phone_suffix=new.phone_suffix
    and u.key_fingerprint=new.key_fingerprint
    and new.consent_state='not_recorded' and new.consent_source is null and not new.archived
    and new.revision=0) then
   raise exception 'Unknown contact requires explicit review and conversion' using errcode='42501';
 end if;
 return new;
end;
$fn$;
revoke all on function welmity_admin.whatsapp_live_unknown_enrollment_guard()
 from public,anon,authenticated,service_role,welmity_admin_runtime;

create function welmity_admin.whatsapp_live_review_unknown(p_id uuid,p_revision integer,p_operation text)
returns integer language plpgsql security definer set search_path='' as $fn$
declare u welmity_admin.whatsapp_live_unknown_contacts%rowtype; actor_id uuid; enabled boolean; rev integer;
begin
 if not welmity_admin.whatsapp_live_owner() then raise exception 'Owner required' using errcode='42501'; end if;
 actor_id:=current_setting('welmity.whatsapp_actor',true)::uuid;
 if p_id is null or p_revision is null or p_revision<0 or p_operation is null or p_operation not in ('review','ignore') then
  raise exception 'Invalid review request' using errcode='22023';
 end if;
 perform pg_catalog.pg_advisory_xact_lock(28412,0);
 select i.enabled into enabled from welmity_admin.whatsapp_live_inbox_control i where singleton for share;
 if enabled is distinct from true then raise exception 'Inbox disabled' using errcode='42501'; end if;
 select * into u from welmity_admin.whatsapp_live_unknown_contacts where id=p_id for update;
 if not found then raise exception 'Unknown contact not found' using errcode='P0002'; end if;
 if u.revision<>p_revision or u.state<>'pending' then raise exception 'Contact changed' using errcode='40001'; end if;
 if u.conversation_id is null or not exists(select 1 from welmity_admin.whatsapp_live_conversations
      where id=u.conversation_id and unknown_contact_id=u.id and recipient_id is null) then
  raise exception 'Conversation binding invalid' using errcode='22023';
 end if;
 update welmity_admin.whatsapp_live_unknown_contacts
  set state=case when p_operation='ignore' then 'ignored' else 'pending' end,
      reviewed_by=actor_id,reviewed_at=clock_timestamp(),updated_at=now(),revision=revision+1
  where id=p_id returning revision into rev;
 insert into welmity_admin.whatsapp_live_unknown_contact_events
  (unknown_contact_id,event_type,actor_id,conversation_id,revision)
 values(p_id,case when p_operation='ignore' then 'ignored' else 'reviewed' end,actor_id,u.conversation_id,rev);
 return rev;
end;
$fn$;
revoke all on function welmity_admin.whatsapp_live_review_unknown(uuid,integer,text)
 from public,anon,authenticated,service_role,welmity_admin_runtime;
grant execute on function welmity_admin.whatsapp_live_review_unknown(uuid,integer,text) to welmity_admin_runtime;

create function welmity_admin.whatsapp_live_convert_unknown(
 p_id uuid,p_revision integer,p_category text,p_key text,p_digest text
) returns uuid language plpgsql security definer set search_path='' as $fn$
declare u welmity_admin.whatsapp_live_unknown_contacts%rowtype;
 v_actor uuid; rid uuid:=gen_random_uuid(); enabled boolean; real_enabled boolean; rev integer;
begin
 if not welmity_admin.whatsapp_live_owner() then raise exception 'Owner required' using errcode='42501'; end if;
 v_actor:=current_setting('welmity.whatsapp_actor',true)::uuid;
 if p_id is null or p_revision is null or p_revision<0 or p_category is null
    or p_category not in ('patient','partner','general')
    or p_key is null or p_key !~ '^[0-9a-f]{64}$' or p_digest is null or p_digest !~ '^[0-9a-f]{64}$' then
  raise exception 'Invalid conversion request' using errcode='22023';
 end if;
 perform pg_catalog.pg_advisory_xact_lock(28412,0);
 select real_contacts_enabled into real_enabled from welmity_admin.whatsapp_live_release_control where singleton for share;
 select i.enabled into enabled from welmity_admin.whatsapp_live_inbox_control i where singleton for share;
 if real_enabled is distinct from true or enabled is distinct from true then
  raise exception 'Conversion disabled' using errcode='42501';
 end if;
 select * into u from welmity_admin.whatsapp_live_unknown_contacts where id=p_id for update;
 if not found then raise exception 'Unknown contact not found' using errcode='P0002'; end if;
 if u.revision<>p_revision or u.state<>'pending' then raise exception 'Contact changed' using errcode='40001'; end if;
 if u.key_fingerprint<>p_key or u.phone_digest<>p_digest then raise exception 'Identity mismatch' using errcode='22023'; end if;
 if not exists(select 1 from welmity_admin.whatsapp_live_unknown_contact_events e
   where e.unknown_contact_id=u.id and e.event_type='reviewed' and e.revision=u.revision and e.actor_id=u.reviewed_by)
   then raise exception 'Current owner review required' using errcode='40001'; end if;
 perform pg_catalog.pg_advisory_xact_lock(28412,pg_catalog.hashtext(u.phone_digest));
 perform 1 from welmity_admin.whatsapp_live_conversations
   where id=u.conversation_id and unknown_contact_id=u.id and recipient_id is null
     and last_verified_inbound_at is null and last_verified_inbound_sid is null for update;
 if not found then raise exception 'Conversation binding invalid' using errcode='22023'; end if;
 if exists(select 1 from welmity_admin.whatsapp_live_recipients where phone_digest=u.phone_digest) then
   raise exception 'Existing recipient requires separate reconciliation' using errcode='23505';
 end if;
 insert into welmity_admin.whatsapp_live_unknown_conversion_permits(transaction_id,unknown_contact_id,recipient_id,actor_id)
 values(pg_catalog.txid_current(),u.id,rid,v_actor);

 insert into welmity_admin.whatsapp_live_recipients
  (id,reference,category,phone_ciphertext,phone_digest,phone_suffix,key_fingerprint,consent_state,consent_source,created_by,updated_by)
 values(rid,'WA-LIVE-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,12)),
        p_category,u.phone_ciphertext,u.phone_digest,u.phone_suffix,u.key_fingerprint,'not_recorded',null,v_actor,v_actor);

 delete from welmity_admin.whatsapp_live_unknown_conversion_permits
  where transaction_id=pg_catalog.txid_current() and unknown_contact_id=u.id;
 update welmity_admin.whatsapp_live_conversations
  set recipient_id=rid,unknown_contact_id=null,revision=revision+1,updated_at=now()
  where id=u.conversation_id;
 update welmity_admin.whatsapp_live_unknown_contacts
  set state='converted',recipient_id=rid,converted_at=clock_timestamp(),updated_at=now(),revision=revision+1
  where id=u.id returning revision into rev;
 insert into welmity_admin.whatsapp_live_unknown_contact_events
   (unknown_contact_id,event_type,actor_id,conversation_id,recipient_id,revision)
 values(u.id,'converted',v_actor,u.conversation_id,rid,rev);
 return rid;
end;
$fn$;
revoke all on function welmity_admin.whatsapp_live_convert_unknown(uuid,integer,text,text,text)
 from public,anon,authenticated,service_role,welmity_admin_runtime;
grant execute on function welmity_admin.whatsapp_live_convert_unknown(uuid,integer,text,text,text) to welmity_admin_runtime;
