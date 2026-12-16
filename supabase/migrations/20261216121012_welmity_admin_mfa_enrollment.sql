-- Trial enrollment only; does not enable MFA for any account.
create table welmity_admin.admin_mfa_enrollment (
 user_id uuid primary key references welmity_admin.users(id) on delete cascade,
 id uuid not null unique,
 session_hash text not null check(session_hash ~ '^[a-f0-9]{64}$'),
 account_revision text not null check(length(account_revision) between 3 and 100),
 encrypted_secret text check(encrypted_secret ~ '^[A-Za-z0-9_-]{64}$'),
 status text not null check(status in ('pending','verified_trial','exhausted')),
 attempts integer not null default 0 check(attempts between 0 and 5),
 last_step bigint check(last_step>=0),
 verified_at timestamptz,
 expires_at timestamptz not null,
 check ((status='exhausted' and encrypted_secret is null) or (status in ('pending','verified_trial') and encrypted_secret is not null)),
 check ((status='verified_trial' and last_step is not null and verified_at is not null) or (status<>'verified_trial' and last_step is null and verified_at is null))
);
revoke all on welmity_admin.admin_mfa_enrollment from public, anon, authenticated;
alter table welmity_admin.admin_mfa_enrollment enable row level security;
grant select,insert,update on welmity_admin.admin_mfa_enrollment to welmity_admin_runtime;
create policy runtime_select on welmity_admin.admin_mfa_enrollment for select to welmity_admin_runtime using(true);
create policy runtime_insert on welmity_admin.admin_mfa_enrollment for insert to welmity_admin_runtime with check(true);
create policy runtime_update on welmity_admin.admin_mfa_enrollment for update to welmity_admin_runtime using(true) with check(true);
