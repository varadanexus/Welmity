
alter table welmity_admin.whatsapp_live_callback_receipts
drop constraint whatsapp_live_callback_receipts_provider_message_sid_check;

alter table welmity_admin.whatsapp_live_callback_receipts
add constraint whatsapp_live_callback_receipts_provider_message_sid_check
check(provider_message_sid ~ '^(SM|MM)[0-9A-Fa-f]{32}$');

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
  if p_message_sid !~ '^(SM|MM)[0-9A-Fa-f]{32}$'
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
  on conflict do nothing;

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
  if p_message_sid !~ '^(SM|MM)[0-9A-Fa-f]{32}$'
     or p_event_digest !~ '^[0-9a-f]{64}$'
     or p_message_status not in ('accepted','queued','sending','sent','delivered','read','failed','undelivered') then
    raise exception 'invalid status metadata';
  end if;

  insert into welmity_admin.whatsapp_live_callback_receipts
    (kind,provider_message_sid,event_digest,message_status)
  values
    ('status',p_message_sid,p_event_digest,p_message_status)
  on conflict do nothing;

  return case when found then 'created' else 'duplicate' end;
end;
$$;


