\set ON_ERROR_STOP on
begin;
do $qa$
begin
 if current_database()<>'welmity_whatsapp_qa' then raise exception 'QA database only'; end if;
 if exists(select 1 from welmity_admin.whatsapp_live_release_control where outbound_enabled or inbound_enabled or real_contacts_enabled)
 or exists(select 1 from welmity_admin.whatsapp_live_inbox_control where enabled or freeform_enabled)
 or exists(select 1 from welmity_admin.whatsapp_live_callback_control where inbound_enabled or status_enabled)
 or exists(select 1 from welmity_admin.whatsapp_live_recipients)
 or exists(select 1 from welmity_admin.whatsapp_live_dispatch)
 or to_regclass('welmity_admin.whatsapp_live_dispatch_review_events') is not null
 or to_regclass('welmity_admin.whatsapp_live_monthly_budgets') is not null
 then raise exception 'Clean base QA database and OFF flags required';end if;
end $qa$;
\ir ../supabase/migrations/20261219171339_welmity_whatsapp_dispatch_review.sql
insert into welmity_admin.roles(id,name,permissions,is_owner) values(gen_random_uuid(),'QA L9C Owner','{}',true) returning id as owner_role \gset
insert into welmity_admin.roles(id,name,permissions,is_owner) values(gen_random_uuid(),'QA L9C Staff','{}',false) returning id as staff_role \gset
insert into welmity_admin.users(id,email,display_name,password_hash,role_id,active,must_change_password)
values(gen_random_uuid(),'qa-l9c-owner@example.invalid','QA Owner','synthetic-disabled-password',:'owner_role',true,false) returning id as owner_id \gset
insert into welmity_admin.users(id,email,display_name,password_hash,role_id,active,must_change_password)
values(gen_random_uuid(),'qa-l9c-staff@example.invalid','QA Staff','synthetic-disabled-password',:'staff_role',true,false) returning id as staff_id \gset
insert into welmity_admin.whatsapp_live_recipients(reference,category,phone_ciphertext,phone_digest,phone_suffix,key_fingerprint,created_by,updated_by,consent_state,consent_source)
values('WA-LIVE-AAAAAAAAAAAA','general','v2.'||repeat('a',24)||'.'||repeat('b',26)||'.'||repeat('c',32),repeat('1',64),'0000',repeat('b',64),:'owner_id',:'owner_id','granted','written_consent') returning id as rid \gset
-- Historical synthetic fixtures: insertion as DB administrator only. No provider, no live release.
insert into welmity_admin.whatsapp_live_dispatch(request_id,recipient_id,purpose,content_sid,template_revision,outcome,created_by,created_at,updated_at)
values(gen_random_uuid(),:'rid','enquiry_acknowledgement','HX'||repeat('a',32),0,'reserved',:'owner_id',now()-interval '20 min',now()-interval '20 min') returning request_id as stale_id,updated_at as stale_version \gset
insert into welmity_admin.whatsapp_live_dispatch(request_id,recipient_id,purpose,content_sid,template_revision,outcome,created_by)
values(gen_random_uuid(),:'rid','enquiry_acknowledgement','HX'||repeat('a',32),0,'reserved',:'owner_id') returning request_id as fresh_id,updated_at as fresh_version \gset
insert into welmity_admin.whatsapp_live_dispatch(request_id,recipient_id,purpose,content_sid,template_revision,outcome,created_by,provider_message_sid,provider_status)
values(gen_random_uuid(),:'rid','enquiry_acknowledgement','HX'||repeat('a',32),0,'uncertain',:'owner_id','SM'||repeat('1',32),'sent') returning request_id as uncertain_id,updated_at as uncertain_version \gset
select set_config('qa.stale',:'stale_id',true),set_config('qa.stale_v',:'stale_version',true),set_config('qa.fresh',:'fresh_id',true),set_config('qa.fresh_v',:'fresh_version',true),set_config('qa.uncertain',:'uncertain_id',true),set_config('qa.uncertain_v',:'uncertain_version',true),set_config('qa.staff',:'staff_id',true),set_config('qa.owner',:'owner_id',true);
create function pg_temp.expect(p boolean,label text) returns void language plpgsql as $fn$
begin if p is distinct from true then raise exception 'FAIL: %',label;end if;raise notice 'PASS: %',label;end $fn$;
set local role welmity_admin_runtime;
select set_config('welmity.whatsapp_actor',:'owner_id',true);
do $qa$
declare s uuid:=current_setting('qa.stale')::uuid; sv timestamptz:=current_setting('qa.stale_v')::timestamptz;
 f uuid:=current_setting('qa.fresh')::uuid; fv timestamptz:=current_setting('qa.fresh_v')::timestamptz;
 u uuid:=current_setting('qa.uncertain')::uuid; uv timestamptz:=current_setting('qa.uncertain_v')::timestamptz;
