-- L1: inert, owner-readable storage foundation. No webhook or send changes.
create table welmity_admin.whatsapp_live_inbox_control (
 singleton boolean primary key default true check(singleton),
 enabled boolean not null default false,
 retention_days integer not null default 30 check(retention_days between 1 and 365)
);
insert into welmity_admin.whatsapp_live_inbox_control(singleton) values(true);
create table welmity_admin.whatsapp_live_conversations (
 id uuid primary key default gen_random_uuid(),
 recipient_id uuid not null unique references welmity_admin.whatsapp_live_recipients(id),
 last_inbound_at timestamptz,
 created_at timestamptz not null default now()
);
create table welmity_admin.whatsapp_live_messages (
 id uuid primary key default gen_random_uuid(),
 conversation_id uuid not null references welmity_admin.whatsapp_live_conversations(id),
 provider_message_sid text unique check(provider_message_sid ~ '^(SM|MM)[0-9a-fA-F]{32}$'),
 direction text not null check(direction in ('inbound','outbound')),
 body_ciphertext text not null check(length(body_ciphertext) between 66 and 32834 and body_ciphertext ~ '^v1[.][0-9a-f]{24}[.]([0-9a-f]{2}){1,16384}[.][0-9a-f]{32}$'),
 key_fingerprint text not null check(key_fingerprint ~ '^[0-9a-f]{64}$'),
 occurred_at timestamptz not null,
 created_at timestamptz not null default now()
);
create index whatsapp_live_messages_conversation_time on welmity_admin.whatsapp_live_messages(conversation_id,occurred_at desc,id);
create index whatsapp_live_messages_retention on welmity_admin.whatsapp_live_messages(created_at);
alter table welmity_admin.whatsapp_live_inbox_control enable row level security;
alter table welmity_admin.whatsapp_live_conversations enable row level security;
alter table welmity_admin.whatsapp_live_messages enable row level security;
revoke all on welmity_admin.whatsapp_live_inbox_control,welmity_admin.whatsapp_live_conversations,welmity_admin.whatsapp_live_messages from public,anon,authenticated,service_role,welmity_admin_runtime;
grant select on welmity_admin.whatsapp_live_inbox_control,welmity_admin.whatsapp_live_conversations,welmity_admin.whatsapp_live_messages to welmity_admin_runtime;
create policy inbox_control_owner_read on welmity_admin.whatsapp_live_inbox_control for select to welmity_admin_runtime using (welmity_admin.whatsapp_live_owner());
create policy inbox_conversation_owner_read on welmity_admin.whatsapp_live_conversations for select to welmity_admin_runtime using (welmity_admin.whatsapp_live_owner());
create policy inbox_message_owner_read on welmity_admin.whatsapp_live_messages for select to welmity_admin_runtime using (welmity_admin.whatsapp_live_owner());
-- No runtime writes until ingestion and retention enforcement are implemented.
