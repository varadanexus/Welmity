\set ON_ERROR_STOP on
begin;
do $$ begin
 if current_database()<>'welmity_whatsapp_qa'
 or (inet_server_addr() is not null and inet_server_addr() not in ('127.0.0.1'::inet,'::1'::inet)) then raise exception 'LOCAL QA ONLY'; end if;
end $$;
select to_regclass('welmity_admin.whatsapp_live_unknown_contacts') is null as need_a \gset
\if :need_a
\ir ../supabase/migrations/20261219095946_welmity_whatsapp_unknown_contacts.sql
\endif
select to_regprocedure('welmity_admin.whatsapp_live_ingest_unknown(text,text,text,text,integer,text,text,text,text,text)') is null as need_b \gset
\if :need_b
\ir ../supabase/migrations/20261219101108_welmity_whatsapp_unknown_capture.sql
\endif
select to_regprocedure('welmity_admin.whatsapp_live_convert_unknown(uuid,integer,text,text,text)') is null as need_c \gset
\if :need_c
\ir ../supabase/migrations/20261219101843_welmity_whatsapp_unknown_review.sql
\endif
do $$ begin
 if exists(select 1 from welmity_admin.whatsapp_live_recipients)
 or exists(select 1 from welmity_admin.whatsapp_live_conversations)
 or exists(select 1 from welmity_admin.whatsapp_live_messages)
 or exists(select 1 from welmity_admin.whatsapp_live_callback_receipts)
 or exists(select 1 from welmity_admin.whatsapp_live_unknown_contacts)
 or exists(select 1 from welmity_admin.whatsapp_live_unknown_contact_events)
 or exists(select 1 from welmity_admin.whatsapp_live_unknown_conversion_permits)
 or exists(select 1 from welmity_admin.whatsapp_live_dispatch)
 or exists(select 1 from welmity_admin.whatsapp_live_release_control where outbound_enabled or inbound_enabled or real_contacts_enabled)
 or exists(select 1 from welmity_admin.whatsapp_live_callback_control where inbound_enabled or status_enabled)
 or exists(select 1 from welmity_admin.whatsapp_live_inbox_control where enabled or freeform_enabled or unknown_capture_enabled)
 then raise exception 'QA must start clean and OFF'; end if;
end $$;
insert into welmity_admin.roles(id,name,permissions,is_owner)
 values(gen_random_uuid(),'QA L6.8C Owner '||gen_random_uuid()::text,'{}',true) returning id as owner_role \gset
insert into welmity_admin.users(id,email,display_name,password_hash,role_id,active,must_change_password)
 values(gen_random_uuid(),'qa-l68c-'||gen_random_uuid()::text||'@example.invalid','QA Owner','synthetic-disabled-password',:'owner_role',true,false)
 returning id as owner_id \gset
insert into welmity_admin.roles(id,name,permissions,is_owner)
 values(gen_random_uuid(),'QA L6.8C Nonowner '||gen_random_uuid()::text,'{}',false) returning id as staff_role \gset
insert into welmity_admin.users(id,email,display_name,password_hash,role_id,active,must_change_password)
 values(gen_random_uuid(),'qa-l68c-'||gen_random_uuid()::text||'@example.invalid','QA Staff','synthetic-disabled-password',:'staff_role',true,false)
 returning id as staff_id \gset
create function pg_temp.expect(ok boolean,label text) returns void language plpgsql as $$
begin if ok is distinct from true then raise exception 'FAIL: %',label; end if; raise notice 'PASS: %',label; end $$;
create function pg_temp.capture(n integer,phone text) returns text language sql as $$
 select welmity_admin.whatsapp_live_ingest_unknown('SM'||lpad(n::text,32,'0'),lpad(n::text,64,'0'),repeat('a',64),'0000',0,
 phone,repeat('b',64),'v2.'||repeat('a',24)||'.'||repeat('b',26)||'.'||repeat('c',32),
 'v1.'||repeat('a',24)||'.aa.'||repeat('b',32),repeat('c',64));
