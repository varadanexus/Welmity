-- Owner attribution remains in audit.actor_id. Affected account is audit.target for policy-alerts only.
-- A private, invoker-security view normalizes the recipient without rewriting historical audit rows.
create view welmity_admin.admin_alert_event_scope with (security_invoker=true) as
 select id,actor_id,action,created_at,actor_id::text as recipient_id
 from welmity_admin.audit
 where module='users' and action in ('device_unrecognized_login','mfa_activated','mfa_deactivated','mfa_challenge_exhausted','device_registered','device_removed','session_revoked_other','session_revoked_others')
 union all
 select id,actor_id,action,created_at,target as recipient_id
 from welmity_admin.audit
 where module='policy-alerts' and action in ('mfa_role_policy_changed','session_role_policy_changed') and actor_id::text<>target;
revoke all on welmity_admin.admin_alert_event_scope from public,anon,authenticated;
grant select on welmity_admin.admin_alert_event_scope to welmity_admin_runtime;
-- Existing preferences remain unchanged; new kinds are opt-in.
alter table welmity_admin.admin_alert_simulation_policies drop constraint admin_alert_simulation_policies_kinds_check;
alter table welmity_admin.admin_alert_simulation_policies add constraint admin_alert_simulation_policies_kinds_check check(cardinality(kinds)<=10 and array_position(kinds,null) is null and kinds <@ array['device_unrecognized_login','mfa_activated','mfa_deactivated','mfa_challenge_exhausted','device_registered','device_removed','session_revoked_other','session_revoked_others','mfa_role_policy_changed','session_role_policy_changed']::text[]);
-- Shared claim and evaluation primary keys remain intact. Existing update policies are unchanged.
alter policy runtime_insert on welmity_admin.admin_alert_deliveries with check(status='claimed' and finished_at is null and exists(select 1 from welmity_admin.admin_alert_event_scope e where e.id=event_id and e.recipient_id=user_id::text));
alter policy runtime_insert on welmity_admin.admin_auto_alert_evaluations with check(exists(select 1 from welmity_admin.admin_alert_event_scope e where e.id=event_id and e.recipient_id=user_id::text));
