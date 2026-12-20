-- L11B: extend existing identities. No phone, name or note in clear text.
alter table welmity_admin.whatsapp_live_recipients
 add column details_ciphertext text check (length(details_ciphertext) between 65 and 16445 and details_ciphertext ~ '^v1[.][0-9a-f]{24}[.][0-9a-f]+[.][0-9a-f]{32}$'),
 add column directory_key text unique check (directory_key ~ '^(standalone|hospital-business|amity):[A-Za-z0-9_-]{1,100}$');
alter table welmity_admin.whatsapp_live_recipient_consent_events
 add column obtained_on date,
 add column evidence_ciphertext text,
 add constraint wa_evidence_pair check ((obtained_on is null and evidence_ciphertext is null) or
 (obtained_on is not null and evidence_ciphertext is not null and length(evidence_ciphertext)<=1024 and evidence_ciphertext ~ '^v1[.][0-9a-f]{24}[.][0-9a-f]+[.][0-9a-f]{32}$'));
grant update(details_ciphertext,directory_key,category) on welmity_admin.whatsapp_live_recipients to welmity_admin_runtime;
grant insert(obtained_on,evidence_ciphertext) on welmity_admin.whatsapp_live_recipient_consent_events to welmity_admin_runtime;

create table welmity_admin.whatsapp_contact_activity (
 id uuid primary key default gen_random_uuid(),
 recipient_id uuid not null references welmity_admin.whatsapp_live_recipients(id),
 actor_id uuid not null references welmity_admin.users(id),
 operation text not null check(operation in ('created','edited','profile','linked','unlinked','archived','restored','consent','started')),
 revision integer not null,
 created_at timestamptz not null default clock_timestamp()
);
create index whatsapp_contact_recent on welmity_admin.whatsapp_contact_activity(recipient_id,created_at desc);
alter table welmity_admin.whatsapp_contact_activity enable row level security;
revoke all on welmity_admin.whatsapp_contact_activity from public,anon,authenticated,service_role,welmity_admin_runtime;
grant select on welmity_admin.whatsapp_contact_activity to welmity_admin_runtime;
create policy whatsapp_activity_owner on welmity_admin.whatsapp_contact_activity for select to welmity_admin_runtime using(welmity_admin.whatsapp_live_owner());
create function welmity_admin.whatsapp_contact_audit() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_table_name='whatsapp_live_customer_profiles' then
  insert into welmity_admin.whatsapp_contact_activity(recipient_id,actor_id,operation,revision) values(new.recipient_id,new.updated_by,'profile',new.revision);
 else
  insert into welmity_admin.whatsapp_contact_activity(recipient_id,actor_id,operation,revision) values(new.id,new.updated_by,
   case when tg_op='INSERT' then 'created'
    when old.archived<>new.archived then case when new.archived then 'archived' else 'restored' end
    when old.consent_state<>new.consent_state then 'consent'
    when old.directory_key is distinct from new.directory_key then case when new.directory_key is null then 'unlinked' else 'linked' end
    else 'edited' end,new.revision);
 end if;
 return new;
end $$;
revoke all on function welmity_admin.whatsapp_contact_audit() from public,anon,authenticated,service_role,welmity_admin_runtime;
create trigger wa_recipient_activity after insert or update on welmity_admin.whatsapp_live_recipients for each row execute function welmity_admin.whatsapp_contact_audit();
create trigger wa_profile_activity after insert or update on welmity_admin.whatsapp_live_customer_profiles for each row execute function welmity_admin.whatsapp_contact_audit();

-- A draft conversation is not a dispatch. All sends still require the normal reservation.
create function welmity_admin.whatsapp_start_thread(p_id uuid,p_revision integer) returns uuid language plpgsql security definer set search_path='' as $$
declare cid uuid;
begin
 if not coalesce(welmity_admin.whatsapp_live_owner(),false) then raise insufficient_privilege; end if;
 perform 1 from welmity_admin.whatsapp_live_recipients where id=p_id and revision=p_revision and not archived and consent_state='granted' for update;
 if not found or not exists(select from welmity_admin.whatsapp_live_inbox_control where singleton and enabled)
 or not exists(select from welmity_admin.whatsapp_live_release_control where singleton and real_contacts_enabled and master_enabled and outbound_enabled and template_enabled)
 then raise insufficient_privilege; end if;
 insert into welmity_admin.whatsapp_live_conversations(recipient_id) values(p_id) returning id into cid;
 insert into welmity_admin.whatsapp_contact_activity(recipient_id,actor_id,operation,revision) values(p_id,current_setting('welmity.whatsapp_actor')::uuid,'started',p_revision);
 return cid;
