-- Local trial only. No account or feature is activated by this migration.
create table welmity_admin.admin_mfa_contact_challenges (
 user_id uuid primary key references welmity_admin.admin_mfa_pending(user_id) on delete cascade,
 pending_hash text not null check(pending_hash ~ '^[a-f0-9]{64}$'),
 id uuid not null unique,
 channel text not null check(channel in ('email','whatsapp')),
 code_hash text check(code_hash ~ '^[a-f0-9]{64}$'),
 status text not null check(status in ('pending','accepted','failed')),
 check ((status='failed' and code_hash is null) or (status in ('pending','accepted') and code_hash is not null))
);
revoke all on welmity_admin.admin_mfa_contact_challenges from public,anon,authenticated;
alter table welmity_admin.admin_mfa_contact_challenges enable row level security;
grant select,insert,update,delete on welmity_admin.admin_mfa_contact_challenges to welmity_admin_runtime;
create policy runtime_access on welmity_admin.admin_mfa_contact_challenges for all to welmity_admin_runtime using(true) with check(true);
