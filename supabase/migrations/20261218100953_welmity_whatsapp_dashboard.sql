-- WELMITY 2.8.4B: private synthetic conversation status register.
-- No patient data, phone numbers, transcripts, delivery requests or provider calls.
create table welmity_admin.whatsapp_conversations (
 id uuid primary key default gen_random_uuid(),
 test_reference text not null unique check (test_reference ~ '^WA-QA-[A-F0-9]{12}$'),
 status text not null default 'open' check (status in ('open','waiting','closed','archived')),
 created_by uuid not null references welmity_admin.users(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check(updated_at >= created_at)
);
alter table welmity_admin.whatsapp_conversations enable row level security;
revoke all on welmity_admin.whatsapp_conversations from public, anon, authenticated, service_role, welmity_admin_runtime;
grant select on welmity_admin.whatsapp_conversations to welmity_admin_runtime;
create policy whatsapp_owner_snapshot on welmity_admin.whatsapp_conversations
 for select to welmity_admin_runtime using (
 exists(
  select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id
  where u.id::text=current_setting('welmity.whatsapp_actor',true)
   and u.active and not u.must_change_password and r.is_owner
 )
);
create index whatsapp_conversations_status_updated on welmity_admin.whatsapp_conversations(status,updated_at desc,id);
create index whatsapp_conversations_updated on welmity_admin.whatsapp_conversations(updated_at desc,id);
create index whatsapp_conversations_created_by on welmity_admin.whatsapp_conversations(created_by);
-- Intentionally no INSERT/UPDATE/DELETE grant, write policy, seed records, or webhook.
