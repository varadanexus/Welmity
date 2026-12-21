create table welmity_admin.wa_campaign_controls (
 singleton boolean primary key default true check(singleton), revision integer not null default 0,
 enabled boolean not null default false, marketing boolean not null default false, scheduled boolean not null default false,
 stopped boolean not null default true, maximum integer not null default 100 check(maximum between 1 and 5000),
 per_hour integer not null default 10 check(per_hour between 1 and 60),check(not(stopped and enabled))
);
insert into welmity_admin.wa_campaign_controls default values;
alter table welmity_admin.wa_campaign_controls enable row level security;
revoke all on welmity_admin.wa_campaign_controls from public,anon,authenticated,service_role,welmity_admin_runtime;
create policy control_owner on welmity_admin.wa_campaign_controls for select to welmity_admin_runtime using(welmity_admin.whatsapp_live_owner());
grant select on welmity_admin.wa_campaign_controls to welmity_admin_runtime;
create function welmity_admin.wa_campaign_control_change(v integer,e boolean,m boolean,s boolean,h boolean,n integer,p integer) returns void language plpgsql security definer set search_path='' as $$
declare old_values jsonb;new_values jsonb;
begin
 if welmity_admin.whatsapp_live_owner() is not true then raise insufficient_privilege;end if;
 perform pg_advisory_xact_lock(28410,77);
 select to_jsonb(t) into strict old_values from welmity_admin.wa_campaign_controls t where singleton for update;
 update welmity_admin.wa_campaign_controls t set revision=revision+1,enabled=e,marketing=m,scheduled=s,stopped=h,maximum=n,per_hour=p
 where singleton and revision=v returning to_jsonb(t) into new_values;
 if not found then raise serialization_failure;end if;
 insert into welmity_admin.whatsapp_live_configuration_events(actor_id,revision,setting,previous_value,new_value)
 select current_setting('welmity.whatsapp_actor')::uuid,v+1,'campaign.'||k,old_values->k,new_values->k from jsonb_object_keys(new_values) k where k<>'revision' and old_values->k is distinct from new_values->k;
end $$;
revoke all on function welmity_admin.wa_campaign_control_change(integer,boolean,boolean,boolean,boolean,integer,integer) from public,anon,authenticated,service_role;
grant execute on function welmity_admin.wa_campaign_control_change(integer,boolean,boolean,boolean,boolean,integer,integer) to welmity_admin_runtime;

-- Preserve the draft schema and its revision guard. Only one execution per campaign.
create table welmity_admin.wa_campaign_runs (
 campaign_id uuid primary key,owner_id uuid not null,review_id uuid not null unique,revision integer not null,
 state text not null check(state in ('scheduled','queued','running','paused','cancelled','completed','completed_with_failures','failed')),
 due timestamptz not null,created_at timestamptz not null default clock_timestamp(),updated_at timestamptz not null default clock_timestamp(),
 unique(owner_id,campaign_id,review_id),foreign key(owner_id,campaign_id) references welmity_admin.whatsapp_campaigns(owner_id,id),
 foreign key(owner_id,review_id) references welmity_admin.wa_campaign_reviews(owner_id,id)
);
create table welmity_admin.wa_campaign_jobs (
 id uuid primary key default gen_random_uuid(),owner_id uuid not null,campaign_id uuid not null,review_id uuid not null,recipient_id uuid not null,
 state text not null default 'queued' check(state in ('queued','leased','reserved','accepted','failed','excluded','cancelled','uncertain')),
 attempts integer not null default 0 check(attempts between 0 and 3),lease uuid,expires timestamptz,available timestamptz not null,
 request_id uuid unique references welmity_admin.whatsapp_live_dispatch(request_id),error text,
 created_at timestamptz not null default clock_timestamp(),updated_at timestamptz not null default clock_timestamp(),
 foreign key(owner_id,campaign_id,review_id) references welmity_admin.wa_campaign_runs(owner_id,campaign_id,review_id),
 foreign key(review_id,recipient_id) references welmity_admin.wa_campaign_review_rows(review_id,recipient_id),unique(campaign_id,recipient_id)
);
create index on welmity_admin.wa_campaign_jobs(state,available,expires);
create index on welmity_admin.wa_campaign_jobs(campaign_id,state);
create table welmity_admin.wa_campaign_history (
 owner_id uuid not null,campaign_id uuid not null,revision integer not null,previous text,state text not null,reason text not null,
 recorded_at timestamptz not null default clock_timestamp(),foreign key(owner_id,campaign_id) references welmity_admin.whatsapp_campaigns(owner_id,id)
);
create index on welmity_admin.wa_campaign_history(campaign_id,recorded_at desc);
create table welmity_admin.wa_campaign_exports (
 owner_id uuid not null,campaign_id uuid not null,review_id uuid not null,
 members integer not null check(members between 0 and 5000),recorded_at timestamptz not null default clock_timestamp(),
 foreign key(owner_id,campaign_id,review_id) references welmity_admin.wa_campaign_runs(owner_id,campaign_id,review_id)
);
create index on welmity_admin.wa_campaign_exports(campaign_id,recorded_at desc);
do $$ declare t text;
begin
 foreach t in array array['wa_campaign_history','wa_campaign_jobs','wa_campaign_runs','wa_campaign_exports'] loop
  execute format('alter table welmity_admin.%I enable row level security',t);
  execute format('revoke all on welmity_admin.%I from public,anon,authenticated,service_role,welmity_admin_runtime',t);
  execute format('create policy campaign_owner on welmity_admin.%I to welmity_admin_runtime using (welmity_admin.whatsapp_live_owner() and owner_id::text=current_setting(''welmity.whatsapp_actor'',true))',t);
  execute format('grant select,insert on welmity_admin.%I to welmity_admin_runtime',t);
 end loop;
