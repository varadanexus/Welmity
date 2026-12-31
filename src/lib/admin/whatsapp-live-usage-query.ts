// Read-only, bounded to 31 IST reservation dates; no provider calls or synthetic tables.
export const liveUsageSql=`with bounds as (
 select (statement_timestamp() at time zone 'Asia/Kolkata')::date as today
), grouped as (
 select d.dispatch_day,
  count(*) filter(where d.auth)::int as otp,
  count(*)::int as total,
  count(*) filter(where d.message_type='template')::int as template,
  count(*) filter(where d.message_type='freeform')::int as freeform,
  count(*) filter(where d.outcome='reserved')::int as reserved,
  count(*) filter(where d.outcome='accepted')::int as accepted,
  count(*) filter(where d.outcome='failed')::int as failed,
  count(*) filter(where d.outcome='uncertain')::int as uncertain,
  count(*) filter(where d.provider_message_sid is not null)::int as provider_linked,
  count(*) filter(where d.provider_message_sid is not null and d.provider_status in ('delivered','read'))::int as delivered_read
 from (select dispatch_day,message_type,outcome,provider_message_sid,provider_status,false auth from welmity_admin.whatsapp_live_dispatch union all select o.*,true from welmity_admin.otp_usage() o) d cross join bounds b
 where d.dispatch_day between b.today-30 and b.today
 group by d.dispatch_day
)
select (b.today-n.day_offset)::text as date,b.today::text as today,
 coalesce(g.otp,0)::int as otp,
 statement_timestamp() as as_of, c.daily_limit,c.recipient_daily_limit,c.daily_limit_enabled,c.recipient_limit_enabled,
 (c.master_enabled and c.outbound_enabled) as outbound_enabled,c.real_contacts_enabled,
 coalesce(g.total,0)::int as total,coalesce(g.template,0)::int as template,coalesce(g.freeform,0)::int as freeform,
 coalesce(g.reserved,0)::int as reserved,coalesce(g.accepted,0)::int as accepted,coalesce(g.failed,0)::int as failed,
 coalesce(g.uncertain,0)::int as uncertain,coalesce(g.provider_linked,0)::int as provider_linked,coalesce(g.delivered_read,0)::int as delivered_read
from bounds b cross join generate_series(0,30) n(day_offset)
cross join welmity_admin.whatsapp_live_release_control c
left join grouped g on g.dispatch_day=b.today-n.day_offset
where c.singleton
order by b.today-n.day_offset`;
