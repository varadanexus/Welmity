\set ON_ERROR_STOP on
begin;
do $qa$
begin
 if current_database()<>'welmity_whatsapp_qa' then raise exception 'QA database only'; end if;
 if exists(select 1 from welmity_admin.whatsapp_live_release_control where outbound_enabled or inbound_enabled or real_contacts_enabled)
 or exists(select 1 from welmity_admin.whatsapp_live_inbox_control where enabled or freeform_enabled)
 or exists(select 1 from welmity_admin.whatsapp_live_dispatch)
 or exists(select 1 from welmity_admin.whatsapp_live_recipients)
 or to_regclass('welmity_admin.whatsapp_live_monthly_budgets') is not null
 then raise exception 'Clean QA database and OFF flags required'; end if;
end $qa$;
insert into welmity_admin.roles(id,name,permissions,is_owner) values(gen_random_uuid(),'QA L7B Owner','{}',true) returning id as owner_role \gset
insert into welmity_admin.users(id,email,display_name,password_hash,role_id,active,must_change_password)
values(gen_random_uuid(),'qa-l7b@example.invalid','QA Owner','synthetic-disabled-password',:'owner_role',true,false) returning id as owner_id \gset
insert into welmity_admin.whatsapp_live_recipients(reference,category,phone_ciphertext,phone_digest,phone_suffix,key_fingerprint,created_by,updated_by)
values('WA-LIVE-AAAAAAAAAAAA','general','v2.'||repeat('a',24)||'.'||repeat('b',26)||'.'||repeat('c',32),repeat('1',64),'0000',repeat('b',64),:'owner_id',:'owner_id') returning id as rid \gset
-- A historical reservation this month must be included, even if failed.
insert into welmity_admin.whatsapp_live_dispatch(request_id,recipient_id,purpose,content_sid,template_revision,outcome,created_by)
values(gen_random_uuid(),:'rid','enquiry_acknowledgement','HX'||repeat('a',32),0,'failed',:'owner_id');
\ir ../supabase/migrations/20261219103829_welmity_whatsapp_monthly_budget.sql
select set_config('welmity.whatsapp_actor',:'owner_id',true);
select set_config('qa.rid',:'rid',true);
select set_config('qa.owner',:'owner_id',true);
create function pg_temp.expect(p boolean,label text) returns void language plpgsql as $fn$
begin if p is distinct from true then raise exception 'FAIL: %',label; end if; raise notice 'PASS: %',label; end $fn$;
set local role welmity_admin_runtime;
do $qa$
declare m date:=date_trunc('month',now() at time zone 'Asia/Kolkata')::date;
begin
 begin perform welmity_admin.whatsapp_live_budget_check('template'); raise exception 'Unexpected success'; exception when sqlstate 'PWB04' then raise notice 'PASS: unconfigured month blocked'; end;
 perform pg_temp.expect(welmity_admin.whatsapp_live_save_budget(m,0,30000,10000,15000)=1,'configure monthly allocation');
 perform pg_temp.expect(welmity_admin.whatsapp_live_save_budget(m,1,30000,10000,15000)=1,'unchanged save idempotent');
 begin perform welmity_admin.whatsapp_live_save_budget(m,0,40000,10000,15000); raise exception 'Unexpected success'; exception when sqlstate 'PWB02' then raise notice 'PASS: stale revision rejected'; end;
 begin perform welmity_admin.whatsapp_live_save_budget(m,1,30000,9999,15000); raise exception 'Unexpected success'; exception when sqlstate 'PWB03' then raise notice 'PASS: prior attempt locks rates'; end;
 begin perform welmity_admin.whatsapp_live_save_budget(m-1,1,30000,10000,15000); raise exception 'Unexpected success'; exception when sqlstate 'PWB01' then raise notice 'PASS: wrong month rejected'; end;
 perform welmity_admin.whatsapp_live_budget_check('freeform');
end $qa$;
reset role;
-- Privileged synthetic QA insert bypasses release RLS only; budget trigger still runs.
insert into welmity_admin.whatsapp_live_dispatch(request_id,recipient_id,purpose,content_sid,template_revision,outcome,created_by)
values(gen_random_uuid(),:'rid','enquiry_acknowledgement','HX'||repeat('a',32),0,'uncertain',:'owner_id');
set local role welmity_admin_runtime;
do $qa$
begin
 begin perform welmity_admin.whatsapp_live_budget_check('freeform'); raise exception 'Unexpected success'; exception when sqlstate 'PWB05' then raise notice 'PASS: mixed rate and historical failed/uncertain reservations counted'; end;
 perform welmity_admin.whatsapp_live_budget_check('template');
end $qa$;
reset role;
insert into welmity_admin.whatsapp_live_dispatch(request_id,recipient_id,purpose,content_sid,template_revision,created_by)
values(gen_random_uuid(),:'rid','enquiry_acknowledgement','HX'||repeat('a',32),0,:'owner_id');
do $qa$
begin
 begin
 insert into welmity_admin.whatsapp_live_dispatch(request_id,recipient_id,purpose,content_sid,template_revision,created_by)
 values(gen_random_uuid(),current_setting('qa.rid')::uuid,'enquiry_acknowledgement','HX'||repeat('a',32),0,current_setting('qa.owner')::uuid);
 raise exception 'Unexpected success'; exception when sqlstate 'PWB05' then raise notice 'PASS: database insert blocked at exact cap'; end;
end $qa$;
set local role welmity_admin_runtime;
do $qa$
declare m date:=date_trunc('month',now() at time zone 'Asia/Kolkata')::date;
begin
 perform pg_temp.expect(welmity_admin.whatsapp_live_save_budget(m,1,0,10000,15000)=2,'pause budget');
 begin perform welmity_admin.whatsapp_live_budget_check('template'); raise exception 'Unexpected success'; exception when sqlstate 'PWB04' then raise notice 'PASS: zero cap blocks reservations'; end;
 perform pg_temp.expect((select count(*)=2 from welmity_admin.whatsapp_live_budget_events),'append-only revisions');
 perform pg_temp.expect(not has_table_privilege(current_user,'welmity_admin.whatsapp_live_monthly_budgets','UPDATE') and not has_table_privilege(current_user,'welmity_admin.whatsapp_live_budget_events','DELETE'),'no direct writes');
end $qa$;
select set_config('welmity.whatsapp_actor','',true);
do $qa$
begin
 perform pg_temp.expect((select count(*)=0 from welmity_admin.whatsapp_live_monthly_budgets),'anonymous budget hidden');
 begin perform welmity_admin.whatsapp_live_budget_check('template'); raise exception 'Unexpected success'; exception when insufficient_privilege then raise notice 'PASS: nonowner check denied'; end;
 begin perform welmity_admin.whatsapp_live_save_budget(date_trunc('month',now() at time zone 'Asia/Kolkata')::date,2,1,1,1); raise exception 'Unexpected success'; exception when insufficient_privilege then raise notice 'PASS: nonowner save denied'; end;
end $qa$;
reset role;
rollback;
\echo PASS: rollback left no budget, fixture or flag persisted.
