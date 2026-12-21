-- The append-only setting history is also the authorization record. No implicit grants.
create table welmity_admin.wa_template_grants (
 binding text not null, template_id uuid not null, revision integer not null,
 version integer not null check(version>0), previous boolean not null, enabled boolean not null,
 fields jsonb not null check(jsonb_typeof(fields)='array' and jsonb_array_length(fields)<=99 and octet_length(fields::text)<=49152),
 actor_id uuid not null references welmity_admin.users(id), recorded_at timestamptz not null default clock_timestamp(),
 primary key(template_id,version),
 foreign key(binding,template_id) references welmity_admin.whatsapp_live_templates(binding,id),
 foreign key(template_id,revision) references welmity_admin.whatsapp_live_template_versions(template_id,revision)
);
alter table welmity_admin.wa_template_grants enable row level security;
revoke all on welmity_admin.wa_template_grants from public,anon,authenticated,service_role,welmity_admin_runtime;
grant select on welmity_admin.wa_template_grants to welmity_admin_runtime;
grant insert(binding,template_id,revision,version,previous,enabled,fields,actor_id) on welmity_admin.wa_template_grants to welmity_admin_runtime;
create policy owner_template_grants on welmity_admin.wa_template_grants for select to welmity_admin_runtime using(welmity_admin.whatsapp_live_owner());
create policy owner_template_decision on welmity_admin.wa_template_grants for insert to welmity_admin_runtime
 with check(welmity_admin.whatsapp_live_owner() and actor_id::text=current_setting('welmity.whatsapp_actor',true));

alter table welmity_admin.whatsapp_live_dispatch
 add column approved_template_id uuid, add column grant_version integer,
 add column template_estimate integer check(template_estimate between 1 and 10000000),
 add foreign key(approved_template_id,grant_version) references welmity_admin.wa_template_grants(template_id,version),
 drop constraint whatsapp_live_dispatch_purpose_check,
 add constraint whatsapp_live_dispatch_purpose_check check (
  (purpose in ('enquiry_acknowledgement','callback_coordination','appointment_coordination','travel_coordination',
    'partner_coordination','customer_service') and approved_template_id is null and grant_version is null and template_estimate is null)
  or (purpose='approved_template' and message_type='template' and approved_template_id is not null
      and grant_version is not null and template_estimate is not null and callback_correlation_digest is not null));
create index wa_dispatch_template_recent on welmity_admin.whatsapp_live_dispatch(approved_template_id,created_at desc) where approved_template_id is not null;
grant insert(approved_template_id,grant_version,template_estimate) on welmity_admin.whatsapp_live_dispatch to welmity_admin_runtime;

create function welmity_admin.wa_template_authorization_guard() returns trigger language plpgsql set search_path='' as $$
declare prior welmity_admin.wa_template_grants%rowtype; tid uuid; t welmity_admin.whatsapp_live_templates%rowtype;
begin
 perform pg_advisory_xact_lock(28410,77);
 if tg_table_name='wa_template_grants' then tid:=new.template_id; else tid:=new.approved_template_id; end if;
 select * into strict t from welmity_admin.whatsapp_live_templates where id=tid for share;
 select * into prior from welmity_admin.wa_template_grants where template_id=tid order by version desc limit 1;
 if tg_table_name='wa_template_grants' then
  if new.version<>coalesce(prior.version,0)+1 or new.previous<>coalesce(prior.enabled,false) or new.revision<>t.revision
   then raise exception 'Stale configuration' using errcode='40001'; end if;
  if not new.enabled then return new; end if;
 else
  if prior.enabled is not true or prior.version<>new.grant_version or prior.revision<>t.revision or new.template_revision<>t.revision or new.content_sid<>t.content_sid
   then raise exception 'Authorization expired' using errcode='40001'; end if;
 end if;
 if t.seen_at is null or t.seen_at not between clock_timestamp()-interval '24 hours' and clock_timestamp() or not exists(
  select 1 from welmity_admin.whatsapp_live_template_versions v where template_id=t.id and revision=t.revision
   and snapshot @> '{"isolated":false,"status":"approved","category":"utility"}'::jsonb
   and jsonb_array_length(snapshot->'components')=1 and snapshot#>>'{components,0,kind}'='twilio/text'
   and t.last_sync=(select id from welmity_admin.whatsapp_live_template_sync_events where binding=t.binding and outcome='success' order by started_at desc limit 1))
 then raise exception 'Unsupported or stale template' using errcode='40001'; end if;
 return new;
end $$;
revoke all on function welmity_admin.wa_template_authorization_guard() from public,anon,authenticated,service_role,welmity_admin_runtime;
create trigger wa_decision_guard before insert on welmity_admin.wa_template_grants for each row execute function welmity_admin.wa_template_authorization_guard();
create trigger wa_template_guard before insert on welmity_admin.whatsapp_live_dispatch for each row when (new.approved_template_id is not null) execute function welmity_admin.wa_template_authorization_guard();

-- Same encrypted messages, expiry/removal and dispatch callback linkage as customer service.
create or replace function welmity_admin.whatsapp_live_store_outbound(p_request_id uuid,p_ciphertext text,p_key_fingerprint text)
 returns uuid language plpgsql security definer set search_path='' as $$
declare cid uuid; mid uuid;
begin
 if not welmity_admin.whatsapp_live_owner() then raise exception 'Owner required' using errcode='42501'; end if;
 select c.id into cid from welmity_admin.whatsapp_live_dispatch d
 join welmity_admin.whatsapp_live_recipients r on r.id=d.recipient_id
 join welmity_admin.whatsapp_live_conversations c on c.recipient_id=r.id
 where d.request_id=p_request_id and d.outcome='reserved' and not r.archived and r.consent_state='granted'
  and d.created_by::text=current_setting('welmity.whatsapp_actor',true)
  and (d.message_type='freeform' or (d.message_type='template' and d.purpose='approved_template'
   and d.approved_template_id is not null and c.status<>'archived'));
 if cid is null then raise exception 'Eligible reservation required' using errcode='42501'; end if;
 insert into welmity_admin.whatsapp_live_messages(conversation_id,dispatch_request_id,direction,body_ciphertext,key_fingerprint,occurred_at)
 values(cid,p_request_id,'outbound',p_ciphertext,p_key_fingerprint,clock_timestamp()) returning id into mid;
 return mid;
end $$;