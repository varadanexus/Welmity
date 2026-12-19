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
 or exists(select 1 from welmity_admin.whatsapp_live_callback_control where inbound_enabled or status_enabled)
 then raise exception 'Clean QA database and OFF flags required'; end if;
end $qa$;
\ir ../supabase/migrations/20261219104314_welmity_whatsapp_retention_plan.sql
\ir ../supabase/migrations/20261219104826_welmity_whatsapp_content_removal.sql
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

create temp table qa_before as select to_jsonb(m)-array['body_ciphertext','key_fingerprint','content_removed_at','content_removal_request_id'] as metadata from welmity_admin.whatsapp_live_messages m;
select set_config('qa.cutoff',(clock_timestamp()-interval '720 hours')::text,true);
select set_config('qa.request',gen_random_uuid()::text,true);
select set_config('welmity.whatsapp_actor',:'owner_id',true);
set local role welmity_admin_runtime;
do $qa$
begin
 begin
 perform welmity_admin.whatsapp_live_remove_content(current_setting('qa.request')::uuid,0,current_setting('qa.cutoff')::timestamptz,1);
 raise exception 'Unexpected success'; exception when sqlstate 'PWC04' then raise notice 'PASS: maintenance gate default OFF'; end;
end $qa$;
reset role;
update welmity_admin.whatsapp_live_inbox_control set retention_removal_enabled=true where singleton;
set local role welmity_admin_runtime;
do $qa$
declare cutoff timestamptz:=current_setting('qa.cutoff')::timestamptz;
begin
 begin perform welmity_admin.whatsapp_live_remove_content(gen_random_uuid(),1,cutoff,1); raise exception 'Unexpected success'; exception when sqlstate 'PWC05' then raise notice 'PASS: stale policy denied'; end;
 begin perform welmity_admin.whatsapp_live_remove_content(gen_random_uuid(),0,cutoff+interval '1 day',1); raise exception 'Unexpected success'; exception when sqlstate 'PWC05' then raise notice 'PASS: premature cutoff denied'; end;
 begin perform welmity_admin.whatsapp_live_remove_content(gen_random_uuid(),0,cutoff,51); raise exception 'Unexpected success'; exception when sqlstate 'PWC02' then raise notice 'PASS: oversized batch denied'; end;
 perform pg_temp.expect(welmity_admin.whatsapp_live_remove_content(current_setting('qa.request')::uuid,0,cutoff,1)=1,'bounded first batch');
 perform pg_temp.expect(welmity_admin.whatsapp_live_remove_content(current_setting('qa.request')::uuid,0,cutoff,1)=1,'same request replay');
 perform pg_temp.expect((select count(*)=1 from welmity_admin.whatsapp_live_messages where content_removed_at is not null),'replay did not remove next row');
 begin perform welmity_admin.whatsapp_live_remove_content(current_setting('qa.request')::uuid,0,cutoff,2); raise exception 'Unexpected success'; exception when sqlstate 'PWC03' then raise notice 'PASS: conflicting replay denied'; end;
 perform pg_temp.expect(welmity_admin.whatsapp_live_remove_content(gen_random_uuid(),0,cutoff,50)=1,'second batch removes remaining eligible content');
 perform pg_temp.expect(welmity_admin.whatsapp_live_remove_content(gen_random_uuid(),0,cutoff,50)=0,'no eligible content remaining');
end $qa$;
select pg_temp.expect((select count(*)=2 and bool_and(body_ciphertext is null and key_fingerprint is null and content_removal_request_id is not null) from welmity_admin.whatsapp_live_messages where content_removed_at is not null),'ciphertext and key reference removed');
select pg_temp.expect((select count(*)=3 and bool_and(body_ciphertext is not null and key_fingerprint is not null) from welmity_admin.whatsapp_live_messages where content_removed_at is null),'recent and unresolved records untouched');
select pg_temp.expect((select count(*)=3 and sum(removed_count)=2 from welmity_admin.whatsapp_live_content_removal_batches),'audited batches including empty result');
select pg_temp.expect(not has_column_privilege(current_user,'welmity_admin.whatsapp_live_messages','body_ciphertext','UPDATE') and not has_table_privilege(current_user,'welmity_admin.whatsapp_live_content_removal_batches','INSERT'),'runtime direct writes denied');
select set_config('welmity.whatsapp_actor','',true);
do $qa$
begin
 perform pg_temp.expect((select count(*)=0 from welmity_admin.whatsapp_live_content_removal_batches),'nonowner removal audit hidden');
 begin perform welmity_admin.whatsapp_live_remove_content(gen_random_uuid(),0,current_setting('qa.cutoff')::timestamptz,1); raise exception 'Unexpected success'; exception when insufficient_privilege then raise notice 'PASS: nonowner removal denied'; end;
end $qa$;
reset role;
do $qa$
begin
 begin
 update welmity_admin.whatsapp_live_messages set body_ciphertext='v1.'||repeat('a',24)||'.aa.'||repeat('c',32),key_fingerprint=repeat('b',64),content_removed_at=null,content_removal_request_id=null where content_removed_at is not null;
 raise exception 'Unexpected success'; exception when sqlstate 'PWC01' then raise notice 'PASS: resurrection denied'; end;
end $qa$;
select pg_temp.expect(not exists((select metadata from qa_before) except (select to_jsonb(m)-array['body_ciphertext','key_fingerprint','content_removed_at','content_removal_request_id'] from welmity_admin.whatsapp_live_messages m)) and (select count(*)=5 from welmity_admin.whatsapp_live_messages),'all message metadata preserved');
select pg_temp.expect((select not enabled and not freeform_enabled from welmity_admin.whatsapp_live_inbox_control where singleton),'release flags unchanged');
rollback;
\echo PASS: QA transaction rolled back; removal migration, gate, audit and synthetic content changes did not persist.
