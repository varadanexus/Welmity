-- Separate upload staging from sent history; no feature or release flags changed.
alter table welmity_admin.whatsapp_live_attachments alter column media_sid drop not null;
alter table welmity_admin.whatsapp_attachment_folders drop constraint whatsapp_attachment_folders_path_check;
alter table welmity_admin.whatsapp_attachment_folders add constraint whatsapp_attachment_folders_path_check
 check(path ~ '^([0-9]{4}(/[0-9]{2}(/[0-9a-f-]{36})?)?|outbound(/[0-9]{4}(/[0-9]{2}(/[0-9a-f-]{36})?)?)?)$');

create table welmity_admin.whatsapp_outbound_uploads (
 id uuid primary key,
 conversation_id uuid not null references welmity_admin.whatsapp_live_conversations(id),
 actor_id uuid not null references welmity_admin.users(id),
 mime text not null check(mime in ('application/pdf','image/jpeg','image/png','image/webp')),
 size_bytes int not null check(size_bytes between 1 and 4194304 and (mime<>'image/webp' or size_bytes<100000)),
 source_sha text not null check(source_sha ~ '^[0-9a-f]{64}$'),
 created_at timestamptz not null default clock_timestamp(),
 state text not null default 'working' check(state in ('working','ready','failed','cancelled','sent','removed')),
 lease uuid, lease_until timestamptz,
 attempts integer not null default 1 check(attempts between 1 and 3),
 drive_id text unique,drive_parent text,cipher_sha text,wrapped_key text,key_fingerprint text,
 request_id uuid unique references welmity_admin.whatsapp_live_dispatch(request_id),
 proof_digest text unique check(proof_digest ~ '^[0-9a-f]{64}$'),
 proof_until timestamptz,
 fetches int not null default 0 check(fetches between 0 and 6),
 submission text check(submission in ('not_submitted','rejected','rate_limited','ambiguous','linked')),
 cleanup_lease uuid, cleanup_after timestamptz not null default '-infinity', cleanup_done_at timestamptz
);
create index whatsapp_outbound_upload_actor on welmity_admin.whatsapp_outbound_uploads(actor_id,created_at);
create index whatsapp_outbound_cleanup on welmity_admin.whatsapp_outbound_uploads(actor_id,cleanup_after,created_at) where request_id is null and cleanup_done_at is null;
create table welmity_admin.whatsapp_outbound_media_events (
 id bigint generated always as identity primary key,
 upload_id uuid not null references welmity_admin.whatsapp_outbound_uploads(id),
 event text not null check(event in ('upload_started','upload_ready','upload_failed','cancelled','send_reserved','send_accepted','send_failed','send_uncertain','provider_fetch','provider_fetch_failed','cleanup_claimed','cleanup_deferred','cleanup_no_file','cleanup_trashed','cleanup_failed')),
 recorded_at timestamptz not null default clock_timestamp()
);
alter table welmity_admin.whatsapp_outbound_uploads enable row level security;
alter table welmity_admin.whatsapp_outbound_media_events enable row level security;
revoke all on welmity_admin.whatsapp_outbound_uploads,welmity_admin.whatsapp_outbound_media_events from public,anon,authenticated,service_role,welmity_admin_runtime;
grant select,insert,update on welmity_admin.whatsapp_outbound_uploads to welmity_admin_runtime;
grant select,insert on welmity_admin.whatsapp_outbound_media_events to welmity_admin_runtime;
grant usage on sequence welmity_admin.whatsapp_outbound_media_events_id_seq to welmity_admin_runtime;
create policy whatsapp_outbound_owner on welmity_admin.whatsapp_outbound_uploads to welmity_admin_runtime
 using(welmity_admin.whatsapp_live_owner() and actor_id::text=current_setting('welmity.whatsapp_actor',true))
 with check(welmity_admin.whatsapp_live_owner() and actor_id::text=current_setting('welmity.whatsapp_actor',true));
create policy whatsapp_outbound_event_owner on welmity_admin.whatsapp_outbound_media_events to welmity_admin_runtime
 using(exists(select 1 from welmity_admin.whatsapp_outbound_uploads u where u.id=upload_id));

