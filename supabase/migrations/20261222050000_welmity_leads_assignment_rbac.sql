-- L14D.5 additive assignment history and runtime RLS context.
-- Replace the legacy broad enquiry policy with operation-specific policies.
-- Intake still inserts through the private runtime, while reads and updates
-- are scoped to the authenticated actor's assignment and role permissions.
drop policy if exists amity_live_enquiries_runtime on welmity_admin.amity_live_enquiries;
create policy amity_live_enquiries_intake on welmity_admin.amity_live_enquiries
 for insert to welmity_admin_runtime with check (true);
create policy amity_live_enquiries_read_runtime on welmity_admin.amity_live_enquiries
 for select to welmity_admin_runtime using (
  exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id
   where u.id::text=current_setting('welmity.lead_owner',true)
    and u.active and not u.must_change_password
    and (r.is_owner or r.permissions @> array['leads.view_all']::text[] or
      (r.permissions @> array['leads.view_assigned']::text[] and assigned_to=u.id)))
 );
create policy amity_live_enquiries_update_runtime on welmity_admin.amity_live_enquiries
 for update to welmity_admin_runtime using (
  exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id
   where u.id::text=current_setting('welmity.lead_owner',true)
    and u.active and not u.must_change_password
    and (r.is_owner or r.permissions @> array['leads.view_all']::text[] or
      (r.permissions @> array['leads.view_assigned']::text[] and assigned_to=u.id)))
 ) with check (
  exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id
   where u.id::text=current_setting('welmity.lead_owner',true)
    and u.active and not u.must_change_password
    and (r.is_owner or r.permissions @> array['leads.view_all']::text[] or
      (r.permissions @> array['leads.assign']::text[] and assigned_to is not null) or
      (r.permissions @> array['leads.view_assigned']::text[] and assigned_to=u.id)))
 );
-- Expiry cleanup is performed by the existing owner-authorised server path;
-- do not grant broad runtime deletion through RLS.

create table welmity_admin.lead_assignment_history(
 id uuid primary key default gen_random_uuid(),
 enquiry uuid not null references welmity_admin.amity_live_enquiries(reference) on delete cascade,
 previous_assignee uuid references welmity_admin.users(id),
 new_assignee uuid references welmity_admin.users(id),
 reason text not null check(length(reason) between 1 and 500),
 actor_id uuid not null references welmity_admin.users(id),
 created_at timestamptz not null default now()
);
create index lead_assignment_history_queue on welmity_admin.lead_assignment_history(enquiry,created_at desc);
alter table welmity_admin.lead_assignment_history enable row level security;
revoke all on welmity_admin.lead_assignment_history from public,anon,authenticated,service_role;
grant select,insert on welmity_admin.lead_assignment_history to welmity_admin_runtime;
create policy lead_assignment_history_runtime on welmity_admin.lead_assignment_history to welmity_admin_runtime
 using(exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id
  where u.id::text=current_setting('welmity.lead_owner',true) and u.active and not u.must_change_password
   and (r.is_owner or r.permissions @> array['leads.audit']::text[] or r.permissions @> array['leads.assign']::text[])))
 with check(actor_id::text=current_setting('welmity.lead_owner',true));

drop policy if exists coordination_owner on welmity_admin.patient_coordination_cases;
create policy coordination_runtime on welmity_admin.patient_coordination_cases to welmity_admin_runtime
 using(exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id
  where u.id::text=current_setting('welmity.lead_owner',true) and u.active and not u.must_change_password
   and (r.is_owner or r.permissions @> array['cases.view_all']::text[] or coordinator::text=current_setting('welmity.lead_owner',true))))
 with check(exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id
  where u.id::text=current_setting('welmity.lead_owner',true) and u.active and not u.must_change_password
   and (r.is_owner or r.permissions @> array['cases.assign']::text[] or created_by::text=current_setting('welmity.lead_owner',true))));

drop policy if exists lead_history_owner on welmity_admin.lead_activity;
create policy lead_history_runtime on welmity_admin.lead_activity to welmity_admin_runtime
 using(exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id
  where u.id::text=current_setting('welmity.lead_owner',true) and u.active and not u.must_change_password
   and (r.is_owner or r.permissions @> array['leads.audit']::text[] or exists(select 1 from welmity_admin.amity_live_enquiries e where e.reference=enquiry and e.assigned_to=u.id))))
 with check(actor_id::text=current_setting('welmity.lead_owner',true));