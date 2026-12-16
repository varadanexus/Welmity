-- Mobile ownership enrollment only. No passwordless login or automatic verification.
alter table welmity_admin.users add column mobile_verified_at timestamptz;
create function welmity_admin.clear_mobile_verification() returns trigger
language plpgsql security invoker set search_path = pg_catalog as $$
begin
  if new.mobile_e164 is distinct from old.mobile_e164 then new.mobile_verified_at := null; end if;
  return new;
end;
$$;
revoke all on function welmity_admin.clear_mobile_verification() from public, anon, authenticated;
create trigger welmity_clear_mobile_verification before update of mobile_e164 on welmity_admin.users
for each row execute function welmity_admin.clear_mobile_verification();
create table welmity_admin.admin_mobile_challenges (
 user_id uuid primary key references welmity_admin.users(id) on delete cascade,
 id uuid not null unique,
 session_hash text not null check(session_hash ~ '^[a-f0-9]{64}$'),
 mobile_e164 text not null check(mobile_e164 ~ '^\+[1-9][0-9]{7,14}$'),
 provider_message_sid text check(provider_message_sid ~ '^SM[a-fA-F0-9]{32}$'),
 code_hash text check(code_hash ~ '^[a-f0-9]{64}$'),
 status text not null check(status in ('pending','accepted','failed','consumed','exhausted')),
 attempts integer not null default 0 check(attempts between 0 and 5),
 requested_at timestamptz not null default now(),
 expires_at timestamptz not null,
 check((status in ('pending','accepted') and code_hash is not null) or (status in ('failed','consumed','exhausted') and code_hash is null))
);
revoke all on welmity_admin.admin_mobile_challenges from public, anon, authenticated;
alter table welmity_admin.admin_mobile_challenges enable row level security;
grant select,insert,update on welmity_admin.admin_mobile_challenges to welmity_admin_runtime;
create policy runtime_select on welmity_admin.admin_mobile_challenges for select to welmity_admin_runtime using(true);
create policy runtime_insert on welmity_admin.admin_mobile_challenges for insert to welmity_admin_runtime with check(true);
create policy runtime_update on welmity_admin.admin_mobile_challenges for update to welmity_admin_runtime using(true) with check(true);
