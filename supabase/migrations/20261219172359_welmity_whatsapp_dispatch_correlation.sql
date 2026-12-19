-- L9C.2: correlated provider evidence; no retry, no release flag changes.
alter table welmity_admin.whatsapp_live_dispatch add column callback_correlation_digest text
 check(callback_correlation_digest is null or callback_correlation_digest ~ '^[0-9a-f]{64}$');
create unique index whatsapp_live_dispatch_callback_digest on welmity_admin.whatsapp_live_dispatch(callback_correlation_digest) where callback_correlation_digest is not null;
-- Fail migration safely if historical duplicate unresolved attempts exist; never delete them.
create unique index whatsapp_live_dispatch_one_unresolved on welmity_admin.whatsapp_live_dispatch(recipient_id) where outcome in ('reserved','uncertain');
grant insert(callback_correlation_digest) on welmity_admin.whatsapp_live_dispatch to welmity_admin_runtime;

create table welmity_admin.whatsapp_live_dispatch_callback_events(
 id uuid primary key default gen_random_uuid(),
 request_id uuid not null references welmity_admin.whatsapp_live_dispatch(request_id),
 provider_message_sid text not null check(provider_message_sid ~ '^(SM|MM)[0-9a-fA-F]{32}$'),
 provider_status text not null check(provider_status in ('accepted','queued','sending','sent','delivered','read','failed','undelivered')),
 event_digest text not null unique check(event_digest ~ '^[0-9a-f]{64}$'),
 recorded_at timestamptz not null default now(),
 unique(request_id,provider_status)
);
create index whatsapp_live_dispatch_callback_events_recent on welmity_admin.whatsapp_live_dispatch_callback_events(recorded_at desc,id);
alter table welmity_admin.whatsapp_live_dispatch_callback_events enable row level security;
revoke all on welmity_admin.whatsapp_live_dispatch_callback_events from public,anon,authenticated,service_role,welmity_admin_runtime;
grant select on welmity_admin.whatsapp_live_dispatch_callback_events to welmity_admin_runtime;
create policy whatsapp_live_dispatch_callback_events_owner_read on welmity_admin.whatsapp_live_dispatch_callback_events for select to welmity_admin_runtime using(welmity_admin.whatsapp_live_owner());

-- Correlated sends must never inherit uncorrelated early status receipts.
create or replace function welmity_admin.whatsapp_live_reconcile_early_status()
returns trigger language plpgsql security definer set search_path='' as $fn$
declare receipt record;
begin
 if new.callback_correlation_digest is not null or new.provider_message_sid is null or old.provider_message_sid is not distinct from new.provider_message_sid then return new; end if;
 for receipt in select message_status from welmity_admin.whatsapp_live_callback_receipts where kind='status' and provider_message_sid=new.provider_message_sid and message_status is not null order by created_at,id
 loop
  perform welmity_admin.whatsapp_live_status_apply(new.provider_message_sid,receipt.message_status);
 end loop;
 return new;
end $fn$;

