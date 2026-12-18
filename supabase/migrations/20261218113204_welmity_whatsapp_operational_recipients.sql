-- WELMITY 2.8.4J: separate operational-recipient preparation register.
-- Rehearsal only. No real enrollment, plain contact data, message or transport.
create table welmity_admin.whatsapp_operational_recipients (
 id uuid primary key default gen_random_uuid(),
 reference text not null unique check(reference ~ '^WA-OP-[0-9A-F]{12}$'),
 data_class text not null default 'rehearsal' check(data_class='rehearsal'),
 category text not null check(category in ('patient','partner','general')),
 phone_ciphertext text not null check(phone_ciphertext ~ '^v1\.[0-9a-f]{24}\.[0-9a-f]{24}\.[0-9a-f]{32}$'),
 phone_digest text not null unique check(phone_digest ~ '^[0-9a-f]{64}$'),
 phone_suffix text not null check(phone_suffix ~ '^01[0-9]{2}$'),
 key_fingerprint text not null check(key_fingerprint ~ '^[0-9a-f]{64}$'),
 archived boolean not null default false,
 consent_state text not null default 'not_recorded' check(consent_state in ('not_recorded','granted','declined','withdrawn')),
 revision integer not null default 0 check(revision>=0),
 created_by uuid not null references welmity_admin.users(id),
 updated_by uuid not null references welmity_admin.users(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check(not archived or consent_state<>'granted')
);
create table welmity_admin.whatsapp_operational_recipient_consent_events (
 id uuid primary key default gen_random_uuid(),
 recipient_id uuid not null references welmity_admin.whatsapp_operational_recipients(id),
 previous_state text not null check(previous_state in ('not_recorded','granted','declined','withdrawn')),
 state text not null check(state in ('granted','declined','withdrawn')),
 source text not null default 'rehearsal' check(source='rehearsal'),
 revision integer not null check(revision>0),
 recorded_by uuid not null references welmity_admin.users(id),
 created_at timestamptz not null default now(),
 unique(recipient_id,revision),
 check((previous_state='not_recorded' and state in ('granted','declined')) or (previous_state='granted' and state='withdrawn') or (previous_state in ('declined','withdrawn') and state='granted'))
);
alter table welmity_admin.whatsapp_operational_recipients enable row level security;
alter table welmity_admin.whatsapp_operational_recipient_consent_events enable row level security;
revoke all on welmity_admin.whatsapp_operational_recipients,welmity_admin.whatsapp_operational_recipient_consent_events from public,anon,authenticated,service_role,welmity_admin_runtime;
grant select on welmity_admin.whatsapp_operational_recipients,welmity_admin.whatsapp_operational_recipient_consent_events to welmity_admin_runtime;
grant insert(reference,category,phone_ciphertext,phone_digest,phone_suffix,key_fingerprint,created_by,updated_by) on welmity_admin.whatsapp_operational_recipients to welmity_admin_runtime;
grant update(archived,consent_state,revision,updated_by,updated_at) on welmity_admin.whatsapp_operational_recipients to welmity_admin_runtime;
grant insert(recipient_id,previous_state,state,revision,recorded_by) on welmity_admin.whatsapp_operational_recipient_consent_events to welmity_admin_runtime;
create policy whatsapp_operational_recipient_read on welmity_admin.whatsapp_operational_recipients for select to welmity_admin_runtime using (
 exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id::text=current_setting('welmity.whatsapp_actor',true) and u.active and not u.must_change_password and r.is_owner)
);
create policy whatsapp_operational_recipient_insert on welmity_admin.whatsapp_operational_recipients for insert to welmity_admin_runtime with check (
 exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id::text=current_setting('welmity.whatsapp_actor',true) and u.active and not u.must_change_password and r.is_owner)
 and created_by::text=current_setting('welmity.whatsapp_actor',true) and updated_by=created_by
 and data_class='rehearsal' and not archived and consent_state='not_recorded' and revision=0
 and exists(select 1 from welmity_admin.whatsapp_operations_control where singleton and mode='preparation' and not live_enabled and not incoming_enabled and not real_contacts_enabled)
);
create policy whatsapp_operational_recipient_update on welmity_admin.whatsapp_operational_recipients for update to welmity_admin_runtime using (
 exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id::text=current_setting('welmity.whatsapp_actor',true) and u.active and not u.must_change_password and r.is_owner)
) with check (
 exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id::text=current_setting('welmity.whatsapp_actor',true) and u.active and not u.must_change_password and r.is_owner)
 and updated_by::text=current_setting('welmity.whatsapp_actor',true) and data_class='rehearsal'
);
create policy whatsapp_operational_recipient_event_read on welmity_admin.whatsapp_operational_recipient_consent_events for select to welmity_admin_runtime using (
 exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id::text=current_setting('welmity.whatsapp_actor',true) and u.active and not u.must_change_password and r.is_owner)
);
create policy whatsapp_operational_recipient_event_insert on welmity_admin.whatsapp_operational_recipient_consent_events for insert to welmity_admin_runtime with check (
 exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id::text=current_setting('welmity.whatsapp_actor',true) and u.active and not u.must_change_password and r.is_owner)
 and recorded_by::text=current_setting('welmity.whatsapp_actor',true) and source='rehearsal'
 and exists(select 1 from welmity_admin.whatsapp_operational_recipients r where r.id=recipient_id and r.revision=whatsapp_operational_recipient_consent_events.revision and r.consent_state=state and r.updated_by=recorded_by)
);
create function welmity_admin.whatsapp_operational_recipient_guard() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if tg_op='INSERT' then
  -- Serialize the bounded register/key check at database level.
  perform pg_advisory_xact_lock(28410,1);
  if (select count(*) from welmity_admin.whatsapp_operational_recipients)>=30 or exists(select 1 from welmity_admin.whatsapp_operational_recipients r where r.key_fingerprint<>new.key_fingerprint) then
   raise exception 'Operational rehearsal register limit or key mismatch';
  end if;
  return new;
 end if;
 if old.archived or new.revision<>old.revision+1 or new.updated_by::text is distinct from current_setting('welmity.whatsapp_actor',true) then
  raise exception 'Invalid operational recipient revision';
 end if;
 if new.archived then
  if new.consent_state<>old.consent_state or old.consent_state='granted' then raise exception 'Withdraw rehearsal permission before archiving'; end if;
 elsif new.consent_state=old.consent_state then raise exception 'No consent state change';
 elsif not ((old.consent_state='not_recorded' and new.consent_state in ('granted','declined')) or (old.consent_state='granted' and new.consent_state='withdrawn') or (old.consent_state in ('declined','withdrawn') and new.consent_state='granted')) then
  raise exception 'Invalid operational consent transition';
 elsif new.consent_state<>'withdrawn' and (old.revision>=100 or not exists(select 1 from welmity_admin.whatsapp_operations_control where singleton and mode='preparation' and not live_enabled and not incoming_enabled and not real_contacts_enabled)) then
  raise exception 'Operational rehearsal preparation locked or limit reached';
 end if;
 new.updated_at=now();
 return new;
end;
$$;
create function welmity_admin.whatsapp_operational_recipient_append() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if new.consent_state<>old.consent_state then
  insert into welmity_admin.whatsapp_operational_recipient_consent_events(recipient_id,previous_state,state,revision,recorded_by)
  values(new.id,old.consent_state,new.consent_state,new.revision,new.updated_by);
 end if;
 return new;
end;
$$;
revoke all on function welmity_admin.whatsapp_operational_recipient_guard(),welmity_admin.whatsapp_operational_recipient_append() from public,anon,authenticated,service_role;
create trigger whatsapp_operational_recipient_guard before insert or update on welmity_admin.whatsapp_operational_recipients for each row execute function welmity_admin.whatsapp_operational_recipient_guard();
create trigger whatsapp_operational_recipient_append after update on welmity_admin.whatsapp_operational_recipients for each row execute function welmity_admin.whatsapp_operational_recipient_append();
