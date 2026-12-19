\set ON_ERROR_STOP on
begin;
do $qa$
begin
 if current_database()<>'welmity_whatsapp_qa' then raise exception 'QA database only'; end if;
 if exists(select 1 from welmity_admin.whatsapp_live_release_control where outbound_enabled or inbound_enabled or real_contacts_enabled)
 or exists(select 1 from welmity_admin.whatsapp_live_inbox_control where enabled or freeform_enabled)
 or exists(select 1 from welmity_admin.whatsapp_live_dispatch)
 or exists(select 1 from welmity_admin.whatsapp_live_recipients) then
  raise exception 'QA database must be clean and all live flags OFF';
 end if;
end $qa$;
insert into welmity_admin.roles(id,name,permissions,is_owner)
values(gen_random_uuid(),'QA L7A Owner','{}',true) returning id as owner_role \gset
insert into welmity_admin.users(id,email,display_name,password_hash,role_id,active,must_change_password)
values(gen_random_uuid(),'qa-l7a@example.invalid','QA Owner','synthetic-disabled-password',:'owner_role',true,false)
returning id as owner_id \gset
set local role welmity_admin_runtime;
select set_config('welmity.whatsapp_actor',:'owner_id',true);
with usage as (
with bounds as (
 select (statement_timestamp() at time zone 'Asia/Kolkata')::date as today
), grouped as (
 select d.dispatch_day,
  count(*)::int as total,
  count(*) filter(where d.message_type='template')::int as template,
  count(*) filter(where d.message_type='freeform')::int as freeform,
  count(*) filter(where d.outcome='reserved')::int as reserved,
  count(*) filter(where d.outcome='accepted')::int as accepted,
  count(*) filter(where d.outcome='failed')::int as failed,
  count(*) filter(where d.outcome='uncertain')::int as uncertain,
  count(*) filter(where d.provider_message_sid is not null)::int as provider_linked,
  count(*) filter(where d.provider_message_sid is not null and d.provider_status in ('delivered','read'))::int as delivered_read
 from welmity_admin.whatsapp_live_dispatch d cross join bounds b
 where d.dispatch_day between b.today-30 and b.today
 group by d.dispatch_day
)
select (b.today-n.day_offset)::text as date,b.today::text as today,
 statement_timestamp() as as_of, c.daily_limit,c.recipient_daily_limit,c.outbound_enabled,c.real_contacts_enabled,
 coalesce(g.total,0)::int as total,coalesce(g.template,0)::int as template,coalesce(g.freeform,0)::int as freeform,
 coalesce(g.reserved,0)::int as reserved,coalesce(g.accepted,0)::int as accepted,coalesce(g.failed,0)::int as failed,
 coalesce(g.uncertain,0)::int as uncertain,coalesce(g.provider_linked,0)::int as provider_linked,coalesce(g.delivered_read,0)::int as delivered_read
from bounds b cross join generate_series(0,30) n(day_offset)
cross join welmity_admin.whatsapp_live_release_control c
left join grouped g on g.dispatch_day=b.today-n.day_offset
where c.singleton
order by b.today-n.day_offset
) select (count(*)=31 and min(total)=0 and max(total)=0 and bool_and(not outbound_enabled and not real_contacts_enabled)) as passed from usage \gset
\if :passed
\echo PASS: owner zero ledger and OFF flags
\else
\echo FAIL: owner zero ledger and OFF flags
select 1/0;
\endif
reset role;
insert into welmity_admin.whatsapp_live_recipients(reference,category,phone_ciphertext,phone_digest,phone_suffix,key_fingerprint,created_by,updated_by)
values('WA-LIVE-AAAAAAAAAAAA','general','v2.'||repeat('a',24)||'.'||repeat('b',26)||'.'||repeat('c',32),repeat('1',64),'0000',repeat('b',64),:'owner_id',:'owner_id') returning id as rid \gset
insert into welmity_admin.whatsapp_live_dispatch(request_id,recipient_id,purpose,content_sid,template_revision,outcome,provider_message_sid,provider_status,dispatch_day,created_by)
select gen_random_uuid(),:'rid'::uuid,'enquiry_acknowledgement','HX'||repeat('a',32),0,v.outcome,v.sid,v.status,(statement_timestamp() at time zone 'Asia/Kolkata')::date-v.ago,:'owner_id'::uuid
from (values ('accepted','SM'||repeat('a',32),'delivered',0),('failed',null,null,0),('uncertain',null,null,1),('reserved',null,null,30),('reserved',null,null,31)) v(outcome,sid,status,ago);
set local role welmity_admin_runtime;
select set_config('welmity.whatsapp_actor',:'owner_id',true);
with usage as (
with bounds as (
 select (statement_timestamp() at time zone 'Asia/Kolkata')::date as today
), grouped as (
 select d.dispatch_day,
  count(*)::int as total,
  count(*) filter(where d.message_type='template')::int as template,
  count(*) filter(where d.message_type='freeform')::int as freeform,
  count(*) filter(where d.outcome='reserved')::int as reserved,
  count(*) filter(where d.outcome='accepted')::int as accepted,
  count(*) filter(where d.outcome='failed')::int as failed,
  count(*) filter(where d.outcome='uncertain')::int as uncertain,
  count(*) filter(where d.provider_message_sid is not null)::int as provider_linked,
  count(*) filter(where d.provider_message_sid is not null and d.provider_status in ('delivered','read'))::int as delivered_read
 from welmity_admin.whatsapp_live_dispatch d cross join bounds b
 where d.dispatch_day between b.today-30 and b.today
 group by d.dispatch_day
)
select (b.today-n.day_offset)::text as date,b.today::text as today,
 statement_timestamp() as as_of, c.daily_limit,c.recipient_daily_limit,c.outbound_enabled,c.real_contacts_enabled,
 coalesce(g.total,0)::int as total,coalesce(g.template,0)::int as template,coalesce(g.freeform,0)::int as freeform,
 coalesce(g.reserved,0)::int as reserved,coalesce(g.accepted,0)::int as accepted,coalesce(g.failed,0)::int as failed,
 coalesce(g.uncertain,0)::int as uncertain,coalesce(g.provider_linked,0)::int as provider_linked,coalesce(g.delivered_read,0)::int as delivered_read
from bounds b cross join generate_series(0,30) n(day_offset)
cross join welmity_admin.whatsapp_live_release_control c
left join grouped g on g.dispatch_day=b.today-n.day_offset
where c.singleton
order by b.today-n.day_offset
) select (count(*)=31 and sum(total)=4 and sum(template)=4 and sum(freeform)=0 and sum(accepted)=1 and sum(failed)=1 and sum(uncertain)=1 and sum(reserved)=1 and sum(provider_linked)=1 and sum(delivered_read)=1 and max(total) filter(where date=today)=2) as passed from usage \gset
\if :passed
\echo PASS: bounded aggregates across dates and outcomes
\else
\echo FAIL: bounded aggregates across dates and outcomes
select 1/0;
\endif
select set_config('welmity.whatsapp_actor','',true);
with usage as (
with bounds as (
 select (statement_timestamp() at time zone 'Asia/Kolkata')::date as today
), grouped as (
 select d.dispatch_day,
  count(*)::int as total,
  count(*) filter(where d.message_type='template')::int as template,
  count(*) filter(where d.message_type='freeform')::int as freeform,
  count(*) filter(where d.outcome='reserved')::int as reserved,
  count(*) filter(where d.outcome='accepted')::int as accepted,
  count(*) filter(where d.outcome='failed')::int as failed,
  count(*) filter(where d.outcome='uncertain')::int as uncertain,
  count(*) filter(where d.provider_message_sid is not null)::int as provider_linked,
  count(*) filter(where d.provider_message_sid is not null and d.provider_status in ('delivered','read'))::int as delivered_read
 from welmity_admin.whatsapp_live_dispatch d cross join bounds b
 where d.dispatch_day between b.today-30 and b.today
 group by d.dispatch_day
)
select (b.today-n.day_offset)::text as date,b.today::text as today,
 statement_timestamp() as as_of, c.daily_limit,c.recipient_daily_limit,c.outbound_enabled,c.real_contacts_enabled,
 coalesce(g.total,0)::int as total,coalesce(g.template,0)::int as template,coalesce(g.freeform,0)::int as freeform,
 coalesce(g.reserved,0)::int as reserved,coalesce(g.accepted,0)::int as accepted,coalesce(g.failed,0)::int as failed,
 coalesce(g.uncertain,0)::int as uncertain,coalesce(g.provider_linked,0)::int as provider_linked,coalesce(g.delivered_read,0)::int as delivered_read
from bounds b cross join generate_series(0,30) n(day_offset)
cross join welmity_admin.whatsapp_live_release_control c
left join grouped g on g.dispatch_day=b.today-n.day_offset
where c.singleton
order by b.today-n.day_offset
) select (count(*)=0) as passed from usage \gset
\if :passed
\echo PASS: anonymous runtime sees no usage snapshot
\else
\echo FAIL: anonymous runtime sees no usage snapshot
select 1/0;
\endif
reset role;
rollback;
\echo PASS: QA transaction rolled back; no flags or fixture records persisted.
