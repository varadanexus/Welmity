-- Phase 2.6A: synthetic portal accounts only. No real patient or partner records.
create table welmity_admin.portal_test_accounts (
 id uuid primary key default gen_random_uuid(),
 username text not null unique check(username ~ '^test-[a-z0-9-]{3,40}$'),
 kind text not null check(kind in ('patient','hospital','referral')),
 password_hash text not null,
 case_id uuid references welmity_admin.ops_cases(id),
 referral_id uuid references welmity_admin.ops_referrals(id),
 active boolean not null default false,
 version integer not null default 1 check(version>=1),
 updated_at timestamptz not null default now(),
 updated_by uuid not null references welmity_admin.users(id),
 check((kind in ('patient','hospital') and case_id is not null and referral_id is null) or (kind='referral' and case_id is null and referral_id is not null))
);
create table welmity_admin.portal_test_sessions (
 token_hash text primary key check(token_hash ~ '^[a-f0-9]{64}$'),
 account_id uuid not null references welmity_admin.portal_test_accounts(id),
 expires_at timestamptz not null
);
create index portal_test_sessions_account on welmity_admin.portal_test_sessions(account_id);
create index portal_test_sessions_expiry on welmity_admin.portal_test_sessions(expires_at);
alter table welmity_admin.portal_test_accounts enable row level security;
alter table welmity_admin.portal_test_sessions enable row level security;
revoke all on welmity_admin.portal_test_accounts,welmity_admin.portal_test_sessions from public,anon,authenticated;
grant select,insert,update on welmity_admin.portal_test_accounts to welmity_admin_runtime;
grant select,insert,delete on welmity_admin.portal_test_sessions to welmity_admin_runtime;
create policy runtime_read on welmity_admin.portal_test_accounts for select to welmity_admin_runtime using(true);
create policy runtime_insert on welmity_admin.portal_test_accounts for insert to welmity_admin_runtime with check(true);
create policy runtime_update on welmity_admin.portal_test_accounts for update to welmity_admin_runtime using(true) with check(true);
create policy runtime_read on welmity_admin.portal_test_sessions for select to welmity_admin_runtime using(true);
create policy runtime_insert on welmity_admin.portal_test_sessions for insert to welmity_admin_runtime with check(true);
create policy runtime_delete on welmity_admin.portal_test_sessions for delete to welmity_admin_runtime using(true);
