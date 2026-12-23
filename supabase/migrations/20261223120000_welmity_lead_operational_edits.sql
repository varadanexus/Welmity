-- Prepared locally for WELMITY L14. Do not apply remotely without owner approval.
-- Original enquiry submission evidence remains in the canonical columns and
-- website_details. These fields are corrected operational contact data only.
alter table welmity_admin.amity_live_enquiries
  add column if not exists operational_details jsonb not null default '{}'::jsonb,
  add column if not exists operational_revision integer not null default 0 check (operational_revision >= 0);

do $$ begin
  alter table welmity_admin.amity_live_enquiries add constraint operational_details_shape check (
    jsonb_typeof(operational_details) = 'object'
    and octet_length(operational_details::text) <= 24576
  );
exception when duplicate_object then null; end $$;

create table if not exists welmity_admin.lead_operational_edit_history (
  id uuid primary key default gen_random_uuid(),
  enquiry uuid not null references welmity_admin.amity_live_enquiries(reference) on delete cascade,
  actor_id uuid not null references welmity_admin.users(id),
  previous_details jsonb not null,
  next_details jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists lead_operational_edit_history_enquiry on welmity_admin.lead_operational_edit_history(enquiry,created_at desc);

alter table welmity_admin.lead_operational_edit_history enable row level security;
revoke all on welmity_admin.lead_operational_edit_history from public,anon,authenticated,service_role,welmity_admin_runtime;
-- No direct runtime history writes. A failed history insert aborts the parent update.
grant select on welmity_admin.lead_operational_edit_history to welmity_admin_runtime;
drop policy if exists lead_operational_edit_history_runtime on welmity_admin.lead_operational_edit_history;
drop policy if exists lead_operational_edit_history_insert on welmity_admin.lead_operational_edit_history;
create policy lead_operational_edit_history_runtime on welmity_admin.lead_operational_edit_history
 for select to welmity_admin_runtime using (exists (
  select from welmity_admin.amity_live_enquiries e join welmity_admin.users u on u.id::text=current_setting('welmity.lead_owner',true)
  join welmity_admin.roles r on r.id=u.role_id
  where e.reference=lead_operational_edit_history.enquiry and e.expires_at>now() and u.active and not u.must_change_password
   and (r.is_owner or 'leads.audit'=any(r.permissions))));

create or replace function welmity_admin.log_operational_edit() returns trigger
 language plpgsql security definer set search_path=pg_catalog as $$
declare editor uuid;
begin
 if tg_op='INSERT' then
  if new.operational_details<>'{}'::jsonb or new.operational_revision<>0 then raise insufficient_privilege; end if;
  return new;
 end if;
 if pg_trigger_depth()>1 and old.expires_at<=now() and new.operational_details='{}'::jsonb
    and new.operational_revision=old.operational_revision then return new; end if;
 if new.operational_details=old.operational_details and new.operational_revision=old.operational_revision then return new; end if;
 select u.id into editor from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id
 where u.id::text=current_setting('welmity.lead_owner',true) and u.active and not u.must_change_password
 and u.qa_account=old.qa_record and (not u.qa_account or u.qa_status='active')
 and (r.is_owner or ('leads.update'=any(r.permissions) and ('leads.view_all'=any(r.permissions)
 or ('leads.view_assigned'=any(r.permissions) and old.assigned_to=u.id))));
 if editor is null or old.archived_at is not null or old.expires_at<=clock_timestamp()
 or new.revision<>old.revision+1 or new.operational_revision<>old.operational_revision+1
 or new.operational_details=old.operational_details then raise insufficient_privilege; end if;
 insert into welmity_admin.lead_operational_edit_history(enquiry,actor_id,previous_details,next_details)
 values(old.reference,editor,old.operational_details,new.operational_details);
 return new;
end $$;
revoke all on function welmity_admin.log_operational_edit() from public,anon,authenticated,service_role,welmity_admin_runtime;
create or replace trigger log_operational_edit before insert or update of operational_details,operational_revision,website_details
 on welmity_admin.amity_live_enquiries for each row execute function welmity_admin.log_operational_edit();
grant update(operational_details,operational_revision) on welmity_admin.amity_live_enquiries to welmity_admin_runtime;

-- Extend the existing expiry handler without changing case terms.
create or replace function welmity_admin.protect_case() returns trigger language plpgsql security definer set search_path=pg_catalog as $$
declare c welmity_admin.patient_coordination_cases%rowtype;
begin
 select * into c from welmity_admin.patient_coordination_cases where enquiry=old.reference for update;
 if not found then return old;end if;
 if c.remove_at<=now() then
  insert into welmity_admin.audit(actor_id,module,action,target) values(c.consent_by,'leads','case_term_elapsed',c.id::text);
  return old;
 end if;
 -- Strip corrections for retained cases, including non-website callbacks.
 if old.expires_at<=now() and old.operational_revision>0 then
  delete from welmity_admin.lead_operational_edit_history where enquiry=old.reference;
  update welmity_admin.amity_live_enquiries set operational_details='{}'::jsonb,revision=revision+1
   where reference=old.reference and operational_details<>'{}'::jsonb;
 end if;
 if old.expires_at<=now() and old.website_details is not null and not(old.website_details ? 'minimized') then
  update welmity_admin.amity_live_enquiries set website_details=jsonb_build_object('service',old.website_details->>'service','category',old.website_details->>'category','department',old.website_details->>'department','page','','preferences','{}'::jsonb,'consentVersion',old.consent_version,'minimized',true),revision=revision+1 where reference=old.reference;
  delete from welmity_admin.lead_activity where enquiry=old.reference and created_at<=old.expires_at and action='note';
 end if;
 return null;
end $$;
revoke all on function welmity_admin.protect_case() from public,anon,authenticated,service_role,welmity_admin_runtime;
