-- WELMITY 2.8.4G: synthetic coordination consent only. Never evidence of actual opt-in.
create table welmity_admin.whatsapp_test_consent (
 contact_id uuid primary key references welmity_admin.whatsapp_contacts(id),
 state text not null check(state in ('granted','declined','withdrawn')),
 revision integer not null default 0 check(revision>=0),
 updated_by uuid not null references welmity_admin.users(id),
 updated_at timestamptz not null default now()
);
create table welmity_admin.whatsapp_test_consent_events (
 id uuid primary key default gen_random_uuid(),
 contact_id uuid not null references welmity_admin.whatsapp_contacts(id),
 previous_state text,
 state text not null check(state in ('granted','declined','withdrawn')),
 revision integer not null check(revision>=0),
 actor_id uuid not null references welmity_admin.users(id),
 created_at timestamptz not null default now(),
 unique(contact_id,revision),
 check(case when previous_state is null then revision=0 and state in ('granted','declined') else revision>0 and ((previous_state='granted' and state='withdrawn') or (previous_state in ('declined','withdrawn') and state='granted')) end)
);
create index whatsapp_test_consent_actor on welmity_admin.whatsapp_test_consent(updated_by);
create index whatsapp_test_consent_event_actor on welmity_admin.whatsapp_test_consent_events(actor_id);
alter table welmity_admin.whatsapp_test_consent enable row level security;
alter table welmity_admin.whatsapp_test_consent_events enable row level security;
revoke all on welmity_admin.whatsapp_test_consent,welmity_admin.whatsapp_test_consent_events from public, anon, authenticated, service_role, welmity_admin_runtime;
grant select on welmity_admin.whatsapp_test_consent,welmity_admin.whatsapp_test_consent_events to welmity_admin_runtime;
grant insert(contact_id,state,updated_by) on welmity_admin.whatsapp_test_consent to welmity_admin_runtime;
grant update(state,revision,updated_by,updated_at) on welmity_admin.whatsapp_test_consent to welmity_admin_runtime;
grant insert(contact_id,previous_state,state,revision,actor_id) on welmity_admin.whatsapp_test_consent_events to welmity_admin_runtime;
create policy whatsapp_test_consent_read on welmity_admin.whatsapp_test_consent for select to welmity_admin_runtime using (exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id::text=current_setting('welmity.whatsapp_actor',true) and u.active and not u.must_change_password and r.is_owner));
create policy whatsapp_test_consent_insert on welmity_admin.whatsapp_test_consent for insert to welmity_admin_runtime with check (exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id::text=current_setting('welmity.whatsapp_actor',true) and u.active and not u.must_change_password and r.is_owner) and updated_by::text=current_setting('welmity.whatsapp_actor',true) and revision=0 and state in ('granted','declined'));
create policy whatsapp_test_consent_update on welmity_admin.whatsapp_test_consent for update to welmity_admin_runtime using (exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id::text=current_setting('welmity.whatsapp_actor',true) and u.active and not u.must_change_password and r.is_owner)) with check (exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id::text=current_setting('welmity.whatsapp_actor',true) and u.active and not u.must_change_password and r.is_owner) and updated_by::text=current_setting('welmity.whatsapp_actor',true));
create policy whatsapp_test_consent_event_read on welmity_admin.whatsapp_test_consent_events for select to welmity_admin_runtime using (exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id::text=current_setting('welmity.whatsapp_actor',true) and u.active and not u.must_change_password and r.is_owner));
create policy whatsapp_test_consent_event_insert on welmity_admin.whatsapp_test_consent_events for insert to welmity_admin_runtime with check (
 exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id::text=current_setting('welmity.whatsapp_actor',true) and u.active and not u.must_change_password and r.is_owner) and actor_id::text=current_setting('welmity.whatsapp_actor',true)
 and exists(select 1 from welmity_admin.whatsapp_test_consent p where p.contact_id=whatsapp_test_consent_events.contact_id and p.state=whatsapp_test_consent_events.state and p.revision=whatsapp_test_consent_events.revision and p.updated_by=whatsapp_test_consent_events.actor_id)
);
-- Trigger records every valid transition atomically. Invoker privileges/RLS remain in force.
create function welmity_admin.whatsapp_test_consent_log() returns trigger language plpgsql security invoker set search_path='' as $$
declare prior text;
begin
 if tg_op='INSERT' then
  prior:=null;
  if new.revision<>0 or new.state not in ('granted','declined') then raise exception 'Invalid initial test consent'; end if;
 else
  prior:=old.state;
  if new.contact_id<>old.contact_id or new.revision<>old.revision+1 or not ((old.state='granted' and new.state='withdrawn') or (old.state in ('declined','withdrawn') and new.state='granted')) then raise exception 'Invalid test consent transition'; end if;
 end if;
 if new.state<>'withdrawn' and (select count(*) from welmity_admin.whatsapp_test_consent_events)>=1000 then raise exception 'Test consent history limit reached'; end if;
 insert into welmity_admin.whatsapp_test_consent_events(contact_id,previous_state,state,revision,actor_id) values(new.contact_id,prior,new.state,new.revision,new.updated_by);
 return new;
end;
$$;
revoke all on function welmity_admin.whatsapp_test_consent_log() from public, anon, authenticated, service_role;
create trigger whatsapp_test_consent_event after insert or update on welmity_admin.whatsapp_test_consent for each row execute function welmity_admin.whatsapp_test_consent_log();
-- Restrictive policies are ANDed with the original owner policies. No history backfill or deletion.
create policy whatsapp_test_draft_consent_gate on welmity_admin.whatsapp_test_drafts as restrictive for insert to welmity_admin_runtime with check (
 exists(select 1 from welmity_admin.whatsapp_conversations c join welmity_admin.whatsapp_test_consent p on p.contact_id=c.contact_id where c.id=whatsapp_test_drafts.conversation_id and p.state='granted')
);
create policy whatsapp_test_outbound_consent_gate on welmity_admin.whatsapp_test_outbound as restrictive for insert to welmity_admin_runtime with check (
 exists(select 1 from welmity_admin.whatsapp_test_drafts d join welmity_admin.whatsapp_conversations c on c.id=d.conversation_id join welmity_admin.whatsapp_test_consent p on p.contact_id=c.contact_id where d.id=whatsapp_test_outbound.draft_id and p.state='granted')
);
create policy whatsapp_test_accept_consent_gate on welmity_admin.whatsapp_test_outbound as restrictive for update to welmity_admin_runtime using (true) with check (
 status<>'accepted' or exists(select 1 from welmity_admin.whatsapp_test_drafts d join welmity_admin.whatsapp_conversations c on c.id=d.conversation_id join welmity_admin.whatsapp_test_consent p on p.contact_id=c.contact_id where d.id=whatsapp_test_outbound.draft_id and p.state='granted')
);
