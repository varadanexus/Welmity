-- Email ownership enrollment only. No passwordless login or automatic verification.
alter table welmity_admin.users add column email_verified_at timestamptz;
create function welmity_admin.clear_email_verification() returns trigger
language plpgsql security invoker set search_path = pg_catalog as $$
begin
  if new.email is distinct from old.email then new.email_verified_at := null; end if;
  return new;
end;
$$;
revoke all on function welmity_admin.clear_email_verification() from public, anon, authenticated;
create trigger welmity_clear_email_verification before update of email on welmity_admin.users
for each row execute function welmity_admin.clear_email_verification();
create table welmity_admin.admin_email_challenges (
 user_id uuid primary key references welmity_admin.users(id) on delete cascade,
 id uuid not null unique,
 session_hash text not null check(session_hash ~ '^[a-f0-9]{64}$'),
 email text not null check(length(email)<=254),
 mode text not null check(mode in ('simulation','live')),
 code_hash text check(code_hash ~ '^[a-f0-9]{64}$'),
 status text not null check(status in ('pending','accepted','failed','consumed','exhausted')),
 attempts integer not null default 0 check(attempts between 0 and 5),
 requested_at timestamptz not null default now(),
 expires_at timestamptz not null,
 check((status in ('pending','accepted') and code_hash is not null) or (status in ('failed','consumed','exhausted') and code_hash is null))
);
revoke all on welmity_admin.admin_email_challenges from public, anon, authenticated;
alter table welmity_admin.admin_email_challenges enable row level security;
grant select,insert,update on welmity_admin.admin_email_challenges to welmity_admin_runtime;
create policy runtime_select on welmity_admin.admin_email_challenges for select to welmity_admin_runtime using(true);
create policy runtime_insert on welmity_admin.admin_email_challenges for insert to welmity_admin_runtime with check(true);
create policy runtime_update on welmity_admin.admin_email_challenges for update to welmity_admin_runtime using(true) with check(true);
