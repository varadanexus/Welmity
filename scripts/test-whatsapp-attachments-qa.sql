\set ON_ERROR_STOP on
begin;
do $qa$ begin
 if current_database()<>'welmity_whatsapp_qa'
 or (inet_server_addr() is not null and inet_server_addr() not in ('127.0.0.1'::inet,'::1'::inet))
 or exists(select 1 from welmity_admin.whatsapp_live_release_control where outbound_enabled or inbound_enabled or real_contacts_enabled)
 or exists(select 1 from welmity_admin.whatsapp_live_callback_control where inbound_enabled or status_enabled)
 or exists(select 1 from welmity_admin.whatsapp_live_inbox_control where enabled or freeform_enabled)
 or exists(select 1 from welmity_admin.whatsapp_live_messages)
 or exists(select 1 from welmity_admin.whatsapp_live_recipients)
 or to_regclass('welmity_admin.whatsapp_live_attachments') is not null then raise exception 'EMPTY LOCAL QA ONLY'; end if;
end $qa$;
\ir ../supabase/migrations/20261219095946_welmity_whatsapp_unknown_contacts.sql
\ir ../supabase/migrations/20261219101108_welmity_whatsapp_unknown_capture.sql
\ir ../supabase/migrations/20261219104314_welmity_whatsapp_retention_plan.sql
\ir ../supabase/migrations/20261219104826_welmity_whatsapp_content_removal.sql
\ir ../supabase/migrations/20261220011500_welmity_whatsapp_inbound_verification_retry.sql
\ir ../supabase/migrations/20261220120000_welmity_whatsapp_attachments.sql
create function pg_temp.expect(ok boolean,label text) returns void language plpgsql as $$begin if ok is distinct from true then raise exception 'FAIL: %',label;end if;raise notice 'PASS: %',label;end $$;
insert into welmity_admin.roles(id,name,permissions,is_owner) values(gen_random_uuid(),'QA Attachment Owner','{}',true) returning id as owner_role \gset
insert into welmity_admin.users(id,email,display_name,password_hash,role_id,active,must_change_password)
 values(gen_random_uuid(),'qa-attachment@example.invalid','QA Owner','synthetic-disabled-password',:'owner_role',true,false) returning id as owner_id \gset
update welmity_admin.whatsapp_live_callback_control set inbound_enabled=true where singleton;
update welmity_admin.whatsapp_live_release_control set inbound_enabled=true,real_contacts_enabled=true where singleton;
update welmity_admin.whatsapp_live_inbox_control set enabled=true,unknown_capture_enabled=true where singleton;
insert into welmity_admin.whatsapp_live_recipients(reference,category,phone_ciphertext,phone_digest,phone_suffix,key_fingerprint,created_by,updated_by,consent_state,consent_source)
 values('WA-LIVE-A77AC0000001','general','v2.'||repeat('a',24)||'.'||repeat('b',26)||'.'||repeat('c',32),repeat('1',64),'0001',repeat('b',64),:'owner_id',:'owner_id','granted','written_consent');
create function pg_temp.capture(n integer,phone text) returns text language sql as $$
 select welmity_admin.whatsapp_live_ingest_unknown('SM'||lpad(n::text,32,'0'),lpad(n::text,64,'0'),repeat('a',64),'0001',1,phone,repeat('b',64),'v2.'||repeat('a',24)||'.'||repeat('b',26)||'.'||repeat('c',32),'v1.'||repeat('a',24)||'.aa.'||repeat('c',32),repeat('c',64));
$$;
select pg_temp.expect(pg_temp.capture(1,repeat('1',64))='stored','known media stored');
select pg_temp.expect(pg_temp.capture(2,repeat('2',64))='unknown_stored','unknown media stored separately');
select pg_temp.expect(welmity_admin.whatsapp_attachment_enqueue('SM'||lpad('1',32,'0'),repeat('f',64),'ME'||repeat('a',32),'application/pdf') is null,'conflicting receipt denied');
select welmity_admin.whatsapp_attachment_enqueue('SM'||lpad('1',32,'0'),lpad('1',64,'0'),'ME'||repeat('a',32),'application/pdf') as aid \gset
select pg_temp.expect(welmity_admin.whatsapp_attachment_enqueue('SM'||lpad('1',32,'0'),lpad('1',64,'0'),'ME'||repeat('a',32),'application/pdf')=:'aid'::uuid,'duplicate attachment idempotent');
select welmity_admin.whatsapp_attachment_enqueue('SM'||lpad('2',32,'0'),lpad('2',64,'0'),'ME'||repeat('b',32),'image/jpeg') as unknown_aid \gset
select gen_random_uuid() as lease \gset
select pg_temp.expect((select count(*)=1 from welmity_admin.whatsapp_attachment_claim(:'aid',:'lease')),'eligible queue claim');
select pg_temp.expect((select count(*)=0 from welmity_admin.whatsapp_attachment_claim(:'aid',gen_random_uuid())),'overlapping worker blocked');
select pg_temp.expect(welmity_admin.whatsapp_attachment_reserve(:'aid',:'lease','fakeDriveId111','fakeParent111',repeat('a',64),'v1.'||repeat('a',24)||'.aa.'||repeat('c',32),repeat('b',64),100),'durable reservation');
select pg_temp.expect(not welmity_admin.whatsapp_attachment_reserve(:'aid',gen_random_uuid(),'otherDriveId11','fakeParent111',repeat('a',64),'v1.'||repeat('a',24)||'.aa.'||repeat('c',32),repeat('b',64),100),'foreign lease denied');
select pg_temp.expect(welmity_admin.whatsapp_attachment_finish(:'aid',:'lease','ready'),'ready only after reservation');
set local role welmity_admin_runtime;
select pg_temp.expect((select count(*)=0 from welmity_admin.whatsapp_live_attachments),'nonowner rows hidden');
select set_config('welmity.whatsapp_actor',:'owner_id',true);
select pg_temp.expect((select count(*)=2 from welmity_admin.whatsapp_live_attachments),'owner attachment metadata visible');
select pg_temp.expect(welmity_admin.whatsapp_attachment_audit(:'aid'),'owner download audit');
reset role;
update welmity_admin.whatsapp_live_inbox_control set enabled=false where singleton;
select pg_temp.expect((select count(*)=0 from welmity_admin.whatsapp_attachment_claim(:'unknown_aid',gen_random_uuid())),'inbox disabled denies storage');
select pg_temp.expect(not welmity_admin.whatsapp_attachment_audit(:'aid'),'disabled inbox denies read audit');
select pg_temp.expect(not has_table_privilege('welmity_admin_runtime','welmity_admin.whatsapp_live_attachments','INSERT') and not has_function_privilege('anon','welmity_admin.whatsapp_attachment_claim(uuid,uuid)','EXECUTE'),'direct writes and public claim denied');
rollback;
\echo PASS: attachment schema and capture/claim/authorization QA rolled back
