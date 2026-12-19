create function welmity_admin.whatsapp_live_verify_inbound(
    p_sid text,
    p_phone_digest text,
    p_recipient_key text,
    p_verified_at timestamptz
)
returns text
language plpgsql
security definer
set search_path=''
as $fn$
declare
    cid uuid;
    received timestamptz;
begin
    if p_verified_at is null
       or not pg_catalog.isfinite(p_verified_at)
       or p_verified_at > clock_timestamp()
       or p_sid is null
       or p_sid !~ '^(SM|MM)[0-9a-fA-F]{32}$'
    then
        return 'invalid_timestamp_or_sid';
    end if;

    if not exists (
        select 1
        from welmity_admin.whatsapp_live_inbox_control
        where singleton and enabled
    ) then
        return 'disabled';
    end if;

    select c.id,m.occurred_at into cid,received
    from welmity_admin.whatsapp_live_messages m
    join welmity_admin.whatsapp_live_conversations c
        on c.id=m.conversation_id
    join welmity_admin.whatsapp_live_recipients r
        on r.id=c.recipient_id
    where m.provider_message_sid=p_sid
      and m.direction='inbound'
      and r.phone_digest=p_phone_digest
      and r.key_fingerprint=p_recipient_key
      and not r.archived
      and r.consent_state='granted';

    if cid is null then
        return 'not_eligible';
    end if;

    if p_verified_at > received then
        return 'timestamp_after_receipt';
    end if;

    update welmity_admin.whatsapp_live_conversations
    set last_verified_inbound_at=p_verified_at,
        last_verified_inbound_sid=p_sid
    where id=cid
      and (
          last_verified_inbound_at is null
          or last_verified_inbound_at < p_verified_at
      );

    return case when found then 'verified'
                else 'unchanged' end;
end;
$fn$;

revoke all on function
welmity_admin.whatsapp_live_verify_inbound(text,text,text,timestamptz)
from public,anon,authenticated,service_role;

grant execute on function
welmity_admin.whatsapp_live_verify_inbound(text,text,text,timestamptz)
to welmity_admin_runtime;
