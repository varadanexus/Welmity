-- G7C: private, per-user document preferences and verified retrieval history.
-- No changes to Google Drive objects or existing registry records.
do $$ begin
 if not exists(select 1 from information_schema.columns where table_schema='welmity_admin' and table_name='drive_document_registry' and column_name='version_no') then
  raise exception 'Apply G7B document versions first';
 end if;
end $$;
create table welmity_admin.drive_document_preferences (
 user_id uuid not null references welmity_admin.users(id) on delete cascade,
 document_id uuid not null references welmity_admin.drive_document_registry(id) on delete cascade,
 starred_at timestamptz,
 last_accessed_at timestamptz,
 access_count integer not null default 0 check(access_count>=0),
 primary key(user_id,document_id),
 check((access_count=0)=(last_accessed_at is null))
);
create index drive_pref_star_idx on welmity_admin.drive_document_preferences(user_id,starred_at desc,document_id) where starred_at is not null;
create index drive_pref_recent_idx on welmity_admin.drive_document_preferences(user_id,last_accessed_at desc,document_id) where last_accessed_at is not null;
create index drive_pref_frequent_idx on welmity_admin.drive_document_preferences(user_id,access_count desc,last_accessed_at desc,document_id) where access_count>0;
alter table welmity_admin.drive_document_preferences enable row level security;
revoke all on welmity_admin.drive_document_preferences from public,anon,authenticated,service_role;
grant select,insert,update on welmity_admin.drive_document_preferences to welmity_admin_runtime;
-- Transaction-local actor set by the server after custom EMS session validation.
-- The runtime login is server-only; these policies are defense in depth, not client authentication.
create policy drive_pref_actor_select on welmity_admin.drive_document_preferences for select to welmity_admin_runtime using (user_id::text=current_setting('welmity.document_actor',true));
create policy drive_pref_actor_insert on welmity_admin.drive_document_preferences for insert to welmity_admin_runtime with check (user_id::text=current_setting('welmity.document_actor',true));
create policy drive_pref_actor_update on welmity_admin.drive_document_preferences for update to welmity_admin_runtime using (user_id::text=current_setting('welmity.document_actor',true)) with check (user_id::text=current_setting('welmity.document_actor',true));
