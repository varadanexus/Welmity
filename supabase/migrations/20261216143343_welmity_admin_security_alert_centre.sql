-- Additive: no changes to authentication, existing automatic security notices, or session expiry.
-- This local trial stores opt-in and at-most-once claims for manually requested additional alerts.
create table welmity_admin.admin_alert_preferences (
 user_id uuid primary key references welmity_admin.users(id) on delete cascade,
 manual_email_enabled boolean not null default false,
 updated_at timestamptz not null default clock_timestamp()
);
create table welmity_admin.admin_alert_deliveries (
 event_id uuid primary key references welmity_admin.audit(id) on delete cascade,
 user_id uuid not null references welmity_admin.users(id) on delete cascade,
 status text not null default 'claimed' check(status in ('claimed','provider_accepted','unknown','cancelled')),
 claimed_at timestamptz not null default clock_timestamp(),
 finished_at timestamptz,
 check ((status='claimed' and finished_at is null) or (status<>'claimed' and finished_at is not null))
);
create index admin_alert_deliveries_user_claimed on welmity_admin.admin_alert_deliveries(user_id,claimed_at desc);
alter table welmity_admin.admin_alert_preferences enable row level security;
alter table welmity_admin.admin_alert_deliveries enable row level security;
revoke all on welmity_admin.admin_alert_preferences,welmity_admin.admin_alert_deliveries from public,anon,authenticated;
grant select,insert on welmity_admin.admin_alert_preferences,welmity_admin.admin_alert_deliveries to welmity_admin_runtime;
grant update(manual_email_enabled,updated_at) on welmity_admin.admin_alert_preferences to welmity_admin_runtime;
grant update(status,finished_at) on welmity_admin.admin_alert_deliveries to welmity_admin_runtime;
create policy runtime_read on welmity_admin.admin_alert_preferences for select to welmity_admin_runtime using(true);
create policy runtime_insert on welmity_admin.admin_alert_preferences for insert to welmity_admin_runtime with check(true);
create policy runtime_update on welmity_admin.admin_alert_preferences for update to welmity_admin_runtime using(true) with check(true);
create policy runtime_read on welmity_admin.admin_alert_deliveries for select to welmity_admin_runtime using(true);
create policy runtime_insert on welmity_admin.admin_alert_deliveries for insert to welmity_admin_runtime with check(status='claimed' and finished_at is null and exists(select 1 from welmity_admin.audit a where a.id=event_id and a.actor_id=user_id and a.module='users' and a.action in ('device_unrecognized_login','mfa_activated','mfa_deactivated','mfa_challenge_exhausted','device_registered','device_removed','session_revoked_other','session_revoked_others')));
create policy runtime_finish on welmity_admin.admin_alert_deliveries for update to welmity_admin_runtime using(status='claimed') with check(status in ('provider_accepted','unknown','cancelled') and finished_at is not null);