$$;
select pg_temp.expect(not has_table_privilege('welmity_admin_runtime','welmity_admin.whatsapp_live_unknown_conversion_permits','SELECT,INSERT,UPDATE,DELETE')
 and not has_function_privilege('anon','welmity_admin.whatsapp_live_convert_unknown(uuid,integer,text,text,text)','EXECUTE')
 and not has_function_privilege('authenticated','welmity_admin.whatsapp_live_review_unknown(uuid,integer,text)','EXECUTE')
 and not has_function_privilege('service_role','welmity_admin.whatsapp_live_convert_unknown(uuid,integer,text,text,text)','EXECUTE'),'conversion permit private and RPC grants restricted');
update welmity_admin.whatsapp_live_release_control set inbound_enabled=true,real_contacts_enabled=true where singleton;
update welmity_admin.whatsapp_live_callback_control set inbound_enabled=true where singleton;
update welmity_admin.whatsapp_live_inbox_control set enabled=true,unknown_capture_enabled=true where singleton;
select pg_temp.expect(pg_temp.capture(1,repeat('1',64))='unknown_stored','capture fixture');
select id as uid,conversation_id as cid from welmity_admin.whatsapp_live_unknown_contacts where phone_digest=repeat('1',64) \gset
select set_config('welmity.whatsapp_actor',:'staff_id',true);
do $$ declare uid uuid; begin
 select id into uid from welmity_admin.whatsapp_live_unknown_contacts where phone_digest=repeat('1',64);
 begin perform welmity_admin.whatsapp_live_review_unknown(uid,0,'review'); raise exception 'staff review allowed';
 exception when insufficient_privilege then raise notice 'PASS: nonowner review denied'; end;
 begin perform welmity_admin.whatsapp_live_convert_unknown(uid,0,'general',repeat('b',64),repeat('1',64)); raise exception 'staff conversion allowed';
 exception when insufficient_privilege then raise notice 'PASS: nonowner conversion denied'; end;
end $$;
select set_config('welmity.whatsapp_actor',:'owner_id',true);
do $$ declare uid uuid; begin
 select id into uid from welmity_admin.whatsapp_live_unknown_contacts where phone_digest=repeat('1',64);
 begin perform welmity_admin.whatsapp_live_convert_unknown(uid,0,'general',repeat('b',64),repeat('1',64)); raise exception 'unreviewed conversion allowed';
 exception when serialization_failure then raise notice 'PASS: review required'; end;
end $$;
set local role welmity_admin_runtime;
select welmity_admin.whatsapp_live_review_unknown(:'uid',0,'review') as review_revision \gset
reset role;
select pg_temp.expect(:review_revision=1,'owner review recorded');
select pg_temp.expect(pg_temp.capture(2,repeat('1',64))='unknown_stored','new inbound invalidates review');
do $$ declare uid uuid; begin
 select id into uid from welmity_admin.whatsapp_live_unknown_contacts where phone_digest=repeat('1',64);
 begin perform welmity_admin.whatsapp_live_review_unknown(uid,1,'review'); raise exception 'stale review allowed';
 exception when serialization_failure then raise notice 'PASS: stale revision denied'; end;
 begin perform welmity_admin.whatsapp_live_convert_unknown(uid,2,'general',repeat('b',64),repeat('1',64)); raise exception 'obsolete review allowed';
 exception when serialization_failure then raise notice 'PASS: fresh review required after inbound'; end;
end $$;
select pg_temp.expect(welmity_admin.whatsapp_live_review_unknown(:'uid',2,'review')=3,'fresh review succeeds');
do $$ declare uid uuid; begin
 select id into uid from welmity_admin.whatsapp_live_unknown_contacts where phone_digest=repeat('1',64);
 begin perform welmity_admin.whatsapp_live_convert_unknown(uid,3,'general',repeat('d',64),repeat('1',64)); raise exception 'key mismatch accepted';
 exception when invalid_parameter_value then raise notice 'PASS: wrong key denied'; end;
end $$;
update welmity_admin.whatsapp_live_inbox_control set enabled=false where singleton;
do $$ declare uid uuid; begin
 select id into uid from welmity_admin.whatsapp_live_unknown_contacts where phone_digest=repeat('1',64);
 begin perform welmity_admin.whatsapp_live_review_unknown(uid,3,'review'); raise exception 'disabled review accepted';
 exception when insufficient_privilege then raise notice 'PASS: inbox OFF denies review'; end;
 begin perform welmity_admin.whatsapp_live_convert_unknown(uid,3,'general',repeat('b',64),repeat('1',64)); raise exception 'disabled conversion accepted';
 exception when insufficient_privilege then raise notice 'PASS: inbox OFF denies conversion'; end;
