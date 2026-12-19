-- WELMITY WhatsApp callback hardening

create unique index if not exists
whatsapp_live_inbound_sid_unique
on welmity_admin.whatsapp_live_callback_receipts
(provider_message_sid)
where kind = 'inbound';

create or replace function
welmity_admin.whatsapp_live_status_apply(
  p_sid text,
  p_status text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  affected integer := 0;
  states text[] := array[
    'accepted','queued','sending','sent',
    'delivered','read'
  ];
begin
  if p_sid is null
     or p_sid !~ '^(SM|MM)[0-9a-fA-F]{32}$'
     or p_status is null
     or p_status not in (
       'accepted','queued','sending','sent',
       'delivered','read','failed','undelivered'
     )
  then
    return false;
  end if;

  if not exists (
    select 1
    from welmity_admin.whatsapp_live_callback_control
    where singleton and status_enabled
  ) then
    return false;
  end if;

  update welmity_admin.whatsapp_live_dispatch
  set provider_status = p_status,
      outcome = case
        when p_status in ('failed','undelivered')
          then 'failed'
        when p_status in ('delivered','read')
          then 'accepted'
        else outcome
      end,
      updated_at = now()
  where provider_message_sid = p_sid
    and provider_status is distinct from p_status
    and (
      provider_status is null
      or (
        p_status in ('failed','undelivered')
        and provider_status in (
          'accepted','queued','sending','sent'
        )
      )
      or (
        provider_status in ('failed','undelivered')
        and p_status in ('delivered','read')
      )
      or (
        array_position(states,p_status)
        > array_position(states,provider_status)
      )
    );

  get diagnostics affected = row_count;
  return affected > 0;
end;
$fn$;

revoke all on function
welmity_admin.whatsapp_live_status_apply(text,text)
from public,anon,authenticated,service_role;

grant execute on function
welmity_admin.whatsapp_live_status_apply(text,text)
to welmity_admin_runtime;

-- Reconcile callbacks received before dispatch finalization.

create or replace function
welmity_admin.whatsapp_live_reconcile_early_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  receipt record;
begin
  if new.provider_message_sid is null then
    return new;
  end if;

  if old.provider_message_sid is not distinct from
     new.provider_message_sid then
    return new;
  end if;

  for receipt in
    select message_status
    from welmity_admin.whatsapp_live_callback_receipts
    where kind = 'status'
      and provider_message_sid = new.provider_message_sid
      and message_status is not null
    order by created_at, id
  loop
    perform welmity_admin.whatsapp_live_status_apply(
      new.provider_message_sid,
      receipt.message_status
    );
  end loop;

  return new;
end;
$fn$;

revoke all on function
welmity_admin.whatsapp_live_reconcile_early_status()
from public,anon,authenticated,service_role;

drop trigger if exists whatsapp_live_reconcile_early_status
on welmity_admin.whatsapp_live_dispatch;

create trigger whatsapp_live_reconcile_early_status
after update of provider_message_sid
on welmity_admin.whatsapp_live_dispatch
for each row
execute function
welmity_admin.whatsapp_live_reconcile_early_status();


-- Serialize concurrent status callbacks and dispatch finalization.

create or replace function
welmity_admin.whatsapp_live_lock_provider_sid()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $fn$
begin
  if new.provider_message_sid is not null then
    perform pg_catalog.pg_advisory_xact_lock(
      28411,
      pg_catalog.hashtext(new.provider_message_sid)
    );
  end if;

  return new;
end;
$fn$;

revoke all on function
welmity_admin.whatsapp_live_lock_provider_sid()
from public,anon,authenticated,service_role;

grant execute on function
welmity_admin.whatsapp_live_lock_provider_sid()
to welmity_admin_runtime;

create trigger whatsapp_live_dispatch_sid_lock
before update of provider_message_sid
on welmity_admin.whatsapp_live_dispatch
for each row
when (
  old.provider_message_sid is distinct from
  new.provider_message_sid
)
execute function
welmity_admin.whatsapp_live_lock_provider_sid();

create trigger whatsapp_live_callback_sid_lock
before insert
on welmity_admin.whatsapp_live_callback_receipts
for each row
when (new.kind = 'status')
execute function
welmity_admin.whatsapp_live_lock_provider_sid();

