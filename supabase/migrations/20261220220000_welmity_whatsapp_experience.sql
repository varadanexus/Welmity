begin;
create table welmity_admin.wa_preferences(
 actor uuid references welmity_admin.users on delete cascade,
 kind text not null check(kind in ('pin','star','mute','sound','browser')),
 target uuid not null,primary key(actor,kind,target));
create table welmity_admin.wa_quick(
 id uuid primary key,actor uuid not null references welmity_admin.users,
 shared boolean not null,revision integer not null default 1,
 envelope text not null check(length(envelope)<=16445));
create table welmity_admin.wa_context(
 message_id uuid primary key references welmity_admin.whatsapp_live_messages on delete cascade,
 source_id uuid not null references welmity_admin.whatsapp_live_messages on delete cascade,
 forwarded boolean not null,check(message_id<>source_id));
alter table welmity_admin.wa_preferences enable row level security;
alter table welmity_admin.wa_quick enable row level security;
alter table welmity_admin.wa_context enable row level security;
revoke all on welmity_admin.wa_preferences,welmity_admin.wa_quick,welmity_admin.wa_context from public,anon,authenticated;
grant select,insert,delete on welmity_admin.wa_preferences,welmity_admin.wa_quick to welmity_admin_runtime;
grant update(envelope,revision,shared) on welmity_admin.wa_quick to welmity_admin_runtime;
grant select,insert on welmity_admin.wa_context to welmity_admin_runtime;
create policy own_settings on welmity_admin.wa_preferences to welmity_admin_runtime using
 (welmity_admin.whatsapp_live_owner() and actor=nullif(current_setting('welmity.whatsapp_actor',true),'')::uuid);
create policy own_quick on welmity_admin.wa_quick to welmity_admin_runtime using
 (welmity_admin.whatsapp_live_owner() and actor=nullif(current_setting('welmity.whatsapp_actor',true),'')::uuid);
create policy shared_read on welmity_admin.wa_quick for select to welmity_admin_runtime using(shared and welmity_admin.whatsapp_live_owner());
create policy context_owner on welmity_admin.wa_context to welmity_admin_runtime using(welmity_admin.whatsapp_live_owner() and exists(
 select from welmity_admin.whatsapp_live_messages m join welmity_admin.whatsapp_live_messages s on s.id=source_id
 where m.id=message_id and (m.conversation_id=s.conversation_id)<>forwarded));

-- Only retain a provider reference when the verified callback receipt and both messages agree.
create function welmity_admin.wa_inbound_context(sid text, digest text, original text)
returns void language sql security definer set search_path=pg_catalog as $$
 insert into welmity_admin.wa_context(message_id,source_id,forwarded)
 select m.id,s.id,false from welmity_admin.whatsapp_live_messages m
 join welmity_admin.whatsapp_live_callback_receipts r on r.provider_message_sid=m.provider_message_sid and r.kind='inbound' and r.event_digest=$2
 join welmity_admin.whatsapp_live_messages s on s.conversation_id=m.conversation_id and s.provider_message_sid=$3
 where m.provider_message_sid=$1 and m.direction='inbound' and m.id<>s.id and s.recycled is null and m.recycled is null
 on conflict do nothing;
$$;
revoke all on function welmity_admin.wa_inbound_context(text,text,text) from public,anon,authenticated;
grant execute on function welmity_admin.wa_inbound_context(text,text,text) to welmity_admin_runtime;
alter table welmity_admin.whatsapp_outbound_uploads add column forwarded_attachment uuid,
 add column filename_envelope text,
 drop constraint whatsapp_outbound_uploads_mime_check,
 add constraint whatsapp_outbound_uploads_mime_check check(mime in ('application/pdf','image/jpeg','image/png','image/webp','audio/ogg','audio/mpeg','video/mp4'));
-- Only change initial classification, never requeue a rejected or expired object.
create function welmity_admin.wa_av_admission() returns trigger language plpgsql set search_path=pg_catalog as $$
begin
 if new.media_sid is not null and new.state='unsupported' and new.mime in ('audio/ogg','audio/mpeg','video/mp4') then new.state:='pending'; end if;
 return new;
end $$;
create trigger wa_av_admission before insert on welmity_admin.whatsapp_live_attachments for each row execute function welmity_admin.wa_av_admission();
commit;