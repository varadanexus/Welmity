-- Additive correction after L14D.5 assignment/RBAC migration.
-- Coordinators may update only cases they are assigned, while managers and
-- owners retain oversight. Assignment changes are append-only and reasoned.
drop policy if exists case_owner_update on welmity_admin.patient_coordination_cases;
create policy case_update_runtime on welmity_admin.patient_coordination_cases
 for update to welmity_admin_runtime
 using (exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id
   where u.id::text=current_setting('welmity.lead_owner',true) and u.active and not u.must_change_password
    and (r.is_owner or r.permissions @> array['cases.view_all']::text[] or
      r.permissions @> array['cases.update']::text[] and coordinator=u.id)))
 with check (exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id
   where u.id::text=current_setting('welmity.lead_owner',true) and u.active and not u.must_change_password
    and (r.is_owner or r.permissions @> array['cases.assign']::text[] or
      r.permissions @> array['cases.update']::text[] and coordinator=u.id)));

create table welmity_admin.case_assignment_history(
 id uuid primary key default gen_random_uuid(),
 case_id uuid not null references welmity_admin.patient_coordination_cases(id) on delete cascade,
 previous_coordinator uuid references welmity_admin.users(id),
 new_coordinator uuid references welmity_admin.users(id),
 reason text not null check(length(reason) between 1 and 500),
 actor_id uuid not null references welmity_admin.users(id),
 created_at timestamptz not null default now()
);
create index case_assignment_history_queue on welmity_admin.case_assignment_history(case_id,created_at desc);
alter table welmity_admin.case_assignment_history enable row level security;
revoke all on welmity_admin.case_assignment_history from public,anon,authenticated,service_role;
grant select,insert on welmity_admin.case_assignment_history to welmity_admin_runtime;
create policy case_assignment_history_runtime on welmity_admin.case_assignment_history
 to welmity_admin_runtime using (exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id
   where u.id::text=current_setting('welmity.lead_owner',true) and u.active and not u.must_change_password
    and (r.is_owner or r.permissions @> array['cases.view_all']::text[] or r.permissions @> array['cases.assign']::text[])))
 with check(actor_id::text=current_setting('welmity.lead_owner',true));