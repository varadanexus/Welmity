-- Additive: only newly issued, explicitly scoped local MFA sessions use the shorter deadlines.
create table welmity_admin.admin_session_role_policies (
 role_id uuid primary key references welmity_admin.roles(id) on delete cascade,
 absolute_minutes integer not null check(absolute_minutes between 1 and 60),
 idle_minutes integer not null check(idle_minutes between 1 and absolute_minutes),
 trial_user_id uuid unique references welmity_admin.users(id) on delete set null,
 version integer not null check(version>0),
 updated_at timestamptz not null default clock_timestamp()
);
create table welmity_admin.admin_session_role_policy_history (
 id uuid primary key default gen_random_uuid(),
 role_id uuid not null,
 actor_id uuid not null,
 before_policy jsonb,
 after_policy jsonb not null,
 created_at timestamptz not null default clock_timestamp()
);
alter table welmity_admin.admin_session_role_policies enable row level security;
alter table welmity_admin.admin_session_role_policy_history enable row level security;
revoke all on welmity_admin.admin_session_role_policies,welmity_admin.admin_session_role_policy_history from public,anon,authenticated;
grant select,insert,update on welmity_admin.admin_session_role_policies to welmity_admin_runtime;
grant select,insert on welmity_admin.admin_session_role_policy_history to welmity_admin_runtime;
create policy runtime_read on welmity_admin.admin_session_role_policies for select to welmity_admin_runtime using(true);
create policy runtime_insert on welmity_admin.admin_session_role_policies for insert to welmity_admin_runtime with check(true);
create policy runtime_update on welmity_admin.admin_session_role_policies for update to welmity_admin_runtime using(true) with check(true);
create policy runtime_read on welmity_admin.admin_session_role_policy_history for select to welmity_admin_runtime using(true);
create policy runtime_insert on welmity_admin.admin_session_role_policy_history for insert to welmity_admin_runtime with check(true);
-- Existing expiry checks on every authenticated route continue to use expires_at.
alter table welmity_admin.sessions add column trial_absolute_until timestamptz,
 add column trial_idle_minutes integer,
 add constraint session_trial_deadlines check (
 (trial_absolute_until is null and trial_idle_minutes is null) or
 (trial_absolute_until is not null and trial_idle_minutes is not null and trial_idle_minutes between 1 and 60
  and expires_at<=trial_absolute_until and trial_absolute_until<=created_at+interval '60 minutes'
  and trial_absolute_until>=created_at+make_interval(mins=>trial_idle_minutes)));
-- Only the expiry column may be changed, and only on live trial sessions.
grant update(expires_at) on welmity_admin.sessions to welmity_admin_runtime;
create policy runtime_extend_trial on welmity_admin.sessions for update to welmity_admin_runtime
 using(trial_absolute_until is not null and expires_at>clock_timestamp())
 with check(trial_absolute_until is not null and expires_at>clock_timestamp() and expires_at<=trial_absolute_until);
create function welmity_admin.guard_trial_session_expiry() returns trigger language plpgsql security invoker set search_path=pg_catalog as $$
begin
 if old.trial_absolute_until is null or old.trial_idle_minutes is null or old.expires_at<=clock_timestamp()
 or new.expires_at<old.expires_at or new.expires_at>least(old.trial_absolute_until,clock_timestamp()+make_interval(mins=>old.trial_idle_minutes)) then
  raise exception 'Session expiry extension rejected';
 end if;
 return new;
end; $$;
revoke all on function welmity_admin.guard_trial_session_expiry() from public,anon,authenticated;
grant execute on function welmity_admin.guard_trial_session_expiry() to welmity_admin_runtime;
create trigger guard_trial_session_expiry before update of expires_at on welmity_admin.sessions for each row execute function welmity_admin.guard_trial_session_expiry();
