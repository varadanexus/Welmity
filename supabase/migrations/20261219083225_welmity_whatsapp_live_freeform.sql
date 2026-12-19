alter table welmity_admin.whatsapp_live_dispatch
add column message_type text not null default 'template',
add column service_window_verified_at timestamptz;

alter table welmity_admin.whatsapp_live_dispatch
alter column content_sid drop not null,
alter column template_revision drop not null;

alter table welmity_admin.whatsapp_live_dispatch
drop constraint whatsapp_live_dispatch_purpose_check;

alter table welmity_admin.whatsapp_live_dispatch
add constraint whatsapp_live_dispatch_purpose_check
check (
 purpose in (
  'enquiry_acknowledgement',
  'callback_coordination',
  'appointment_coordination',
  'travel_coordination',
  'partner_coordination',
  'customer_service'
 )
);

alter table welmity_admin.whatsapp_live_dispatch
add constraint whatsapp_live_dispatch_message_type_check
check (
 (
  message_type='template'
  and purpose<>'customer_service'
  and content_sid is not null
  and template_revision is not null
  and service_window_verified_at is null
 )
 or
 (
  message_type='freeform'
  and purpose='customer_service'
  and content_sid is null
  and template_revision is null
  and service_window_verified_at is not null
 )
);

alter table welmity_admin.whatsapp_live_inbox_control
add column freeform_enabled boolean not null default false;

grant insert (message_type,service_window_verified_at)
on welmity_admin.whatsapp_live_dispatch
to welmity_admin_runtime;

create function welmity_admin.whatsapp_live_freeform_guard()
returns trigger
language plpgsql
security definer
set search_path=''
as $fn$
begin
 if new.message_type<>'freeform' then
  return new;
 end if;

 if not exists (
  select 1
  from welmity_admin.whatsapp_live_inbox_control
  where singleton and enabled and freeform_enabled
 ) then
  raise exception 'Free-form messaging disabled'
   using errcode='42501';
 end if;

 if not exists (
  select 1
  from welmity_admin.whatsapp_live_release_control
  where singleton and outbound_enabled
 ) then
  raise exception 'Live outbound disabled'
   using errcode='42501';
 end if;

 if not exists (
  select 1
  from welmity_admin.whatsapp_live_conversations c
  join welmity_admin.whatsapp_live_recipients r
   on r.id=c.recipient_id
  where r.id=new.recipient_id
   and not r.archived
   and r.consent_state='granted'
   and c.last_verified_inbound_at=new.service_window_verified_at
   and welmity_admin.whatsapp_service_window_open(
    c.last_verified_inbound_at
   )
 ) then
  raise exception 'Verified service window required'
   using errcode='42501';
 end if;

 return new;
end;
$fn$;

revoke all on function
welmity_admin.whatsapp_live_freeform_guard()
from public,anon,authenticated,service_role,welmity_admin_runtime;

create trigger whatsapp_live_freeform_guard
before insert on welmity_admin.whatsapp_live_dispatch
for each row
execute function welmity_admin.whatsapp_live_freeform_guard();
