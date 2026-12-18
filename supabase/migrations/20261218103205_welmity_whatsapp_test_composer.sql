-- WELMITY 2.8.4D: predefined test templates and draft references only.
-- No message bytes, real contact data, provider IDs, scheduling, or sends.
create table welmity_admin.whatsapp_test_templates (
 template_key text primary key check(template_key in ('welcome','callback','follow_up','partner_intro','closure')),
 enabled boolean not null default false,
 revision integer not null default 0 check(revision>=0),
 updated_by uuid references welmity_admin.users(id),
 updated_at timestamptz not null default now()
);
insert into welmity_admin.whatsapp_test_templates(template_key) values ('welcome'),('callback'),('follow_up'),('partner_intro'),('closure');
alter table welmity_admin.whatsapp_test_templates enable row level security;
revoke all on welmity_admin.whatsapp_test_templates from public, anon, authenticated, service_role, welmity_admin_runtime;
grant select on welmity_admin.whatsapp_test_templates to welmity_admin_runtime;
grant update(enabled,revision,updated_by,updated_at) on welmity_admin.whatsapp_test_templates to welmity_admin_runtime;
create policy whatsapp_test_template_read on welmity_admin.whatsapp_test_templates for select to welmity_admin_runtime using (exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id::text=current_setting('welmity.whatsapp_actor',true) and u.active and not u.must_change_password and r.is_owner));
create policy whatsapp_test_template_update on welmity_admin.whatsapp_test_templates for update to welmity_admin_runtime using (exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id::text=current_setting('welmity.whatsapp_actor',true) and u.active and not u.must_change_password and r.is_owner)) with check (updated_by::text=current_setting('welmity.whatsapp_actor',true) and exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id::text=current_setting('welmity.whatsapp_actor',true) and u.active and not u.must_change_password and r.is_owner));
create table welmity_admin.whatsapp_test_drafts (
 id uuid primary key default gen_random_uuid(),
 conversation_id uuid not null references welmity_admin.whatsapp_conversations(id),
 template_key text not null references welmity_admin.whatsapp_test_templates(template_key),
 template_revision integer not null check(template_revision>=0),
 template_version integer not null default 1 check(template_version=1),
 created_by uuid not null references welmity_admin.users(id),
 created_at timestamptz not null default now(),
 discarded_at timestamptz,
 discarded_by uuid references welmity_admin.users(id),
 check((discarded_at is null)=(discarded_by is null)),
 check(discarded_at is null or discarded_at>=created_at)
);
create unique index whatsapp_test_one_draft on welmity_admin.whatsapp_test_drafts(conversation_id) where discarded_at is null;
create index whatsapp_test_drafts_conversation on welmity_admin.whatsapp_test_drafts(conversation_id);
create index whatsapp_test_drafts_template on welmity_admin.whatsapp_test_drafts(template_key);
create index whatsapp_test_drafts_creator on welmity_admin.whatsapp_test_drafts(created_by);
create index whatsapp_test_drafts_discarder on welmity_admin.whatsapp_test_drafts(discarded_by);
create index whatsapp_test_templates_updater on welmity_admin.whatsapp_test_templates(updated_by);
alter table welmity_admin.whatsapp_test_drafts enable row level security;
revoke all on welmity_admin.whatsapp_test_drafts from public, anon, authenticated, service_role, welmity_admin_runtime;
grant select on welmity_admin.whatsapp_test_drafts to welmity_admin_runtime;
grant insert(conversation_id,template_key,template_revision,created_by) on welmity_admin.whatsapp_test_drafts to welmity_admin_runtime;
grant update(discarded_at,discarded_by) on welmity_admin.whatsapp_test_drafts to welmity_admin_runtime;
create policy whatsapp_test_draft_read on welmity_admin.whatsapp_test_drafts for select to welmity_admin_runtime using (exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id::text=current_setting('welmity.whatsapp_actor',true) and u.active and not u.must_change_password and r.is_owner));
create policy whatsapp_test_draft_insert on welmity_admin.whatsapp_test_drafts for insert to welmity_admin_runtime with check (
 created_by::text=current_setting('welmity.whatsapp_actor',true) and discarded_at is null and discarded_by is null and template_version=1
 and exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id::text=current_setting('welmity.whatsapp_actor',true) and u.active and not u.must_change_password and r.is_owner)
 and exists(select 1 from welmity_admin.whatsapp_test_templates t where t.template_key=whatsapp_test_drafts.template_key and t.enabled and t.revision=whatsapp_test_drafts.template_revision)
 and exists(select 1 from welmity_admin.whatsapp_conversations c where c.id=whatsapp_test_drafts.conversation_id and c.contact_id is not null and c.status in ('open','waiting'))
);
create policy whatsapp_test_draft_discard on welmity_admin.whatsapp_test_drafts for update to welmity_admin_runtime using (discarded_at is null and exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id::text=current_setting('welmity.whatsapp_actor',true) and u.active and not u.must_change_password and r.is_owner)) with check (discarded_at is not null and discarded_by::text=current_setting('welmity.whatsapp_actor',true) and exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id::text=current_setting('welmity.whatsapp_actor',true) and u.active and not u.must_change_password and r.is_owner));
