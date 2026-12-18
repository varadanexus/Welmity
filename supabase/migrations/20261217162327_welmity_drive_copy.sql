-- Intentional copies have a separate registry ID and source reference. Existing files stay untouched.
-- Originals remain unique by checksum. The original upload API must use the matching conflict predicate.
alter table welmity_admin.drive_document_registry
 add column copy_of uuid references welmity_admin.drive_document_registry(id),
 add constraint drive_document_copy_not_self check (copy_of is null or copy_of <> id);
create unique index drive_document_original_sha256_uq on welmity_admin.drive_document_registry(sha256) where copy_of is null;
alter table welmity_admin.drive_document_registry drop constraint drive_document_registry_sha256_key;
create index drive_document_copy_of_idx on welmity_admin.drive_document_registry(copy_of) where copy_of is not null;
create index drive_document_sha256_lookup_idx on welmity_admin.drive_document_registry(sha256);
