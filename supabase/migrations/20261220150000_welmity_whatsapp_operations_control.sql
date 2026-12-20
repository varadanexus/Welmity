-- Preserve all existing values. New enable flags are transparent to L11A.
alter table welmity_admin.whatsapp_live_release_control
 drop constraint whatsapp_live_release_control_daily_limit_check,
 drop constraint whatsapp_live_release_control_recipient_daily_limit_check,
 drop constraint whatsapp_live_release_control_check,
 add column master_enabled boolean not null default true,
 add column template_enabled boolean not null default true,
 add column inbound_attachments_enabled boolean not null default true,
 add column outbound_attachments_enabled boolean not null default true,
 add column daily_limit_enabled boolean not null default true,
 add column recipient_limit_enabled boolean not null default true,
 add column budget_enabled boolean not null default true,
 add constraint whatsapp_live_daily_range check(daily_limit between 1 and 100000),
 add constraint whatsapp_live_recipient_range check(recipient_daily_limit between 1 and 10000),
 add constraint whatsapp_live_limit_order check(not (daily_limit_enabled and recipient_limit_enabled) or recipient_daily_limit<=daily_limit);

create table welmity_admin.whatsapp_live_configuration_events (
 id bigint generated always as identity primary key,
 actor_id uuid not null references welmity_admin.users(id),
 recorded_at timestamptz not null default clock_timestamp(),
 revision integer not null,
 setting text not null,
 previous_value jsonb,
 new_value jsonb,
 outcome text not null default 'applied' check(outcome='applied')
);
create table welmity_admin.whatsapp_live_inbound_suppressed (
 provider_message_sid text primary key check(provider_message_sid ~ '^(SM|MM)[0-9a-fA-F]{32}$'),
 recorded_at timestamptz not null default clock_timestamp()
);
create index on welmity_admin.whatsapp_live_inbound_suppressed(recorded_at desc);
alter table welmity_admin.whatsapp_live_configuration_events enable row level security;
alter table welmity_admin.whatsapp_live_inbound_suppressed enable row level security;
revoke all on welmity_admin.whatsapp_live_configuration_events,welmity_admin.whatsapp_live_inbound_suppressed from public,anon,authenticated,service_role,welmity_admin_runtime;
grant select on welmity_admin.whatsapp_live_configuration_events to welmity_admin_runtime;
create policy whatsapp_configuration_owner_read on welmity_admin.whatsapp_live_configuration_events
 for select to welmity_admin_runtime using(welmity_admin.whatsapp_live_owner());

-- Only called after signature, account, recipient-address and envelope validation.
-- Row locks keep the decision stable through the webhook's storage transaction.
create function welmity_admin.whatsapp_live_inbound_admit(p_sid text,p_media_only boolean default false)
returns text language plpgsql security definer set search_path='' as $$
declare allowed boolean; cb boolean; media boolean;
begin
 if p_sid is null or p_sid !~ '^(SM|MM)[0-9a-fA-F]{32}$' then raise exception 'Invalid inbound reference'; end if;
 select master_enabled and inbound_enabled and real_contacts_enabled,inbound_attachments_enabled into allowed,media
 from welmity_admin.whatsapp_live_release_control where singleton for share;
 select inbound_enabled into cb from welmity_admin.whatsapp_live_callback_control where singleton for share;
 if allowed is null or cb is null then raise exception 'Inbound controls unavailable'; end if;
 if not (allowed and cb) then
  if not p_media_only then
   insert into welmity_admin.whatsapp_live_inbound_suppressed(provider_message_sid) values(p_sid) on conflict do nothing;
  end if;
  return 'paused';
 end if;
 if exists(select 1 from welmity_admin.whatsapp_live_inbound_suppressed where provider_message_sid=p_sid) then return 'paused'; end if;
 return case when media then 'media' else 'text' end;
end $$;

