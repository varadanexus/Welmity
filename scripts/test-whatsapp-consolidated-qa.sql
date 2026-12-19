\set ON_ERROR_STOP on
begin;
do $qa$
begin
 if current_database()<>'welmity_whatsapp_qa' then raise exception 'QA database only'; end if;
 if exists(select 1 from welmity_admin.whatsapp_live_release_control where outbound_enabled or inbound_enabled or real_contacts_enabled)
 or exists(select 1 from welmity_admin.whatsapp_live_inbox_control where enabled or freeform_enabled)
 or exists(select 1 from welmity_admin.whatsapp_live_conversations)
 or exists(select 1 from welmity_admin.whatsapp_live_recipients)
 or to_regclass('welmity_admin.whatsapp_live_role_permissions') is not null
 or to_regclass('welmity_admin.whatsapp_live_unknown_contacts') is not null
 or to_regclass('welmity_admin.whatsapp_live_monthly_budgets') is not null
 or exists(select 1 from welmity_admin.whatsapp_live_callback_control where inbound_enabled or status_enabled)
 or exists(select 1 from welmity_admin.whatsapp_live_dispatch)
 or exists(select 1 from welmity_admin.whatsapp_live_messages)
 then raise exception 'Clean QA database and OFF flags required'; end if;
end $qa$;
\ir ../supabase/migrations/20261219095946_welmity_whatsapp_unknown_contacts.sql
\ir ../supabase/migrations/20261219101108_welmity_whatsapp_unknown_capture.sql
\ir ../supabase/migrations/20261219101843_welmity_whatsapp_unknown_review.sql
\ir ../supabase/migrations/20261219103829_welmity_whatsapp_monthly_budget.sql
\ir ../supabase/migrations/20261219104314_welmity_whatsapp_retention_plan.sql
\ir ../supabase/migrations/20261219104826_welmity_whatsapp_content_removal.sql
\ir ../supabase/migrations/20261219105308_welmity_whatsapp_retention_execution.sql
\ir ../supabase/migrations/20261219105808_welmity_whatsapp_live_recipient_regex_fix.sql
\ir ../supabase/migrations/20261219105849_welmity_whatsapp_role_permissions.sql
\ir ../supabase/migrations/20261219163514_welmity_whatsapp_staff_read.sql
\ir ../supabase/migrations/20261219164112_welmity_whatsapp_staff_navigation.sql
\ir ../supabase/migrations/20261219164502_welmity_whatsapp_consolidated_ciphertext.sql
do $qa$
begin
 if not exists(select 1 from welmity_admin.whatsapp_live_inbox_control where singleton and not enabled and not freeform_enabled and not unknown_capture_enabled and not retention_removal_enabled and not retention_manual_allowed and not staff_read_enabled) then raise exception 'Inbox release flags unexpectedly changed';end if;
 if not exists(select 1 from welmity_admin.whatsapp_live_release_control where singleton and not outbound_enabled and not inbound_enabled and not real_contacts_enabled) then raise exception 'Live release flags unexpectedly changed';end if;
 if not exists(select 1 from welmity_admin.whatsapp_live_callback_control where singleton and not inbound_enabled and not status_enabled) then raise exception 'Callback flags unexpectedly changed';end if;
 if not exists(select 1 from pg_trigger where tgrelid='welmity_admin.whatsapp_live_dispatch'::regclass and tgname='whatsapp_live_budget_guard' and tgenabled='O') then raise exception 'Budget trigger missing';end if;
 if has_function_privilege('welmity_admin_runtime','welmity_admin.whatsapp_live_remove_content(uuid,integer,timestamptz,integer)','EXECUTE') then raise exception 'Retention primitive exposed';end if;
 if has_table_privilege('welmity_admin_runtime','welmity_admin.whatsapp_live_unknown_conversion_permits','INSERT') then raise exception 'Conversion permit exposed';end if;
 raise notice 'PASS: full migration chain, all release flags OFF, budget guard, private retention and conversion primitives';
