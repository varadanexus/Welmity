-- G6B: stable, private, non-confidential folder mappings. No existing Drive files moved.
create table welmity_admin.drive_folder_registry (
 department_id text not null check (department_id in ('1wM2LBerqlY4CFsJNHf8hvJmNLLKqqyht','10xEfKnM23r95-mgMb042y2AJGKpXyQJT','1XvhNtFUSPBFE8vWvlSDnhqAGRtFMvrDE','1C64Ek6XFSlVr1RHcYsQH1iiz4I1VnP_5')),
 folder_name text not null check (folder_name ~ '^[A-Za-z][A-Za-z0-9 -]{0,79}$'),
 drive_id text not null unique check (drive_id ~ '^[a-zA-Z0-9_-]{10,160}$'),
 created_by uuid not null references welmity_admin.users(id),
 created_at timestamptz not null default now(),
 primary key (department_id,folder_name),
 unique (department_id,folder_name,drive_id)
);
alter table welmity_admin.drive_folder_registry enable row level security;
revoke all on welmity_admin.drive_folder_registry from public, anon, authenticated;
grant select,insert on welmity_admin.drive_folder_registry to welmity_admin_runtime;
create policy drive_folder_runtime_select on welmity_admin.drive_folder_registry for select to welmity_admin_runtime using (true);
create policy drive_folder_runtime_insert on welmity_admin.drive_folder_registry for insert to welmity_admin_runtime with check (true);
alter table welmity_admin.drive_document_registry
 add column subfolder_id text,
 add column subfolder_name text,
 add constraint drive_document_subfolder_pair check ((subfolder_id is null) = (subfolder_name is null)),
 add constraint drive_document_subfolder_mapping foreign key (folder_id,subfolder_name,subfolder_id) references welmity_admin.drive_folder_registry(department_id,folder_name,drive_id);
create index drive_document_subfolder_idx on welmity_admin.drive_document_registry(folder_id,subfolder_name);
