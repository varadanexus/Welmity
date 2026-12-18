-- WELMITY 2.8.4C: synthetic contact and conversation management only.
create table welmity_admin.whatsapp_contacts (
 id uuid primary key default gen_random_uuid(),
 test_reference text not null unique check(test_reference ~ '^WA-CT-[A-F0-9]{12}$'),
 category text not null check(category in ('patient_test','partner_test','general_test')),
 created_by uuid not null references welmity_admin.users(id),
 created_at timestamptz not null default now()
);
alter table welmity_admin.whatsapp_contacts enable row level security;
revoke all on welmity_admin.whatsapp_contacts from public, anon, authenticated, service_role, welmity_admin_runtime;
grant select on welmity_admin.whatsapp_contacts to welmity_admin_runtime;
grant insert(test_reference,category,created_by) on welmity_admin.whatsapp_contacts to welmity_admin_runtime;
create policy whatsapp_contact_owner_read on welmity_admin.whatsapp_contacts for select to welmity_admin_runtime using (
 exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id::text=current_setting('welmity.whatsapp_actor',true) and u.active and not u.must_change_password and r.is_owner)
);
create policy whatsapp_contact_owner_insert on welmity_admin.whatsapp_contacts for insert to welmity_admin_runtime with check (
 created_by::text=current_setting('welmity.whatsapp_actor',true) and exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id::text=current_setting('welmity.whatsapp_actor',true) and u.active and not u.must_change_password and r.is_owner)
);
create index whatsapp_contacts_creator on welmity_admin.whatsapp_contacts(created_by);
-- Nullable to preserve pre-existing synthetic phase-B entries; all new entries require contact_id.
alter table welmity_admin.whatsapp_conversations add column contact_id uuid references welmity_admin.whatsapp_contacts(id), add column revision integer not null default 0 check(revision>=0);
create index whatsapp_conversations_contact on welmity_admin.whatsapp_conversations(contact_id);
create unique index whatsapp_one_active_conversation on welmity_admin.whatsapp_conversations(contact_id) where status in ('open','waiting') and contact_id is not null;
grant insert(test_reference,contact_id,created_by) on welmity_admin.whatsapp_conversations to welmity_admin_runtime;
grant update(status,revision,updated_at) on welmity_admin.whatsapp_conversations to welmity_admin_runtime;
create policy whatsapp_conversation_owner_insert on welmity_admin.whatsapp_conversations for insert to welmity_admin_runtime with check (
 contact_id is not null and status='open' and revision=0 and created_by::text=current_setting('welmity.whatsapp_actor',true) and exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id::text=current_setting('welmity.whatsapp_actor',true) and u.active and not u.must_change_password and r.is_owner)
);
create policy whatsapp_conversation_owner_update on welmity_admin.whatsapp_conversations for update to welmity_admin_runtime using (
 exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id::text=current_setting('welmity.whatsapp_actor',true) and u.active and not u.must_change_password and r.is_owner)
) with check (
 exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id::text=current_setting('welmity.whatsapp_actor',true) and u.active and not u.must_change_password and r.is_owner)
);
-- No deletion, real-contact fields, free-form content, provider events, or external APIs.