end $qa$;
insert into welmity_admin.roles(id,name,permissions,is_owner) values(gen_random_uuid(),'QA L8D Owner','{}',true) returning id as owner_role \gset
insert into welmity_admin.roles(id,name,permissions,is_owner) values(gen_random_uuid(),'QA L8D Staff','{}',false) returning id as staff_role \gset
insert into welmity_admin.users(id,email,display_name,password_hash,role_id,active,must_change_password)
values(gen_random_uuid(),'qa-l8d-owner@example.invalid','QA Owner','synthetic-disabled-password',:'owner_role',true,false) returning id as owner_id \gset
insert into welmity_admin.users(id,email,display_name,password_hash,role_id,active,must_change_password)
values(gen_random_uuid(),'qa-l8d-staff@example.invalid','QA Staff','synthetic-disabled-password',:'staff_role',true,false) returning id as staff_id \gset
insert into welmity_admin.users(id,email,display_name,password_hash,role_id,active,must_change_password)
values(gen_random_uuid(),'qa-l8d-inactive@example.invalid','QA Inactive','synthetic-disabled-password',:'staff_role',false,false) returning id as inactive_id \gset
insert into welmity_admin.users(id,email,display_name,password_hash,role_id,active,must_change_password)
values(gen_random_uuid(),'qa-l8d-pending@example.invalid','QA Pending','synthetic-disabled-password',:'staff_role',true,true) returning id as pending_id \gset
select set_config('qa.boundary_owner',:'owner_id',true);
do $qa$
declare n integer; owner_id uuid:=current_setting('qa.boundary_owner')::uuid;
begin
 for n in 8..17 loop
  begin
   insert into welmity_admin.whatsapp_live_recipients(reference,category,phone_ciphertext,phone_digest,phone_suffix,key_fingerprint,created_by,updated_by)
   values('WA-LIVE-CCCCCCCCCCCC','general','v2.'||repeat('a',24)||'.'||repeat('b',2*n)||'.'||repeat('c',32),repeat('3',64),'0000',repeat('b',64),owner_id,owner_id);
   if n not between 9 and 16 then raise exception 'Invalid length accepted: %',n;end if;
   raise exception 'QA discard accepted row' using errcode='PQA01';
  exception when sqlstate 'PQA01' then null;
    when check_violation then if n between 9 and 16 then raise exception 'Valid length rejected: %',n;end if;
  end;
 end loop;
 raise notice 'PASS: actual ciphertext constraint accepts all 9-16 byte lengths and rejects 8 and 17';
end $qa$;
insert into welmity_admin.whatsapp_live_recipients(reference,category,phone_ciphertext,phone_digest,phone_suffix,key_fingerprint,created_by,updated_by,consent_state,consent_source)
values('WA-LIVE-AAAAAAAAAAAA','general','v2.'||repeat('a',24)||'.'||repeat('b',26)||'.'||repeat('c',32),repeat('1',64),'0000',repeat('b',64),:'owner_id',:'owner_id','granted','written_consent') returning id as rid \gset
insert into welmity_admin.whatsapp_live_conversations(recipient_id) values(:'rid') returning id as cid \gset
insert into welmity_admin.whatsapp_live_messages(conversation_id,provider_message_sid,direction,body_ciphertext,key_fingerprint,occurred_at)
values(:'cid','SM'||repeat('1',32),'inbound','v1.'||repeat('a',24)||'.aa.'||repeat('c',32),repeat('b',64),now());
update welmity_admin.whatsapp_live_inbox_control set enabled=true where singleton;
select set_config('qa.role',:'staff_role',true),set_config('qa.owner_role',:'owner_role',true),set_config('qa.staff',:'staff_id',true),set_config('qa.cid',:'cid',true);
create function pg_temp.expect(p boolean,label text) returns void language plpgsql as $fn$
begin if p is distinct from true then raise exception 'FAIL: %',label; end if; raise notice 'PASS: %',label; end $fn$;
set local role welmity_admin_runtime;
select set_config('welmity.whatsapp_actor',:'owner_id',true);
do $qa$
begin
 begin perform welmity_admin.whatsapp_live_budget_check('template');raise exception 'Unexpected budget success';exception when sqlstate 'PWB04' then raise notice 'PASS: unconfigured monthly budget still denies dispatch';end;
