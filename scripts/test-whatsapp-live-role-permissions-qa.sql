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
 then raise exception 'Clean QA database and OFF flags required'; end if;
end $qa$;
\ir ../supabase/migrations/20261219105849_welmity_whatsapp_role_permissions.sql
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
insert into welmity_admin.whatsapp_live_recipients(reference,category,phone_ciphertext,phone_digest,phone_suffix,key_fingerprint,created_by,updated_by)
values('WA-LIVE-AAAAAAAAAAAA','general','v2.'||repeat('a',24)||'.'||repeat('b',26)||'.'||repeat('c',32),repeat('1',64),'0000',repeat('b',64),:'owner_id',:'owner_id') returning id as rid \gset
insert into welmity_admin.whatsapp_live_conversations(recipient_id) values(:'rid') returning id as cid \gset
insert into welmity_admin.whatsapp_live_messages(conversation_id,provider_message_sid,direction,body_ciphertext,key_fingerprint,occurred_at)
values(:'cid','SM'||repeat('1',32),'inbound','v1.'||repeat('a',24)||'.aa.'||repeat('c',32),repeat('b',64),now());
update welmity_admin.whatsapp_live_inbox_control set enabled=true where singleton;
select set_config('qa.role',:'staff_role',true),set_config('qa.owner_role',:'owner_role',true),set_config('qa.staff',:'staff_id',true),set_config('qa.cid',:'cid',true);
create function pg_temp.expect(p boolean,label text) returns void language plpgsql as $fn$
begin if p is distinct from true then raise exception 'FAIL: %',label; end if; raise notice 'PASS: %',label; end $fn$;
set local role welmity_admin_runtime;
select set_config('welmity.whatsapp_actor',:'owner_id',true);
select pg_temp.expect(welmity_admin.whatsapp_live_assignment_eligible(:'owner_id') and not welmity_admin.whatsapp_live_assignment_eligible(:'staff_id'),'owner eligible and staff default denied');
do $qa$
declare rid uuid:=current_setting('qa.role')::uuid; cid uuid:=current_setting('qa.cid')::uuid; staff uuid:=current_setting('qa.staff')::uuid;
begin
 begin perform welmity_admin.whatsapp_live_manage_conversation(cid,0,'assign',null,staff,null); raise exception 'Unexpected success'; exception when invalid_parameter_value then raise notice 'PASS: unapproved assignment denied by database'; end;
 begin perform welmity_admin.whatsapp_live_save_role_permissions(rid,0,false,true,false,false,false); raise exception 'Unexpected success'; exception when sqlstate 'PWP01' then raise notice 'PASS: dependency enforced'; end;
 begin perform welmity_admin.whatsapp_live_save_role_permissions(current_setting('qa.owner_role')::uuid,0,true,false,false,false,false); raise exception 'Unexpected success'; exception when sqlstate 'PWP01' then raise notice 'PASS: owner policy immutable via role editor'; end;
 perform pg_temp.expect(welmity_admin.whatsapp_live_save_role_permissions(rid,0,true,true,true,true,true)=1,'role policy saved');
 perform pg_temp.expect(welmity_admin.whatsapp_live_save_role_permissions(rid,1,true,true,true,true,true)=1,'same policy idempotent');
 begin perform welmity_admin.whatsapp_live_save_role_permissions(rid,0,false,false,false,false,false); raise exception 'Unexpected success'; exception when sqlstate 'PWP02' then raise notice 'PASS: stale permission write denied'; end;
 perform pg_temp.expect(welmity_admin.whatsapp_live_manage_conversation(cid,0,'assign',null,staff,null)=1,'approved role assignment succeeds');
end $qa$;
select pg_temp.expect(welmity_admin.whatsapp_live_assignment_eligible(:'staff_id') and not welmity_admin.whatsapp_live_assignment_eligible(:'inactive_id') and not welmity_admin.whatsapp_live_assignment_eligible(:'pending_id'),'active and password prerequisites');
select set_config('welmity.whatsapp_actor',:'staff_id',true);
select pg_temp.expect((select count(*)=0 from welmity_admin.whatsapp_live_conversations) and (select count(*)=0 from welmity_admin.whatsapp_live_messages),'assignment and ALL proposed scopes do not grant data access');
select pg_temp.expect((select count(*)=0 from welmity_admin.whatsapp_live_role_permissions) and (select count(*)=0 from welmity_admin.whatsapp_live_role_permission_events),'nonowner permission data hidden');
do $qa$
begin
 begin perform welmity_admin.whatsapp_live_save_role_permissions(current_setting('qa.role')::uuid,1,false,false,false,false,false); raise exception 'Unexpected success'; exception when insufficient_privilege then raise notice 'PASS: staff cannot edit own role permission'; end;
 begin perform welmity_admin.whatsapp_live_manage_conversation(current_setting('qa.cid')::uuid,1,'status','resolved',null,null); raise exception 'Unexpected success'; exception when insufficient_privilege then raise notice 'PASS: staff cannot manage assigned conversation'; end;
end $qa$;
select set_config('welmity.whatsapp_actor',:'owner_id',true);
select pg_temp.expect(welmity_admin.whatsapp_live_save_role_permissions(:'staff_role',1,false,false,false,false,false)=2,'role revoked');
select pg_temp.expect((select assigned_to=:'staff_id'::uuid from welmity_admin.whatsapp_live_conversations where id=:'cid') and not welmity_admin.whatsapp_live_assignment_eligible(:'staff_id'),'existing assignment retained but no longer eligible');
select pg_temp.expect(welmity_admin.whatsapp_live_manage_conversation(:'cid',1,'assign',null,null,null)=2,'owner can unassign revoked role');
do $qa$
begin
 begin perform welmity_admin.whatsapp_live_manage_conversation(current_setting('qa.cid')::uuid,2,'assign',null,current_setting('qa.staff')::uuid,null); raise exception 'Unexpected success'; exception when invalid_parameter_value then raise notice 'PASS: revoked role cannot be reassigned'; end;
end $qa$;
select pg_temp.expect((select count(*)=2 from welmity_admin.whatsapp_live_role_permission_events),'permission revisions audited');
select pg_temp.expect(not has_table_privilege(current_user,'welmity_admin.whatsapp_live_role_permissions','UPDATE') and not has_table_privilege(current_user,'welmity_admin.whatsapp_live_role_permission_events','INSERT'),'no direct role or audit writes');
reset role;
rollback;
\echo PASS: QA roles, assignments, inbox flag and permission events rolled back.
