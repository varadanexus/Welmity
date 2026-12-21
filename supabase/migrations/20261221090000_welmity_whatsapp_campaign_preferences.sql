-- Operational consent remains in the recipient register. No import or implicit grants.
create table welmity_admin.wa_preference_events (
 id uuid primary key default gen_random_uuid(), destination text not null check(destination ~ '^[0-9a-f]{64}$'),
 purpose text not null check(purpose in ('marketing','all_block','marketing_block')),
 state text not null, source text not null, actor uuid references welmity_admin.users,
 evidence_ciphertext text, inbound_sid text unique, recorded_at timestamptz not null default clock_timestamp(),
 check(case when purpose='marketing' then state in ('granted','declined','withdrawn') else state in ('blocked','released') end),
 check((actor is not null and inbound_sid is null and evidence_ciphertext is not null and source in
 ('written','web_form','direct','recipient_opt_out','administrative','invalid_destination','other')) or
 (actor is null and inbound_sid is not null and inbound_sid ~ '^(SM|MM)[0-9a-fA-F]{32}$' and purpose='all_block' and state='blocked' and source='inbound'))
);
create index on welmity_admin.wa_preference_events(destination,purpose,recorded_at desc,id desc);
alter table welmity_admin.wa_preference_events enable row level security;
revoke all on welmity_admin.wa_preference_events from public,anon,authenticated,service_role,welmity_admin_runtime;
grant select,insert(id,destination,purpose,state,source,actor,evidence_ciphertext) on welmity_admin.wa_preference_events to welmity_admin_runtime;
create policy preference_owner on welmity_admin.wa_preference_events for select to welmity_admin_runtime using (welmity_admin.whatsapp_live_owner());
create policy preference_write on welmity_admin.wa_preference_events for insert to welmity_admin_runtime with check (welmity_admin.whatsapp_live_owner() and actor::text=current_setting('welmity.whatsapp_actor',true));
-- The verified webhook can only add restrictions, never read, remove or grant.
create function welmity_admin.wa_inbound_stop(d text,s text) returns void language plpgsql security definer set search_path='' as $$
begin
 perform pg_advisory_xact_lock(28410,77);
 insert into welmity_admin.wa_preference_events(destination,purpose,state,source,inbound_sid)
 values(d,'all_block','blocked','inbound',s) on conflict(inbound_sid) do nothing;
end $$;
revoke all on function welmity_admin.wa_inbound_stop(text,text) from public,anon,authenticated,service_role;
grant execute on function welmity_admin.wa_inbound_stop(text,text) to welmity_admin_runtime;

create table welmity_admin.wa_campaign_grants (
 owner_id uuid not null references welmity_admin.users, template_id uuid not null, binding text not null,
 revision integer not null, version integer not null check(version>0), enabled boolean not null,
 category text not null check(category in ('utility','marketing')), fields jsonb not null check(jsonb_typeof(fields)='array' and octet_length(fields::text)<=49152),
 recorded_at timestamptz not null default clock_timestamp(), primary key(owner_id,template_id,version),
 foreign key(binding,template_id) references welmity_admin.whatsapp_live_templates(binding,id),
 foreign key(template_id,revision) references welmity_admin.whatsapp_live_template_versions(template_id,revision)
);
alter table welmity_admin.wa_campaign_grants enable row level security;
revoke all on welmity_admin.wa_campaign_grants from public,anon,authenticated,service_role,welmity_admin_runtime;
grant select,insert(owner_id,template_id,binding,revision,version,enabled,category,fields) on welmity_admin.wa_campaign_grants to welmity_admin_runtime;
create policy campaign_owner on welmity_admin.wa_campaign_grants to welmity_admin_runtime using (welmity_admin.whatsapp_live_owner() and owner_id::text=current_setting('welmity.whatsapp_actor',true));