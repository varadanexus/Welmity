-- Additive, backwards-compatible admin identifier foundation.
-- Existing staff/owner passwords, email addresses and sessions are unchanged.
-- Mobile values are UNVERIFIED and cannot be used for authentication.
alter table welmity_admin.users
 add column username text,
 add column mobile_e164 text,
 add constraint welmity_admin_username_format check (username is null or username ~ '^[a-z][a-z0-9._-]{2,39}$'),
 add constraint welmity_admin_mobile_format check (mobile_e164 is null or mobile_e164 ~ '^[+][1-9][0-9]{7,14}$');
create unique index welmity_admin_users_username_unique on welmity_admin.users(username) where username is not null;
create unique index welmity_admin_users_mobile_unique on welmity_admin.users(mobile_e164) where mobile_e164 is not null;
-- Existing runtime-only RLS policies and table permissions are retained.
revoke all on welmity_admin.users from public, anon, authenticated;
