create table welmity_admin.amity_enterprise_versions(
revision integer primary key check(revision between 1 and 500),
snapshot jsonb not null check(jsonb_typeof(snapshot)='object' and octet_length(snapshot::text)<=18000),
created_at timestamptz not null default now()
);
alter table welmity_admin.amity_enterprise_versions enable row level security;
revoke all on welmity_admin.amity_enterprise_versions from public,anon,authenticated,service_role;
grant select on welmity_admin.amity_enterprise_versions to welmity_admin_runtime;
grant insert(revision,snapshot) on welmity_admin.amity_enterprise_versions to welmity_admin_runtime;
create policy amity_enterprise_read on welmity_admin.amity_enterprise_versions for select to welmity_admin_runtime using(true);
create policy amity_enterprise_insert on welmity_admin.amity_enterprise_versions for insert to welmity_admin_runtime with check(true);