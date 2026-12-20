-- L10C.5D1: permit only an exact, eligible known-recipient replay to retry
-- bounded provider timestamp verification. No callback, inbox or release flag changes.
alter table welmity_admin.whatsapp_live_messages
 add column inbound_retry_count smallint not null default 0 check (inbound_retry_count between 0 and 2);
create or replace function welmity_admin.whatsapp_live_ingest_inbox(
 p_sid text,p_event text,p_sender text,p_suffix text,p_media integer,
 p_phone_digest text,p_recipient_key text,p_ciphertext text,p_message_key text
) returns text language plpgsql security definer set search_path='' as $fn$
declare result text; rid uuid; cid uuid; received timestamptz; retry_mid uuid;
begin
 result := welmity_admin.whatsapp_live_ingest_inbound(p_sid,p_event,p_sender,p_suffix,p_media);
 if result <> 'created' then
  if result='duplicate'
   and exists(select 1 from welmity_admin.whatsapp_live_inbox_control where singleton and enabled)
  then
   select m.id into retry_mid
   from welmity_admin.whatsapp_live_callback_receipts receipt
   join welmity_admin.whatsapp_live_messages m
    on m.provider_message_sid=receipt.provider_message_sid and m.direction='inbound'
   join welmity_admin.whatsapp_live_conversations conversation
    on conversation.id=m.conversation_id
   join welmity_admin.whatsapp_live_recipients recipient
    on recipient.id=conversation.recipient_id
   where receipt.kind='inbound'
    and receipt.provider_message_sid=p_sid
    and receipt.event_digest=p_event
    and receipt.sender_digest=p_sender
    and receipt.sender_suffix=p_suffix
    and receipt.num_media=p_media
    and m.verified_inbound_at is null and m.inbound_retry_count<2
    and m.occurred_at=receipt.created_at
    and receipt.created_at>clock_timestamp()-interval '23 hours 58 minutes'
    and m.body_ciphertext is not null and m.key_fingerprint=p_message_key
    and p_media=0 and p_ciphertext is not null
    and not exists(select 1 from welmity_admin.whatsapp_live_unknown_contact_events e where e.receipt_id=receipt.id)
    and exists(select 1 from welmity_admin.whatsapp_live_release_control where singleton and inbound_enabled and real_contacts_enabled)
    and recipient.phone_digest=p_phone_digest
    and recipient.key_fingerprint=p_recipient_key
    and not recipient.archived
    and recipient.consent_state='granted'
   for update of m;
   if retry_mid is not null then
    update welmity_admin.whatsapp_live_messages set inbound_retry_count=inbound_retry_count+1
     where id=retry_mid and inbound_retry_count<2 and verified_inbound_at is null;
    if found then return 'verification_retry'; end if;
   end if;
  end if;
  return result;
 end if;
 if not exists(select 1 from welmity_admin.whatsapp_live_inbox_control where singleton and enabled) then return 'disabled'; end if;
 select id into rid from welmity_admin.whatsapp_live_recipients
 where phone_digest=p_phone_digest and key_fingerprint=p_recipient_key and not archived and consent_state='granted';
 if rid is null then return 'unregistered_or_no_consent'; end if;
 if p_ciphertext is null then return 'metadata_only'; end if;
 select created_at into strict received from welmity_admin.whatsapp_live_callback_receipts where kind='inbound' and provider_message_sid=p_sid;
 insert into welmity_admin.whatsapp_live_conversations(recipient_id,last_inbound_at) values(rid,received)
 on conflict(recipient_id) do update set last_inbound_at=greatest(whatsapp_live_conversations.last_inbound_at,excluded.last_inbound_at)
 returning id into cid;
 insert into welmity_admin.whatsapp_live_messages(conversation_id,provider_message_sid,direction,body_ciphertext,key_fingerprint,occurred_at)
 values(cid,p_sid,'inbound',p_ciphertext,p_message_key,received);
 return 'stored';
end;$fn$;
revoke all on function welmity_admin.whatsapp_live_ingest_inbox(text,text,text,text,integer,text,text,text,text)
 from public,anon,authenticated,service_role;
grant execute on function welmity_admin.whatsapp_live_ingest_inbox(text,text,text,text,integer,text,text,text,text)
 to welmity_admin_runtime;
