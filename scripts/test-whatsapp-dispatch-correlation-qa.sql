\set ON_ERROR_STOP on
begin;
do $qa$
begin
 if current_database()<>'welmity_whatsapp_qa' then raise exception 'QA database only';end if;
 if exists(select 1 from welmity_admin.whatsapp_live_release_control where outbound_enabled or inbound_enabled or real_contacts_enabled)
 or exists(select 1 from welmity_admin.whatsapp_live_callback_control where inbound_enabled or status_enabled)
 or exists(select 1 from welmity_admin.whatsapp_live_inbox_control where enabled or freeform_enabled)
 or exists(select 1 from welmity_admin.whatsapp_live_dispatch)
 or exists(select 1 from welmity_admin.whatsapp_live_recipients)
 or to_regclass('welmity_admin.whatsapp_live_dispatch_review_events') is not null
 or to_regclass('welmity_admin.whatsapp_live_monthly_budgets') is not null
 then raise exception 'Clean base QA and OFF flags required';end if;
end $qa$;
\ir ../supabase/migrations/20261219171339_welmity_whatsapp_dispatch_review.sql
\ir ../supabase/migrations/20261219172359_welmity_whatsapp_dispatch_correlation.sql
insert into welmity_admin.roles(id,name,permissions,is_owner) values(gen_random_uuid(),'QA Correlation Owner','{}',true) returning id as owner_role \gset
insert into welmity_admin.users(id,email,display_name,password_hash,role_id,active,must_change_password)
values(gen_random_uuid(),'qa-correlation@example.invalid','QA Owner','synthetic-disabled-password',:'owner_role',true,false) returning id as owner_id \gset
insert into welmity_admin.whatsapp_live_recipients(reference,category,phone_ciphertext,phone_digest,phone_suffix,key_fingerprint,created_by,updated_by)
values('WA-LIVE-AAAAAAAAAAAA','general','v2.'||repeat('a',24)||'.'||repeat('b',26)||'.'||repeat('c',32),repeat('1',64),'0000',repeat('b',64),:'owner_id',:'owner_id') returning id as rid \gset
insert into welmity_admin.whatsapp_live_recipients(reference,category,phone_ciphertext,phone_digest,phone_suffix,key_fingerprint,created_by,updated_by)
values('WA-LIVE-BBBBBBBBBBBB','general','v2.'||repeat('a',24)||'.'||repeat('b',26)||'.'||repeat('c',32),repeat('2',64),'0001',repeat('b',64),:'owner_id',:'owner_id') returning id as r2 \gset
insert into welmity_admin.whatsapp_live_dispatch(request_id,recipient_id,purpose,content_sid,template_revision,outcome,created_by,callback_correlation_digest)
values(gen_random_uuid(),:'rid','enquiry_acknowledgement','HX'||repeat('a',32),0,'uncertain',:'owner_id',repeat('a',64)) returning request_id as req \gset
insert into welmity_admin.whatsapp_live_dispatch(request_id,recipient_id,purpose,content_sid,template_revision,outcome,created_by)
values(gen_random_uuid(),:'r2','enquiry_acknowledgement','HX'||repeat('a',32),0,'uncertain',:'owner_id') returning request_id as legacy \gset
select set_config('qa.req',:'req',true),set_config('qa.legacy',:'legacy',true),set_config('qa.rid',:'rid',true),set_config('qa.owner',:'owner_id',true);
create function pg_temp.expect(p boolean,label text) returns void language plpgsql as $fn$
begin if p is distinct from true then raise exception 'FAIL: %',label;end if;raise notice 'PASS: %',label;end $fn$;
set local role welmity_admin_runtime;
do $qa$
begin
 begin perform welmity_admin.whatsapp_live_correlate_status(current_setting('qa.req')::uuid,repeat('a',64),repeat('1',64),'SM'||repeat('1',32),'sent',repeat('1',64));raise exception 'Unexpected success';exception when insufficient_privilege then raise notice 'PASS: callback gate OFF';end;
end $qa$;
reset role;
do $qa$
begin
 begin insert into welmity_admin.whatsapp_live_dispatch(request_id,recipient_id,purpose,content_sid,template_revision,outcome,created_by)
 values(gen_random_uuid(),current_setting('qa.rid')::uuid,'enquiry_acknowledgement','HX'||repeat('a',32),0,'reserved',current_setting('qa.owner')::uuid);
 raise exception 'Unexpected success';exception when unique_violation then raise notice 'PASS: second unresolved reservation denied by database';end;
