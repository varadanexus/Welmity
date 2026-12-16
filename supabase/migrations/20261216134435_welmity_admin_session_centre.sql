-- Additive, no session issuance or expiry changes. Metadata is not authentication evidence.
create table welmity_admin.admin_session_metadata (
 token_hash text primary key references welmity_admin.sessions(token_hash) on delete cascade,
 browser text not null check(browser in ('Edge','Opera','Firefox','Chrome','Safari','Unknown')),
 os text not null check(os in ('iOS','Android','Windows','macOS','ChromeOS','Linux','Unknown')),
 device text not null check(device in ('Desktop','Mobile','Tablet','Unknown')),
 primary_method text not null check(primary_method in ('password','email','whatsapp')),
 second_factor text not null check(second_factor in ('totp','recovery','email','whatsapp')),
 last_seen_at timestamptz not null default clock_timestamp()
);
alter table welmity_admin.admin_session_metadata enable row level security;
revoke all on welmity_admin.admin_session_metadata from public,anon,authenticated;
grant select,insert on welmity_admin.admin_session_metadata to welmity_admin_runtime;
grant update(last_seen_at) on welmity_admin.admin_session_metadata to welmity_admin_runtime;
create policy runtime_read on welmity_admin.admin_session_metadata for select to welmity_admin_runtime using(true);
create policy runtime_insert on welmity_admin.admin_session_metadata for insert to welmity_admin_runtime with check(true);
create policy runtime_touch on welmity_admin.admin_session_metadata for update to welmity_admin_runtime using(true) with check(true);
