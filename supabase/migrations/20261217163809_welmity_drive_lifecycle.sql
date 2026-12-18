-- Registry-only lifecycle. No provider deletion, folder moves or permission changes.
-- The existing checksum/Drive-ID uniqueness and private runtime grants remain unchanged.
alter table welmity_admin.drive_document_registry
  drop constraint drive_document_registry_status_check,
  add column inactive_at timestamptz,
  add column inactive_by uuid references welmity_admin.users(id),
  add constraint drive_document_registry_status_check check (status in ('pending','ready','uncertain','archived','recycled')),
  add constraint drive_document_inactive_metadata_check check (
    (status in ('archived','recycled') and inactive_at is not null and inactive_by is not null)
    or (status in ('pending','ready','uncertain') and inactive_at is null and inactive_by is null)
  );
create index drive_document_inactive_idx on welmity_admin.drive_document_registry(status,inactive_at desc)
  where status in ('archived','recycled');
