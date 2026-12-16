-- Phase 2.6B: reserved synthetic identities and local-only OTP challenges.
-- Existing account IDs, passwords and assignments are retained.
alter table welmity_admin.portal_test_accounts
 add column email text unique check(email ~ '^test-[a-z0-9-]{3,40}@example[.]com$'),
 add column mobile text unique check(mobile ~ '^[+]120255501[0-9]{2}$'),
 add column display_name text not null default '' check(display_name='' or display_name ~ '^Test [A-Za-z0-9 -]{1,70}$');
create table welmity_admin.portal_test_otp (
 id uuid primary key,
 account_id uuid not null unique references welmity_admin.portal_test_accounts(id),
 account_version integer not null check(account_version>=1),
 code_hash text not null,
 expires_at timestamptz not null,
 attempts integer not null default 0 check(attempts between 0 and 5)
);
create index portal_test_otp_expiry on welmity_admin.portal_test_otp(expires_at);
alter table welmity_admin.portal_test_otp enable row level security;
revoke all on welmity_admin.portal_test_otp from public,anon,authenticated;
grant select,insert,update,delete on welmity_admin.portal_test_otp to welmity_admin_runtime;
create policy runtime_read on welmity_admin.portal_test_otp for select to welmity_admin_runtime using(true);
create policy runtime_insert on welmity_admin.portal_test_otp for insert to welmity_admin_runtime with check(true);
create policy runtime_update on welmity_admin.portal_test_otp for update to welmity_admin_runtime using(true) with check(true);
create policy runtime_delete on welmity_admin.portal_test_otp for delete to welmity_admin_runtime using(true);
