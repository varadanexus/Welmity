-- L14D.5 permanent QA account metadata.  This migration creates no users and
-- contains no credentials.  QA is an explicit owner-controlled classification,
-- never inferred from an email address, display name or role.
alter table welmity_admin.users
  add column if not exists qa_account boolean not null default false,
  add column if not exists qa_mfa_exempt boolean not null default false,
  add column if not exists qa_status text not null default 'not_qa' check (qa_status in ('not_qa','active','suspended')),
  add column if not exists qa_created_at timestamptz,
  add column if not exists qa_created_by uuid references welmity_admin.users(id),
  add column if not exists last_login_at timestamptz;

alter table welmity_admin.users
  add constraint users_qa_metadata_consistent check (
    (qa_account and qa_status in ('active','suspended') and qa_created_at is not null and qa_created_by is not null)
    or (not qa_account and qa_mfa_exempt = false and qa_status = 'not_qa' and qa_created_at is null and qa_created_by is null)
  );

alter table welmity_admin.amity_live_enquiries
  add column if not exists qa_record boolean not null default false,
  add column if not exists qa_created_by uuid references welmity_admin.users(id);

alter table welmity_admin.patient_coordination_cases
  add column if not exists qa_record boolean not null default false;

create index if not exists users_qa_account_idx on welmity_admin.users(qa_account,qa_status);
create index if not exists live_enquiries_qa_record_idx on welmity_admin.amity_live_enquiries(qa_record,created_at);
create index if not exists cases_qa_record_idx on welmity_admin.patient_coordination_cases(qa_record,created_at);

-- Provisioning interlock. Do not enable QA logins until module isolation is accepted.
alter table welmity_admin.users add constraint qa_provisioning_hold
 check(not qa_account or (not active and qa_status='suspended' and not qa_mfa_exempt));

-- Restrict, never replace, the assignment and permission policies.
create function welmity_admin.lead_scope_matches(synthetic boolean) returns boolean
 language sql stable security invoker set search_path=pg_catalog as $$
 select exists(select from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id
   where u.id::text=current_setting('welmity.lead_owner',true) and u.active and not u.must_change_password
   and u.qa_account=synthetic and (not synthetic or (u.qa_status='active' and not r.is_owner)))
$$;
revoke all on function welmity_admin.lead_scope_matches(boolean) from public,anon,authenticated,service_role;
grant execute on function welmity_admin.lead_scope_matches(boolean) to welmity_admin_runtime;
create policy lead_scope_read on welmity_admin.amity_live_enquiries as restrictive for select to welmity_admin_runtime
 using(welmity_admin.lead_scope_matches(qa_record));
create policy lead_scope_write on welmity_admin.amity_live_enquiries as restrictive for update to welmity_admin_runtime
 using(welmity_admin.lead_scope_matches(qa_record)) with check(welmity_admin.lead_scope_matches(qa_record));
create policy lead_scope_create on welmity_admin.amity_live_enquiries as restrictive for insert to welmity_admin_runtime
 with check((not qa_record and nullif(current_setting('welmity.lead_owner',true),'') is null) or welmity_admin.lead_scope_matches(qa_record));
create policy case_scope on welmity_admin.patient_coordination_cases as restrictive to welmity_admin_runtime
 using(welmity_admin.lead_scope_matches(qa_record)) with check(welmity_admin.lead_scope_matches(qa_record));
create policy lead_assignment_scope on welmity_admin.lead_assignment_history as restrictive to welmity_admin_runtime
 using(exists(select from welmity_admin.amity_live_enquiries e where e.reference=enquiry));
create policy activity_scope on welmity_admin.lead_activity as restrictive to welmity_admin_runtime
 using(exists(select from welmity_admin.amity_live_enquiries e where e.reference=enquiry));
create policy case_assignment_scope on welmity_admin.case_assignment_history as restrictive to welmity_admin_runtime
 using(exists(select from welmity_admin.patient_coordination_cases c where c.id=case_id));

create function welmity_admin.check_record_scope() returns trigger language plpgsql set search_path=pg_catalog as $$
declare recipient uuid;
begin
 if tg_op='UPDATE' and new.qa_record is distinct from old.qa_record then
  raise exception 'Immutable record scope' using errcode='42501';
 end if;
 if tg_table_name='patient_coordination_cases' then
  recipient:=new.coordinator;
  if tg_op='INSERT' and not exists(select from welmity_admin.amity_live_enquiries e where e.reference=new.enquiry and e.qa_record=new.qa_record) then
   raise exception 'Invalid case scope' using errcode='42501';
  end if;
 else
  recipient:=new.assigned_to;
  if tg_op='INSERT' and new.qa_record then new.qa_created_by:=nullif(current_setting('welmity.lead_owner',true),'')::uuid; end if;
 end if;
 if recipient is not null and not exists(select from welmity_admin.users u where u.id=recipient and u.qa_account=new.qa_record and u.active and not u.must_change_password) then
  raise exception 'Invalid assignment' using errcode='42501';
 end if;
 return new;
end $$;
revoke all on function welmity_admin.check_record_scope() from public,anon,authenticated,service_role,welmity_admin_runtime;
create trigger lead_scope before insert or update of assigned_to,qa_record on welmity_admin.amity_live_enquiries for each row execute function welmity_admin.check_record_scope();
create trigger case_scope before insert or update of coordinator,qa_record on welmity_admin.patient_coordination_cases for each row execute function welmity_admin.check_record_scope();

-- Changing a security-sensitive QA classification revokes all sessions.
create or replace function welmity_admin.revoke_qa_sessions() returns trigger
language plpgsql security definer set search_path=pg_catalog,welmity_admin as $$
begin
  if old.qa_account is distinct from new.qa_account or old.qa_mfa_exempt is distinct from new.qa_mfa_exempt or old.qa_status is distinct from new.qa_status then
    delete from welmity_admin.sessions where user_id=new.id;
    insert into welmity_admin.audit(actor_id,module,action,target) values(nullif(current_setting('welmity.lead_owner',true),'')::uuid,'users','qa_security_classification_changed',new.id::text);
  end if;
  return new;
end $$;
revoke all on function welmity_admin.revoke_qa_sessions() from public,anon,authenticated,service_role,welmity_admin_runtime;
drop trigger if exists revoke_qa_sessions on welmity_admin.users;
create trigger revoke_qa_sessions after update on welmity_admin.users for each row execute function welmity_admin.revoke_qa_sessions();