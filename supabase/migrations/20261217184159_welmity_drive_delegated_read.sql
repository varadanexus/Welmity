-- G9B.1: permit only the existing restricted server runtime to read the policy singleton
-- for a verified active, non-owner custom-session actor. No new grants, public access,
-- registry permission changes, owner policy changes, or Google Drive sharing changes.
-- The custom GUC is transaction-local and set by the trusted authenticated server only.
create policy drive_plan_delegated_read on welmity_admin.drive_policy_plan
 for select to welmity_admin_runtime using (
 singleton and exists (
  select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id
  where u.id::text=current_setting('welmity.drive_policy_reader',true)
    and u.active and not u.must_change_password and not r.is_owner
  )
 );
