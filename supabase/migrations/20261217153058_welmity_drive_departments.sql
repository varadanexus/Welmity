-- Preserve previously registered templates; do not move or modify any Drive file.
alter table welmity_admin.drive_document_registry
  add column folder_id text not null default '1wM2LBerqlY4CFsJNHf8hvJmNLLKqqyht',
  add constraint drive_registry_public_folder_check check (folder_id in (
    '1wM2LBerqlY4CFsJNHf8hvJmNLLKqqyht',
    '10xEfKnM23r95-mgMb042y2AJGKpXyQJT',
    '1XvhNtFUSPBFE8vWvlSDnhqAGRtFMvrDE',
    '1C64Ek6XFSlVr1RHcYsQH1iiz4I1VnP_5'
  ));
create index drive_registry_folder_created_idx on welmity_admin.drive_document_registry(folder_id,created_at desc);
-- Existing private runtime grants and RLS policies remain unchanged.
