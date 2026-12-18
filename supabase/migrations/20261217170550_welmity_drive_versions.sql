-- G7B: retained revisions and explicit activation. No Drive deletion or overwrite.
-- Requires G7A lifecycle migration.
do $$ begin
 if not exists(select 1 from information_schema.columns where table_schema='welmity_admin' and table_name='drive_document_registry' and column_name='inactive_at') then
  raise exception 'Apply G7A lifecycle migration first';
 end if;
end $$;
alter table welmity_admin.drive_document_registry add column version_no integer not null default 1 check (version_no>=1);
create table welmity_admin.drive_document_versions (
 id uuid primary key,
 document_id uuid not null references welmity_admin.drive_document_registry(id),
 version_no integer not null check(version_no>=1),
 drive_id text not null unique check(drive_id ~ '^[a-zA-Z0-9_-]{10,160}$'),
 name text not null check(name ~ '^[A-Za-z0-9][A-Za-z0-9 ._()-]{0,119}$' and position('..' in name)=0),
 mime text not null check(mime in ('application/pdf','image/png','image/jpeg')),
 sha256 text not null check(sha256 ~ '^[a-f0-9]{64}$'),
 size_bytes integer not null check(size_bytes between 1 and 2097152),
 folder_id text not null check(folder_id in ('1wM2LBerqlY4CFsJNHf8hvJmNLLKqqyht','10xEfKnM23r95-mgMb042y2AJGKpXyQJT','1XvhNtFUSPBFE8vWvlSDnhqAGRtFMvrDE','1C64Ek6XFSlVr1RHcYsQH1iiz4I1VnP_5')),
 subfolder_id text, subfolder_name text,
 status text not null default 'pending' check(status in ('pending','ready','uncertain')),
 notes text not null default '' check(length(notes)<=500),
 created_by uuid not null references welmity_admin.users(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(document_id,version_no), unique(document_id,sha256),
 check((subfolder_id is null)=(subfolder_name is null))
);
create index drive_version_sha_idx on welmity_admin.drive_document_versions(sha256);
alter table welmity_admin.drive_document_versions enable row level security;
revoke all on welmity_admin.drive_document_versions from public,anon,authenticated,service_role;
grant select,insert,update on welmity_admin.drive_document_versions to welmity_admin_runtime;
create policy drive_versions_runtime_select on welmity_admin.drive_document_versions for select to welmity_admin_runtime using(true);
create policy drive_versions_runtime_insert on welmity_admin.drive_document_versions for insert to welmity_admin_runtime with check(true);
create policy drive_versions_runtime_update on welmity_admin.drive_document_versions for update to welmity_admin_runtime using(true) with check(true);
