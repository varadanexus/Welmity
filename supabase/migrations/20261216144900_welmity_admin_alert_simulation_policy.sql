-- Simulation preferences only; no changes to existing deliveries or authentication.
create table welmity_admin.admin_alert_simulation_policies (
 user_id uuid primary key references welmity_admin.users(id) on delete cascade,
 enabled boolean not null default false,
 kinds text[] not null default array['mfa_deactivated','mfa_challenge_exhausted','device_unrecognized_login']::text[],
 cooldown_minutes integer not null default 60 check(cooldown_minutes between 5 and 1440),
 daily_limit integer not null default 3 check(daily_limit between 1 and 3),
 version integer not null default 1 check(version>0),
 updated_at timestamptz not null default clock_timestamp(),
 check(cardinality(kinds)<=8 and array_position(kinds,null) is null and kinds <@ array['device_unrecognized_login','mfa_activated','mfa_deactivated','mfa_challenge_exhausted','device_registered','device_removed','session_revoked_other','session_revoked_others']::text[]),
 check(not enabled or cardinality(kinds)>0)
);
alter table welmity_admin.admin_alert_simulation_policies enable row level security;
revoke all on welmity_admin.admin_alert_simulation_policies from public,anon,authenticated;
grant select,insert on welmity_admin.admin_alert_simulation_policies to welmity_admin_runtime;
grant update(enabled,kinds,cooldown_minutes,daily_limit,version,updated_at) on welmity_admin.admin_alert_simulation_policies to welmity_admin_runtime;
create policy runtime_read on welmity_admin.admin_alert_simulation_policies for select to welmity_admin_runtime using(true);
create policy runtime_insert on welmity_admin.admin_alert_simulation_policies for insert to welmity_admin_runtime with check(true);
create policy runtime_update on welmity_admin.admin_alert_simulation_policies for update to welmity_admin_runtime using(true) with check(true);
