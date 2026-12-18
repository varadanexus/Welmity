-- Phase 2.8.4M. Fixed offline rehearsal ledger. NOT a sending queue.
create table welmity_admin.whatsapp_dispatch_rehearsals (
 request_id uuid primary key,
 recipient_id uuid not null references welmity_admin.whatsapp_operational_recipients(id),
 recipient_revision integer not null check(recipient_revision>=0),
 policy_revision integer not null check(policy_revision>=0),
 purpose text not null check(purpose in ('enquiry_acknowledgement','callback_coordination','appointment_coordination','travel_coordination','partner_coordination')),
 outcome text not null check(outcome in ('accepted','rejected','uncertain')),
 data_class text not null default 'rehearsal' check(data_class='rehearsal'),
 provider_requests integer not null default 0 check(provider_requests=0),
 created_by uuid not null references welmity_admin.users(id),
 created_at timestamptz not null default now(),
 dispatch_day date not null default ((now() at time zone 'Asia/Kolkata')::date)
);
create index whatsapp_dispatch_rehearsal_daily on welmity_admin.whatsapp_dispatch_rehearsals(dispatch_day,recipient_id);
alter table welmity_admin.whatsapp_dispatch_rehearsals enable row level security;
revoke all on welmity_admin.whatsapp_dispatch_rehearsals from public,anon,authenticated,service_role,welmity_admin_runtime;
grant select on welmity_admin.whatsapp_dispatch_rehearsals to welmity_admin_runtime;
grant insert(request_id,recipient_id,recipient_revision,policy_revision,purpose,outcome,created_by) on welmity_admin.whatsapp_dispatch_rehearsals to welmity_admin_runtime;
create policy whatsapp_dispatch_rehearsal_read on welmity_admin.whatsapp_dispatch_rehearsals for select to welmity_admin_runtime using (
 exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id::text=current_setting('welmity.whatsapp_actor',true) and u.active and not u.must_change_password and r.is_owner)
);
create policy whatsapp_dispatch_rehearsal_insert on welmity_admin.whatsapp_dispatch_rehearsals for insert to welmity_admin_runtime with check (
 exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id::text=current_setting('welmity.whatsapp_actor',true) and u.active and not u.must_change_password and r.is_owner)
 and created_by::text=current_setting('welmity.whatsapp_actor',true) and data_class='rehearsal' and provider_requests=0
 and exists(select 1 from welmity_admin.whatsapp_operations_control p where p.singleton and p.mode='preparation' and p.revision=policy_revision and not p.live_enabled and not p.incoming_enabled and not p.real_contacts_enabled and p.planned_daily_limit>0)
 and exists(select 1 from welmity_admin.whatsapp_operational_recipients r where r.id=recipient_id and r.revision=recipient_revision and r.data_class='rehearsal' and not r.archived and r.consent_state='granted')
 and exists(select 1 from welmity_admin.whatsapp_webhook_rehearsal_receipts w group by w.run_id having count(*)=2)
);
create function welmity_admin.whatsapp_dispatch_rehearsal_guard() returns trigger language plpgsql security invoker set search_path='' as $$
declare p record; r record; d date;
begin
 perform pg_advisory_xact_lock(784392613);
 d := (now() at time zone 'Asia/Kolkata')::date;
 select mode,revision,live_enabled,incoming_enabled,real_contacts_enabled,planned_daily_limit,planned_recipient_limit into p from welmity_admin.whatsapp_operations_control where singleton for update;
 if not found or p.mode<>'preparation' or p.revision<>new.policy_revision or p.live_enabled or p.incoming_enabled or p.real_contacts_enabled or p.planned_daily_limit<=0 then raise exception 'Dispatch rehearsal policy changed or locked'; end if;
 select revision,archived,consent_state,data_class into r from welmity_admin.whatsapp_operational_recipients where id=new.recipient_id for update;
 if not found or r.revision<>new.recipient_revision or r.archived or r.consent_state<>'granted' or r.data_class<>'rehearsal' then raise exception 'Dispatch rehearsal recipient changed or permission unavailable'; end if;
 if not exists(select 1 from welmity_admin.whatsapp_webhook_rehearsal_receipts w group by w.run_id having count(*)=2) then raise exception 'Complete webhook rehearsal first'; end if;
 if new.dispatch_day<>d or new.created_at<>now() or new.provider_requests<>0 or new.data_class<>'rehearsal' then raise exception 'Invalid rehearsal metadata'; end if;
 if (select count(*) from welmity_admin.whatsapp_dispatch_rehearsals)>=100 or (select count(*) from welmity_admin.whatsapp_dispatch_rehearsals where dispatch_day=d)>=p.planned_daily_limit or (select count(*) from welmity_admin.whatsapp_dispatch_rehearsals where dispatch_day=d and recipient_id=new.recipient_id)>=p.planned_recipient_limit then raise exception 'Dispatch rehearsal limit reached'; end if;
 return new;
end;
$$;
revoke all on function welmity_admin.whatsapp_dispatch_rehearsal_guard() from public,anon,authenticated,service_role;
create trigger whatsapp_dispatch_rehearsal_guard before insert on welmity_admin.whatsapp_dispatch_rehearsals for each row execute function welmity_admin.whatsapp_dispatch_rehearsal_guard();
-- Append-only rehearsal evidence. No UPDATE, DELETE, external data, job or callback linkage.
