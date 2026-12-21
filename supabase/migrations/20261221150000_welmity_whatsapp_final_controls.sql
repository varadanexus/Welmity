-- Defaults preserve both existing quotas and all live permission values.
alter table welmity_admin.wa_campaign_controls
 add column maximum_enabled boolean not null default true,
 add column hour_enabled boolean not null default true;

create function welmity_admin.wa_campaign_configure(v integer,action text,e boolean,m boolean,s boolean,n integer,p integer,me boolean,he boolean)
returns void language plpgsql security definer set search_path='' as $$
declare prior welmity_admin.wa_campaign_controls%rowtype; changed jsonb;
begin
 if welmity_admin.whatsapp_live_owner() is not true then raise insufficient_privilege;end if;
 perform pg_advisory_xact_lock(28410,77);
 select * into strict prior from welmity_admin.wa_campaign_controls where singleton for update;
 if prior.revision is distinct from v then raise serialization_failure;end if;
 if action='saveControls' then
  update welmity_admin.wa_campaign_controls t set revision=v+1,enabled=e,marketing=m,scheduled=s,maximum=n,per_hour=p,maximum_enabled=me,hour_enabled=he
   where singleton returning to_jsonb(t) into strict changed;
 elsif action='emergency' then
  update welmity_admin.wa_campaign_controls t set revision=v+1,enabled=false,marketing=false,scheduled=false,stopped=true
   where singleton returning to_jsonb(t) into strict changed;
 elsif action='releaseStop' and prior.stopped and not prior.enabled then
  update welmity_admin.wa_campaign_controls t set revision=v+1,stopped=false where singleton returning to_jsonb(t) into strict changed;
 else raise insufficient_privilege;end if;
 insert into welmity_admin.whatsapp_live_configuration_events(actor_id,revision,setting,previous_value,new_value)
 select current_setting('welmity.whatsapp_actor')::uuid,v+1,'campaign.'||k,to_jsonb(prior)->k,changed->k
 from jsonb_object_keys(changed) k where k<>'revision' and to_jsonb(prior)->k is distinct from changed->k;
end $$;
revoke all on function welmity_admin.wa_campaign_configure(integer,text,boolean,boolean,boolean,integer,integer,boolean,boolean) from public,anon,authenticated,service_role;
grant execute on function welmity_admin.wa_campaign_configure(integer,text,boolean,boolean,boolean,integer,integer,boolean,boolean) to welmity_admin_runtime;

-- Keep the old signature callable, but never allow an older deploy to release the stop.
create or replace function welmity_admin.wa_campaign_control_change(v integer,e boolean,m boolean,s boolean,h boolean,n integer,p integer) returns void language plpgsql security definer set search_path='' as $$
declare prior welmity_admin.wa_campaign_controls%rowtype;
begin
 if welmity_admin.whatsapp_live_owner() is not true then raise insufficient_privilege;end if;
 perform pg_advisory_xact_lock(28410,77);
 select * into strict prior from welmity_admin.wa_campaign_controls where singleton for update;
 if not h and prior.stopped then raise insufficient_privilege;end if;
 perform welmity_admin.wa_campaign_configure(v,case when h then 'emergency' else 'saveControls' end,e,m,s,n,p,prior.maximum_enabled,prior.hour_enabled);
end $$;

-- Change only the two business-limit predicates, rejecting unexpected function drift.
do $migration$
declare original text:=pg_get_functiondef('welmity_admin.wa_campaign_reserve(uuid,uuid,uuid,text,text,text)'::regprocedure);
 a text:='(select count(*) from welmity_admin.wa_campaign_jobs where campaign_id=j.campaign_id)>ctl.maximum';
 b text:='(select count(*) from welmity_admin.whatsapp_live_dispatch where campaign_job_id is not null and created_at>clock_timestamp()-interval ''1 hour'')>=ctl.per_hour';
begin
 if strpos(original,a)=0 or strpos(original,b)=0 then raise exception 'Unexpected reservation function';end if;
 execute replace(replace(original,a,'(ctl.maximum_enabled and '||a||')'),b,'(ctl.hour_enabled and '||b||')');
end $migration$;

create table welmity_admin.wa_summary_exports(
 id uuid primary key default gen_random_uuid(),owner_id uuid not null references welmity_admin.users(id),
 recorded_at timestamptz not null default clock_timestamp(),kind text not null check(kind in ('Messaging','Templates','Campaigns','Expenditure','Consent','Print')),
 start_day date not null,end_day date not null check(end_day>=start_day and end_day-start_day<366)
);
alter table welmity_admin.wa_summary_exports enable row level security;
revoke all on welmity_admin.wa_summary_exports from public,anon,authenticated,service_role,welmity_admin_runtime;
create policy owner_exports on welmity_admin.wa_summary_exports to welmity_admin_runtime using(welmity_admin.whatsapp_live_owner() and owner_id::text=current_setting('welmity.whatsapp_actor',true));
grant select,insert(owner_id,kind,start_day,end_day) on welmity_admin.wa_summary_exports to welmity_admin_runtime;
create index wa_report_inbound on welmity_admin.whatsapp_live_messages(occurred_at) where direction='inbound';
create index wa_report_dispatch on welmity_admin.whatsapp_live_dispatch(dispatch_day,message_type);
create index wa_campaign_rolling on welmity_admin.whatsapp_live_dispatch(created_at) where campaign_job_id is not null;