end $$;
revoke all on function welmity_admin.whatsapp_start_thread(uuid,integer) from public,anon,authenticated,service_role;
grant execute on function welmity_admin.whatsapp_start_thread(uuid,integer) to welmity_admin_runtime;

-- Only attach signed webhook metadata to the exact newly captured unknown receipt.
alter table welmity_admin.whatsapp_live_unknown_contacts add column provider_ciphertext text;
create function welmity_admin.whatsapp_unknown_hint(p_sid text,p_digest text,p_hint text) returns void language sql security definer set search_path='' as $$
 update welmity_admin.whatsapp_live_unknown_contacts u set provider_ciphertext=p_hint
 where u.phone_digest=p_digest and u.state='pending' and length(p_hint) between 65 and 1200
 and p_hint ~ '^v1[.][0-9a-f]{24}[.][0-9a-f]+[.][0-9a-f]{32}$'
 and exists(select from welmity_admin.whatsapp_live_messages m where m.conversation_id=u.conversation_id and m.provider_message_sid=p_sid and m.direction='inbound' and m.xmin::text=pg_current_xact_id()::text);
$$;
revoke all on function welmity_admin.whatsapp_unknown_hint(text,text,text) from public,anon,authenticated,service_role;
grant execute on function welmity_admin.whatsapp_unknown_hint(text,text,text) to welmity_admin_runtime;

create or replace function welmity_admin.whatsapp_live_ack_inbox(p_conversation uuid,p_messages uuid[])
returns integer language plpgsql security definer set search_path='' as $$
declare
 v_row welmity_admin.whatsapp_live_conversations%rowtype;
 v_changed integer;
begin
 if not coalesce(welmity_admin.whatsapp_live_owner(),false) then
  raise exception 'Owner access required' using errcode='42501';
 end if;
 perform 1 from welmity_admin.whatsapp_live_inbox_control where singleton and enabled for share;
 if not found then raise exception 'Live inbox disabled' using errcode='22023'; end if;
 if p_messages is null or cardinality(p_messages) not between 1 and 100 then
  raise exception 'Invalid message batch' using errcode='22023';
 end if;

 select * into v_row from welmity_admin.whatsapp_live_conversations
 where id=p_conversation and (recipient_id is not null or unknown_contact_id is not null);
 if not found then raise exception 'Conversation not found' using errcode='P0002'; end if;

 -- Lock target messages first, in stable order; inbound verification also
 -- locks a message before updating the conversation.
 with targets as materialized (
  select m.id from welmity_admin.whatsapp_live_messages m
  where m.conversation_id=v_row.id and m.direction='inbound' and m.id=any(p_messages)
  and not m.inbox_seen and (
   v_row.last_read_at is null or m.occurred_at>v_row.last_read_at
   or (m.occurred_at=v_row.last_read_at and m.id>v_row.last_read_message_id)
  ) order by m.id for update
 )
 update welmity_admin.whatsapp_live_messages m set inbox_seen=true
 from targets t where m.id=t.id;
 get diagnostics v_changed=row_count;
 if v_changed>0 then
  update welmity_admin.whatsapp_live_conversations set revision=revision+1,updated_at=clock_timestamp()
  where id=v_row.id returning * into v_row;
  insert into welmity_admin.whatsapp_live_conversation_events(
   conversation_id,event_type,previous_status,new_status,previous_assignee,new_assignee,revision,recorded_by
  ) values(v_row.id,'marked_read',v_row.status,v_row.status,v_row.assigned_to,v_row.assigned_to,
    v_row.revision,current_setting('welmity.whatsapp_actor')::uuid);
 end if;
 return v_changed;
end $$;

revoke all on function welmity_admin.whatsapp_live_ack_inbox(uuid,uuid[])
 from public,anon,authenticated,service_role,welmity_admin_runtime;
grant execute on function welmity_admin.whatsapp_live_ack_inbox(uuid,uuid[])
 to welmity_admin_runtime;
