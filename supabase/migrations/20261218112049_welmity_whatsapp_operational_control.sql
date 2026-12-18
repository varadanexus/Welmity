-- WELMITY 2.8.4I: real operational control plane and template references only.
-- No patient/recipient data, approved-template claim, outbound queue, or live activation.
create table welmity_admin.whatsapp_operations_control (
 singleton boolean primary key default true check(singleton),
 mode text not null default 'locked' check(mode in ('locked','preparation')),
 live_enabled boolean not null default false check(not live_enabled),
 incoming_enabled boolean not null default false check(not incoming_enabled),
 real_contacts_enabled boolean not null default false check(not real_contacts_enabled),
 planned_daily_limit integer not null default 0 check(planned_daily_limit between 0 and 25),
 planned_recipient_limit integer not null default 1 check(planned_recipient_limit between 1 and 3),
 revision integer not null default 0 check(revision>=0),
 updated_by uuid references welmity_admin.users(id),
 updated_at timestamptz,
 check(mode='preparation' or planned_daily_limit=0),
 check(planned_daily_limit=0 or planned_recipient_limit<=planned_daily_limit)
);
insert into welmity_admin.whatsapp_operations_control(singleton) values(true);
create table welmity_admin.whatsapp_operational_templates (
 purpose text primary key check(purpose in ('enquiry_acknowledgement','callback_coordination','appointment_coordination','travel_coordination','partner_coordination')),
 content_sid text unique check(content_sid is null or content_sid ~ '^HX[0-9a-f]{32}$'),
 provider_verified boolean not null default false check(not provider_verified),
 revision integer not null default 0 check(revision>=0),
 updated_by uuid references welmity_admin.users(id),
 updated_at timestamptz
);
insert into welmity_admin.whatsapp_operational_templates(purpose) values
 ('enquiry_acknowledgement'),('callback_coordination'),('appointment_coordination'),('travel_coordination'),('partner_coordination');
alter table welmity_admin.whatsapp_operations_control enable row level security;
alter table welmity_admin.whatsapp_operational_templates enable row level security;
revoke all on welmity_admin.whatsapp_operations_control,welmity_admin.whatsapp_operational_templates from public,anon,authenticated,service_role,welmity_admin_runtime;
grant select on welmity_admin.whatsapp_operations_control,welmity_admin.whatsapp_operational_templates to welmity_admin_runtime;
-- Live flags and verification flag deliberately have no UPDATE grant.
grant update(mode,planned_daily_limit,planned_recipient_limit,revision,updated_by,updated_at) on welmity_admin.whatsapp_operations_control to welmity_admin_runtime;
grant update(content_sid,revision,updated_by,updated_at) on welmity_admin.whatsapp_operational_templates to welmity_admin_runtime;
create policy whatsapp_ops_control_read on welmity_admin.whatsapp_operations_control for select to welmity_admin_runtime using (exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id::text=current_setting('welmity.whatsapp_actor',true) and u.active and not u.must_change_password and r.is_owner));
create policy whatsapp_ops_control_update on welmity_admin.whatsapp_operations_control for update to welmity_admin_runtime using (exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id::text=current_setting('welmity.whatsapp_actor',true) and u.active and not u.must_change_password and r.is_owner)) with check (exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id::text=current_setting('welmity.whatsapp_actor',true) and u.active and not u.must_change_password and r.is_owner) and updated_by::text=current_setting('welmity.whatsapp_actor',true) and not live_enabled and not incoming_enabled and not real_contacts_enabled);
create policy whatsapp_ops_template_read on welmity_admin.whatsapp_operational_templates for select to welmity_admin_runtime using (exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id::text=current_setting('welmity.whatsapp_actor',true) and u.active and not u.must_change_password and r.is_owner));
create policy whatsapp_ops_template_update on welmity_admin.whatsapp_operational_templates for update to welmity_admin_runtime using (exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id::text=current_setting('welmity.whatsapp_actor',true) and u.active and not u.must_change_password and r.is_owner)) with check (exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id::text=current_setting('welmity.whatsapp_actor',true) and u.active and not u.must_change_password and r.is_owner) and updated_by::text=current_setting('welmity.whatsapp_actor',true) and not provider_verified);
create policy whatsapp_ops_template_preparation_gate on welmity_admin.whatsapp_operational_templates as restrictive for update to welmity_admin_runtime using (
 exists(select 1 from welmity_admin.whatsapp_operations_control where singleton and mode='preparation' and not live_enabled)
) with check (
 exists(select 1 from welmity_admin.whatsapp_operations_control where singleton and mode='preparation' and not live_enabled)
);
-- Require monotonic revisions for owner changes, including direct runtime updates.
create function welmity_admin.whatsapp_operational_revision_guard() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if new.revision<>old.revision+1 or new.updated_at is null or new.updated_by is null or new.updated_by::text<>current_setting('welmity.whatsapp_actor',true) then
  raise exception 'Invalid operational revision';
 end if;
 return new;
end;
$$;
revoke all on function welmity_admin.whatsapp_operational_revision_guard() from public,anon,authenticated,service_role;
create trigger whatsapp_ops_control_revision before update on welmity_admin.whatsapp_operations_control for each row execute function welmity_admin.whatsapp_operational_revision_guard();
create trigger whatsapp_ops_template_revision before update on welmity_admin.whatsapp_operational_templates for each row execute function welmity_admin.whatsapp_operational_revision_guard();
