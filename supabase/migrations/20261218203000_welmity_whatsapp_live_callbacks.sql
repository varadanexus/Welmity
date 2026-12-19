-- WELMITY WhatsApp Live Activation O1
-- Signed production callback receipt ledger. No outbound sending.
create table if not exists welmity_admin.whatsapp_live_callback_control (
  singleton boolean primary key default true check (singleton),
  inbound_enabled boolean not null default false,
  status_enabled boolean not null default false,
  revision integer not null default 0 check (revision >= 0),
  updated_at timestamptz not null default now()
);
insert into welmity_admin.whatsapp_live_callback_control(singleton)
values(true) on conflict(singleton) do nothing;

create table if not exists welmity_admin.whatsapp_live_callback_receipts (
  id uuid primary key default gen_random_uuid(),
  kind text not null check(kind in ('inbound','status')),
  provider_message_sid text not null check(provider_message_sid ~ '^SM[0-9A-Fa-f]{32}$'),
  event_digest text not null unique check(event_digest ~ '^[0-9a-f]{64}$'),
  sender_digest text check(sender_digest is null or sender_digest ~ '^[0-9a-f]{64}$'),
  sender_suffix text check(sender_suffix is null or sender_suffix ~ '^[0-9]{4}$'),
  message_status text,
  num_media integer not null default 0 check(num_media between 0 and 10),
  created_at timestamptz not null default now(),
  unique(kind, provider_message_sid, message_status)
);
create index if not exists whatsapp_live_callback_receipts_created
on welmity_admin.whatsapp_live_callback_receipts(created_at desc);

alter table welmity_admin.whatsapp_live_callback_control enable row level security;
alter table welmity_admin.whatsapp_live_callback_receipts enable row level security;

revoke all on welmity_admin.whatsapp_live_callback_control,
  welmity_admin.whatsapp_live_callback_receipts
from public,anon,authenticated,service_role,welmity_admin_runtime;

-- Runtime cannot alter activation flags directly.
grant select on welmity_admin.whatsapp_live_callback_control,
  welmity_admin.whatsapp_live_callback_receipts
to welmity_admin_runtime;

-- Security-definer ingest functions are the only runtime write surface.
create or replace function welmity_admin.whatsapp_live_ingest_inbound(
  p_message_sid text,
  p_event_digest text,
  p_sender_digest text,
  p_sender_suffix text,
  p_num_media integer
) returns text
language plpgsql
security definer
set search_path = pg_catalog, welmity_admin
as $$
begin
  if not exists(
    select 1 from welmity_admin.whatsapp_live_callback_control
    where singleton and inbound_enabled
  ) then
    raise exception 'live inbound disabled';
  end if;
  if p_message_sid !~ '^SM[0-9A-Fa-f]{32}$'
     or p_event_digest !~ '^[0-9a-f]{64}$'
     or p_sender_digest !~ '^[0-9a-f]{64}$'
     or p_sender_suffix !~ '^[0-9]{4}$'
     or p_num_media < 0 or p_num_media > 10 then
    raise exception 'invalid inbound metadata';
  end if;

  insert into welmity_admin.whatsapp_live_callback_receipts
    (kind,provider_message_sid,event_digest,sender_digest,sender_suffix,num_media)
  values
    ('inbound',p_message_sid,p_event_digest,p_sender_digest,p_sender_suffix,p_num_media)
  on conflict(event_digest) do nothing;

  return case when found then 'created' else 'duplicate' end;
end;
$$;

create or replace function welmity_admin.whatsapp_live_ingest_status(
  p_message_sid text,
  p_event_digest text,
  p_message_status text
) returns text
language plpgsql
security definer
set search_path = pg_catalog, welmity_admin
as $$
begin
  if not exists(
    select 1 from welmity_admin.whatsapp_live_callback_control
    where singleton and status_enabled
  ) then
    raise exception 'live status disabled';
  end if;
  if p_message_sid !~ '^SM[0-9A-Fa-f]{32}$'
     or p_event_digest !~ '^[0-9a-f]{64}$'
     or p_message_status not in ('queued','sent','delivered','read','failed','undelivered') then
    raise exception 'invalid status metadata';
  end if;

  insert into welmity_admin.whatsapp_live_callback_receipts
    (kind,provider_message_sid,event_digest,message_status)
  values
    ('status',p_message_sid,p_event_digest,p_message_status)
  on conflict(event_digest) do nothing;

  return case when found then 'created' else 'duplicate' end;
end;
$$;

revoke all on function welmity_admin.whatsapp_live_ingest_inbound(text,text,text,text,integer),
  welmity_admin.whatsapp_live_ingest_status(text,text,text)
from public,anon,authenticated,service_role;

grant execute on function welmity_admin.whatsapp_live_ingest_inbound(text,text,text,text,integer),
  welmity_admin.whatsapp_live_ingest_status(text,text,text)
to welmity_admin_runtime;

-- Owner-readable evidence only.
create policy whatsapp_live_callback_control_owner_read
on welmity_admin.whatsapp_live_callback_control
for select to welmity_admin_runtime
using (
  exists(
    select 1 from welmity_admin.users u
    join welmity_admin.roles r on r.id=u.role_id
    where u.id::text=current_setting('welmity.whatsapp_actor',true)
      and u.active and not u.must_change_password and r.is_owner
  )
);

create policy whatsapp_live_callback_receipts_owner_read
on welmity_admin.whatsapp_live_callback_receipts
for select to welmity_admin_runtime
using (
  exists(
    select 1 from welmity_admin.users u
    join welmity_admin.roles r on r.id=u.role_id
    where u.id::text=current_setting('welmity.whatsapp_actor',true)
      and u.active and not u.must_change_password and r.is_owner
  )
);
