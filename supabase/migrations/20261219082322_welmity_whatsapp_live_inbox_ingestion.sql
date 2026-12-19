-- Atomic metadata + encrypted text ingestion. No public or direct table writes.
create function welmity_admin.whatsapp_live_ingest_inbox(
 p_sid text,p_event text,p_sender text,p_suffix text,p_media integer,
 p_phone_digest text,p_recipient_key text,p_ciphertext text,p_message_key text
) returns text language plpgsql security definer set search_path='' as $fn$
declare result text; rid uuid; cid uuid; received timestamptz;
begin
 result := welmity_admin.whatsapp_live_ingest_inbound(p_sid,p_event,p_sender,p_suffix,p_media);
 if result <> 'created' then return result; end if;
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
revoke all on function welmity_admin.whatsapp_live_ingest_inbox(text,text,text,text,integer,text,text,text,text) from public,anon,authenticated,service_role;
grant execute on function welmity_admin.whatsapp_live_ingest_inbox(text,text,text,text,integer,text,text,text,text) to welmity_admin_runtime;