end $qa$;
select pg_temp.expect(welmity_admin.whatsapp_live_save_role_permissions(:'staff_role',0,true,true,true,true,true)=1,'plan saved');
select pg_temp.expect(welmity_admin.whatsapp_live_manage_conversation(:'cid',0,'assign',null,:'staff_id',null)=1,'assigned');
select set_config('welmity.whatsapp_actor',:'staff_id',true);
select pg_temp.expect(welmity_admin.whatsapp_live_staff_threads() is null,'default closed');
select pg_temp.expect(not welmity_admin.whatsapp_live_staff_navigation(),'navigation default hidden');
reset role;
update welmity_admin.whatsapp_live_inbox_control set staff_read_enabled=true where singleton;
update welmity_admin.whatsapp_live_release_control set real_contacts_enabled=true where singleton;
insert into welmity_admin.users(id,email,display_name,password_hash,role_id,active,must_change_password) values(gen_random_uuid(),'qa-l8d-other@example.invalid','QA Other','synthetic-disabled-password',:'staff_role',true,false) returning id as other_staff \gset
insert into welmity_admin.whatsapp_live_recipients(reference,category,phone_ciphertext,phone_digest,phone_suffix,key_fingerprint,created_by,updated_by,consent_state,consent_source)
values('WA-LIVE-BBBBBBBBBBBB','general','v2.'||repeat('a',24)||'.'||repeat('b',26)||'.'||repeat('c',32),repeat('2',64),'0001',repeat('b',64),:'owner_id',:'owner_id','granted','written_consent') returning id as other_recipient \gset
insert into welmity_admin.whatsapp_live_conversations(recipient_id) values(:'other_recipient') returning id as other_conversation \gset
set local role welmity_admin_runtime;
select pg_temp.expect(welmity_admin.whatsapp_live_staff_threads() is null,'role plan alone cannot authorize reads');
select pg_temp.expect(not welmity_admin.whatsapp_live_staff_navigation(),'plan alone cannot show navigation');
do $qa$ begin
 begin perform welmity_admin.whatsapp_live_release_staff_read(current_setting('qa.role')::uuid,1,0,true);raise exception 'Unexpected success';exception when insufficient_privilege then raise notice 'PASS: staff cannot release own approval';end;
