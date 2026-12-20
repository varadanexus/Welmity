-- Runs only inside the attachment fixture transaction, after its 60 assertions.
reset role;
select to_jsonb(l) as before_release from welmity_admin.whatsapp_live_release_control l where singleton \gset
select to_jsonb(i) as before_inbox from welmity_admin.whatsapp_live_inbox_control i where singleton \gset
\ir ../supabase/migrations/20261220150000_welmity_whatsapp_operations_control.sql
create function pg_temp.ops(ok boolean,label text) returns void language plpgsql as $$begin
 if ok is distinct from true then raise exception 'Operations check failed: %',label; end if;
 raise notice 'OPERATIONS_QA: %',label;
end $$;
select pg_temp.ops((select to_jsonb(l) @> :'before_release'::jsonb and master_enabled and daily_limit_enabled and recipient_limit_enabled and budget_enabled
 from welmity_admin.whatsapp_live_release_control l where singleton) and
 (select to_jsonb(i)=:'before_inbox'::jsonb from welmity_admin.whatsapp_live_inbox_control i where singleton),'preserved release, inbox and enforcement defaults');
select set_config('qa.ops_rid',:'rid',true),set_config('qa.ops_owner',:'owner_id',true),set_config('qa.ops_inbound',:'inbound',true);
update welmity_admin.whatsapp_live_dispatch set outcome='accepted' where request_id=:'upload_id';
create function pg_temp.ops_dispatch() returns void language sql as $$
 insert into welmity_admin.whatsapp_live_dispatch(request_id,recipient_id,purpose,created_by,message_type,service_window_verified_at)
 values(gen_random_uuid(),current_setting('qa.ops_rid')::uuid,'customer_service',current_setting('qa.ops_owner')::uuid,'freeform',current_setting('qa.ops_inbound')::timestamptz)
$$;
create function pg_temp.ops_patch(p jsonb,p_stale boolean default false) returns integer language sql as $$
 select welmity_admin.whatsapp_live_save_controls(l.revision-case when p_stale then 1 else 0 end,
 jsonb_build_object('master_enabled',l.master_enabled,'inbound_enabled',l.inbound_enabled,'outbound_enabled',l.outbound_enabled,
 'template_enabled',l.template_enabled,'freeform_enabled',i.freeform_enabled,'inbound_attachments_enabled',l.inbound_attachments_enabled,
 'outbound_attachments_enabled',l.outbound_attachments_enabled,'daily_limit_enabled',l.daily_limit_enabled,'recipient_limit_enabled',l.recipient_limit_enabled,
 'budget_enabled',l.budget_enabled,'daily_limit',l.daily_limit,'recipient_daily_limit',l.recipient_daily_limit)||p,true)
 from welmity_admin.whatsapp_live_release_control l cross join welmity_admin.whatsapp_live_inbox_control i where l.singleton and i.singleton
$$;
set local role welmity_admin_runtime;
select set_config('welmity.whatsapp_actor','',true);
do $$ begin
 begin perform welmity_admin.whatsapp_live_save_controls(0,'{}',true);raise exception 'Unauthorized save';
 exception when insufficient_privilege then perform pg_temp.ops(true,'unauthorized mutation denied');end;
end $$;
select set_config('welmity.whatsapp_actor',:'owner_id',true);
do $$ begin
 begin perform pg_temp.ops_dispatch();raise exception 'Budget bypass';
 exception when sqlstate 'PWB05' then perform pg_temp.ops(true,'budget enabled and enforced');end;
end $$;
select pg_temp.ops_patch('{"budget_enabled":false,"daily_limit":1,"recipient_daily_limit":1}');
do $$ begin
 begin perform pg_temp.ops_dispatch();raise exception 'Global bypass';
 exception when sqlstate 'PWO04' then perform pg_temp.ops(true,'enabled global limit enforced');end;
end $$;
select pg_temp.ops_patch('{"daily_limit_enabled":false}');
do $$ begin
 begin perform pg_temp.ops_dispatch();raise exception 'Recipient bypass';
 exception when sqlstate 'PWO05' then perform pg_temp.ops(true,'enabled recipient limit enforced independently');end;
end $$;
select pg_temp.ops_patch('{"recipient_limit_enabled":false}');
select pg_temp.ops_dispatch();
select pg_temp.ops((select count(*)=2 from welmity_admin.whatsapp_live_dispatch) and
 (select freeform_units=1 and cap_units=1 from welmity_admin.whatsapp_live_monthly_budgets),'disabled limits allow a priced reservation without changing cap or rates');
select pg_temp.ops_patch('{"daily_limit_enabled":true,"recipient_limit_enabled":true}');
select pg_temp.ops((select daily_limit=1 and recipient_daily_limit=1 and daily_limit_enabled and recipient_limit_enabled from welmity_admin.whatsapp_live_release_control where singleton),'re-enabling limits retains saved counts');
do $$ begin
 begin perform pg_temp.ops_patch('{"template_enabled":false}',true);raise exception 'Stale change applied';
 exception when sqlstate 'PWO02' then perform pg_temp.ops(true,'stale revision rejected');end;
end $$;
select pg_temp.ops((select count(*)>=2 from welmity_admin.whatsapp_live_configuration_events where actor_id=:'owner_id' and setting='daily_limit_enabled' and previous_value<>new_value),'revisioned before and after values audited');
select pg_temp.ops_patch('{"outbound_enabled":false}');
select pg_temp.ops(welmity_admin.whatsapp_live_inbound_admit('SM'||repeat('d',32))='media','outbound pause leaves inbound enabled');
select pg_temp.ops_patch('{"master_enabled":false}');
do $$ begin
 begin perform pg_temp.ops_dispatch();raise exception 'Master bypass';
 exception when sqlstate 'PWO03' then perform pg_temp.ops(true,'master pause blocks dispatch');end;
end $$;
select pg_temp.ops(welmity_admin.whatsapp_live_inbound_admit('SM'||repeat('e',32))='paused' and
 (select status_enabled from welmity_admin.whatsapp_live_callback_control where singleton),'master pause suppresses inbound without altering status callback gate');
reset role;