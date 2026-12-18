-- 2.8.4L: append-only offline webhook rehearsal receipts. No public callbacks,
-- raw provider data, real message SIDs, contact information or outbound delivery.
create table welmity_admin.whatsapp_webhook_rehearsal_receipts (
 id uuid primary key default gen_random_uuid(),
 run_id uuid not null,
 data_class text not null default 'rehearsal' check(data_class='rehearsal'),
 kind text not null check(kind in ('inbound','status')),
 state text not null check((kind='inbound' and state='text') or (kind='status' and state='delivered')),
 event_key text not null unique check(event_key ~ '^[0-9a-f]{64}$'),
 message_key text not null check(message_key ~ '^[0-9a-f]{64}$'),
 payload_digest text not null check(payload_digest ~ '^[0-9a-f]{64}$'),
 created_by uuid not null references welmity_admin.users(id),
 created_at timestamptz not null default now(),
 unique(run_id,kind)
);
create index whatsapp_webhook_rehearsal_latest on welmity_admin.whatsapp_webhook_rehearsal_receipts(created_at desc,run_id desc);
alter table welmity_admin.whatsapp_webhook_rehearsal_receipts enable row level security;
revoke all on welmity_admin.whatsapp_webhook_rehearsal_receipts from public,anon,authenticated,service_role,welmity_admin_runtime;
grant select on welmity_admin.whatsapp_webhook_rehearsal_receipts to welmity_admin_runtime;
grant insert(run_id,kind,state,event_key,message_key,payload_digest,created_by) on welmity_admin.whatsapp_webhook_rehearsal_receipts to welmity_admin_runtime;
create policy whatsapp_webhook_rehearsal_read on welmity_admin.whatsapp_webhook_rehearsal_receipts for select to welmity_admin_runtime using (
 exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id::text=current_setting('welmity.whatsapp_actor',true) and u.active and not u.must_change_password and r.is_owner)
);
create policy whatsapp_webhook_rehearsal_insert on welmity_admin.whatsapp_webhook_rehearsal_receipts for insert to welmity_admin_runtime with check (
 exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id::text=current_setting('welmity.whatsapp_actor',true) and u.active and not u.must_change_password and r.is_owner)
 and created_by::text=current_setting('welmity.whatsapp_actor',true) and data_class='rehearsal'
 and exists(select 1 from welmity_admin.whatsapp_operations_control p where p.singleton and not p.live_enabled and not p.incoming_enabled and not p.real_contacts_enabled)
);
create function welmity_admin.whatsapp_webhook_rehearsal_guard() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 perform pg_advisory_xact_lock(784392613);
 if (select count(*) from welmity_admin.whatsapp_webhook_rehearsal_receipts)>=40 then raise exception 'Webhook rehearsal receipt limit reached'; end if;
 return new;
end;
$$;
revoke all on function welmity_admin.whatsapp_webhook_rehearsal_guard() from public,anon,authenticated,service_role;
create trigger whatsapp_webhook_rehearsal_guard before insert on welmity_admin.whatsapp_webhook_rehearsal_receipts for each row execute function welmity_admin.whatsapp_webhook_rehearsal_guard();
-- No UPDATE / DELETE access. Both original fixture receipts are inserted atomically by the owner route.
