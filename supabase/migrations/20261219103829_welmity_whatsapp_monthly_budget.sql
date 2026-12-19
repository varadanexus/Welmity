-- L7B: estimated operating reservation budgets; no actual billing, no activation.
create table welmity_admin.whatsapp_live_monthly_budgets (
 month_start date primary key check(extract(day from month_start)=1),
 cap_units integer not null check(cap_units between 0 and 1000000000),
 template_units integer not null check(template_units between 1 and 10000000),
 freeform_units integer not null check(freeform_units between 1 and 10000000),
 revision integer not null check(revision>0),
 updated_by uuid not null references welmity_admin.users(id),
 updated_at timestamptz not null default now()
);
create table welmity_admin.whatsapp_live_budget_events (
 id uuid primary key default gen_random_uuid(),
 month_start date not null references welmity_admin.whatsapp_live_monthly_budgets(month_start),
 revision integer not null,
 cap_units integer not null,
 template_units integer not null,
 freeform_units integer not null,
 actor_id uuid not null references welmity_admin.users(id),
 recorded_at timestamptz not null default now(),
 unique(month_start,revision)
);
alter table welmity_admin.whatsapp_live_monthly_budgets enable row level security;
alter table welmity_admin.whatsapp_live_budget_events enable row level security;
revoke all on welmity_admin.whatsapp_live_monthly_budgets,welmity_admin.whatsapp_live_budget_events from public,anon,authenticated,service_role,welmity_admin_runtime;
grant select on welmity_admin.whatsapp_live_monthly_budgets,welmity_admin.whatsapp_live_budget_events to welmity_admin_runtime;
create policy whatsapp_live_budget_owner_read on welmity_admin.whatsapp_live_monthly_budgets for select to welmity_admin_runtime using(welmity_admin.whatsapp_live_owner());
create policy whatsapp_live_budget_events_owner_read on welmity_admin.whatsapp_live_budget_events for select to welmity_admin_runtime using(welmity_admin.whatsapp_live_owner());

-- Same dispatch lock as both live reservation routes. No other role can write budgets.
create function welmity_admin.whatsapp_live_save_budget(p_month date,p_revision integer,p_cap integer,p_template integer,p_freeform integer)
returns integer language plpgsql security definer set search_path='' as $fn$
declare
 m date:=(date_trunc('month',now() at time zone 'Asia/Kolkata'))::date;
 old_row welmity_admin.whatsapp_live_monthly_budgets%rowtype;
 next_revision integer;
 aid uuid;
begin
 if not welmity_admin.whatsapp_live_owner() then raise exception 'Owner required' using errcode='42501'; end if;
 if current_setting('transaction_isolation')<>'read committed' then raise exception 'Unsupported isolation' using errcode='PWB01'; end if;
 if p_month is distinct from m or p_revision is null or p_revision<0
 or p_cap is null or p_cap not between 0 and 1000000000
 or p_template is null or p_template not between 1 and 10000000
 or p_freeform is null or p_freeform not between 1 and 10000000
 then raise exception 'Invalid budget' using errcode='PWB01'; end if;
 aid:=current_setting('welmity.whatsapp_actor')::uuid;
 perform pg_advisory_xact_lock(28410,77);
 select * into old_row from welmity_admin.whatsapp_live_monthly_budgets where month_start=m for update;
 if p_revision<>coalesce(old_row.revision,0) then raise exception 'Stale budget' using errcode='PWB02'; end if;
 if old_row.revision is not null then
  if (old_row.template_units<>p_template or old_row.freeform_units<>p_freeform)
   and exists(select 1 from welmity_admin.whatsapp_live_dispatch where dispatch_day>=m and dispatch_day<(m+interval '1 month')::date)
  then raise exception 'Rates locked after first reservation' using errcode='PWB03'; end if;
  if old_row.cap_units=p_cap and old_row.template_units=p_template and old_row.freeform_units=p_freeform then
   return old_row.revision;
  end if;
 end if;
 next_revision:=p_revision+1;
 insert into welmity_admin.whatsapp_live_monthly_budgets(month_start,cap_units,template_units,freeform_units,revision,updated_by)
 values(m,p_cap,p_template,p_freeform,next_revision,aid)
 on conflict(month_start) do update set cap_units=excluded.cap_units,template_units=excluded.template_units,freeform_units=excluded.freeform_units,
 revision=excluded.revision,updated_by=excluded.updated_by,updated_at=now();
 insert into welmity_admin.whatsapp_live_budget_events(month_start,revision,cap_units,template_units,freeform_units,actor_id)
 values(m,next_revision,p_cap,p_template,p_freeform,aid);
 return next_revision;
end $fn$;
revoke all on function welmity_admin.whatsapp_live_save_budget(date,integer,integer,integer,integer) from public,anon,authenticated,service_role,welmity_admin_runtime;
grant execute on function welmity_admin.whatsapp_live_save_budget(date,integer,integer,integer,integer) to welmity_admin_runtime;

create function welmity_admin.whatsapp_live_budget_check(p_type text)
returns void language plpgsql security definer set search_path='' as $fn$
declare
 m date:=(date_trunc('month',now() at time zone 'Asia/Kolkata'))::date;
 b welmity_admin.whatsapp_live_monthly_budgets%rowtype;
 used numeric;
begin
 if not welmity_admin.whatsapp_live_owner() then raise exception 'Owner required' using errcode='42501'; end if;
 if current_setting('transaction_isolation')<>'read committed' or p_type is null or p_type not in ('template','freeform')
 then raise exception 'Invalid budget reservation' using errcode='PWB01'; end if;
 perform pg_advisory_xact_lock(28410,77);
 select * into b from welmity_admin.whatsapp_live_monthly_budgets where month_start=m;
 if not found or b.cap_units=0 then raise exception 'Monthly budget missing or paused' using errcode='PWB04'; end if;
 select coalesce(sum(case when message_type='template' then b.template_units else b.freeform_units end),0)
 into used from welmity_admin.whatsapp_live_dispatch
 where dispatch_day>=m and dispatch_day<(m+interval '1 month')::date;
 if used+(case when p_type='template' then b.template_units else b.freeform_units end)>b.cap_units
 then raise exception 'Estimated monthly budget reached' using errcode='PWB05'; end if;
end $fn$;
revoke all on function welmity_admin.whatsapp_live_budget_check(text) from public,anon,authenticated,service_role,welmity_admin_runtime;
grant execute on function welmity_admin.whatsapp_live_budget_check(text) to welmity_admin_runtime;

create function welmity_admin.whatsapp_live_budget_guard()
returns trigger language plpgsql security definer set search_path='' as $fn$
begin
 if new.dispatch_day is distinct from (now() at time zone 'Asia/Kolkata')::date then
  raise exception 'Invalid reservation date' using errcode='PWB01';
 end if;
 perform welmity_admin.whatsapp_live_budget_check(new.message_type);
 return new;
end $fn$;
revoke all on function welmity_admin.whatsapp_live_budget_guard() from public,anon,authenticated,service_role,welmity_admin_runtime;
create trigger whatsapp_live_budget_guard before insert on welmity_admin.whatsapp_live_dispatch
 for each row execute function welmity_admin.whatsapp_live_budget_guard();
