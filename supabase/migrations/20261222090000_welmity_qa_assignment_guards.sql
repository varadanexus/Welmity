-- Additional restrictions only. Do not change the QA activation hold.
create policy qa_lead_writer on welmity_admin.amity_live_enquiries
 as restrictive for update to welmity_admin_runtime using (
 not qa_record or exists (
  select from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id
  where u.id::text=current_setting('welmity.lead_owner',true) and u.qa_account
   and u.active and u.qa_status='active' and not u.must_change_password and not r.is_owner
   and 'leads.update'=any(r.permissions)
 ));
create policy qa_case_reader on welmity_admin.patient_coordination_cases
 as restrictive for select to welmity_admin_runtime using (
 not qa_record or exists (
  select from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id
  where u.id::text=current_setting('welmity.lead_owner',true) and u.qa_account
   and u.active and u.qa_status='active' and not u.must_change_password and not r.is_owner
   and ('cases.view_all'=any(r.permissions) or
        (u.id=patient_coordination_cases.coordinator and 'cases.view_assigned'=any(r.permissions)))
 ));

create policy qa_enquiry_delete on welmity_admin.amity_live_enquiries
 as restrictive for delete to welmity_admin_runtime using (
 nullif(current_setting('welmity.lead_owner',true),'') is null
 or welmity_admin.lead_scope_matches(qa_record));

create function welmity_admin.qa_assignment_permission() returns trigger
 language plpgsql security invoker set search_path=pg_catalog as $$
declare recipient uuid; required text[];
begin
 if not new.qa_record then return new; end if;
 if tg_table_name='patient_coordination_cases' then
  recipient:=new.coordinator;
  required:=array['cases.view_assigned','cases.view_all'];
 else
  recipient:=new.assigned_to;
  required:=array['leads.view_assigned','leads.view_all'];
 end if;
 if recipient is not null and not exists (
  select from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id
  where u.id=recipient and u.qa_account and u.active and u.qa_status='active'
   and not u.must_change_password and not r.is_owner and r.permissions && required
 ) then raise exception 'Ineligible QA recipient' using errcode='42501'; end if;
 return new;
end $$;
revoke all on function welmity_admin.qa_assignment_permission() from public,anon,authenticated,service_role,welmity_admin_runtime;
create trigger qa_case_recipient before insert or update of coordinator on welmity_admin.patient_coordination_cases
 for each row execute function welmity_admin.qa_assignment_permission();
create trigger qa_lead_recipient before insert or update of assigned_to on welmity_admin.amity_live_enquiries
 for each row execute function welmity_admin.qa_assignment_permission();