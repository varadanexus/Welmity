-- Operational cases inherit the canonical enquiry's expiry and locked revision.
alter table welmity_admin.patient_coordination_cases
 add column stage text not null default 'planning' check(stage in ('planning','coordination','follow_up','completed','cancelled')),
 add column coordinator uuid references welmity_admin.users(id),
 add column next_action text check(length(next_action) between 1 and 300),
 add column due_at timestamptz,
 add column updated_at timestamptz not null default now(),
 add column closed_at timestamptz;
update welmity_admin.patient_coordination_cases set coordinator=created_by,next_action='Review patient request';
alter table welmity_admin.patient_coordination_cases alter column coordinator set not null,
 add constraint patient_case_closure check((stage in ('completed','cancelled'))=(closed_at is not null) and
 (case when closed_at is null then next_action is not null else next_action is null and due_at is null end));
grant update(stage,coordinator,next_action,due_at,updated_at,closed_at) on welmity_admin.patient_coordination_cases to welmity_admin_runtime;
create index patient_work_queue on welmity_admin.patient_coordination_cases(coordinator,due_at) where closed_at is null;
alter table welmity_admin.lead_activity drop constraint lead_activity_action_check,
 add constraint lead_activity_action_check check(action in ('assign','status','priority','schedule','complete','note','proposal','convert','archive','restore','case','call','handoff'));