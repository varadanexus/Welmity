\set ON_ERROR_STOP on
begin;
do $qa$
begin
 if current_database()<>'welmity_whatsapp_qa' then raise exception 'QA database only'; end if;
 if exists(select 1 from welmity_admin.whatsapp_live_release_control where outbound_enabled or inbound_enabled or real_contacts_enabled)
 or exists(select 1 from welmity_admin.whatsapp_live_inbox_control where enabled or freeform_enabled)
 or exists(select 1 from welmity_admin.whatsapp_live_recipients)
 or exists(select 1 from welmity_admin.whatsapp_live_messages)
 or exists(select 1 from welmity_admin.whatsapp_live_dispatch)
 or to_regclass('welmity_admin.whatsapp_live_retention_events') is not null
 then raise exception 'Clean QA database and OFF flags required'; end if;
end $qa$;
\ir ../supabase/migrations/20261219104314_welmity_whatsapp_retention_plan.sql
insert into welmity_admin.roles(id,name,permissions,is_owner)
values(gen_random_uuid(),'QA L8A Owner','{}',true) returning id as owner_role \gset
insert into welmity_admin.users(id,email,display_name,password_hash,role_id,active,must_change_password)
values(gen_random_uuid(),'qa-l8a@example.invalid','QA Owner','synthetic-disabled-password',:'owner_role',true,false) returning id as owner_id \gset
insert into welmity_admin.whatsapp_live_recipients(reference,category,phone_ciphertext,phone_digest,phone_suffix,key_fingerprint,created_by,updated_by)
values('WA-LIVE-AAAAAAAAAAAA','general','v2.'||repeat('a',24)||'.'||repeat('b',26)||'.'||repeat('c',32),repeat('1',64),'0000',repeat('b',64),:'owner_id',:'owner_id') returning id as rid \gset
insert into welmity_admin.whatsapp_live_conversations(recipient_id) values(:'rid') returning id as cid \gset
insert into welmity_admin.whatsapp_live_dispatch(request_id,recipient_id,purpose,content_sid,template_revision,outcome,provider_message_sid,provider_status,created_by)
values(gen_random_uuid(),:'rid','enquiry_acknowledgement','HX'||repeat('a',32),0,'accepted','SM'||repeat('a',32),'delivered',:'owner_id') returning request_id as accepted_id \gset
insert into welmity_admin.whatsapp_live_dispatch(request_id,recipient_id,purpose,content_sid,template_revision,outcome,created_by)
values(gen_random_uuid(),:'rid','enquiry_acknowledgement','HX'||repeat('a',32),0,'uncertain',:'owner_id') returning request_id as held_id \gset
-- Synthetic metadata-bound ciphertext placeholders. No real messages.
insert into welmity_admin.whatsapp_live_messages(conversation_id,provider_message_sid,dispatch_request_id,direction,body_ciphertext,key_fingerprint,occurred_at,created_at)
select :'cid'::uuid,v.sid,v.request_id,v.direction,'v1.'||repeat('a',24)||'.aa.'||repeat('c',32),repeat('b',64),now()-make_interval(days=>v.occurred_age),now()-make_interval(days=>v.storage_age)
from (values
 ('SM'||repeat('1',32),null::uuid,'inbound',0,40),
 ('SM'||repeat('2',32),null::uuid,'inbound',100,1),
 ('SM'||repeat('3',32),null::uuid,'inbound',10,10),
 ('SM'||repeat('a',32),:'accepted_id'::uuid,'outbound',40,40),
 (null,:'held_id'::uuid,'outbound',40,40)
) v(sid,request_id,direction,occurred_age,storage_age);
create function pg_temp.expect(p boolean,label text) returns void language plpgsql as $fn$
begin if p is distinct from true then raise exception 'FAIL: %',label; end if; raise notice 'PASS: %',label; end $fn$;
set local role welmity_admin_runtime;
select set_config('welmity.whatsapp_actor',:'owner_id',true);
with inv as (
with policy as (
 select retention_days as days,retention_revision as revision,
 statement_timestamp() as as_of,
 statement_timestamp()-make_interval(hours=>retention_days*24) as cutoff
 from welmity_admin.whatsapp_live_inbox_control where singleton
), inventory as (
 select count(*)::int as total,
 count(*) filter(where m.created_at<p.cutoff)::int as expired,
 count(*) filter(where m.created_at<p.cutoff and m.direction='inbound')::int as inbound_candidates,
 count(*) filter(where m.created_at<p.cutoff and m.direction='outbound'
  and (d.outcome='failed' or (d.outcome='accepted' and d.provider_status in ('delivered','read','failed','undelivered'))))::int as outbound_candidates
 from policy p cross join welmity_admin.whatsapp_live_messages m
 left join welmity_admin.whatsapp_live_dispatch d on d.request_id=m.dispatch_request_id
)
select p.days,p.revision,p.as_of,p.cutoff,i.total,i.expired,i.inbound_candidates,i.outbound_candidates,
 i.expired-i.inbound_candidates-i.outbound_candidates as held,
 (select max(recorded_at) from welmity_admin.whatsapp_live_retention_events) as last_changed
from policy p cross join inventory i
where welmity_admin.whatsapp_live_owner()
) select pg_temp.expect((select days=30 and revision=0 and total=5 and expired=3 and inbound_candidates=1 and outbound_candidates=1 and held=1 from inv),'default preview uses storage age and protects unresolved dispatch');
select pg_temp.expect(welmity_admin.whatsapp_live_plan_retention(5,0)=1,'save revision');
select pg_temp.expect(welmity_admin.whatsapp_live_plan_retention(5,1)=1,'idempotent save');
do $qa$
begin
 begin perform welmity_admin.whatsapp_live_plan_retention(1,0); raise exception 'Unexpected success'; exception when sqlstate 'PWR02' then raise notice 'PASS: stale revision denied'; end;
 begin perform welmity_admin.whatsapp_live_plan_retention(0,1); raise exception 'Unexpected success'; exception when sqlstate 'PWR01' then raise notice 'PASS: invalid days denied'; end;
