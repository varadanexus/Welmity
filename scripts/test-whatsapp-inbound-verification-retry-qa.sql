\set ON_ERROR_STOP on
begin;
do $qa$
begin
 if current_database()<>'welmity_whatsapp_qa'
 or (inet_server_addr() is not null and inet_server_addr() not in ('127.0.0.1'::inet,'::1'::inet)) then
  raise exception 'LOCAL QA DATABASE ONLY';
 end if;
 if not exists(select 1 from welmity_admin.whatsapp_live_release_control where singleton and not outbound_enabled and not inbound_enabled and not real_contacts_enabled)
 or not exists(select 1 from welmity_admin.whatsapp_live_callback_control where singleton and not inbound_enabled and not status_enabled)
 or not exists(select 1 from welmity_admin.whatsapp_live_inbox_control where singleton and not enabled and not freeform_enabled)
 or exists(select 1 from welmity_admin.whatsapp_live_recipients)
 or exists(select 1 from welmity_admin.whatsapp_live_conversations)
 or exists(select 1 from welmity_admin.whatsapp_live_messages)
 or exists(select 1 from welmity_admin.whatsapp_live_callback_receipts) then
  raise exception 'Empty QA fixtures required';
 end if;
end;
$qa$;
\ir ../supabase/migrations/20261219095946_welmity_whatsapp_unknown_contacts.sql
\ir ../supabase/migrations/20261219101108_welmity_whatsapp_unknown_capture.sql
\ir ../supabase/migrations/20261220011500_welmity_whatsapp_inbound_verification_retry.sql

create function pg_temp.expect(ok boolean,label text) returns void language plpgsql as $fn$
begin if ok is distinct from true then raise exception 'FAIL: %',label;end if;raise notice 'PASS: %',label;end $fn$;
insert into welmity_admin.roles(id,name,permissions,is_owner)
 values(gen_random_uuid(),'QA L10C5D1 Owner','{}',true) returning id as owner_role \gset
insert into welmity_admin.users(id,email,display_name,password_hash,role_id,active,must_change_password)
 values(gen_random_uuid(),'qa-l10c5d1@example.invalid','QA Owner','synthetic-disabled-password',:'owner_role',true,false)
 returning id as owner_id \gset
update welmity_admin.whatsapp_live_callback_control set inbound_enabled=true where singleton;
update welmity_admin.whatsapp_live_release_control set inbound_enabled=true,real_contacts_enabled=true where singleton;
update welmity_admin.whatsapp_live_inbox_control set enabled=true,unknown_capture_enabled=true where singleton;
insert into welmity_admin.whatsapp_live_recipients
 (reference,category,phone_ciphertext,phone_digest,phone_suffix,key_fingerprint,created_by,updated_by,consent_state,consent_source)
 values('WA-LIVE-D1AAAAAAAAAA','general','v2.'||repeat('a',24)||'.'||repeat('b',26)||'.'||repeat('c',32),
 repeat('1',64),'0001',repeat('b',64),:'owner_id',:'owner_id','granted','written_consent');
create function pg_temp.capture(n integer,event text default null,phone text default repeat('1',64))
 returns text language sql as $fn$
 select welmity_admin.whatsapp_live_ingest_unknown(
  'SM'||lpad(n::text,32,'0'),coalesce(event,lpad(n::text,64,'0')),repeat('a',64),'0001',0,
  phone,repeat('b',64),'v2.'||repeat('a',24)||'.'||repeat('b',26)||'.'||repeat('c',32),
  'v1.'||repeat('a',24)||'.aa.'||repeat('c',32),repeat('c',64));
 $fn$;

select pg_temp.expect(pg_temp.capture(1)='stored','known consented message stored');
select pg_temp.expect(pg_temp.capture(1)='verification_retry','exact unverified replay eligible');
select pg_temp.expect((select count(*)=1 from welmity_admin.whatsapp_live_callback_receipts)
 and (select count(*)=1 from welmity_admin.whatsapp_live_messages),'retry creates no duplicate rows');
select pg_temp.expect(pg_temp.capture(1,repeat('f',64))='duplicate','same SID conflicting digest denied');
select pg_temp.expect(pg_temp.capture(2,lpad('1',64,'0'))='duplicate','same digest conflicting SID denied');
select pg_temp.expect(welmity_admin.whatsapp_live_verify_inbound(
 'SM'||lpad('1',32,'0'),repeat('1',64),repeat('b',64),now()-interval '1 second')='verified',
 'initial verification succeeds');
select pg_temp.expect(pg_temp.capture(1)='duplicate','verified replay does not reverify');

select pg_temp.expect(pg_temp.capture(3)='stored','second known message stored');
update welmity_admin.whatsapp_live_recipients set consent_state='withdrawn';
select pg_temp.expect(pg_temp.capture(3)='duplicate','withdrawn consent denies retry');
update welmity_admin.whatsapp_live_recipients set archived=true;
select pg_temp.expect(pg_temp.capture(3)='duplicate','archived recipient denies retry');
update welmity_admin.whatsapp_live_recipients set archived=false,consent_state='granted';
set local role welmity_admin_runtime;
select pg_temp.expect(pg_temp.capture(3)='verification_retry','runtime retry one');
select pg_temp.expect(pg_temp.capture(3)='verification_retry','runtime retry two');
select pg_temp.expect(pg_temp.capture(3)='duplicate','retry limit enforced');
select pg_temp.expect(welmity_admin.whatsapp_live_verify_inbound('SM'||lpad('1',32,'0'),repeat('1',64),repeat('b',64),now()-interval '2 seconds')='timestamp_conflict','prior timestamp immutable');
reset role;
select pg_temp.expect(pg_temp.capture(4)='stored','third known message stored');
update welmity_admin.whatsapp_live_inbox_control set enabled=false where singleton;
select pg_temp.expect(pg_temp.capture(4)='duplicate','disabled inbox denies retry');
update welmity_admin.whatsapp_live_inbox_control set enabled=true where singleton;

select pg_temp.expect(pg_temp.capture(5,null,repeat('9',64))='unknown_stored','unknown sender stored without enrollment');
select pg_temp.expect(pg_temp.capture(5,null,repeat('9',64))='duplicate','unknown replay cannot retry verification');
select pg_temp.expect(welmity_admin.whatsapp_live_verify_inbound(
 'SM'||lpad('5',32,'0'),repeat('9',64),repeat('b',64),clock_timestamp()-interval '1 second')='not_eligible',
 'unknown sender cannot gain service window');
select pg_temp.expect((select count(*)=4 from welmity_admin.whatsapp_live_messages)
 and (select count(*)=4 from welmity_admin.whatsapp_live_callback_receipts),
 'conflicts and replays created no rows');
select pg_temp.expect(not has_function_privilege('anon',
 'welmity_admin.whatsapp_live_ingest_inbox(text,text,text,text,integer,text,text,text,text)','EXECUTE')
 and not has_function_privilege('authenticated',
 'welmity_admin.whatsapp_live_ingest_inbox(text,text,text,text,integer,text,text,text,text)','EXECUTE')
 and has_function_privilege('welmity_admin_runtime',
 'welmity_admin.whatsapp_live_ingest_inbox(text,text,text,text,integer,text,text,text,text)','EXECUTE'),
 'runtime-only ingest privilege preserved');
rollback;
\echo PASS: exact retry, conflict denial, consent/archive/inbox guards and unknown isolation rolled back.
