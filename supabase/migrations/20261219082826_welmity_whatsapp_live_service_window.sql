alter table welmity_admin.whatsapp_live_conversations
add column last_verified_inbound_at timestamptz,
add column last_verified_inbound_sid text,
add constraint whatsapp_inbox_verified_inbound_pair
check (
    (last_verified_inbound_at is null and last_verified_inbound_sid is null)
    or
    (last_verified_inbound_at is not null
     and last_verified_inbound_sid is not null
     and last_verified_inbound_sid ~ '^(SM|MM)[0-9a-fA-F]{32}$')
);

create function welmity_admin.whatsapp_service_window_open(
    p_verified_inbound_at timestamptz
)
returns boolean
language sql
stable
security invoker
set search_path=''
as $fn$
    select coalesce(
        p_verified_inbound_at <= statement_timestamp()
        and statement_timestamp() <
            p_verified_inbound_at + interval '24 hours' - interval '2 minutes',
        false
    );
$fn$;

revoke all on function
welmity_admin.whatsapp_service_window_open(timestamptz)
from public,anon,authenticated,service_role;

grant execute on function
welmity_admin.whatsapp_service_window_open(timestamptz)
to welmity_admin_runtime;
