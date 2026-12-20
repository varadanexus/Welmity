-- L10 Inbox attachments: durable signed-callback queue and encrypted Drive registry.
-- No release controls are activated here.
create table welmity_admin.whatsapp_live_attachments (
 id uuid primary key default gen_random_uuid(),
 message_id uuid not null references welmity_admin.whatsapp_live_messages(id),
 media_sid text not null unique check(media_sid ~ '^ME[0-9a-fA-F]{32}$'),
 mime text not null check(length(mime) between 1 and 100),
 state text not null default 'pending' check(state in ('pending','working','ready','failed','unsupported','removed')),
 attempts integer not null default 0 check(attempts between 0 and 5),
 lease uuid, lease_until timestamptz,
 drive_id text unique, drive_parent text,
 cipher_sha text check(cipher_sha ~ '^[0-9a-f]{64}$'),
 wrapped_key text, key_fingerprint text,
 size_bytes integer check(size_bytes between 1 and 4194304),
 created_at timestamptz not null default clock_timestamp(),
 check((state<>'ready') or (drive_id is not null and drive_parent is not null and cipher_sha is not null and wrapped_key is not null and key_fingerprint is not null and size_bytes is not null))
);
create index whatsapp_attachments_message_idx on welmity_admin.whatsapp_live_attachments(message_id);
alter table welmity_admin.whatsapp_live_attachments enable row level security;
revoke all on welmity_admin.whatsapp_live_attachments from public,anon,authenticated,service_role,welmity_admin_runtime;
grant select on welmity_admin.whatsapp_live_attachments to welmity_admin_runtime;
create policy whatsapp_attachment_owner_read on welmity_admin.whatsapp_live_attachments for select to welmity_admin_runtime using(welmity_admin.whatsapp_live_owner());

-- Only the signed webhook path can create receipt-bound attachment rows after successful message ingestion.
create function welmity_admin.whatsapp_attachment_enqueue(p_sid text,p_digest text,p_media text,p_mime text)
returns uuid language plpgsql security definer set search_path='' as $$
declare mid uuid; aid uuid;
begin
 select m.id into mid from welmity_admin.whatsapp_live_messages m
 join welmity_admin.whatsapp_live_callback_receipts r on r.provider_message_sid=m.provider_message_sid and r.kind='inbound'
 where m.provider_message_sid=p_sid and m.direction='inbound' and m.content_removed_at is null
 and r.event_digest=p_digest and r.num_media>0 and r.created_at=m.occurred_at;
 if mid is null or p_media !~ '^ME[0-9a-fA-F]{32}$' or length(p_mime) not between 1 and 100 then return null; end if;
 insert into welmity_admin.whatsapp_live_attachments(message_id,media_sid,mime,state)
 values(mid,p_media,p_mime,case when p_mime in ('image/jpeg','image/png','image/webp','application/pdf') then 'pending' else 'unsupported' end)
 on conflict(media_sid) do nothing;
 select id into aid from welmity_admin.whatsapp_live_attachments where media_sid=p_media and message_id=mid and mime=p_mime;
 return aid;
end $$;

create function welmity_admin.whatsapp_attachment_claim(p_id uuid,p_lease uuid)
returns table(id uuid,message_sid text,media_sid text,mime text,conversation_id uuid,occurred_at timestamptz,drive_id text,drive_parent text,cipher_sha text,wrapped_key text,key_fingerprint text,size_bytes integer)
language plpgsql security definer set search_path='' as $$
begin
 return query
 update welmity_admin.whatsapp_live_attachments a set state='working',lease=p_lease,lease_until=clock_timestamp()+interval '3 minutes',attempts=a.attempts+1
 from welmity_admin.whatsapp_live_messages m,welmity_admin.whatsapp_live_conversations c,welmity_admin.whatsapp_live_inbox_control i
 where a.id=p_id and a.message_id=m.id and c.id=m.conversation_id and i.singleton and i.enabled
 and m.direction='inbound' and m.content_removed_at is null and m.created_at>clock_timestamp()-make_interval(days=>i.retention_days)
 and exists(select 1 from welmity_admin.whatsapp_live_release_control where singleton and inbound_enabled and real_contacts_enabled)
 and (exists(select 1 from welmity_admin.whatsapp_live_recipients r where r.id=c.recipient_id and not r.archived and r.consent_state='granted')
 or (i.unknown_capture_enabled and exists(select 1 from welmity_admin.whatsapp_live_unknown_contacts u where u.id=c.unknown_contact_id and u.state='pending')))
 and a.attempts<5 and (a.state in ('pending','failed') or (a.state='working' and a.lease_until<clock_timestamp()))
 returning a.id,m.provider_message_sid,a.media_sid,a.mime,m.conversation_id,m.occurred_at,a.drive_id,a.drive_parent,a.cipher_sha,a.wrapped_key,a.key_fingerprint,a.size_bytes;
end $$;

-- Persist reservation before an external write. Existing IDs cannot be replaced on retry.
create function welmity_admin.whatsapp_attachment_reserve(p_id uuid,p_lease uuid,p_drive text,p_parent text,p_sha text,p_wrapped text,p_fingerprint text,p_size int)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 update welmity_admin.whatsapp_live_attachments set drive_id=p_drive,drive_parent=p_parent,cipher_sha=p_sha,wrapped_key=p_wrapped,key_fingerprint=p_fingerprint,size_bytes=p_size
 where id=p_id and state='working' and lease=p_lease and lease_until>clock_timestamp()
 and (drive_id is null or (drive_id=p_drive and drive_parent=p_parent))
 and p_drive ~ '^[A-Za-z0-9_-]{10,160}$' and p_parent ~ '^[A-Za-z0-9_-]{10,160}$'
 and p_wrapped ~ '^v1[.][0-9a-f]{24}[.]([0-9a-f]{2})+[.][0-9a-f]{32}$'
 and p_fingerprint ~ '^[0-9a-f]{64}$';
 return found;
