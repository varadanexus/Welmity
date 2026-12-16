-- No users are activated by this migration. Active factors are separate from trial setup.
create table welmity_admin.admin_mfa_active (
 user_id uuid primary key references welmity_admin.users(id) on delete cascade,
 factor_id uuid not null unique,
 encrypted_secret text not null check(encrypted_secret ~ '^[A-Za-z0-9_-]{64}$'),
 last_step bigint not null check(last_step>=0),
 activated_at timestamptz not null default clock_timestamp()
);
create table welmity_admin.admin_mfa_pending (
 user_id uuid primary key references welmity_admin.users(id) on delete cascade,
 factor_id uuid not null,
 token_hash text not null unique check(token_hash ~ '^[a-f0-9]{64}$'),
 account_revision text not null check(length(account_revision) between 3 and 100),
 method text not null check(method in ('password','email','whatsapp')),
 attempts integer not null default 0 check(attempts between 0 and 5),
 expires_at timestamptz not null
);
revoke all on welmity_admin.admin_mfa_active,welmity_admin.admin_mfa_pending from public,anon,authenticated;
alter table welmity_admin.admin_mfa_active enable row level security;
alter table welmity_admin.admin_mfa_pending enable row level security;
grant select,insert,update,delete on welmity_admin.admin_mfa_active,welmity_admin.admin_mfa_pending to welmity_admin_runtime;
create policy runtime_access on welmity_admin.admin_mfa_active for all to welmity_admin_runtime using(true) with check(true);
create policy runtime_access on welmity_admin.admin_mfa_pending for all to welmity_admin_runtime using(true) with check(true);
-- Defense in depth against older hosted code issuing a single-factor session.
-- The runtime is a trusted server principal, not an end-user identity. The setting
-- is local to the transaction and bound to the exact session hash and account.
create function welmity_admin.guard_mfa_session() returns trigger
language plpgsql security invoker set search_path = pg_catalog as $$
begin
 perform pg_advisory_xact_lock(784392613);
 if exists(select 1 from welmity_admin.admin_mfa_active where user_id=new.user_id)
 and (current_setting('welmity.mfa_session_proof',true) is distinct from (new.user_id::text||':'||new.token_hash::text)) then
   raise exception 'MFA confirmation required' using errcode='42501';
 end if;
 return new;
end;
$$;
revoke all on function welmity_admin.guard_mfa_session() from public,anon,authenticated;
grant execute on function welmity_admin.guard_mfa_session() to welmity_admin_runtime;
create trigger guard_mfa_session before insert or update of user_id,token_hash on welmity_admin.sessions for each row execute function welmity_admin.guard_mfa_session();
