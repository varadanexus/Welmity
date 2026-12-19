-- WELMITY WhatsApp final live activation — canonical resume-safe migration.
-- Safe to rerun after partial application. Does NOT enable live messaging.

alter table welmity_admin.whatsapp_operational_templates
  add column if not exists provider_verified_at timestamptz;

do $precheck$
begin
  if (select count(*) from welmity_admin.whatsapp_operational_templates where content_sid is not null) <> 5 then
    raise exception 'Five mapped operational templates required';
  end if;
end
$precheck$;

-- Mark only the five already-mapped provider-approved templates verified.
alter table welmity_admin.whatsapp_operational_templates
  disable trigger whatsapp_ops_template_revision;

update welmity_admin.whatsapp_operational_templates
set provider_verified=true,
    provider_verified_at=coalesce(provider_verified_at,now()),
    revision=revision+1,
    updated_at=now()
where content_sid is not null and not provider_verified;

alter table welmity_admin.whatsapp_operational_templates
  enable trigger whatsapp_ops_template_revision;

create table if not exists welmity_admin.whatsapp_live_release_control (
  singleton boolean primary key default true check(singleton),
  outbound_enabled boolean not null default false,
  inbound_enabled boolean not null default false,
  real_contacts_enabled boolean not null default false,
  daily_limit integer not null default 25 check(daily_limit between 1 and 25),
  recipient_daily_limit integer not null default 3 check(recipient_daily_limit between 1 and 3),
  revision integer not null default 0 check(revision>=0),
  activated_by uuid references welmity_admin.users(id),
  activated_at timestamptz,
  updated_at timestamptz not null default now(),
  check(recipient_daily_limit<=daily_limit)
);
insert into welmity_admin.whatsapp_live_release_control(singleton)
values(true) on conflict(singleton) do nothing;

create table if not exists welmity_admin.whatsapp_live_recipients (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique check(reference ~ '^WA-LIVE-[0-9A-F]{12}$'),
  category text not null check(category in ('patient','partner','general')),
  phone_ciphertext text not null check(phone_ciphertext ~ '^v2\.[0-9a-f]{24}\.[0-9a-f]{16,30}\.[0-9a-f]{32}$'),
  phone_digest text not null unique check(phone_digest ~ '^[0-9a-f]{64}$'),
  phone_suffix text not null check(phone_suffix ~ '^[0-9]{4}$'),
  key_fingerprint text not null check(key_fingerprint ~ '^[0-9a-f]{64}$'),
  consent_state text not null default 'not_recorded' check(consent_state in ('not_recorded','granted','declined','withdrawn')),
  consent_source text check(consent_source is null or consent_source in ('direct_whatsapp_opt_in','web_form_opt_in','written_consent','partner_business_contact')),
  archived boolean not null default false,
  revision integer not null default 0 check(revision>=0),
  created_by uuid not null references welmity_admin.users(id),
  updated_by uuid not null references welmity_admin.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check(not archived or consent_state<>'granted')
);
create index if not exists whatsapp_live_recipients_state
  on welmity_admin.whatsapp_live_recipients(consent_state,archived,updated_at desc);

create table if not exists welmity_admin.whatsapp_live_recipient_consent_events (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references welmity_admin.whatsapp_live_recipients(id),
  previous_state text not null check(previous_state in ('not_recorded','granted','declined','withdrawn')),
  state text not null check(state in ('granted','declined','withdrawn')),
  source text not null check(source in ('direct_whatsapp_opt_in','web_form_opt_in','written_consent','partner_business_contact')),
  revision integer not null check(revision>0),
  recorded_by uuid not null references welmity_admin.users(id),
  created_at timestamptz not null default now(),
  unique(recipient_id,revision)
);

