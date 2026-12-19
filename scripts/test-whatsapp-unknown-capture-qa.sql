\set ON_ERROR_STOP on
begin;
do $qa$
begin
 if current_database()<>'welmity_whatsapp_qa'
 or (inet_server_addr() is not null and inet_server_addr() not in ('127.0.0.1'::inet,'::1'::inet)) then
  raise exception 'LOCAL QA DATABASE ONLY';
 end if;
end;
$qa$;
select to_regclass('welmity_admin.whatsapp_live_unknown_contacts') is null as need_a \gset
\if :need_a
\ir ../supabase/migrations/20261219095946_welmity_whatsapp_unknown_contacts.sql
\endif
select to_regprocedure('welmity_admin.whatsapp_live_ingest_unknown(text,text,text,text,integer,text,text,text,text,text)') is null as need_b \gset
\if :need_b
\ir ../supabase/migrations/20261219101108_welmity_whatsapp_unknown_capture.sql
\endif

-- All flags and synthetic fixtures are changed only within this rollback transaction.
do $qa$
begin
 if exists(select 1 from welmity_admin.whatsapp_live_recipients)
 or exists(select 1 from welmity_admin.whatsapp_live_conversations)
 or exists(select 1 from welmity_admin.whatsapp_live_messages)
 or exists(select 1 from welmity_admin.whatsapp_live_callback_receipts)
 or exists(select 1 from welmity_admin.whatsapp_live_unknown_contacts)
 or exists(select 1 from welmity_admin.whatsapp_live_unknown_contact_events)
 or exists(select 1 from welmity_admin.whatsapp_live_dispatch)
 or exists(select 1 from welmity_admin.whatsapp_live_release_control where outbound_enabled or inbound_enabled or real_contacts_enabled)
 or exists(select 1 from welmity_admin.whatsapp_live_inbox_control where enabled or freeform_enabled or unknown_capture_enabled)
 or exists(select 1 from welmity_admin.whatsapp_live_callback_control where inbound_enabled or status_enabled) then
  raise exception 'QA must start empty and switched OFF';
 end if;
end;
$qa$;

-- Synthetic fixture envelopes; no calls to a provider, no actual phone or message.
create function pg_temp.capture(n integer,phone text,media integer default 0,content boolean default true,
 fp text default repeat('b',64),suffix text default '0000')
 returns text language sql as $$
 select welmity_admin.whatsapp_live_ingest_unknown(
 'SM'||lpad(n::text,32,'0'),lpad(n::text,64,'0'),repeat('a',64),suffix,media,
 phone,fp,'v2.'||repeat('a',24)||'.'||repeat('b',26)||'.'||repeat('c',32),
 case when content then 'v1.'||repeat('a',24)||'.aa.'||repeat('b',32) else null end,
 case when content then repeat('c',64) else null end);
 $$;
create function pg_temp.expect(ok boolean,label text) returns void language plpgsql as $$
begin
 if ok is distinct from true then raise exception 'FAIL: %',label; end if;
 raise notice 'PASS: %',label;
end;
$$;

-- DB function is granted to runtime, but direct data writes and public execution denied.
select pg_temp.expect(not has_function_privilege('anon','welmity_admin.whatsapp_live_ingest_unknown(text,text,text,text,integer,text,text,text,text,text)','EXECUTE')
 and not has_function_privilege('authenticated','welmity_admin.whatsapp_live_ingest_unknown(text,text,text,text,integer,text,text,text,text,text)','EXECUTE')
 and not has_function_privilege('service_role','welmity_admin.whatsapp_live_ingest_unknown(text,text,text,text,integer,text,text,text,text,text)','EXECUTE')
 and has_function_privilege('welmity_admin_runtime','welmity_admin.whatsapp_live_ingest_unknown(text,text,text,text,integer,text,text,text,text,text)','EXECUTE'),'restricted function execute');
select pg_temp.expect(not has_table_privilege('welmity_admin_runtime','welmity_admin.whatsapp_live_unknown_contacts','INSERT,UPDATE,DELETE')
 and not has_table_privilege('welmity_admin_runtime','welmity_admin.whatsapp_live_unknown_contact_events','INSERT,UPDATE,DELETE'),'no direct runtime writes');
do $$ begin
 begin
  perform pg_temp.capture(1,repeat('1',64));
  raise exception 'disabled callback accepted';
 exception when insufficient_privilege then raise notice 'PASS: disabled callback rejected'; end;
end $$;
update welmity_admin.whatsapp_live_callback_control set inbound_enabled=true where singleton;
select pg_temp.expect(pg_temp.capture(2,repeat('1',64))='unknown_disabled','release and inbox gates OFF');
update welmity_admin.whatsapp_live_release_control set inbound_enabled=true,real_contacts_enabled=true where singleton;
update welmity_admin.whatsapp_live_inbox_control set enabled=true where singleton;
select pg_temp.expect(pg_temp.capture(3,repeat('1',64))='unknown_disabled','unknown capture default OFF');
update welmity_admin.whatsapp_live_inbox_control set unknown_capture_enabled=true where singleton;
select pg_temp.expect(pg_temp.capture(4,repeat('1',64))='unknown_stored','first unknown text stored');
select pg_temp.expect(pg_temp.capture(4,repeat('1',64))='duplicate','exact replay suppressed');
-- Simulate the trusted server role, with no owner actor (webhooks have no browser session).
set local role welmity_admin_runtime;
select set_config('welmity.whatsapp_actor','',true);
do $$
begin
 if exists(select 1 from welmity_admin.whatsapp_live_unknown_contacts)
 or exists(select 1 from welmity_admin.whatsapp_live_unknown_contact_events) then
  raise exception 'Unknown rows leaked to non-owner runtime';
 end if;
 raise notice 'PASS: non-owner cannot read contacts or events';
 if welmity_admin.whatsapp_live_ingest_unknown('SM'||lpad('5',32,'0'),lpad('5',64,'0'),
  repeat('a',64),'0000',0,repeat('1',64),repeat('b',64),
  'v2.'||repeat('a',24)||'.'||repeat('b',26)||'.'||repeat('c',32),
  'v1.'||repeat('a',24)||'.aa.'||repeat('b',32),repeat('c',64))<>'unknown_stored'
 then raise exception 'Runtime capture failed'; end if;
 raise notice 'PASS: same unknown second text stored through runtime function';