-- Bind the existing attachment registry to its outbound message atomically.
create function welmity_admin.whatsapp_outbound_bind(p_upload uuid,p_message uuid,p_proof text)
returns void language plpgsql security definer set search_path='' as $$
declare u welmity_admin.whatsapp_outbound_uploads%rowtype; rid uuid;
begin
 if not welmity_admin.whatsapp_live_owner() then raise exception 'Owner required' using errcode='42501'; end if;
 select * into u from welmity_admin.whatsapp_outbound_uploads where id=p_upload and actor_id::text=current_setting('welmity.whatsapp_actor',true) for update;
 select d.request_id into rid from welmity_admin.whatsapp_live_messages m
 join welmity_admin.whatsapp_live_dispatch d on d.request_id=m.dispatch_request_id
 where m.id=p_message and m.conversation_id=u.conversation_id and m.direction='outbound' and m.content_removed_at is null
 and d.request_id=p_upload and d.outcome='reserved' and d.message_type='freeform' and d.created_by=u.actor_id;
 if u.state is distinct from 'ready' or rid is null or u.created_at<=clock_timestamp()-interval '30 minutes'
 or p_proof is null or p_proof !~ '^[0-9a-f]{64}$' then raise exception 'Upload unavailable' using errcode='22023'; end if;
 insert into welmity_admin.whatsapp_live_attachments(id,message_id,mime,state,drive_id,drive_parent,cipher_sha,wrapped_key,key_fingerprint,size_bytes)
 values(u.id,p_message,u.mime,'ready',u.drive_id,u.drive_parent,u.cipher_sha,u.wrapped_key,u.key_fingerprint,u.size_bytes);
 update welmity_admin.whatsapp_outbound_uploads set state='sent',request_id=rid,proof_digest=p_proof,
  proof_until=clock_timestamp()+interval '5 minutes',wrapped_key=null,key_fingerprint=null,source_sha=repeat('0',64) where id=u.id;
 insert into welmity_admin.whatsapp_outbound_media_events(upload_id,event) values(u.id,'send_reserved');
end $$;

-- The unsigned provider pull uses a high-entropy digest, never a browser session.
-- Count every GET claim before external I/O. Recheck authorization after decryption.
create function welmity_admin.whatsapp_outbound_pull(p_request uuid,p_proof text,p_mode text)
returns table(id uuid,mime text,size_bytes int,drive_id text,drive_parent text,cipher_sha text,wrapped_key text,key_fingerprint text)
language plpgsql security definer set search_path='' as $$
declare aid uuid;
begin
 if p_mode is null or p_mode not in ('head','check','get') or p_proof is null or p_proof !~ '^[0-9a-f]{64}$' then return; end if;
 select u.id into aid from welmity_admin.whatsapp_outbound_uploads u
 join welmity_admin.whatsapp_live_dispatch d on d.request_id=u.request_id
 join welmity_admin.whatsapp_live_attachments a on a.id=u.id
 join welmity_admin.whatsapp_live_messages m on m.id=a.message_id and m.dispatch_request_id=d.request_id
 join welmity_admin.whatsapp_live_conversations c on c.id=m.conversation_id and c.id=u.conversation_id and c.recipient_id=d.recipient_id
 join welmity_admin.whatsapp_live_recipients r on r.id=c.recipient_id
 cross join welmity_admin.whatsapp_live_inbox_control i cross join welmity_admin.whatsapp_live_release_control ctl
 where u.request_id=p_request and u.proof_digest=p_proof and u.proof_until>clock_timestamp() and (p_mode='get' or u.fetches<6) and u.state='sent'
 and d.outcome in ('reserved','accepted','uncertain') and coalesce(d.provider_status,'') not in ('delivered','read','failed','undelivered')
 and c.status<>'archived' and r.consent_state='granted' and not r.archived
 and a.state='ready' and a.wrapped_key is not null and m.content_removed_at is null
 and i.singleton and i.enabled and i.freeform_enabled and ctl.singleton and ctl.outbound_enabled and ctl.real_contacts_enabled
 and m.created_at>clock_timestamp()-make_interval(days=>i.retention_days)
 for update of u;
 if aid is null then return; end if;
 if p_mode='check' then
  update welmity_admin.whatsapp_outbound_uploads u set fetches=fetches+1 where u.id=aid;
 end if;
 if p_mode='get' then
  insert into welmity_admin.whatsapp_outbound_media_events(upload_id,event)
   values(aid,'provider_fetch');
 end if;
 return query select a.id,a.mime,a.size_bytes,
  case when p_mode='check' then a.drive_id end,case when p_mode='check' then a.drive_parent end,
  case when p_mode='check' then a.cipher_sha end,case when p_mode='check' then a.wrapped_key end,
  case when p_mode='check' then a.key_fingerprint end
 from welmity_admin.whatsapp_live_attachments a where a.id=aid;
end $$;