end $qa$;
select set_config('welmity.whatsapp_actor',:'owner_id',true);
select pg_temp.expect(welmity_admin.whatsapp_live_release_staff_read(:'staff_role',1,0,true)=1,'explicit owner release');
select pg_temp.expect(welmity_admin.whatsapp_live_manage_conversation(:'other_conversation',0,'assign',null,:'other_staff',null)=1,'second staff assignment');
select pg_temp.expect(welmity_admin.whatsapp_live_staff_threads() is null,'owner uses original inbox');
select pg_temp.expect(not welmity_admin.whatsapp_live_staff_navigation(),'owner has no delegated navigation');
select set_config('welmity.whatsapp_actor',:'staff_id',true);
select pg_temp.expect(welmity_admin.whatsapp_live_staff_navigation(),'approved staff navigation shown');
select pg_temp.expect(jsonb_array_length(welmity_admin.whatsapp_live_staff_threads()->'items')=1,'only assigned consented conversation');
select pg_temp.expect(jsonb_array_length(welmity_admin.whatsapp_live_staff_thread(:'cid')->'messages')=1,'own messages visible through scoped RPC');
select pg_temp.expect(welmity_admin.whatsapp_live_staff_thread(:'other_conversation') is null,'another staff conversation denied');
select pg_temp.expect((select count(*)=0 from welmity_admin.whatsapp_live_conversations) and (select count(*)=0 from welmity_admin.whatsapp_live_messages),'raw tables remain owner-only');
select pg_temp.expect((select count(*)=0 from welmity_admin.whatsapp_live_staff_read_events),'staff audit hidden');
reset role;
update welmity_admin.whatsapp_live_recipients set consent_state='withdrawn' where id=:'rid';
set local role welmity_admin_runtime;
select pg_temp.expect(welmity_admin.whatsapp_live_staff_thread(:'cid') is null,'withdrawn consent denies detail');
reset role;
update welmity_admin.whatsapp_live_recipients set consent_state='granted' where id=:'rid';
update welmity_admin.whatsapp_live_inbox_control set staff_read_enabled=false where singleton;
set local role welmity_admin_runtime;
select pg_temp.expect(welmity_admin.whatsapp_live_staff_threads() is null,'database release switch denies access');
select pg_temp.expect(not welmity_admin.whatsapp_live_staff_navigation(),'database gate hides navigation');
reset role;
update welmity_admin.whatsapp_live_inbox_control set staff_read_enabled=true where singleton;
set local role welmity_admin_runtime;
select set_config('welmity.whatsapp_actor',:'inactive_id',true);
select pg_temp.expect(welmity_admin.whatsapp_live_staff_threads() is null,'inactive account denied');
select set_config('welmity.whatsapp_actor',:'pending_id',true);
select pg_temp.expect(welmity_admin.whatsapp_live_staff_threads() is null,'password setup required');
select set_config('welmity.whatsapp_actor',:'owner_id',true);
select pg_temp.expect(welmity_admin.whatsapp_live_save_role_permissions(:'staff_role',1,true,true,false,false,false)=2,'plan changed');
select set_config('welmity.whatsapp_actor',:'staff_id',true);
select pg_temp.expect(welmity_admin.whatsapp_live_staff_thread(:'cid') is null,'revision invalidates prior release');
select pg_temp.expect(not welmity_admin.whatsapp_live_staff_navigation(),'stale revision hides navigation');
select set_config('welmity.whatsapp_actor',:'owner_id',true);
select pg_temp.expect(welmity_admin.whatsapp_live_release_staff_read(:'staff_role',2,1,true)=2,'fresh approval');
select set_config('welmity.whatsapp_actor',:'staff_id',true);
select pg_temp.expect(welmity_admin.whatsapp_live_staff_thread(:'cid') is not null,'fresh approval restores read');
select set_config('welmity.whatsapp_actor',:'owner_id',true);
select pg_temp.expect(welmity_admin.whatsapp_live_manage_conversation(:'cid',1,'assign',null,null,null)=2,'owner unassigns');
select set_config('welmity.whatsapp_actor',:'staff_id',true);
select pg_temp.expect(welmity_admin.whatsapp_live_staff_thread(:'cid') is null,'unassignment denies next read');
select set_config('welmity.whatsapp_actor',:'owner_id',true);
select pg_temp.expect(welmity_admin.whatsapp_live_release_staff_read(:'staff_role',2,2,false)=3,'explicit revoke');
select pg_temp.expect((select count(*)=3 from welmity_admin.whatsapp_live_staff_read_events) and (select count(*)=3 from welmity_admin.whatsapp_live_staff_read_release_events),'successful reads and release changes audited');
select set_config('welmity.whatsapp_actor',:'staff_id',true);
select pg_temp.expect(welmity_admin.whatsapp_live_staff_threads() is null,'explicit revoke denies list');
select pg_temp.expect(not welmity_admin.whatsapp_live_staff_navigation(),'explicit revoke hides navigation');
select pg_temp.expect(not has_function_privilege('anon','welmity_admin.whatsapp_live_staff_navigation()','EXECUTE') and not has_function_privilege('authenticated','welmity_admin.whatsapp_live_staff_navigation()','EXECUTE'),'public RPC denied');
reset role;
rollback;
\echo PASS: combined QA migrations, fixtures, approvals, budgets and flags rolled back.
