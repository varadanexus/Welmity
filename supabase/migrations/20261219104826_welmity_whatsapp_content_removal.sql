-- L8B: maintenance-only encrypted content removal primitive. OFF by default.
-- No activation, scheduler, hard delete, or public mutation endpoint.
alter table welmity_admin.whatsapp_live_inbox_control
 add column retention_removal_enabled boolean not null default false;
create table welmity_admin.whatsapp_live_content_removal_batches (
 request_id uuid primary key,
 actor_id uuid not null references welmity_admin.users(id),
 policy_revision integer not null check(policy_revision>=0),
 cutoff timestamptz not null check(isfinite(cutoff)),
 batch_limit integer not null check(batch_limit between 1 and 50),
 removed_count integer not null check(removed_count between 0 and batch_limit),
 recorded_at timestamptz not null default clock_timestamp()
);
alter table welmity_admin.whatsapp_live_content_removal_batches enable row level security;
revoke all on welmity_admin.whatsapp_live_content_removal_batches from public,anon,authenticated,service_role,welmity_admin_runtime;
grant select on welmity_admin.whatsapp_live_content_removal_batches to welmity_admin_runtime;
create policy whatsapp_live_content_removal_owner_read on welmity_admin.whatsapp_live_content_removal_batches
 for select to welmity_admin_runtime using(welmity_admin.whatsapp_live_owner());

alter table welmity_admin.whatsapp_live_messages
 alter column body_ciphertext drop not null,
 alter column key_fingerprint drop not null,
 add column content_removed_at timestamptz,
 add column content_removal_request_id uuid references welmity_admin.whatsapp_live_content_removal_batches(request_id),
 add constraint whatsapp_live_message_content_pair check(
  (content_removed_at is null and content_removal_request_id is null and body_ciphertext is not null and key_fingerprint is not null)
  or (content_removed_at is not null and content_removed_at>=created_at and content_removal_request_id is not null and body_ciphertext is null and key_fingerprint is null)
 );
create index whatsapp_live_unremoved_storage_idx on welmity_admin.whatsapp_live_messages(created_at,id)
 where content_removed_at is null;

create function welmity_admin.whatsapp_live_content_tombstone_guard()
returns trigger language plpgsql set search_path='' as $fn$
begin
 if tg_op='INSERT' then
  if new.content_removed_at is not null or new.content_removal_request_id is not null then
   raise exception 'New messages must have content' using errcode='PWC01';
  end if;
 elsif old.content_removed_at is not null and
  (new.content_removed_at is distinct from old.content_removed_at or new.content_removal_request_id is distinct from old.content_removal_request_id
  or new.body_ciphertext is distinct from old.body_ciphertext or new.key_fingerprint is distinct from old.key_fingerprint) then
  raise exception 'Removed content cannot be restored' using errcode='PWC01';
 end if;
 return new;
end $fn$;
revoke all on function welmity_admin.whatsapp_live_content_tombstone_guard() from public,anon,authenticated,service_role,welmity_admin_runtime;
create trigger whatsapp_live_content_tombstone_guard before insert or update of body_ciphertext,key_fingerprint,content_removed_at,content_removal_request_id
 on welmity_admin.whatsapp_live_messages for each row execute function welmity_admin.whatsapp_live_content_tombstone_guard();

create function welmity_admin.whatsapp_live_remove_content(p_request uuid,p_revision integer,p_cutoff timestamptz,p_limit integer)
returns integer language plpgsql security definer set search_path='' as $fn$
declare
 actor uuid;
 prior welmity_admin.whatsapp_live_content_removal_batches%rowtype;
 ctl welmity_admin.whatsapp_live_inbox_control%rowtype;
 release_ctl welmity_admin.whatsapp_live_release_control%rowtype;
 callback_ctl welmity_admin.whatsapp_live_callback_control%rowtype;
 latest_cutoff timestamptz;
 n integer;
begin
 if not welmity_admin.whatsapp_live_owner() then raise exception 'Owner required' using errcode='42501'; end if;
 if current_setting('transaction_isolation')<>'read committed' or p_request is null or p_revision is null or p_revision<0
 or p_cutoff is null or not isfinite(p_cutoff) or p_limit is null or p_limit not between 1 and 50
 then raise exception 'Invalid removal request' using errcode='PWC02'; end if;
 actor:=current_setting('welmity.whatsapp_actor')::uuid;
 -- Serialize with dispatch and release activation; lock exact gate rows.
 perform pg_advisory_xact_lock(28410,77);
 select * into prior from welmity_admin.whatsapp_live_content_removal_batches where request_id=p_request;
 if found then
  if prior.actor_id<>actor or prior.policy_revision<>p_revision or prior.cutoff<>p_cutoff or prior.batch_limit<>p_limit
  then raise exception 'Removal request ID already used' using errcode='PWC03'; end if;
  return prior.removed_count;
 end if;
 select * into release_ctl from welmity_admin.whatsapp_live_release_control where singleton for update;
 if not found or release_ctl.outbound_enabled or release_ctl.inbound_enabled or release_ctl.real_contacts_enabled
 then raise exception 'Release must be OFF' using errcode='PWC04'; end if;
 select * into callback_ctl from welmity_admin.whatsapp_live_callback_control where singleton for update;
 if not found or callback_ctl.inbound_enabled or callback_ctl.status_enabled then raise exception 'Callbacks must be OFF' using errcode='PWC04'; end if;
 select * into ctl from welmity_admin.whatsapp_live_inbox_control where singleton for update;
 if not found or not ctl.retention_removal_enabled or ctl.enabled or ctl.freeform_enabled
 then raise exception 'Maintenance removal disabled' using errcode='PWC04'; end if;
 if ctl.retention_revision<>p_revision then raise exception 'Retention revision changed' using errcode='PWC05'; end if;
 latest_cutoff:=clock_timestamp()-make_interval(hours=>ctl.retention_days*24);
 if p_cutoff>latest_cutoff or p_cutoff<latest_cutoff-interval '10 minutes' then
  raise exception 'Retention preview expired or invalid' using errcode='PWC05';
 end if;
 insert into welmity_admin.whatsapp_live_content_removal_batches(request_id,actor_id,policy_revision,cutoff,batch_limit,removed_count)
 values(p_request,actor,p_revision,p_cutoff,p_limit,0);
 -- Candidate rows use stored time. Unresolved outbound content remains untouched.
 with candidates as (
 select m.id from welmity_admin.whatsapp_live_messages m
 left join welmity_admin.whatsapp_live_dispatch d on d.request_id=m.dispatch_request_id
 where m.content_removed_at is null and m.created_at<p_cutoff
 and (m.direction='inbound' or (m.direction='outbound' and
 (d.outcome='failed' or (d.outcome='accepted' and d.provider_status in ('delivered','read','failed','undelivered')))))
 order by m.created_at,m.id limit p_limit for update of m
 )
 update welmity_admin.whatsapp_live_messages m
 set body_ciphertext=null,key_fingerprint=null,content_removed_at=clock_timestamp(),content_removal_request_id=p_request
 from candidates c where m.id=c.id;
 get diagnostics n=row_count;
 update welmity_admin.whatsapp_live_content_removal_batches set removed_count=n where request_id=p_request;
 return n;
end $fn$;
revoke all on function welmity_admin.whatsapp_live_remove_content(uuid,integer,timestamptz,integer) from public,anon,authenticated,service_role,welmity_admin_runtime;
grant execute on function welmity_admin.whatsapp_live_remove_content(uuid,integer,timestamptz,integer) to welmity_admin_runtime;
