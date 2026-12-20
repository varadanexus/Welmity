-- Catalogue evidence only. No grants or changes to live dispatch or its mappings.
create table welmity_admin.whatsapp_live_template_sync_events (
 id uuid primary key default gen_random_uuid(),
 binding text not null check(binding ~ '^[a-f0-9]{64}$'),
 actor_id uuid not null references welmity_admin.users(id),
 started_at timestamptz not null default now(),
 finished_at timestamptz,
 outcome text not null default 'running' check(outcome in ('running','success','invalid_response','account_mismatch','unavailable','unauthorized','rate_limited','duplicate','expired','failed','limit')),
 records integer check(records between 0 and 5000),
 unique(binding,id),
 check((outcome='running')=(finished_at is null)),
 check((outcome='success')=(records is not null))
);
create unique index whatsapp_template_one_run on welmity_admin.whatsapp_live_template_sync_events(binding) where outcome='running';
create index whatsapp_template_recent on welmity_admin.whatsapp_live_template_sync_events(binding,started_at desc);

create table welmity_admin.whatsapp_live_templates (
 id uuid primary key default gen_random_uuid(),
 binding text not null,
 content_sid text not null check(content_sid ~ '^HX[a-f0-9]{32}$'),
 revision integer not null check(revision>0),
 last_sync uuid not null,
 created_at timestamptz not null default now(),
 seen_at timestamptz not null default now(),
 unique(binding,content_sid), unique(binding,id),
 foreign key(binding,last_sync) references welmity_admin.whatsapp_live_template_sync_events(binding,id)
);
create table welmity_admin.whatsapp_live_template_versions (
 binding text not null,
 template_id uuid not null,
 revision integer not null check(revision>0),
 sync_id uuid not null,
 created_at timestamptz not null default now(),
 snapshot jsonb not null check(jsonb_typeof(snapshot)='object' and snapshot ?& array['status','category','language','name','components','isolated']
   and jsonb_typeof(snapshot->'components')='array' and jsonb_typeof(snapshot->'isolated')='boolean'),
 primary key(template_id,revision),
 foreign key(binding,template_id) references welmity_admin.whatsapp_live_templates(binding,id),
 foreign key(binding,sync_id) references welmity_admin.whatsapp_live_template_sync_events(binding,id)
);
alter table welmity_admin.whatsapp_live_templates add constraint whatsapp_template_current_version
 foreign key(id,revision) references welmity_admin.whatsapp_live_template_versions(template_id,revision) deferrable initially deferred;
create index whatsapp_template_seen on welmity_admin.whatsapp_live_templates(binding,seen_at desc);
create index whatsapp_template_status on welmity_admin.whatsapp_live_template_versions(binding,(snapshot->>'status'),(snapshot->>'category'),(snapshot->>'language'));

do $$
declare t text;
begin
 foreach t in array array['whatsapp_live_templates','whatsapp_live_template_versions','whatsapp_live_template_sync_events'] loop
  execute format('alter table welmity_admin.%I enable row level security',t);
  execute format('revoke all on welmity_admin.%I from public,anon,authenticated,service_role,welmity_admin_runtime',t);
  execute format('grant select on welmity_admin.%I to welmity_admin_runtime',t);
  execute format('create policy catalogue_read on welmity_admin.%I for select to welmity_admin_runtime using (welmity_admin.whatsapp_live_owner())',t);
 end loop;
end $$;
grant insert(binding,actor_id),update(finished_at,outcome,records) on welmity_admin.whatsapp_live_template_sync_events to welmity_admin_runtime;
create policy sync_start on welmity_admin.whatsapp_live_template_sync_events for insert to welmity_admin_runtime
 with check (welmity_admin.whatsapp_live_owner() and actor_id::text=current_setting('welmity.whatsapp_actor',true));
create policy sync_finish on welmity_admin.whatsapp_live_template_sync_events for update to welmity_admin_runtime
 using (welmity_admin.whatsapp_live_owner() and outcome='running')
 with check (outcome='expired' or (outcome<>'running' and actor_id::text=current_setting('welmity.whatsapp_actor',true)));

grant insert(binding,content_sid,revision,last_sync),update(revision,last_sync,seen_at) on welmity_admin.whatsapp_live_templates to welmity_admin_runtime;
grant insert(binding,template_id,revision,sync_id,snapshot) on welmity_admin.whatsapp_live_template_versions to welmity_admin_runtime;
create policy catalogue_create on welmity_admin.whatsapp_live_templates for insert to welmity_admin_runtime
 with check (welmity_admin.whatsapp_live_owner() and revision=1);
create policy catalogue_advance on welmity_admin.whatsapp_live_templates for update to welmity_admin_runtime
 using (welmity_admin.whatsapp_live_owner()) with check (welmity_admin.whatsapp_live_owner());
create policy version_append on welmity_admin.whatsapp_live_template_versions for insert to welmity_admin_runtime
 with check (welmity_admin.whatsapp_live_owner() and exists(select 1 from welmity_admin.whatsapp_live_template_sync_events e
  where e.id=sync_id and e.actor_id::text=current_setting('welmity.whatsapp_actor',true) and e.outcome='running'));