end $$;
grant update(state,updated_at) on welmity_admin.wa_campaign_runs to welmity_admin_runtime;
grant update(state,attempts,lease,expires,available,request_id,error,updated_at) on welmity_admin.wa_campaign_jobs to welmity_admin_runtime;
create function welmity_admin.wa_campaign_run_guard() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_table_name='whatsapp_campaigns' then
  if exists(select from welmity_admin.wa_campaign_runs where campaign_id=old.id) then raise serialization_failure;end if;
  return new;
 end if;
 if tg_op='INSERT' then
  if not exists(select from welmity_admin.wa_campaign_reviews r join welmity_admin.whatsapp_campaigns c on c.id=r.campaign_id and c.revision=r.revision
   where r.id=new.review_id and c.id=new.campaign_id and r.owner_id=new.owner_id and c.revision=new.revision and r.recorded_at>clock_timestamp()-interval '15 minutes'
   and ((c.intended_at is null and new.state='queued') or (new.state='scheduled' and c.intended_at=new.due and new.due>clock_timestamp()))) then raise serialization_failure;end if;
 elsif not ((old.state in ('scheduled','queued','running') and new.state in ('paused','cancelled','failed')) or
  (old.state in ('scheduled','queued') and new.state='running' and old.due<=clock_timestamp()) or
  (old.state='paused' and new.state in ('scheduled','queued','cancelled')) or
  (old.state='running' and new.state in ('completed','completed_with_failures')) or
  (pg_trigger_depth()>1 and old.state in ('paused','completed','completed_with_failures') and new.state in ('completed','completed_with_failures'))) then raise serialization_failure;
 end if;
 new.updated_at=clock_timestamp();
 insert into welmity_admin.wa_campaign_history(owner_id,campaign_id,revision,previous,state,reason)
 values(new.owner_id,new.campaign_id,new.revision,coalesce(old.state,'ready'),new.state,coalesce(nullif(current_setting('welmity.campaign_reason',true),''),'worker'));
 return new;
end $$;
revoke all on function welmity_admin.wa_campaign_run_guard() from public,anon,authenticated,service_role,welmity_admin_runtime;
create trigger wa_run_guard before insert or update on welmity_admin.wa_campaign_runs for each row execute function welmity_admin.wa_campaign_run_guard();
create trigger wa_freeze before update on welmity_admin.whatsapp_campaigns for each row execute function welmity_admin.wa_campaign_run_guard();