create table if not exists welmity_admin.whatsapp_live_dispatch (
  request_id uuid primary key,
  recipient_id uuid not null references welmity_admin.whatsapp_live_recipients(id),
  purpose text not null check(purpose in ('enquiry_acknowledgement','callback_coordination','appointment_coordination','travel_coordination','partner_coordination')),
  content_sid text not null check(content_sid ~ '^HX[0-9a-f]{32}$'),
  template_revision integer not null check(template_revision>=0),
  outcome text not null default 'reserved' check(outcome in ('reserved','accepted','failed','uncertain')),
  provider_message_sid text unique check(provider_message_sid is null or provider_message_sid ~ '^(SM|MM)[0-9a-fA-F]{32}$'),
  provider_status text check(provider_status is null or provider_status in ('accepted','queued','sending','sent','delivered','read','failed','undelivered')),
  dispatch_day date not null default ((now() at time zone 'Asia/Kolkata')::date),
  created_by uuid not null references welmity_admin.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists whatsapp_live_dispatch_daily
  on welmity_admin.whatsapp_live_dispatch(dispatch_day,recipient_id);
create index if not exists whatsapp_live_dispatch_sid
  on welmity_admin.whatsapp_live_dispatch(provider_message_sid);

alter table welmity_admin.whatsapp_live_release_control enable row level security;
alter table welmity_admin.whatsapp_live_recipients enable row level security;
alter table welmity_admin.whatsapp_live_recipient_consent_events enable row level security;
alter table welmity_admin.whatsapp_live_dispatch enable row level security;

revoke all on welmity_admin.whatsapp_live_release_control,
  welmity_admin.whatsapp_live_recipients,
  welmity_admin.whatsapp_live_recipient_consent_events,
  welmity_admin.whatsapp_live_dispatch
from public,anon,authenticated,service_role,welmity_admin_runtime;

grant select on welmity_admin.whatsapp_live_release_control,
  welmity_admin.whatsapp_live_recipients,
  welmity_admin.whatsapp_live_recipient_consent_events,
  welmity_admin.whatsapp_live_dispatch
to welmity_admin_runtime;

grant insert(reference,category,phone_ciphertext,phone_digest,phone_suffix,key_fingerprint,created_by,updated_by)
on welmity_admin.whatsapp_live_recipients to welmity_admin_runtime;
grant update(consent_state,consent_source,archived,revision,updated_by,updated_at)
on welmity_admin.whatsapp_live_recipients to welmity_admin_runtime;
grant insert(recipient_id,previous_state,state,source,revision,recorded_by)
on welmity_admin.whatsapp_live_recipient_consent_events to welmity_admin_runtime;
grant insert(request_id,recipient_id,purpose,content_sid,template_revision,created_by)
on welmity_admin.whatsapp_live_dispatch to welmity_admin_runtime;
grant update(outcome,provider_message_sid,provider_status,updated_at)
on welmity_admin.whatsapp_live_dispatch to welmity_admin_runtime;

create or replace function welmity_admin.whatsapp_live_owner()
returns boolean
language sql
stable
security invoker
set search_path=''
as $fn$
  select exists(
    select 1
    from welmity_admin.users u
    join welmity_admin.roles r on r.id=u.role_id
    where u.id::text=current_setting('welmity.whatsapp_actor',true)
      and u.active
      and not u.must_change_password
      and r.is_owner
  )
$fn$;

revoke all on function welmity_admin.whatsapp_live_owner()
from public,anon,authenticated,service_role;
grant execute on function welmity_admin.whatsapp_live_owner()
to welmity_admin_runtime;

drop policy if exists whatsapp_live_control_read on welmity_admin.whatsapp_live_release_control;
create policy whatsapp_live_control_read
on welmity_admin.whatsapp_live_release_control
for select to welmity_admin_runtime
using (welmity_admin.whatsapp_live_owner());

drop policy if exists whatsapp_live_recipients_read on welmity_admin.whatsapp_live_recipients;
create policy whatsapp_live_recipients_read
on welmity_admin.whatsapp_live_recipients
for select to welmity_admin_runtime
using (welmity_admin.whatsapp_live_owner());

drop policy if exists whatsapp_live_recipients_insert on welmity_admin.whatsapp_live_recipients;
create policy whatsapp_live_recipients_insert
on welmity_admin.whatsapp_live_recipients
for insert to welmity_admin_runtime
with check (
  welmity_admin.whatsapp_live_owner()
  and created_by::text=current_setting('welmity.whatsapp_actor',true)
  and updated_by=created_by
  and revision=0
  and consent_state='not_recorded'
  and not archived
  and exists(
    select 1 from welmity_admin.whatsapp_live_release_control
    where singleton and real_contacts_enabled
  )
);

drop policy if exists whatsapp_live_recipients_update on welmity_admin.whatsapp_live_recipients;
create policy whatsapp_live_recipients_update
on welmity_admin.whatsapp_live_recipients
for update to welmity_admin_runtime
using (welmity_admin.whatsapp_live_owner())
with check (
  welmity_admin.whatsapp_live_owner()
  and updated_by::text=current_setting('welmity.whatsapp_actor',true)
);

drop policy if exists whatsapp_live_consent_read on welmity_admin.whatsapp_live_recipient_consent_events;
create policy whatsapp_live_consent_read
on welmity_admin.whatsapp_live_recipient_consent_events
for select to welmity_admin_runtime
using (welmity_admin.whatsapp_live_owner());

drop policy if exists whatsapp_live_consent_insert on welmity_admin.whatsapp_live_recipient_consent_events;
create policy whatsapp_live_consent_insert
on welmity_admin.whatsapp_live_recipient_consent_events
for insert to welmity_admin_runtime
with check (
  welmity_admin.whatsapp_live_owner()
  and recorded_by::text=current_setting('welmity.whatsapp_actor',true)
);

drop policy if exists whatsapp_live_dispatch_read on welmity_admin.whatsapp_live_dispatch;
create policy whatsapp_live_dispatch_read
on welmity_admin.whatsapp_live_dispatch
for select to welmity_admin_runtime
using (welmity_admin.whatsapp_live_owner());

drop policy if exists whatsapp_live_dispatch_insert on welmity_admin.whatsapp_live_dispatch;
create policy whatsapp_live_dispatch_insert
on welmity_admin.whatsapp_live_dispatch
for insert to welmity_admin_runtime
with check (
  welmity_admin.whatsapp_live_owner()
  and created_by::text=current_setting('welmity.whatsapp_actor',true)
  and exists(
    select 1 from welmity_admin.whatsapp_live_release_control
    where singleton and outbound_enabled
  )
  and exists(
    select 1 from welmity_admin.whatsapp_live_recipients r
    where r.id=recipient_id and not r.archived and r.consent_state='granted'
  )
);

drop policy if exists whatsapp_live_dispatch_update on welmity_admin.whatsapp_live_dispatch;
create policy whatsapp_live_dispatch_update
on welmity_admin.whatsapp_live_dispatch
for update to welmity_admin_runtime
using (welmity_admin.whatsapp_live_owner())
with check (welmity_admin.whatsapp_live_owner());

create or replace function welmity_admin.whatsapp_live_activate(
  p_actor uuid,
  p_daily integer default 25,
  p_recipient integer default 3
)
returns void
language plpgsql
security definer
set search_path=''
as $fn$
begin
  perform pg_advisory_xact_lock(28410,77);

  if p_actor::text is distinct from current_setting('welmity.whatsapp_actor',true) then
    raise exception 'Authenticated actor mismatch';
  end if;

  if p_daily<1 or p_daily>25 or p_recipient<1 or p_recipient>3 or p_recipient>p_daily then
    raise exception 'Invalid live limits';
  end if;

  if not exists(
    select 1
    from welmity_admin.users u
    join welmity_admin.roles r on r.id=u.role_id
    where u.id=p_actor and u.active and not u.must_change_password and r.is_owner
  ) then
    raise exception 'Owner required';
  end if;

  if (
    select count(*)
    from welmity_admin.whatsapp_operational_templates
    where content_sid is not null and provider_verified
  ) <> 5 then
    raise exception 'Five provider-verified templates required';
  end if;

  update welmity_admin.whatsapp_live_release_control
  set outbound_enabled=true,
      inbound_enabled=true,
      real_contacts_enabled=true,
      daily_limit=p_daily,
      recipient_daily_limit=p_recipient,
      revision=revision+1,
      activated_by=p_actor,
      activated_at=coalesce(activated_at,now()),
      updated_at=now()
  where singleton;

  update welmity_admin.whatsapp_live_callback_control
  set inbound_enabled=true,
      status_enabled=true,
      revision=revision+1,
      updated_at=now()
  where singleton;
end
$fn$;

create or replace function welmity_admin.whatsapp_live_deactivate(p_actor uuid)
returns void
language plpgsql
security definer
set search_path=''
as $fn$
begin
  perform pg_advisory_xact_lock(28410,77);

  if p_actor::text is distinct from current_setting('welmity.whatsapp_actor',true) then
    raise exception 'Authenticated actor mismatch';
  end if;

  if not exists(
    select 1
    from welmity_admin.users u
    join welmity_admin.roles r on r.id=u.role_id
    where u.id=p_actor and u.active and not u.must_change_password and r.is_owner
  ) then
    raise exception 'Owner required';
  end if;

  update welmity_admin.whatsapp_live_release_control
  set outbound_enabled=false,
      inbound_enabled=false,
      real_contacts_enabled=false,
      revision=revision+1,
      updated_at=now()
  where singleton;

  update welmity_admin.whatsapp_live_callback_control
  set inbound_enabled=false,
      status_enabled=false,
      revision=revision+1,
      updated_at=now()
  where singleton;
end
$fn$;

revoke all on function welmity_admin.whatsapp_live_activate(uuid,integer,integer),
  welmity_admin.whatsapp_live_deactivate(uuid)
from public,anon,authenticated,service_role;
grant execute on function welmity_admin.whatsapp_live_activate(uuid,integer,integer),
  welmity_admin.whatsapp_live_deactivate(uuid)
to welmity_admin_runtime;

create or replace function welmity_admin.whatsapp_live_status_apply(
  p_sid text,
  p_status text
)
returns boolean
language plpgsql
security definer
set search_path=''
as $fn$
declare
  affected integer := 0;
begin
  if p_sid !~ '^(SM|MM)[0-9a-fA-F]{32}$' then
    return false;
  end if;

  if p_status not in ('accepted','queued','sending','sent','delivered','read','failed','undelivered') then
    return false;
  end if;

  update welmity_admin.whatsapp_live_dispatch
  set provider_status=p_status,
      outcome=case when p_status in ('failed','undelivered') then 'failed' else outcome end,
      updated_at=now()
  where provider_message_sid=p_sid;

  get diagnostics affected = row_count;
  return affected > 0;
end
$fn$;

revoke all on function welmity_admin.whatsapp_live_status_apply(text,text)
from public,anon,authenticated,service_role;
grant execute on function welmity_admin.whatsapp_live_status_apply(text,text)
to welmity_admin_runtime;

do $finalcheck$
begin
  if not exists(
    select 1 from welmity_admin.whatsapp_live_release_control where singleton
  ) then
    raise exception 'Live release control missing';
  end if;

  if (
    select count(*)
    from welmity_admin.whatsapp_operational_templates
    where content_sid is not null and provider_verified
  ) <> 5 then
    raise exception 'Five provider-verified operational templates required';
  end if;

  if exists(
    select 1
    from welmity_admin.whatsapp_live_release_control
    where singleton and (outbound_enabled or inbound_enabled or real_contacts_enabled)
  ) then
    raise exception 'Live flags unexpectedly enabled during migration';
  end if;
end
$finalcheck$;
