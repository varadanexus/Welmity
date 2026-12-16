-- Additive only. No codes generated and no account or session changes.
-- Codes are bound to the active factor; deactivation cascades removal.
create table welmity_admin.admin_mfa_recovery_codes (
 factor_id uuid not null references welmity_admin.admin_mfa_active(factor_id) on delete cascade,
 code_digest text not null check(code_digest ~ '^[a-f0-9]{64}$'),
 created_at timestamptz not null default clock_timestamp(),
 used_at timestamptz,
 primary key(factor_id,code_digest),
 check(used_at is null or used_at>=created_at)
);
revoke all on welmity_admin.admin_mfa_recovery_codes from public,anon,authenticated;
alter table welmity_admin.admin_mfa_recovery_codes enable row level security;
grant select,insert,delete on welmity_admin.admin_mfa_recovery_codes to welmity_admin_runtime;
grant update(used_at) on welmity_admin.admin_mfa_recovery_codes to welmity_admin_runtime;
create policy runtime_select on welmity_admin.admin_mfa_recovery_codes for select to welmity_admin_runtime using(true);
create policy runtime_insert on welmity_admin.admin_mfa_recovery_codes for insert to welmity_admin_runtime with check(true);
create policy runtime_update on welmity_admin.admin_mfa_recovery_codes for update to welmity_admin_runtime using(used_at is null) with check(used_at is not null);
create policy runtime_delete on welmity_admin.admin_mfa_recovery_codes for delete to welmity_admin_runtime using(true);
