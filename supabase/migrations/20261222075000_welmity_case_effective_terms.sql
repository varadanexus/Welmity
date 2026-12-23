-- case_dates executes as the caller. Cover effective conversions and a visible
-- case's bound version, never future versions or publication privileges.
create policy case_effective_terms on welmity_admin.case_policy
 for select to welmity_admin_runtime using (
 effective <= (now() at time zone 'UTC')::date and exists (
  select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id
  where u.id::text=current_setting('welmity.lead_owner',true)
   and u.active and not u.must_change_password and (
    (r.permissions && array['leads.view_all','leads.view_assigned']::text[] and 'leads.convert'=any(r.permissions))
    or (r.permissions && array['cases.update','cases.assign']::text[] and exists (
     select 1 from welmity_admin.patient_coordination_cases c
      where c.policy_version=case_policy.version and c.closed_at is null
       and (c.coordinator=u.id or 'cases.view_all'=any(r.permissions))))
   )
  )
 );