end $$;

create function welmity_admin.whatsapp_attachment_finish(p_id uuid,p_lease uuid,p_state text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if p_state not in ('ready','failed','unsupported') then return false; end if;
 update welmity_admin.whatsapp_live_attachments set state=p_state,lease=null,lease_until=null
 where id=p_id and state='working' and lease=p_lease and lease_until>clock_timestamp();
 return found;
end $$;

-- Drive IDs for dynamically organized folders, reserved before creation.
create table welmity_admin.whatsapp_attachment_folders (
 path text primary key check(path ~ '^[0-9]{4}(/[0-9]{2}(/[0-9a-f-]{36})?)?$'),
 drive_id text unique not null check(drive_id ~ '^[A-Za-z0-9_-]{10,160}$'),
 parent_id text not null check(parent_id ~ '^[A-Za-z0-9_-]{10,160}$')
);
alter table welmity_admin.whatsapp_attachment_folders enable row level security;
revoke all on welmity_admin.whatsapp_attachment_folders from public,anon,authenticated,service_role,welmity_admin_runtime;
create function welmity_admin.whatsapp_attachment_folder(p_path text,p_id text,p_parent text)
returns text language plpgsql security definer set search_path='' as $$
declare v text;
begin
 insert into welmity_admin.whatsapp_attachment_folders values(p_path,p_id,p_parent) on conflict(path) do nothing;
 select drive_id into v from welmity_admin.whatsapp_attachment_folders where path=p_path and parent_id=p_parent;
 return v;
end $$;
-- Tombstoning a message also destroys the only active decryption key for each attachment.
-- Physical ciphertext removal is a separately reviewed retention operation.
create function welmity_admin.whatsapp_attachment_tombstone()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if old.content_removed_at is null and new.content_removed_at is not null then
 update welmity_admin.whatsapp_live_attachments set state='removed',wrapped_key=null,key_fingerprint=null,lease=null,lease_until=null where message_id=new.id;
 end if;
 return new;
end $$;
create trigger whatsapp_attachment_tombstone after update of content_removed_at on welmity_admin.whatsapp_live_messages for each row execute function welmity_admin.whatsapp_attachment_tombstone();

revoke all on function welmity_admin.whatsapp_attachment_enqueue(text,text,text,text),welmity_admin.whatsapp_attachment_claim(uuid,uuid),welmity_admin.whatsapp_attachment_reserve(uuid,uuid,text,text,text,text,text,int),welmity_admin.whatsapp_attachment_finish(uuid,uuid,text),welmity_admin.whatsapp_attachment_folder(text,text,text),welmity_admin.whatsapp_attachment_tombstone() from public,anon,authenticated,service_role,welmity_admin_runtime;
grant execute on function welmity_admin.whatsapp_attachment_enqueue(text,text,text,text),welmity_admin.whatsapp_attachment_claim(uuid,uuid),welmity_admin.whatsapp_attachment_reserve(uuid,uuid,text,text,text,text,text,int),welmity_admin.whatsapp_attachment_finish(uuid,uuid,text),welmity_admin.whatsapp_attachment_folder(text,text,text) to welmity_admin_runtime;

create or replace function welmity_admin.whatsapp_live_ingest_unknown(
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
 or (p_ciphertext is not null and (length(p_ciphertext) not between 63 and 32829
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

create table welmity_admin.whatsapp_attachment_access (
 id uuid primary key default gen_random_uuid(), attachment_id uuid not null references welmity_admin.whatsapp_live_attachments(id),
 actor_id uuid not null references welmity_admin.users(id), accessed_at timestamptz not null default clock_timestamp()
);
alter table welmity_admin.whatsapp_attachment_access enable row level security;
revoke all on welmity_admin.whatsapp_attachment_access from public,anon,authenticated,service_role,welmity_admin_runtime;
grant select on welmity_admin.whatsapp_attachment_access to welmity_admin_runtime;
create policy whatsapp_attachment_access_owner_read on welmity_admin.whatsapp_attachment_access for select to welmity_admin_runtime using(welmity_admin.whatsapp_live_owner());
create function welmity_admin.whatsapp_attachment_audit(p_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not welmity_admin.whatsapp_live_owner() then return false; end if;
 insert into welmity_admin.whatsapp_attachment_access(attachment_id,actor_id)
 select a.id,current_setting('welmity.whatsapp_actor')::uuid
 from welmity_admin.whatsapp_live_attachments a join welmity_admin.whatsapp_live_messages m on m.id=a.message_id
 cross join welmity_admin.whatsapp_live_inbox_control i
 where a.id=p_id and a.state='ready' and a.wrapped_key is not null and m.content_removed_at is null
 and i.singleton and i.enabled and m.created_at>clock_timestamp()-make_interval(days=>i.retention_days);
 return found;
end $$;
revoke all on function welmity_admin.whatsapp_attachment_audit(uuid) from public,anon,authenticated,service_role,welmity_admin_runtime;
grant execute on function welmity_admin.whatsapp_attachment_audit(uuid) to welmity_admin_runtime;
