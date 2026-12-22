-- Keep request identity, four legacy stages, consent and expiry canonical.
alter table welmity_admin.amity_live_enquiries
 add column assigned_to uuid references welmity_admin.users(id),
 add column priority text not null default 'normal' check(priority in ('normal','high','urgent')),
 add column follow_at timestamptz,
 add column archived_at timestamptz,
 add column proposal_at timestamptz;
grant update(assigned_to,priority,follow_at,archived_at,proposal_at)
 on welmity_admin.amity_live_enquiries to welmity_admin_runtime;
create index live_lead_queue on welmity_admin.amity_live_enquiries(assigned_to,status,follow_at) where archived_at is null;

-- No clinical data or synthetic TEST-CASE references. The enquiry is also
-- the authoritative contact-directory record. Nothing extends its expiry.
create table welmity_admin.patient_coordination_cases(
 id uuid primary key default gen_random_uuid(),
 enquiry uuid not null unique references welmity_admin.amity_live_enquiries(reference) on delete cascade,
 created_by uuid not null references welmity_admin.users(id),
 created_at timestamptz not null default now()
);
create table welmity_admin.lead_activity(
 id uuid primary key default gen_random_uuid(),
 enquiry uuid not null references welmity_admin.amity_live_enquiries(reference) on delete cascade,
 actor_id uuid not null references welmity_admin.users(id),
 action text not null check(action in ('assign','status','priority','schedule','complete','note','proposal','convert','archive','restore')),
 detail text not null check(length(detail) between 1 and 2000),
 created_at timestamptz not null default now()
);
create index lead_activity_timeline on welmity_admin.lead_activity(enquiry,created_at desc);
alter table welmity_admin.patient_coordination_cases enable row level security;
alter table welmity_admin.lead_activity enable row level security;
revoke all on welmity_admin.patient_coordination_cases,welmity_admin.lead_activity from public,anon,authenticated,service_role,welmity_admin_runtime;
grant select,insert on welmity_admin.patient_coordination_cases,welmity_admin.lead_activity to welmity_admin_runtime;
create policy lead_history_owner on welmity_admin.lead_activity to welmity_admin_runtime
 using (exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id
 where u.id::text=current_setting('welmity.lead_owner',true) and u.active and not u.must_change_password and r.is_owner))
 with check (actor_id::text=current_setting('welmity.lead_owner',true) and exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id=actor_id and u.active and not u.must_change_password and r.is_owner));
create policy coordination_owner on welmity_admin.patient_coordination_cases to welmity_admin_runtime
 using (exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id
 where u.id::text=current_setting('welmity.lead_owner',true) and u.active and not u.must_change_password and r.is_owner))
 with check (created_by::text=current_setting('welmity.lead_owner',true) and exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id=created_by and u.active and not u.must_change_password and r.is_owner));