-- A claimed orphan is permanently out of the send/upload path. Keep a grace
-- period beyond the writer lease and retry transient Drive failures with backoff.
create function welmity_admin.whatsapp_outbound_cleanup_claim(p_lease uuid,p_allow_storage boolean)
returns table(id uuid,drive_id text,drive_parent text,cipher_sha text,size_bytes int)
language plpgsql security definer set search_path='' as $$
declare aid uuid;
begin
 if not welmity_admin.whatsapp_live_owner() or p_lease is null then raise exception 'Owner required' using errcode='42501'; end if;
 select u.id into aid from welmity_admin.whatsapp_outbound_uploads u
 where u.actor_id::text=current_setting('welmity.whatsapp_actor',true)
 and u.request_id is null and u.proof_digest is null and u.cleanup_done_at is null and u.cleanup_after<=clock_timestamp()
 and (u.lease_until is null or u.lease_until<=clock_timestamp()-interval '5 minutes')
 and (u.state in ('cancelled','removed') or (u.state in ('working','failed','ready') and u.created_at<=clock_timestamp()-interval '30 minutes'))
 and (p_allow_storage is true or u.drive_id is null or not exists(select 1 from welmity_admin.whatsapp_outbound_media_events e where e.upload_id=u.id and e.event='cleanup_deferred'))
 and not exists(select 1 from welmity_admin.whatsapp_live_dispatch d where d.request_id=u.id)
 and not exists(select 1 from welmity_admin.whatsapp_live_attachments a where a.id=u.id or a.drive_id=u.drive_id)
 order by u.cleanup_after,u.created_at,u.id limit 1 for update of u skip locked;
 if aid is null then return; end if;
 insert into welmity_admin.whatsapp_outbound_media_events(upload_id,event) values(aid,'cleanup_claimed');
 return query update welmity_admin.whatsapp_outbound_uploads u
 set state='removed',wrapped_key=null,key_fingerprint=null,source_sha=repeat('0',64),lease=null,lease_until=null,
 cleanup_lease=p_lease,cleanup_after=clock_timestamp()+interval '2 minutes' where u.id=aid
 returning u.id,u.drive_id,u.drive_parent,u.cipher_sha,u.size_bytes;
end $$;

create function welmity_admin.whatsapp_outbound_cleanup_finish(p_id uuid,p_lease uuid,p_result text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not welmity_admin.whatsapp_live_owner() then raise exception 'Owner required' using errcode='42501'; end if;
 if p_result is null or p_result not in ('cleanup_no_file','cleanup_trashed','cleanup_failed','cleanup_deferred') then return false; end if;
 update welmity_admin.whatsapp_outbound_uploads u set cleanup_lease=null,
 cleanup_done_at=case when p_result in ('cleanup_no_file','cleanup_trashed') then clock_timestamp() end,
 cleanup_after=clock_timestamp()+case when p_result='cleanup_failed' then interval '1 hour' else interval '0 seconds' end
 where u.id=p_id and u.actor_id::text=current_setting('welmity.whatsapp_actor',true) and u.state='removed'
 and u.request_id is null and u.cleanup_lease=p_lease and u.cleanup_after>clock_timestamp()
 and (p_result<>'cleanup_no_file' or u.drive_id is null);
 if not found then return false; end if;
 insert into welmity_admin.whatsapp_outbound_media_events(upload_id,event)
 values(p_id,p_result);
 return true;
end $$;

create function welmity_admin.whatsapp_outbound_read_failed(p_request uuid,p_proof text)
returns void language sql security definer set search_path='' as $$
 insert into welmity_admin.whatsapp_outbound_media_events(upload_id,event)
 select u.id,'provider_fetch_failed' from welmity_admin.whatsapp_outbound_uploads u
 where u.request_id=p_request and u.proof_digest=p_proof and u.fetches>0;
$$;
revoke all on function welmity_admin.whatsapp_outbound_bind(uuid,uuid,text),welmity_admin.whatsapp_outbound_pull(uuid,text,text) from public,anon,authenticated,service_role,welmity_admin_runtime;
grant execute on function welmity_admin.whatsapp_outbound_bind(uuid,uuid,text),welmity_admin.whatsapp_outbound_pull(uuid,text,text) to welmity_admin_runtime;
revoke all on function welmity_admin.whatsapp_outbound_cleanup_claim(uuid,boolean),welmity_admin.whatsapp_outbound_cleanup_finish(uuid,uuid,text),welmity_admin.whatsapp_outbound_read_failed(uuid,text) from public,anon,authenticated,service_role,welmity_admin_runtime;
grant execute on function welmity_admin.whatsapp_outbound_cleanup_claim(uuid,boolean),welmity_admin.whatsapp_outbound_cleanup_finish(uuid,uuid,text),welmity_admin.whatsapp_outbound_read_failed(uuid,text) to welmity_admin_runtime;