create function welmity_admin.whatsapp_live_inbound_paused_today()
returns bigint language sql stable security definer set search_path='' as $$
 select count(*) from welmity_admin.whatsapp_live_inbound_suppressed
 where welmity_admin.whatsapp_live_owner()
 and recorded_at>=date_trunc('day',now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata'
$$;

create function welmity_admin.whatsapp_live_save_controls(p_revision integer,p_values jsonb,p_confirm boolean)
returns integer language plpgsql security definer set search_path='' as $$
declare
 old_row welmity_admin.whatsapp_live_release_control%rowtype;
 v welmity_admin.whatsapp_live_release_control%rowtype;
 before_values jsonb; after_values jsonb;
 ff boolean; aid uuid; rev integer;
 keys text[]:=array['master_enabled','inbound_enabled','outbound_enabled','freeform_enabled','template_enabled',
  'inbound_attachments_enabled','outbound_attachments_enabled','daily_limit_enabled','recipient_limit_enabled','budget_enabled','daily_limit','recipient_daily_limit'];
begin
 if not welmity_admin.whatsapp_live_owner() then raise exception 'Owner required' using errcode='42501'; end if;
 if p_confirm is distinct from true or jsonb_typeof(p_values) is distinct from 'object'
 or not (p_values ?& keys) or p_values - keys <> '{}'::jsonb
 or exists(select 1 from jsonb_each(p_values) e where jsonb_typeof(e.value) <>
  case when e.key in ('daily_limit','recipient_daily_limit') then 'number' else 'boolean' end)
 then raise exception 'Invalid controls or confirmation' using errcode='PWO01'; end if;
 aid:=current_setting('welmity.whatsapp_actor')::uuid;
 perform pg_advisory_xact_lock(28410,77);
 select * into strict old_row from welmity_admin.whatsapp_live_release_control where singleton for update;
 if p_revision is distinct from old_row.revision then raise exception 'Stale controls' using errcode='PWO02'; end if;
 select freeform_enabled into strict ff from welmity_admin.whatsapp_live_inbox_control where singleton for update;
 v:=jsonb_populate_record(old_row,p_values);
 if v.daily_limit not between 1 and 100000 or v.recipient_daily_limit not between 1 and 10000
 or (v.daily_limit_enabled and v.recipient_limit_enabled and v.recipient_daily_limit>v.daily_limit)
 then raise exception 'Invalid limits' using errcode='PWO01'; end if;
 before_values:=to_jsonb(old_row)||jsonb_build_object('freeform_enabled',ff);
 after_values:=to_jsonb(v)||jsonb_build_object('freeform_enabled',p_values->'freeform_enabled');
 if before_values=after_values then return old_row.revision; end if;
 update welmity_admin.whatsapp_live_release_control set
  master_enabled=v.master_enabled, inbound_enabled=v.inbound_enabled, outbound_enabled=v.outbound_enabled,
  template_enabled=v.template_enabled, inbound_attachments_enabled=v.inbound_attachments_enabled,
  outbound_attachments_enabled=v.outbound_attachments_enabled, daily_limit_enabled=v.daily_limit_enabled,
  recipient_limit_enabled=v.recipient_limit_enabled, budget_enabled=v.budget_enabled,
  daily_limit=v.daily_limit,recipient_daily_limit=v.recipient_daily_limit,
  revision=revision+1,updated_at=clock_timestamp() where singleton returning revision into rev;
 update welmity_admin.whatsapp_live_inbox_control set freeform_enabled=(p_values->>'freeform_enabled')::boolean where singleton;
 if v.inbound_enabled is distinct from old_row.inbound_enabled then
  update welmity_admin.whatsapp_live_callback_control set inbound_enabled=v.inbound_enabled,
   revision=revision+1,updated_at=clock_timestamp() where singleton and inbound_enabled is distinct from v.inbound_enabled;
 end if;
 insert into welmity_admin.whatsapp_live_configuration_events(actor_id,revision,setting,previous_value,new_value)
 select aid,rev,k,before_values->k,after_values->k from unnest(keys) k where before_values->k is distinct from after_values->k;
 return rev;
end $$;

-- Identity and all applicable limits are checked before every INSERT, including old callers.
create function welmity_admin.whatsapp_live_dispatch_policy_guard()
returns trigger language plpgsql security definer set search_path='' as $$
declare ctl welmity_admin.whatsapp_live_release_control%rowtype;
begin
 if current_setting('transaction_isolation')<>'read committed' then raise exception 'Unsupported isolation' using errcode='PWB01'; end if;
 perform pg_advisory_xact_lock(28410,77);
 select * into strict ctl from welmity_admin.whatsapp_live_release_control where singleton;
 if not (ctl.master_enabled and ctl.outbound_enabled and ctl.real_contacts_enabled)
 or (new.message_type='template' and not ctl.template_enabled)
 then raise exception 'Dispatch paused' using errcode='PWO03'; end if;
 if ctl.daily_limit_enabled and (select count(*) from welmity_admin.whatsapp_live_dispatch where dispatch_day=new.dispatch_day)>=ctl.daily_limit
 then raise exception 'Global daily limit reached' using errcode='PWO04'; end if;
 if ctl.recipient_limit_enabled and (select count(*) from welmity_admin.whatsapp_live_dispatch where dispatch_day=new.dispatch_day and recipient_id=new.recipient_id)>=ctl.recipient_daily_limit
 then raise exception 'Recipient daily limit reached' using errcode='PWO05'; end if;
 return new;
end $$;
create trigger whatsapp_live_dispatch_policy_guard before insert on welmity_admin.whatsapp_live_dispatch
 for each row execute function welmity_admin.whatsapp_live_dispatch_policy_guard();

-- Do not affect already-issued provider proofs or inbound history. Protect new
-- attachment binds even if an older caller reaches the shared bind RPC.
create function welmity_admin.whatsapp_live_attachment_bind_gate()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.state='sent' and old.state<>'sent' then
  if not exists(select 1 from welmity_admin.whatsapp_live_release_control
   where singleton and master_enabled and outbound_enabled and outbound_attachments_enabled)
  then raise exception 'Outbound attachment dispatch paused' using errcode='PWO03'; end if;
 end if;
 return new;
end $$;
revoke all on function welmity_admin.whatsapp_live_attachment_bind_gate() from public,anon,authenticated,service_role,welmity_admin_runtime;
create trigger whatsapp_live_attachment_bind_gate before update on welmity_admin.whatsapp_outbound_uploads
 for each row when (new.state='sent' and old.state<>'sent') execute function welmity_admin.whatsapp_live_attachment_bind_gate();

-- Old webhook builds must also fail closed on new operational pauses, even
-- though only the new build can acknowledge and account for suppression.
create function welmity_admin.whatsapp_live_inbound_insert_gate()
returns trigger language plpgsql security definer set search_path='' as $$
declare enabled boolean;
begin
 select master_enabled into enabled from welmity_admin.whatsapp_live_release_control where singleton for share;
 if enabled is distinct from true then raise exception 'Live inbound paused' using errcode='PWO03'; end if;
 return new;
end $$;
revoke all on function welmity_admin.whatsapp_live_inbound_insert_gate() from public,anon,authenticated,service_role,welmity_admin_runtime;
create trigger whatsapp_live_inbound_insert_gate before insert on welmity_admin.whatsapp_live_callback_receipts
 for each row when (new.kind='inbound') execute function welmity_admin.whatsapp_live_inbound_insert_gate();

-- Keep the existing current-month ledger and frozen rates. A current-month policy
-- is required even with enforcement off so every reservation remains priced.
create or replace function welmity_admin.whatsapp_live_budget_check(p_type text)
returns void language plpgsql security definer set search_path='' as $$
declare
 m date:=date_trunc('month',now() at time zone 'Asia/Kolkata')::date;
 b welmity_admin.whatsapp_live_monthly_budgets%rowtype;
 used numeric; enforce boolean;
begin
 if not welmity_admin.whatsapp_live_owner() then raise exception 'Owner required' using errcode='42501'; end if;
 if current_setting('transaction_isolation')<>'read committed' or p_type is null or p_type not in ('template','freeform')
 then raise exception 'Invalid budget reservation' using errcode='PWB01'; end if;
 perform pg_advisory_xact_lock(28410,77);
 select budget_enabled into strict enforce from welmity_admin.whatsapp_live_release_control where singleton;
 select * into b from welmity_admin.whatsapp_live_monthly_budgets where month_start=m;
 if not found or (enforce and b.cap_units=0) then raise exception 'Monthly budget missing or paused' using errcode='PWB04'; end if;
 if not enforce then return; end if;
 select coalesce(sum(case when message_type='template' then b.template_units else b.freeform_units end),0)
 into used from welmity_admin.whatsapp_live_dispatch where dispatch_day>=m and dispatch_day<(m+interval '1 month')::date;
 if used+(case when p_type='template' then b.template_units else b.freeform_units end)>b.cap_units
 then raise exception 'Monthly budget exhausted' using errcode='PWB05'; end if;
end $$;

revoke all on function welmity_admin.whatsapp_live_save_controls(integer,jsonb,boolean),
 welmity_admin.whatsapp_live_dispatch_policy_guard(),welmity_admin.whatsapp_live_inbound_admit(text,boolean),
 welmity_admin.whatsapp_live_inbound_paused_today() from public,anon,authenticated,service_role,welmity_admin_runtime;
grant execute on function welmity_admin.whatsapp_live_save_controls(integer,jsonb,boolean),
 welmity_admin.whatsapp_live_inbound_admit(text,boolean),welmity_admin.whatsapp_live_inbound_paused_today() to welmity_admin_runtime;

-- The old budget RPC also records before/after values during mixed-version rollout.
create function welmity_admin.whatsapp_live_audit_budget()
returns trigger language plpgsql security definer set search_path='' as $$
declare before_values jsonb; after_values jsonb:=to_jsonb(new);
begin
 if tg_op='UPDATE' then before_values:=to_jsonb(old); end if;
 insert into welmity_admin.whatsapp_live_configuration_events(actor_id,revision,setting,previous_value,new_value)
 select new.updated_by,new.revision,'budget.'||new.month_start::text||'.'||k,before_values->k,after_values->k
 from unnest(array['cap_units','template_units','freeform_units']) k where before_values->k is distinct from after_values->k;
 return new;
end $$;
revoke all on function welmity_admin.whatsapp_live_audit_budget() from public,anon,authenticated,service_role,welmity_admin_runtime;
create trigger whatsapp_live_audit_budget after insert or update on welmity_admin.whatsapp_live_monthly_budgets
 for each row execute function welmity_admin.whatsapp_live_audit_budget();