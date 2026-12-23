-- Permit owner-approved operational QA accounts without creating an MFA bypass.
-- QA remains explicit, synthetic-only, and excluded from unsupported workspaces.
alter table welmity_admin.users drop constraint if exists qa_provisioning_hold;
alter table welmity_admin.users add constraint qa_provisioning_hold check (
  not qa_account or (
    qa_status in ('active','suspended')
    and not qa_mfa_exempt
    and active = (qa_status = 'active')
  )
);

create or replace function welmity_admin.revoke_qa_sessions() returns trigger
language plpgsql security definer set search_path=pg_catalog,welmity_admin as $$
begin
  if old.qa_account is distinct from new.qa_account
     or old.qa_mfa_exempt is distinct from new.qa_mfa_exempt
     or old.qa_status is distinct from new.qa_status
     or old.active is distinct from new.active then
    delete from welmity_admin.sessions where user_id=new.id;
    insert into welmity_admin.audit(actor_id,module,action,target)
      values(nullif(current_setting('welmity.lead_owner',true),'')::uuid,'users',
        case when new.qa_account and new.active then 'qa_account_activated'
             when new.qa_account then 'qa_account_suspended'
             else 'qa_security_classification_changed' end,new.id::text);
  end if;
  return new;
end $$;