-- G9A: staged permission planning. Does not alter document access or provider permissions.
create table welmity_admin.drive_policy_plan (
 singleton boolean primary key default true check(singleton),
 revision integer not null default 0 check(revision>=0),
 rules jsonb not null default '[]'::jsonb check(jsonb_typeof(rules)='array' and jsonb_array_length(rules)<=200 and octet_length(rules::text)<=200000),
 updated_at timestamptz not null default now(),
 updated_by uuid references welmity_admin.users(id) on delete set null
);
insert into welmity_admin.drive_policy_plan(singleton) values(true);
alter table welmity_admin.drive_policy_plan enable row level security;
revoke all on welmity_admin.drive_policy_plan from public,anon,authenticated,service_role;
grant select,update on welmity_admin.drive_policy_plan to welmity_admin_runtime;
-- Transaction-local context set only after existing custom-session owner verification.
create policy drive_plan_select on welmity_admin.drive_policy_plan for select to welmity_admin_runtime using (current_setting('welmity.drive_policy_admin',true)='yes');
create policy drive_plan_update on welmity_admin.drive_policy_plan for update to welmity_admin_runtime using (current_setting('welmity.drive_policy_admin',true)='yes') with check (current_setting('welmity.drive_policy_admin',true)='yes');
