-- WELMITY 2.8.4F: simulated outbound lifecycle and append-only events.
-- No provider IDs, actual sends, scheduling, phone numbers or message bodies.
create table welmity_admin.whatsapp_test_outbound (
 id uuid primary key default gen_random_uuid(),
 draft_id uuid not null unique references welmity_admin.whatsapp_test_drafts(id),
 status text not null default 'queued' check(status in ('queued','accepted','delivered','read','failed')),
 revision integer not null default 0 check(revision>=0),
 created_by uuid not null references welmity_admin.users(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check(updated_at>=created_at)
);
create index whatsapp_test_outbound_status on welmity_admin.whatsapp_test_outbound(status,updated_at desc,id);
create index whatsapp_test_outbound_creator on welmity_admin.whatsapp_test_outbound(created_by);
alter table welmity_admin.whatsapp_test_outbound enable row level security;
revoke all on welmity_admin.whatsapp_test_outbound from public, anon, authenticated, service_role, welmity_admin_runtime;
grant select on welmity_admin.whatsapp_test_outbound to welmity_admin_runtime;
grant insert(draft_id,created_by) on welmity_admin.whatsapp_test_outbound to welmity_admin_runtime;
grant update(status,revision,updated_at) on welmity_admin.whatsapp_test_outbound to welmity_admin_runtime;
create policy whatsapp_test_outbound_read on welmity_admin.whatsapp_test_outbound for select to welmity_admin_runtime using (exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id::text=current_setting('welmity.whatsapp_actor',true) and u.active and not u.must_change_password and r.is_owner));
create policy whatsapp_test_outbound_create on welmity_admin.whatsapp_test_outbound for insert to welmity_admin_runtime with check (
 created_by::text=current_setting('welmity.whatsapp_actor',true) and status='queued' and revision=0 and exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id::text=current_setting('welmity.whatsapp_actor',true) and u.active and not u.must_change_password and r.is_owner)
 and exists(select 1 from welmity_admin.whatsapp_test_drafts d join welmity_admin.whatsapp_conversations c on c.id=d.conversation_id join welmity_admin.whatsapp_test_templates t on t.template_key=d.template_key where d.id=whatsapp_test_outbound.draft_id and d.discarded_at is null and c.contact_id is not null and c.status in ('open','waiting') and t.enabled and t.revision=d.template_revision)
);
create policy whatsapp_test_outbound_update on welmity_admin.whatsapp_test_outbound for update to welmity_admin_runtime using (exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id::text=current_setting('welmity.whatsapp_actor',true) and u.active and not u.must_change_password and r.is_owner)) with check (exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id::text=current_setting('welmity.whatsapp_actor',true) and u.active and not u.must_change_password and r.is_owner));
create table welmity_admin.whatsapp_test_delivery_events (
 id uuid primary key,
 outbound_id uuid not null references welmity_admin.whatsapp_test_outbound(id),
 previous_status text,
 status text not null check(status in ('queued','accepted','delivered','read','failed')),
 revision integer not null check(revision>=0),
 actor_id uuid not null references welmity_admin.users(id),
 occurred_at timestamptz not null default now(),
 unique(outbound_id,revision),
 check(case when previous_status is null then revision=0 and status='queued'
   else revision>0 and ((previous_status='queued' and status in ('accepted','failed')) or (previous_status='accepted' and status in ('delivered','failed')) or (previous_status='delivered' and status='read')) end)
);
create index whatsapp_test_delivery_events_actor on welmity_admin.whatsapp_test_delivery_events(actor_id);
alter table welmity_admin.whatsapp_test_delivery_events enable row level security;
revoke all on welmity_admin.whatsapp_test_delivery_events from public, anon, authenticated, service_role, welmity_admin_runtime;
grant select on welmity_admin.whatsapp_test_delivery_events to welmity_admin_runtime;
grant insert(id,outbound_id,previous_status,status,revision,actor_id) on welmity_admin.whatsapp_test_delivery_events to welmity_admin_runtime;
create policy whatsapp_test_delivery_event_read on welmity_admin.whatsapp_test_delivery_events for select to welmity_admin_runtime using (exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id::text=current_setting('welmity.whatsapp_actor',true) and u.active and not u.must_change_password and r.is_owner));
create policy whatsapp_test_delivery_event_insert on welmity_admin.whatsapp_test_delivery_events for insert to welmity_admin_runtime with check (
 actor_id::text=current_setting('welmity.whatsapp_actor',true) and exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id::text=current_setting('welmity.whatsapp_actor',true) and u.active and not u.must_change_password and r.is_owner)
 and exists(select 1 from welmity_admin.whatsapp_test_outbound o where o.id=whatsapp_test_delivery_events.outbound_id and o.status=whatsapp_test_delivery_events.status and o.revision=whatsapp_test_delivery_events.revision)
);
