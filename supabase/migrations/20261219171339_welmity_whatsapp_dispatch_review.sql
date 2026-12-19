-- L9C.1: persistent review evidence, never delivery adjudication.
create table welmity_admin.whatsapp_live_dispatch_review_events (
 id uuid primary key default gen_random_uuid(),
 request_id uuid not null references welmity_admin.whatsapp_live_dispatch(request_id),
 observed_outcome text not null check(observed_outcome in ('reserved','uncertain')),
 observed_updated_at timestamptz not null,
 reason text not null check(reason in ('awaiting_evidence','missing_provider_reference','investigation_required')),
 actor_id uuid not null references welmity_admin.users(id),
 reviewed_at timestamptz not null default now(),
 unique(request_id,observed_outcome,observed_updated_at)
);
create index whatsapp_live_dispatch_review_recent on welmity_admin.whatsapp_live_dispatch_review_events(reviewed_at desc,id);
create index whatsapp_live_dispatch_unresolved_queue on welmity_admin.whatsapp_live_dispatch(updated_at,request_id) where outcome in ('reserved','uncertain');
alter table welmity_admin.whatsapp_live_dispatch_review_events enable row level security;
revoke all on welmity_admin.whatsapp_live_dispatch_review_events from public,anon,authenticated,service_role,welmity_admin_runtime;
grant select on welmity_admin.whatsapp_live_dispatch_review_events to welmity_admin_runtime;
create policy whatsapp_live_dispatch_review_owner_read on welmity_admin.whatsapp_live_dispatch_review_events
 for select to welmity_admin_runtime using (welmity_admin.whatsapp_live_owner());

create function welmity_admin.whatsapp_live_review_dispatch(p_request uuid,p_outcome text,p_updated_at timestamptz,p_reason text)
returns boolean language plpgsql security definer set search_path='' as $fn$
declare
 d welmity_admin.whatsapp_live_dispatch%rowtype;
 previous_reason text;
 aid uuid;
begin
 if not welmity_admin.whatsapp_live_owner() then raise exception 'Owner required' using errcode='42501'; end if;
 aid:=current_setting('welmity.whatsapp_actor',true)::uuid;
 if p_request is null or p_outcome is null or p_outcome not in ('reserved','uncertain') or p_updated_at is null or
 p_reason is null or p_reason not in ('awaiting_evidence','missing_provider_reference','investigation_required')
 then raise exception 'Invalid dispatch review' using errcode='PWQ01'; end if;
 -- Serialize with provider finalization; never mutate the dispatch itself.
 select * into d from welmity_admin.whatsapp_live_dispatch where request_id=p_request for update;
 if not found or d.outcome is distinct from p_outcome or d.updated_at is distinct from p_updated_at
 or (d.outcome='reserved' and d.updated_at>now()-interval '15 minutes')
 then raise exception 'Dispatch no longer matches review snapshot' using errcode='PWQ02'; end if;
 if p_reason='missing_provider_reference' and d.provider_message_sid is not null
 then raise exception 'Dispatch already has a provider reference' using errcode='PWQ01'; end if;
 select reason into previous_reason from welmity_admin.whatsapp_live_dispatch_review_events
 where request_id=p_request and observed_outcome=p_outcome and observed_updated_at=p_updated_at;
 if found then
  if previous_reason=p_reason then return false; end if;
  raise exception 'Review already recorded' using errcode='PWQ02';
 end if;
 insert into welmity_admin.whatsapp_live_dispatch_review_events(request_id,observed_outcome,observed_updated_at,reason,actor_id)
 values(p_request,p_outcome,p_updated_at,p_reason,aid);
 return true;
end $fn$;
revoke all on function welmity_admin.whatsapp_live_review_dispatch(uuid,text,timestamptz,text) from public,anon,authenticated,service_role,welmity_admin_runtime;
grant execute on function welmity_admin.whatsapp_live_review_dispatch(uuid,text,timestamptz,text) to welmity_admin_runtime;
