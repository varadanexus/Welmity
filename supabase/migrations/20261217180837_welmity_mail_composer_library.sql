-- G8B.3: one personal text draft and reusable library per authorized mailbox.
-- No provider credentials or attachment bytes; no changes to email delivery tables.
create table welmity_admin.mail_composer_library (
 user_id uuid not null references welmity_admin.users(id) on delete cascade,
 mailbox_id uuid not null references welmity_admin.email_mailboxes(id) on delete cascade,
 draft jsonb,
 draft_revision integer not null default 0 check(draft_revision>=0),
 draft_updated_at timestamptz,
 library jsonb not null default '{"signature":"","templates":[]}'::jsonb,
 library_revision integer not null default 0 check(library_revision>=0),
 primary key(user_id,mailbox_id),
 check(draft is null or (jsonb_typeof(draft)='object' and octet_length(draft::text)<=100000)),
 check(jsonb_typeof(library)='object' and octet_length(library::text)<=260000)
);
alter table welmity_admin.mail_composer_library enable row level security;
revoke all on welmity_admin.mail_composer_library from public,anon,authenticated,service_role;
grant select,insert,update on welmity_admin.mail_composer_library to welmity_admin_runtime;
create policy mail_library_select on welmity_admin.mail_composer_library for select to welmity_admin_runtime using (user_id::text=current_setting('welmity.mail_actor',true));
create policy mail_library_insert on welmity_admin.mail_composer_library for insert to welmity_admin_runtime with check (user_id::text=current_setting('welmity.mail_actor',true));
create policy mail_library_update on welmity_admin.mail_composer_library for update to welmity_admin_runtime using (user_id::text=current_setting('welmity.mail_actor',true)) with check (user_id::text=current_setting('welmity.mail_actor',true));
