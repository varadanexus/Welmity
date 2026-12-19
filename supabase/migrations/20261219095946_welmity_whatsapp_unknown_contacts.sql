create table if not exists welmity_admin.whatsapp_live_unknown_contacts (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique check (reference ~ '^WA-UNK-[0-9A-F]{12}$'),
  phone_ciphertext text not null check (phone_ciphertext ~ '^v2[.][0-9a-f]{24}[.][0-9a-f]{16,30}[.][0-9a-f]{32}$'),
  phone_digest text not null unique check (phone_digest ~ '^[0-9a-f]{64}$'),
  phone_suffix text not null check (phone_suffix ~ '^[0-9]{4}$'),
  key_fingerprint text not null check (key_fingerprint ~ '^[0-9a-f]{64}$'),
  state text not null default 'pending' check (state in ('pending','converted','ignored')),
  recipient_id uuid null references welmity_admin.whatsapp_live_recipients(id),
  conversation_id uuid null references welmity_admin.whatsapp_live_conversations(id),
  first_inbound_at timestamptz not null,
  last_inbound_at timestamptz not null,
  inbound_count integer not null default 1 check (inbound_count >= 1),
  revision integer not null default 0 check (revision >= 0),
  reviewed_by uuid null references welmity_admin.users(id),
  reviewed_at timestamptz null,
  converted_at timestamptz null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    (state='converted' and recipient_id is not null and converted_at is not null)
    or
    (state<>'converted' and recipient_id is null and converted_at is null)
  )
);

create index if not exists whatsapp_live_unknown_contacts_state_updated_idx
  on welmity_admin.whatsapp_live_unknown_contacts(state,updated_at desc);

create index if not exists whatsapp_live_unknown_contacts_conversation_idx
  on welmity_admin.whatsapp_live_unknown_contacts(conversation_id)
  where conversation_id is not null;

create table if not exists welmity_admin.whatsapp_live_unknown_contact_events (
  id uuid primary key default gen_random_uuid(),
  unknown_contact_id uuid not null references welmity_admin.whatsapp_live_unknown_contacts(id) on delete restrict,
  event_type text not null check (event_type in ('created','inbound_seen','reviewed','ignored','converted')),
  actor_id uuid null references welmity_admin.users(id),
  conversation_id uuid null references welmity_admin.whatsapp_live_conversations(id),
  recipient_id uuid null references welmity_admin.whatsapp_live_recipients(id),
  revision integer not null check (revision >= 0),
  created_at timestamptz not null default now()
);

create index if not exists whatsapp_live_unknown_contact_events_contact_idx
  on welmity_admin.whatsapp_live_unknown_contact_events(unknown_contact_id,created_at,id);

alter table welmity_admin.whatsapp_live_unknown_contacts enable row level security;
alter table welmity_admin.whatsapp_live_unknown_contact_events enable row level security;

drop policy if exists whatsapp_live_unknown_contacts_owner_read on welmity_admin.whatsapp_live_unknown_contacts;
create policy whatsapp_live_unknown_contacts_owner_read
  on welmity_admin.whatsapp_live_unknown_contacts
  for select to welmity_admin_runtime
  using (welmity_admin.whatsapp_live_owner());

drop policy if exists whatsapp_live_unknown_contacts_owner_update on welmity_admin.whatsapp_live_unknown_contacts;

drop policy if exists whatsapp_live_unknown_events_owner_read on welmity_admin.whatsapp_live_unknown_contact_events;
create policy whatsapp_live_unknown_events_owner_read
  on welmity_admin.whatsapp_live_unknown_contact_events
  for select to welmity_admin_runtime
  using (welmity_admin.whatsapp_live_owner());

revoke all on welmity_admin.whatsapp_live_unknown_contacts from public, anon, authenticated, welmity_admin_runtime;
revoke all on welmity_admin.whatsapp_live_unknown_contact_events from public, anon, authenticated, welmity_admin_runtime;

grant select on welmity_admin.whatsapp_live_unknown_contacts to welmity_admin_runtime;
grant select on welmity_admin.whatsapp_live_unknown_contact_events to welmity_admin_runtime;

-- L6.8B intentionally owns the signed-webhook write path.
-- Keeping inserts disabled here prevents accidental unknown-contact creation
-- before webhook capture and its functional regression are installed together.

do $verify$
begin
  if not exists (
    select 1 from information_schema.tables
    where table_schema='welmity_admin' and table_name='whatsapp_live_unknown_contacts'
  ) then raise exception 'unknown contacts table missing'; end if;

  if not exists (
    select 1 from information_schema.tables
    where table_schema='welmity_admin' and table_name='whatsapp_live_unknown_contact_events'
  ) then raise exception 'unknown contact events table missing'; end if;
end
$verify$;
