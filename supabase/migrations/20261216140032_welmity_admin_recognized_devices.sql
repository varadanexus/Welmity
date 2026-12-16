-- Advisory recognition only, no change to authentication or expiration.
create table welmity_admin.admin_recognized_devices (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references welmity_admin.users(id) on delete cascade,
 factor_id uuid not null,
 token_digest text not null unique check(token_digest ~ '^[a-f0-9]{64}$'),
 name text not null check(char_length(name) between 1 and 60),
 browser text not null check(browser in ('Edge','Opera','Firefox','Chrome','Safari','Unknown')),
 os text not null check(os in ('iOS','Android','Windows','macOS','ChromeOS','Linux','Unknown')),
 device text not null check(device in ('Desktop','Mobile','Tablet','Unknown')),
 created_at timestamptz not null default clock_timestamp(),
 expires_at timestamptz not null default (clock_timestamp()+interval '30 days'),
 last_login_at timestamptz
);
create index admin_recognized_devices_user_idx on welmity_admin.admin_recognized_devices(user_id);
alter table welmity_admin.admin_session_metadata add column recognized_device_id uuid references welmity_admin.admin_recognized_devices(id) on delete set null;
create index admin_session_metadata_device_idx on welmity_admin.admin_session_metadata(recognized_device_id);
alter table welmity_admin.admin_recognized_devices enable row level security;
revoke all on welmity_admin.admin_recognized_devices from public,anon,authenticated;
grant select,insert,delete on welmity_admin.admin_recognized_devices to welmity_admin_runtime;
grant update(name,last_login_at) on welmity_admin.admin_recognized_devices to welmity_admin_runtime;
grant update(recognized_device_id) on welmity_admin.admin_session_metadata to welmity_admin_runtime;
create policy runtime_read on welmity_admin.admin_recognized_devices for select to welmity_admin_runtime using(true);
create policy runtime_insert on welmity_admin.admin_recognized_devices for insert to welmity_admin_runtime with check(true);
create policy runtime_update on welmity_admin.admin_recognized_devices for update to welmity_admin_runtime using(true) with check(true);
create policy runtime_delete on welmity_admin.admin_recognized_devices for delete to welmity_admin_runtime using(true);