begin
 perform pg_temp.expect(welmity_admin.whatsapp_live_review_dispatch(s,'reserved',sv,'missing_provider_reference'),'stale reserved review');
 perform pg_temp.expect(not welmity_admin.whatsapp_live_review_dispatch(s,'reserved',sv,'missing_provider_reference'),'exact replay idempotent');
 begin perform welmity_admin.whatsapp_live_review_dispatch(s,'reserved',sv,'investigation_required');raise exception 'Unexpected success';exception when sqlstate 'PWQ02' then raise notice 'PASS: conflicting replay denied';end;
 begin perform welmity_admin.whatsapp_live_review_dispatch(f,'reserved',fv,'awaiting_evidence');raise exception 'Unexpected success';exception when sqlstate 'PWQ02' then raise notice 'PASS: fresh in-flight reservation denied';end;
 begin perform welmity_admin.whatsapp_live_review_dispatch(u,'uncertain',uv-interval '1 microsecond','awaiting_evidence');raise exception 'Unexpected success';exception when sqlstate 'PWQ02' then raise notice 'PASS: stale snapshot denied';end;
 begin perform welmity_admin.whatsapp_live_review_dispatch(u,'uncertain',uv,'missing_provider_reference');raise exception 'Unexpected success';exception when sqlstate 'PWQ01' then raise notice 'PASS: contradictory evidence denied';end;
 perform pg_temp.expect(welmity_admin.whatsapp_live_review_dispatch(u,'uncertain',uv,'investigation_required'),'uncertain review');
 begin perform welmity_admin.whatsapp_live_review_dispatch(u,'uncertain',uv,'delivered');raise exception 'Unexpected success';exception when sqlstate 'PWQ01' then raise notice 'PASS: manual delivery adjudication denied';end;
 perform pg_temp.expect((select count(*)=2 from welmity_admin.whatsapp_live_dispatch_review_events),'two immutable audit events');
 perform pg_temp.expect((select count(*)=3 from welmity_admin.whatsapp_live_dispatch where outcome in ('reserved','uncertain')),'all unresolved dispatches remain blocked');
 perform pg_temp.expect(not has_table_privilege(current_user,'welmity_admin.whatsapp_live_dispatch_review_events','INSERT') and not has_table_privilege(current_user,'welmity_admin.whatsapp_live_dispatch_review_events','UPDATE') and not has_table_privilege(current_user,'welmity_admin.whatsapp_live_dispatch_review_events','DELETE'),'runtime cannot directly write audit');
end $qa$;
select set_config('welmity.whatsapp_actor',:'staff_id',true);
do $qa$
begin
 perform pg_temp.expect((select count(*)=0 from welmity_admin.whatsapp_live_dispatch_review_events),'staff audit hidden');
 begin perform welmity_admin.whatsapp_live_review_dispatch(current_setting('qa.uncertain')::uuid,'uncertain',current_setting('qa.uncertain_v')::timestamptz,'awaiting_evidence');raise exception 'Unexpected success';exception when insufficient_privilege then raise notice 'PASS: staff review denied';end;
end $qa$;
reset role;
-- Simulate authoritative finalization with existing dispatch mechanics, never via review RPC.
update welmity_admin.whatsapp_live_dispatch set outcome='accepted',updated_at=clock_timestamp() where request_id=:'uncertain_id';
set local role welmity_admin_runtime;
select set_config('welmity.whatsapp_actor',:'owner_id',true);
do $qa$
begin
 begin perform welmity_admin.whatsapp_live_review_dispatch(current_setting('qa.uncertain')::uuid,'uncertain',current_setting('qa.uncertain_v')::timestamptz,'investigation_required');raise exception 'Unexpected success';exception when sqlstate 'PWQ02' then raise notice 'PASS: finalization invalidates review snapshot';end;
 perform pg_temp.expect((select count(*)=2 from welmity_admin.whatsapp_live_dispatch_review_events),'review history retained after finalization');
end $qa$;
reset role;
select pg_temp.expect((select count(*)=3 from welmity_admin.whatsapp_live_dispatch),'no new reservation');
select pg_temp.expect((select not outbound_enabled and not inbound_enabled and not real_contacts_enabled from welmity_admin.whatsapp_live_release_control where singleton),'release flags unchanged');
rollback;
\echo PASS: QA review migration, users and synthetic attempts rolled back.
