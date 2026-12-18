-- Private registry: only the existing server-side database connection uses this table.
create table welmity_admin.drive_document_registry (
  id uuid primary key,
  drive_id text not null unique check (drive_id ~ '^[a-zA-Z0-9_-]{10,160}$'),
  name text not null check (name ~ '^[A-Za-z0-9][A-Za-z0-9 ._()-]{0,119}$' and position('..' in name)=0),
  mime text not null check (mime in ('application/pdf','image/png','image/jpeg')),
  sha256 text not null unique check (sha256 ~ '^[a-f0-9]{64}$'),
  size_bytes integer not null check (size_bytes between 1 and 2097152),
  status text not null default 'pending' check (status in ('pending','ready','uncertain')),
  created_by uuid not null references welmity_admin.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table welmity_admin.drive_document_registry enable row level security;
revoke all on welmity_admin.drive_document_registry from public, anon, authenticated;
create index drive_document_registry_created_at on welmity_admin.drive_document_registry(created_at desc);
