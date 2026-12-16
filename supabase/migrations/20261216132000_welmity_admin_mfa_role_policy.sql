-- Draft role policies, optionally exercised by one already-enrolled local test account.
-- No policy or user is created or activated by this migration.
create table welmity_admin.admin_mfa_role_policies (
 role_id uuid primary key references welmity_admin.roles(id) on delete cascade,
 required boolean not null default false,
 methods text[] not null default array['totp','recovery','email','whatsapp']::text[],
 grace_days integer not null default 7 check(grace_days between 0 and 30),
 trial_user_id uuid unique references welmity_admin.users(id) on delete set null,
 version integer not null default 1 check(version>0),
 updated_at timestamptz not null default clock_timestamp(),
 check(cardinality(methods) between 1 and 4 and array_position(methods,null) is null and 'totp'=any(methods) and methods <@ array['totp','recovery','email','whatsapp']::text[])
);
create table welmity_admin.admin_mfa_role_policy_history (
 id uuid primary key default gen_random_uuid(),
 role_id uuid not null,
 actor_id uuid not null,
 before_policy jsonb,
 after_policy jsonb not null,
 created_at timestamptz not null default clock_timestamp()
);
create index admin_mfa_role_history_created on welmity_admin.admin_mfa_role_policy_history(created_at desc);
revoke all on welmity_admin.admin_mfa_role_policies,welmity_admin.admin_mfa_role_policy_history from public,anon,authenticated;
alter table welmity_admin.admin_mfa_role_policies enable row level security;
alter table welmity_admin.admin_mfa_role_policy_history enable row level security;
grant select,insert,update on welmity_admin.admin_mfa_role_policies to welmity_admin_runtime;
grant select,insert on welmity_admin.admin_mfa_role_policy_history to welmity_admin_runtime;
create policy role_policy_runtime on welmity_admin.admin_mfa_role_policies for all to welmity_admin_runtime using(true) with check(true);
create policy role_history_read on welmity_admin.admin_mfa_role_policy_history for select to welmity_admin_runtime using(true);
create policy role_history_append on welmity_admin.admin_mfa_role_policy_history for insert to welmity_admin_runtime with check(true);