end $$;
reset role;
select pg_temp.expect(pg_temp.capture(6,repeat('1',64),1,false)='unknown_metadata_only','media metadata only');
select pg_temp.expect((select count(*)=1 and min(inbound_count)=3 and min(revision)=2 from welmity_admin.whatsapp_live_unknown_contacts),'one contact, three receipts, revision two');
select pg_temp.expect((select count(*)=1 from welmity_admin.whatsapp_live_conversations where recipient_id is null and unknown_contact_id is not null and last_verified_inbound_at is null),'one unknown conversation, no reply window');
select pg_temp.expect((select count(*)=2 from welmity_admin.whatsapp_live_messages where direction='inbound' and verified_inbound_at is null)
 and (select count(*)=3 from welmity_admin.whatsapp_live_unknown_contact_events where receipt_id is not null),'two encrypted texts, three receipt-linked audit events');
select pg_temp.expect(not exists(select 1 from welmity_admin.whatsapp_live_recipients)
 and not exists(select 1 from welmity_admin.whatsapp_live_dispatch),'no enrollment, consent or dispatch');
select pg_temp.expect(welmity_admin.whatsapp_live_verify_inbound('SM'||lpad('4',32,'0'),repeat('1',64),repeat('b',64),now()-interval '1 minute')='not_eligible','unknown cannot earn reply window');
do $$ begin
 begin
  perform pg_temp.capture(7,repeat('1',64),0,true,repeat('d',64));
  raise exception 'wrong key accepted';
 exception when invalid_parameter_value then raise notice 'PASS: key mismatch rejected'; end;
end $$;
select pg_temp.expect(not exists(select 1 from welmity_admin.whatsapp_live_callback_receipts where provider_message_sid='SM'||lpad('7',32,'0')),'identity failure rolls back receipt');

-- Require an existing synthetic QA owner, never create or modify application users.
do $$
declare owner_id uuid; rid uuid;
begin
 select u.id into owner_id from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id
 where u.active and not u.must_change_password and r.is_owner limit 1;
 if owner_id is null then
  insert into welmity_admin.roles(id,name,permissions,is_owner)
  values(gen_random_uuid(),'QA L6.8B Owner','{}',true)
  returning id into owner_id;

  insert into welmity_admin.users(
    id,email,display_name,password_hash,role_id,active,must_change_password
  )
  values(
    gen_random_uuid(),'qa-l68b@example.invalid','QA Owner',
    'synthetic-disabled-password',owner_id,true,false
  )
  returning id into owner_id;
end if;
 begin
  insert into welmity_admin.whatsapp_live_recipients(reference,category,phone_ciphertext,phone_digest,phone_suffix,key_fingerprint,created_by,updated_by)
  values('WA-LIVE-AAAAAAAAAAAA','general','v2.'||repeat('a',24)||'.'||repeat('b',26)||'.'||repeat('c',32),repeat('1',64),'0000',repeat('b',64),owner_id,owner_id);
  raise exception 'duplicate manual enrollment allowed';
 exception when insufficient_privilege then raise notice 'PASS: manual enrollment requires explicit conversion'; end;
 insert into welmity_admin.whatsapp_live_recipients(reference,category,phone_ciphertext,phone_digest,phone_suffix,key_fingerprint,created_by,updated_by)
 values('WA-LIVE-BBBBBBBBBBBB','general','v2.'||repeat('a',24)||'.'||repeat('b',26)||'.'||repeat('c',32),repeat('2',64),'0000',repeat('b',64),owner_id,owner_id) returning id into rid;
 perform pg_temp.expect(pg_temp.capture(8,repeat('2',64))='unregistered_or_no_consent','known unconsented sender not reclassified');
 update welmity_admin.whatsapp_live_recipients set consent_state='granted' where id=rid;
 perform pg_temp.expect(pg_temp.capture(9,repeat('2',64))='stored','known consented path preserved');
 update welmity_admin.whatsapp_live_recipients set consent_state='withdrawn',archived=true where id=rid;
 perform pg_temp.expect(pg_temp.capture(10,repeat('2',64))='unregistered_or_no_consent','archived sender not reclassified');
end $$;
update welmity_admin.whatsapp_live_unknown_contacts set state='ignored';
select pg_temp.expect(pg_temp.capture(11,repeat('1',64))='unknown_not_pending','ignored sender text not captured');
update welmity_admin.whatsapp_live_release_control set real_contacts_enabled=false where singleton;
select pg_temp.expect(pg_temp.capture(12,repeat('3',64))='unknown_disabled','real contact switch respected');
select pg_temp.expect((select count(*)=1 from welmity_admin.whatsapp_live_unknown_contacts),'no duplicate or disabled contact');
rollback;
\echo PASS: QA transaction rolled back; no migration, fixture, or flag persisted.
