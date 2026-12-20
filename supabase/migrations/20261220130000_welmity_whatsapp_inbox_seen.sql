-- Exact automatic acknowledgements; keep the legacy/manual checkpoint intact.
alter table welmity_admin.whatsapp_live_messages
 add column inbox_seen boolean not null default false;

create function welmity_admin.whatsapp_live_ack_inbox(p_conversation uuid,p_messages uuid[])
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
 where id=p_conversation and recipient_id is not null and unknown_contact_id is null;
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