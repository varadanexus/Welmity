-- Additive; existing manual and legacy automatic password/recovery notices unchanged.
alter table welmity_admin.admin_alert_deliveries add column source text not null default 'manual' check(source in ('manual','automatic'));
create table welmity_admin.admin_auto_alert_settings (
 user_id uuid primary key references welmity_admin.users(id) on delete cascade,
 mode text not null default 'off' check(mode in ('off','observe','live')),
 version integer not null default 1 check(version>0),
 policy_version integer not null check(policy_version>=0),
 started_at timestamptz not null default clock_timestamp()
);
create table welmity_admin.admin_auto_alert_evaluations (
 event_id uuid primary key references welmity_admin.audit(id) on delete cascade,
 user_id uuid not null references welmity_admin.users(id) on delete cascade,
 mode text not null check(mode in ('observe','live')),
 decision text not null check(decision in ('would_send','suspended','event_disabled','already_claimed','cooldown','budget','outside_window','policy_changed','before_opt_in','live_disabled','claimed')),
 policy_version integer not null check(policy_version>=0),
 evaluated_at timestamptz not null default clock_timestamp(),
 check(mode='live' or decision<>'claimed')
);
create index admin_auto_alert_evaluations_user_time on welmity_admin.admin_auto_alert_evaluations(user_id,evaluated_at desc);
alter table welmity_admin.admin_auto_alert_settings enable row level security;
alter table welmity_admin.admin_auto_alert_evaluations enable row level security;
revoke all on welmity_admin.admin_auto_alert_settings,welmity_admin.admin_auto_alert_evaluations from public,anon,authenticated;
grant select,insert on welmity_admin.admin_auto_alert_settings,welmity_admin.admin_auto_alert_evaluations to welmity_admin_runtime;
grant update(mode,version,policy_version,started_at) on welmity_admin.admin_auto_alert_settings to welmity_admin_runtime;
create policy runtime_read on welmity_admin.admin_auto_alert_settings for select to welmity_admin_runtime using(true);
create policy runtime_insert on welmity_admin.admin_auto_alert_settings for insert to welmity_admin_runtime with check(true);
create policy runtime_update on welmity_admin.admin_auto_alert_settings for update to welmity_admin_runtime using(true) with check(true);
create policy runtime_read on welmity_admin.admin_auto_alert_evaluations for select to welmity_admin_runtime using(true);
create policy runtime_insert on welmity_admin.admin_auto_alert_evaluations for insert to welmity_admin_runtime with check(exists(select 1 from welmity_admin.audit a where a.id=event_id and a.actor_id=user_id and a.module='users' and a.action in ('device_unrecognized_login','mfa_activated','mfa_deactivated','mfa_challenge_exhausted','device_registered','device_removed','session_revoked_other','session_revoked_others')));
