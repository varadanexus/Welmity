-- Only run by the guarded disposable clone runner after synthetic conversion.
begin;
set local search_path=welmity_admin,pg_catalog;
do $$
begin
 if current_database() !~ '^waqa_ui_[a-f0-9]{12}$' then raise exception 'Not disposable';end if;
 if not exists(select from whatsapp_live_unknown_contacts u join whatsapp_live_recipients r on u.recipient_id=r.id
  join whatsapp_live_conversations c on c.id=u.conversation_id and c.recipient_id=r.id and c.unknown_contact_id is null
  join whatsapp_live_messages m on m.conversation_id=c.id join whatsapp_live_callback_receipts cb on cb.provider_message_sid=m.provider_message_sid
  where u.state='converted' and u.phone_digest=r.phone_digest and r.details_ciphertext like 'v1.%' and u.provider_ciphertext like 'v1.%'
  and r.consent_state='not_recorded' and c.last_verified_inbound_at is null) then raise exception 'Reference or eligibility changed';end if;
 if exists(select from whatsapp_live_unknown_conversion_permits) then raise exception 'Permit leak';end if;
 if not exists(select from whatsapp_contact_activity where operation='created') or not exists(select from whatsapp_contact_activity where operation='profile')
  or exists(select from whatsapp_contact_activity a where to_jsonb(a)::text like '%Synthetic%') then raise exception 'Invalid audit';end if;
 if has_table_privilege('welmity_admin_runtime','whatsapp_contact_activity','INSERT,UPDATE,DELETE') or has_table_privilege('anon','whatsapp_contact_activity','SELECT') then raise exception 'Audit privilege';end if;
end $$;
set local role welmity_admin_runtime;
do $$
begin
 if exists(select from welmity_admin.wa_recovery) or exists(select from welmity_admin.wa_lifecycle_audit) or welmity_admin.wa_can('permanent') then raise exception 'Lifecycle RLS';end if;
 if has_table_privilege('welmity_admin_runtime','welmity_admin.wa_clearance','INSERT,UPDATE,DELETE') or has_table_privilege('welmity_admin_runtime','welmity_admin.wa_recovery','INSERT,UPDATE,DELETE') or has_table_privilege('welmity_admin_runtime','welmity_admin.wa_storage_queue','INSERT,UPDATE,DELETE') or has_table_privilege('welmity_admin_runtime','welmity_admin.wa_lifecycle_audit','UPDATE,DELETE') then raise exception 'Lifecycle grants';end if;
 if exists(select from welmity_admin.whatsapp_contact_activity) or exists(select from welmity_admin.whatsapp_live_recipients) or exists(select from welmity_admin.whatsapp_live_customer_profiles) then raise exception 'Owner RLS';end if;
 update welmity_admin.whatsapp_live_recipients set details_ciphertext=null;
 if found then raise exception 'Unauthorised write'; end if;
end $$;
rollback;
select 'CONTACT_SQL_COMPLETE';
