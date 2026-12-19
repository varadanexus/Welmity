alter table welmity_admin.whatsapp_live_messages
add column dispatch_request_id uuid
references welmity_admin.whatsapp_live_dispatch(request_id);

alter table welmity_admin.whatsapp_live_messages
add constraint whatsapp_live_messages_dispatch_unique
unique(dispatch_request_id);

alter table welmity_admin.whatsapp_live_messages
add constraint whatsapp_live_messages_direction_binding
check (
 (
  direction='inbound'
  and provider_message_sid is not null
  and dispatch_request_id is null
 )
 or
 (
  direction='outbound'
  and dispatch_request_id is not null
 )
);

create function welmity_admin.whatsapp_live_store_outbound(
 p_request_id uuid,
 p_ciphertext text,
 p_key_fingerprint text
)
returns uuid
language plpgsql
security definer
set search_path=''
as $fn$
declare
 rid uuid;
 cid uuid;
 mid uuid;
begin
 if not welmity_admin.whatsapp_live_owner() then
  raise exception 'Owner access required'
   using errcode='42501';
 end if;

 select d.recipient_id into rid
 from welmity_admin.whatsapp_live_dispatch d
 join welmity_admin.whatsapp_live_recipients r
  on r.id=d.recipient_id
 where d.request_id=p_request_id
  and d.outcome='reserved'
  and d.message_type='freeform'
  and d.created_by::text=current_setting('welmity.whatsapp_actor',true)
  and not r.archived
  and r.consent_state='granted';

 if rid is null then
  raise exception 'Eligible outbound reservation required'
   using errcode='42501';
 end if;

 select id into cid
 from welmity_admin.whatsapp_live_conversations
 where recipient_id=rid;

 if cid is null then
  raise exception 'Conversation required';
 end if;

 insert into welmity_admin.whatsapp_live_messages(
  conversation_id,
  dispatch_request_id,
  direction,
  body_ciphertext,
  key_fingerprint,
  occurred_at
 )
 values(
  cid,
  p_request_id,
  'outbound',
  p_ciphertext,
  p_key_fingerprint,
  clock_timestamp()
 )
 returning id into mid;

 return mid;
end;
$fn$;

revoke all on function
welmity_admin.whatsapp_live_store_outbound(uuid,text,text)
from public,anon,authenticated,service_role;

grant execute on function
welmity_admin.whatsapp_live_store_outbound(uuid,text,text)
to welmity_admin_runtime;

create function welmity_admin.whatsapp_live_link_outbound_sid()
returns trigger
language plpgsql
security definer
set search_path=''
as $fn$
begin
 if new.provider_message_sid is not null
 and old.provider_message_sid is distinct from new.provider_message_sid
 then
  update welmity_admin.whatsapp_live_messages
  set provider_message_sid=new.provider_message_sid
  where dispatch_request_id=new.request_id
   and direction='outbound'
   and provider_message_sid is null;
 end if;

 return new;
end;
$fn$;

revoke all on function
welmity_admin.whatsapp_live_link_outbound_sid()
from public,anon,authenticated,service_role,welmity_admin_runtime;

create trigger whatsapp_live_link_outbound_sid
after update of provider_message_sid
on welmity_admin.whatsapp_live_dispatch
for each row
execute function welmity_admin.whatsapp_live_link_outbound_sid();
