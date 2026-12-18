-- G10.2: private, owner-managed review policy and holds. No disposal or provider writes.
create table welmity_admin.drive_retention_plan (
 singleton boolean primary key default true check(singleton),
 revision integer not null default 0 check(revision>=0),
 rules jsonb not null default '[]'::jsonb check(jsonb_typeof(rules)='array' and jsonb_array_length(rules)<=501 and octet_length(rules::text)<=200000),
 holds jsonb not null default '[]'::jsonb check(jsonb_typeof(holds)='array' and jsonb_array_length(holds)<=500 and octet_length(holds::text)<=400000),
 updated_at timestamptz not null default now(),
 updated_by uuid references welmity_admin.users(id) on delete set null
);
insert into welmity_admin.drive_retention_plan(singleton) values(true);
alter table welmity_admin.drive_retention_plan enable row level security;
revoke all on welmity_admin.drive_retention_plan from public,anon,authenticated,service_role;
grant select,update on welmity_admin.drive_retention_plan to welmity_admin_runtime;
create policy drive_retention_select on welmity_admin.drive_retention_plan for select to welmity_admin_runtime using(current_setting('welmity.drive_retention_admin',true)='yes');
create policy drive_retention_update on welmity_admin.drive_retention_plan for update to welmity_admin_runtime using(current_setting('welmity.drive_retention_admin',true)='yes') with check(current_setting('welmity.drive_retention_admin',true)='yes');
