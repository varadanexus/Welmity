-- L8A: planned message-content retention and aggregate preview only.
-- No deletion, masking, scheduler, release mutation, or provider request.
alter table welmity_admin.whatsapp_live_inbox_control
 add column retention_revision integer not null default 0 check(retention_revision>=0);

create table welmity_admin.whatsapp_live_retention_events (
 id uuid primary key default gen_random_uuid(),
 revision integer not null unique check(revision>0),
 previous_days integer not null check(previous_days between 1 and 365),
 planned_days integer not null check(planned_days between 1 and 365),
 actor_id uuid not null references welmity_admin.users(id),
 recorded_at timestamptz not null default now(),
 check(previous_days<>planned_days)
);
alter table welmity_admin.whatsapp_live_retention_events enable row level security;
revoke all on welmity_admin.whatsapp_live_retention_events from public,anon,authenticated,service_role,welmity_admin_runtime;
grant select on welmity_admin.whatsapp_live_retention_events to welmity_admin_runtime;
create policy whatsapp_live_retention_events_owner_read on welmity_admin.whatsapp_live_retention_events
 for select to welmity_admin_runtime using(welmity_admin.whatsapp_live_owner());

create function welmity_admin.whatsapp_live_plan_retention(p_days integer,p_revision integer)
returns integer language plpgsql security definer set search_path='' as $fn$
declare
 old_days integer;
 old_revision integer;
 next_revision integer;
begin
 if not welmity_admin.whatsapp_live_owner() then
  raise exception 'Owner required' using errcode='42501';
 end if;
 if p_days is null or p_days not between 1 and 365 or p_revision is null or p_revision<0 then
  raise exception 'Invalid retention plan' using errcode='PWR01';
 end if;
 select retention_days,retention_revision into old_days,old_revision
 from welmity_admin.whatsapp_live_inbox_control where singleton for update;
 if not found then raise exception 'Retention control unavailable' using errcode='PWR03'; end if;
 if p_revision<>old_revision then raise exception 'Stale retention revision' using errcode='PWR02'; end if;
 if p_days=old_days then return old_revision; end if;
 next_revision:=old_revision+1;
 update welmity_admin.whatsapp_live_inbox_control
 set retention_days=p_days,retention_revision=next_revision where singleton;
 insert into welmity_admin.whatsapp_live_retention_events(revision,previous_days,planned_days,actor_id)
 values(next_revision,old_days,p_days,current_setting('welmity.whatsapp_actor')::uuid);
 return next_revision;
end $fn$;
revoke all on function welmity_admin.whatsapp_live_plan_retention(integer,integer) from public,anon,authenticated,service_role,welmity_admin_runtime;
grant execute on function welmity_admin.whatsapp_live_plan_retention(integer,integer) to welmity_admin_runtime;