end $qa$;
update welmity_admin.whatsapp_live_callback_control set status_enabled=true where singleton;
set local role welmity_admin_runtime;
do $qa$
declare req uuid:=current_setting('qa.req')::uuid; legacy uuid:=current_setting('qa.legacy')::uuid; sid text:='SM'||repeat('1',32);
begin
 begin perform welmity_admin.whatsapp_live_correlate_status(req,repeat('b',64),repeat('1',64),sid,'sent',repeat('1',64));raise exception 'Unexpected success';exception when sqlstate 'PWS01' then raise notice 'PASS: wrong proof denied';end;
 begin perform welmity_admin.whatsapp_live_correlate_status(req,repeat('a',64),repeat('2',64),sid,'sent',repeat('1',64));raise exception 'Unexpected success';exception when sqlstate 'PWS01' then raise notice 'PASS: wrong phone digest denied';end;
 begin perform welmity_admin.whatsapp_live_correlate_status(legacy,repeat('a',64),repeat('2',64),sid,'sent',repeat('1',64));raise exception 'Unexpected success';exception when sqlstate 'PWS01' then raise notice 'PASS: legacy uncorrelated attempt denied';end;
 -- Harmless legacy early status cannot bind or override a new correlation.
 perform welmity_admin.whatsapp_live_process_legacy_status(sid,repeat('9',64),'read');
 perform pg_temp.expect(welmity_admin.whatsapp_live_correlate_status(req,repeat('a',64),repeat('1',64),sid,'sent',repeat('1',64)),'verified callback recovers lost response');
 perform pg_temp.expect(not welmity_admin.whatsapp_live_correlate_status(req,repeat('a',64),repeat('1',64),sid,'sent',repeat('1',64)),'semantic replay suppressed');
 begin perform welmity_admin.whatsapp_live_correlate_status(req,repeat('a',64),repeat('1',64),'SM'||repeat('2',32),'read',repeat('2',64));raise exception 'Unexpected success';exception when sqlstate 'PWS01' then raise notice 'PASS: conflicting SID denied';end;
 begin perform welmity_admin.whatsapp_live_process_legacy_status(sid,repeat('8',64),'failed');raise exception 'Unexpected success';exception when sqlstate 'PWS01' then raise notice 'PASS: legacy status cannot alter correlated dispatch';end;
 perform pg_temp.expect((select count(*)=0 from welmity_admin.whatsapp_live_dispatch_callback_events),'anonymous audit hidden');
end $qa$;
reset role;
select pg_temp.expect((select outcome='accepted' and provider_status='sent' and provider_message_sid='SM'||repeat('1',32) from welmity_admin.whatsapp_live_dispatch where request_id=:'req'),'first evidence binds exact SID without applying legacy early status');
select pg_temp.expect((select outcome='uncertain' and provider_message_sid is null from welmity_admin.whatsapp_live_dispatch where request_id=:'legacy'),'legacy hold retained');
set local role welmity_admin_runtime;
do $qa$
declare req uuid:=current_setting('qa.req')::uuid; sid text:='SM'||repeat('1',32);
begin
 perform pg_temp.expect(welmity_admin.whatsapp_live_correlate_status(req,repeat('a',64),repeat('1',64),sid,'delivered',repeat('3',64)),'delivery advances');
 perform pg_temp.expect(welmity_admin.whatsapp_live_correlate_status(req,repeat('a',64),repeat('1',64),sid,'queued',repeat('4',64)),'late earlier event audited');
 perform pg_temp.expect(not has_table_privilege(current_user,'welmity_admin.whatsapp_live_dispatch_callback_events','INSERT') and not has_table_privilege(current_user,'welmity_admin.whatsapp_live_dispatch_callback_events','UPDATE'),'runtime cannot forge audit by table writes');
end $qa$;
select set_config('welmity.whatsapp_actor',:'owner_id',true);
select pg_temp.expect((select count(*)=3 from welmity_admin.whatsapp_live_dispatch_callback_events),'owner sees three provider evidence events');
reset role;
select pg_temp.expect((select provider_status='delivered' and outcome='accepted' from welmity_admin.whatsapp_live_dispatch where request_id=:'req'),'out-of-order event cannot regress status');
select pg_temp.expect((select count(*)=2 from welmity_admin.whatsapp_live_dispatch),'no resend or extra attempt');
select pg_temp.expect((select not outbound_enabled and not inbound_enabled and not real_contacts_enabled from welmity_admin.whatsapp_live_release_control where singleton),'outbound release never enabled');
rollback;
\echo PASS: QA correlation migrations, fixtures and callback gate rolled back.
