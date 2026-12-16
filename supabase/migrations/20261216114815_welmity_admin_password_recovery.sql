-- Local recovery trial. No change to existing users, passwords or sessions by migration.
create table welmity_admin.admin_recovery_challenges (
 user_id uuid primary key references welmity_admin.users(id) on delete cascade,
 id uuid not null unique,
 channel text not null check(channel in ('email','whatsapp')),
 browser_hash text not null check(browser_hash ~ '^[a-f0-9]{64}$'),
 account_revision text not null check(length(account_revision) between 3 and 100),
 code_hash text check(code_hash ~ '^[a-f0-9]{64}$'),
 provider_message_sid text check(provider_message_sid ~ '^(SM|MM)[a-fA-F0-9]{32}$'),
 status text not null check(status in ('pending','accepted','failed','consumed','exhausted')),
 attempts integer not null default 0 check(attempts between 0 and 5),
 requested_at timestamptz not null default now(),
 expires_at timestamptz not null,
 check((status in ('pending','accepted') and code_hash is not null) or (status in ('failed','consumed','exhausted') and code_hash is null))
);
revoke all on welmity_admin.admin_recovery_challenges from public, anon, authenticated;
alter table welmity_admin.admin_recovery_challenges enable row level security;
grant select,insert,update on welmity_admin.admin_recovery_challenges to welmity_admin_runtime;
create policy runtime_select on welmity_admin.admin_recovery_challenges for select to welmity_admin_runtime using(true);
create policy runtime_insert on welmity_admin.admin_recovery_challenges for insert to welmity_admin_runtime with check(true);
create policy runtime_update on welmity_admin.admin_recovery_challenges for update to welmity_admin_runtime using(true) with check(true);