end $$;
update welmity_admin.whatsapp_live_inbox_control set enabled=true,unknown_capture_enabled=false where singleton;
update welmity_admin.whatsapp_live_release_control set real_contacts_enabled=false where singleton;
do $$ declare uid uuid; begin
 select id into uid from welmity_admin.whatsapp_live_unknown_contacts where phone_digest=repeat('1',64);
 begin perform welmity_admin.whatsapp_live_convert_unknown(uid,3,'general',repeat('b',64),repeat('1',64)); raise exception 'real contact OFF accepted';
 exception when insufficient_privilege then raise notice 'PASS: real contact switch respected'; end;
end $$;
update welmity_admin.whatsapp_live_release_control set real_contacts_enabled=true where singleton;
set local role welmity_admin_runtime;
select welmity_admin.whatsapp_live_convert_unknown(:'uid',3,'general',repeat('b',64),repeat('1',64)) as rid \gset
reset role;
select pg_temp.expect((select state='converted' and recipient_id=:'rid'::uuid and conversation_id=:'cid'::uuid and revision=4 from welmity_admin.whatsapp_live_unknown_contacts where id=:'uid'),'converted with stable linked identity');
select pg_temp.expect((select recipient_id=:'rid'::uuid and unknown_contact_id is null and last_verified_inbound_at is null and last_verified_inbound_sid is null from welmity_admin.whatsapp_live_conversations where id=:'cid'),'same conversation; no service window');
select pg_temp.expect((select count(*)=2 from welmity_admin.whatsapp_live_messages where conversation_id=:'cid' and direction='inbound'),'original encrypted messages preserved');
select pg_temp.expect((select consent_state='not_recorded' and consent_source is null and not archived and revision=0 from welmity_admin.whatsapp_live_recipients where id=:'rid')
 and not exists(select 1 from welmity_admin.whatsapp_live_recipient_consent_events)
 and not exists(select 1 from welmity_admin.whatsapp_live_dispatch),'no consent or dispatch');
select pg_temp.expect(not exists(select 1 from welmity_admin.whatsapp_live_unknown_conversion_permits)
 and exists(select 1 from welmity_admin.whatsapp_live_unknown_contact_events where unknown_contact_id=:'uid' and event_type='converted' and actor_id=:'owner_id' and recipient_id=:'rid' and revision=4),'permit consumed; conversion audited');
do $$ declare uid uuid; begin
 select id into uid from welmity_admin.whatsapp_live_unknown_contacts where phone_digest=repeat('1',64);
 begin perform welmity_admin.whatsapp_live_convert_unknown(uid,4,'general',repeat('b',64),repeat('1',64)); raise exception 'duplicate conversion allowed';
 exception when serialization_failure then raise notice 'PASS: duplicate conversion rejected'; end;
end $$;
select pg_temp.expect(pg_temp.capture(3,repeat('1',64))='unregistered_or_no_consent','converted unconsented recipient stays blocked');
update welmity_admin.whatsapp_live_inbox_control set unknown_capture_enabled=true where singleton;
select pg_temp.expect(pg_temp.capture(4,repeat('2',64))='unknown_stored','second unknown fixture');
select id as ignored_id from welmity_admin.whatsapp_live_unknown_contacts where phone_digest=repeat('2',64) \gset
select pg_temp.expect(welmity_admin.whatsapp_live_review_unknown(:'ignored_id',0,'ignore')=1,'owner ignores pending contact');
do $$ declare uid uuid; begin
 select id into uid from welmity_admin.whatsapp_live_unknown_contacts where phone_digest=repeat('2',64);
 begin perform welmity_admin.whatsapp_live_convert_unknown(uid,1,'general',repeat('b',64),repeat('2',64)); raise exception 'ignored conversion allowed';
 exception when serialization_failure then raise notice 'PASS: ignored contact conversion denied'; end;
end $$;
select pg_temp.expect(pg_temp.capture(5,repeat('2',64))='unknown_not_pending','ignored contact remains metadata only');
select pg_temp.expect((select count(*)=1 from welmity_admin.whatsapp_live_recipients),'no duplicate recipients');
rollback;
\echo PASS: QA schema, flags, users and fixtures rolled back.