-- The existing runtime role is the trusted signature-verifying server, not a browser role.
create function welmity_admin.whatsapp_live_correlate_status(p_request uuid,p_token_digest text,p_phone_digest text,p_sid text,p_status text,p_event_digest text)
returns boolean language plpgsql security definer set search_path='' as $fn$
declare d welmity_admin.whatsapp_live_dispatch%rowtype; rec_digest text;
begin
 if p_request is null or p_token_digest is null or p_token_digest !~ '^[0-9a-f]{64}$'
 or p_phone_digest is null or p_phone_digest !~ '^[0-9a-f]{64}$'
 or p_sid is null or p_sid !~ '^(SM|MM)[0-9a-fA-F]{32}$'
 or p_status is null or p_status not in ('accepted','queued','sending','sent','delivered','read','failed','undelivered')
 or p_event_digest is null or p_event_digest !~ '^[0-9a-f]{64}$'
 then raise exception 'Invalid correlated callback' using errcode='PWS01';end if;
 -- Same order as reservation and response finalization; no network IO in this transaction.
 perform pg_advisory_xact_lock(28410,77);
 if not exists(select 1 from welmity_admin.whatsapp_live_callback_control where singleton and status_enabled) then raise exception 'Status callback disabled' using errcode='42501';end if;
 select * into d from welmity_admin.whatsapp_live_dispatch where request_id=p_request for update;
 if not found or d.callback_correlation_digest is distinct from p_token_digest then raise exception 'Callback binding mismatch' using errcode='PWS01';end if;
 select phone_digest into rec_digest from welmity_admin.whatsapp_live_recipients where id=d.recipient_id;
 if rec_digest is distinct from p_phone_digest or (d.provider_message_sid is not null and d.provider_message_sid<>p_sid)
 or (d.provider_message_sid is null and d.outcome not in ('reserved','uncertain'))
 or exists(select 1 from welmity_admin.whatsapp_live_dispatch where provider_message_sid=p_sid and request_id<>p_request)
 then raise exception 'Callback binding mismatch' using errcode='PWS01';end if;
 -- Existing exact semantic event is idempotent; conflicting bindings were already rejected.
 if exists(select 1 from welmity_admin.whatsapp_live_dispatch_callback_events where request_id=p_request and provider_status=p_status) then return false;end if;
 perform welmity_admin.whatsapp_live_ingest_status(p_sid,p_event_digest,p_status);
 if d.provider_message_sid is null then
  update welmity_admin.whatsapp_live_dispatch set provider_message_sid=p_sid,provider_status=p_status,
   outcome=case when p_status in ('failed','undelivered') then 'failed' else 'accepted' end,updated_at=clock_timestamp()
   where request_id=p_request;
 else
  perform welmity_admin.whatsapp_live_status_apply(p_sid,p_status);
  -- A linked provider reference and authoritative status resolve any old unresolved state.
  update welmity_admin.whatsapp_live_dispatch set outcome=case when provider_status in ('failed','undelivered') then 'failed' else 'accepted' end,updated_at=clock_timestamp()
   where request_id=p_request and outcome in ('reserved','uncertain') and provider_status is not null;
 end if;
 insert into welmity_admin.whatsapp_live_dispatch_callback_events(request_id,provider_message_sid,provider_status,event_digest)
 values(p_request,p_sid,p_status,p_event_digest);
 return true;
end $fn$;
revoke all on function welmity_admin.whatsapp_live_correlate_status(uuid,text,text,text,text,text) from public,anon,authenticated,service_role,welmity_admin_runtime;
grant execute on function welmity_admin.whatsapp_live_correlate_status(uuid,text,text,text,text,text) to welmity_admin_runtime;

-- Legacy callback route remains supported for already linked legacy SIDs only.
create function welmity_admin.whatsapp_live_process_legacy_status(p_sid text,p_digest text,p_status text)
returns void language plpgsql security definer set search_path='' as $fn$
begin
 perform pg_advisory_xact_lock(28410,77);
 if exists(select 1 from welmity_admin.whatsapp_live_dispatch where provider_message_sid=p_sid and callback_correlation_digest is not null)
 then raise exception 'Correlated callback required' using errcode='PWS01';end if;
 perform welmity_admin.whatsapp_live_ingest_status(p_sid,p_digest,p_status);
 perform welmity_admin.whatsapp_live_status_apply(p_sid,p_status);
end $fn$;
revoke all on function welmity_admin.whatsapp_live_process_legacy_status(text,text,text) from public,anon,authenticated,service_role,welmity_admin_runtime;
grant execute on function welmity_admin.whatsapp_live_process_legacy_status(text,text,text) to welmity_admin_runtime;

-- Only wrappers/definer triggers may invoke the legacy primitives after this migration.
revoke execute on function welmity_admin.whatsapp_live_ingest_status(text,text,text),
 welmity_admin.whatsapp_live_status_apply(text,text) from welmity_admin_runtime;