end $qa$;
with inv as (
with policy as (
 select retention_days as days,retention_revision as revision,
 statement_timestamp() as as_of,
 statement_timestamp()-make_interval(hours=>retention_days*24) as cutoff
 from welmity_admin.whatsapp_live_inbox_control where singleton
), inventory as (
 select count(*)::int as total,
 count(*) filter(where m.created_at<p.cutoff)::int as expired,
 count(*) filter(where m.created_at<p.cutoff and m.direction='inbound')::int as inbound_candidates,
 count(*) filter(where m.created_at<p.cutoff and m.direction='outbound'
  and (d.outcome='failed' or (d.outcome='accepted' and d.provider_status in ('delivered','read','failed','undelivered'))))::int as outbound_candidates
 from policy p cross join welmity_admin.whatsapp_live_messages m
 left join welmity_admin.whatsapp_live_dispatch d on d.request_id=m.dispatch_request_id
)
select p.days,p.revision,p.as_of,p.cutoff,i.total,i.expired,i.inbound_candidates,i.outbound_candidates,
 i.expired-i.inbound_candidates-i.outbound_candidates as held,
 (select max(recorded_at) from welmity_admin.whatsapp_live_retention_events) as last_changed
from policy p cross join inventory i
where welmity_admin.whatsapp_live_owner()
) select pg_temp.expect((select days=5 and revision=1 and total=5 and expired=4 and inbound_candidates=2 and outbound_candidates=1 and held=1 and last_changed is not null from inv),'new plan updates counts without deleting data');
select pg_temp.expect((select count(*)=1 and min(previous_days)=30 and min(planned_days)=5 from welmity_admin.whatsapp_live_retention_events),'policy audit');
select pg_temp.expect(not has_table_privilege(current_user,'welmity_admin.whatsapp_live_retention_events','INSERT') and not has_column_privilege(current_user,'welmity_admin.whatsapp_live_inbox_control','retention_days','UPDATE'),'no direct writes');
select set_config('welmity.whatsapp_actor','',true);
select pg_temp.expect((select count(*)=0 from welmity_admin.whatsapp_live_retention_events),'nonowner audit hidden');
do $qa$
begin
 begin perform welmity_admin.whatsapp_live_plan_retention(1,1); raise exception 'Unexpected success'; exception when insufficient_privilege then raise notice 'PASS: nonowner mutation denied'; end;
end $qa$;
reset role;
select pg_temp.expect((select count(*)=5 from welmity_admin.whatsapp_live_messages),'all message rows retained');
select pg_temp.expect((select not enabled and not freeform_enabled from welmity_admin.whatsapp_live_inbox_control where singleton),'release flags unchanged');
rollback;
\echo PASS: QA schema, policy, audit and fixtures rolled back.
