-- Review before applying. Dedicated private schema; no Supabase Auth accounts.
create schema welmity_admin;
revoke all on schema welmity_admin from public, anon, authenticated;
create role welmity_admin_runtime nologin noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls;
grant usage on schema welmity_admin to welmity_admin_runtime;
create table welmity_admin.roles (
 id uuid primary key default gen_random_uuid(), name text not null unique check(length(name) between 2 and 80),
 permissions text[] not null default '{}', is_owner boolean not null default false, created_at timestamptz not null default now()
);
create unique index welmity_one_owner_role on welmity_admin.roles(is_owner) where is_owner;
create table welmity_admin.users (
 id uuid primary key default gen_random_uuid(), email text not null unique check(email=lower(email) and length(email)<=254),
 display_name text not null check(length(display_name) between 1 and 100), password_hash text not null,
 role_id uuid not null references welmity_admin.roles(id), active boolean not null default true,
 must_change_password boolean not null default true, created_at timestamptz not null default now()
);
create table welmity_admin.sessions (
 token_hash text primary key check(length(token_hash)=64), user_id uuid not null references welmity_admin.users(id) on delete cascade,
 expires_at timestamptz not null, created_at timestamptz not null default now()
);
create index welmity_sessions_user on welmity_admin.sessions(user_id);
create index welmity_sessions_expiry on welmity_admin.sessions(expires_at);
create table welmity_admin.login_limits (bucket text primary key, attempts integer not null, expires_at timestamptz not null);
create table welmity_admin.audit (
 id uuid primary key default gen_random_uuid(), actor_id uuid references welmity_admin.users(id), action text not null,
 module text not null, target text not null default '', created_at timestamptz not null default now()
);
create index welmity_audit_date on welmity_admin.audit(created_at desc);
create table welmity_admin.records (
 id uuid primary key default gen_random_uuid(), module text not null check(module in ('cms','packages','enquiries','cases','referrals','media','seo','settings')),
 title text not null check(length(title) between 1 and 150), status text not null check(status in ('draft','active','archived')),
 detail text not null default '' check(length(detail)<=2000), updated_at timestamptz not null default now(),
 updated_by uuid not null references welmity_admin.users(id)
);
create index welmity_records_module on welmity_admin.records(module,updated_at desc);
-- Private schema is not exposed to Data API. Explicitly revoke default access.
revoke all on all tables in schema welmity_admin from public, anon, authenticated;
-- Runtime is trusted server-only, not a table owner, and cannot modify role definitions or schemas.
grant select,insert,update on welmity_admin.roles,welmity_admin.users,welmity_admin.records to welmity_admin_runtime;
grant select,insert,delete on welmity_admin.sessions to welmity_admin_runtime;
grant select,insert,update,delete on welmity_admin.login_limits to welmity_admin_runtime;
grant select,insert on welmity_admin.audit to welmity_admin_runtime;
-- Explicit RLS on existing public catalog; only this non-public runtime role gets administrative policies.
grant usage on schema public to welmity_admin_runtime;
grant select,insert,update on public.welmity_care_guides,public.welmity_providers to welmity_admin_runtime;
create policy "Welmity private runtime guides" on public.welmity_care_guides for all to welmity_admin_runtime using(true) with check(true);
create policy "Welmity private runtime providers" on public.welmity_providers for all to welmity_admin_runtime using(true) with check(true);
insert into welmity_admin.roles(name,is_owner,permissions) values ('Super administrator',true,'{}'),
 ('Content manager',false,array['dashboard.read','treatments.read','treatments.write','hospitals.read','hospitals.write','doctors.read','doctors.write','cms.read','cms.write','packages.read','packages.write','media.read','media.write','seo.read','seo.write']),
 ('Operations coordinator',false,array['dashboard.read','enquiries.read','enquiries.write','cases.read','cases.write','referrals.read','referrals.write','hospitals.read','doctors.read']),
 ('Read only',false,array['dashboard.read','treatments.read','hospitals.read','doctors.read']);
