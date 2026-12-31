export const budgetSql=`with m as (
 select date_trunc('month',statement_timestamp() at time zone 'Asia/Kolkata')::date as month
), counts as (
 select count(*) filter(where message_type='template')::int as templates,
 count(*) filter(where message_type='freeform')::int as freeforms
 ,count(*) filter(where auth)::int as otp
 from (select dispatch_day,message_type,false auth from welmity_admin.whatsapp_live_dispatch union all select dispatch_day,message_type,true from welmity_admin.otp_usage()) dispatch cross join m
 where dispatch_day>=m.month and dispatch_day<(m.month+interval '1 month')::date
)
select m.month::text as month,coalesce(b.revision,0) as revision,
 b.cap_units as cap,b.template_units as template,b.freeform_units as freeform,
 counts.templates,counts.freeforms,counts.otp,
 (b.template_units::bigint*counts.templates+b.freeform_units::bigint*counts.freeforms)::text as used
from m cross join counts left join welmity_admin.whatsapp_live_monthly_budgets b on b.month_start=m.month
where welmity_admin.whatsapp_live_owner()`;
