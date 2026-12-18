-- WELMITY 2.8.4E: synthetic incoming-event register only.
-- No real message bodies, phones, provider identifiers, or webhook data.
create table welmity_admin.whatsapp_test_inbound (
 id uuid primary key,
 conversation_id uuid not null references welmity_admin.whatsapp_conversations(id),
 fixture_key text not null check(fixture_key in ('acknowledged','callback_requested','follow_up_requested','closing_acknowledged')),
 created_by uuid not null references welmity_admin.users(id),
 received_at timestamptz not null default now(),
 read_at timestamptz,
 read_by uuid references welmity_admin.users(id),
 check((read_at is null)=(read_by is null)),
 check(read_at is null or read_at>=received_at)
);
create index whatsapp_test_inbound_conversation on welmity_admin.whatsapp_test_inbound(conversation_id,received_at desc,id);
create index whatsapp_test_inbound_unread on welmity_admin.whatsapp_test_inbound(conversation_id) where read_at is null;
create index whatsapp_test_inbound_creator on welmity_admin.whatsapp_test_inbound(created_by);
create index whatsapp_test_inbound_reader on welmity_admin.whatsapp_test_inbound(read_by);
alter table welmity_admin.whatsapp_test_inbound enable row level security;
revoke all on welmity_admin.whatsapp_test_inbound from public, anon, authenticated, service_role, welmity_admin_runtime;
grant select on welmity_admin.whatsapp_test_inbound to welmity_admin_runtime;
grant insert(id,conversation_id,fixture_key,created_by) on welmity_admin.whatsapp_test_inbound to welmity_admin_runtime;
grant update(read_at,read_by) on welmity_admin.whatsapp_test_inbound to welmity_admin_runtime;
create policy whatsapp_test_inbound_read on welmity_admin.whatsapp_test_inbound for select to welmity_admin_runtime using (exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id::text=current_setting('welmity.whatsapp_actor',true) and u.active and not u.must_change_password and r.is_owner));
create policy whatsapp_test_inbound_insert on welmity_admin.whatsapp_test_inbound for insert to welmity_admin_runtime with check (
 created_by::text=current_setting('welmity.whatsapp_actor',true) and read_at is null and read_by is null and exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id::text=current_setting('welmity.whatsapp_actor',true) and u.active and not u.must_change_password and r.is_owner)
 and exists(select 1 from welmity_admin.whatsapp_conversations c where c.id=whatsapp_test_inbound.conversation_id and c.contact_id is not null and c.status in ('open','waiting'))
);
create policy whatsapp_test_inbound_ack on welmity_admin.whatsapp_test_inbound for update to welmity_admin_runtime using (read_at is null and exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id::text=current_setting('welmity.whatsapp_actor',true) and u.active and not u.must_change_password and r.is_owner)) with check (read_at is not null and read_by::text=current_setting('welmity.whatsapp_actor',true) and exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id::text=current_setting('welmity.whatsapp_actor',true) and u.active and not u.must_change_password and r.is_owner));
