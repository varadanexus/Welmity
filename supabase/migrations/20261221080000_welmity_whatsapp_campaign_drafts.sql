-- Planning only. No queue, dispatch permissions or executable schedule.
create table welmity_admin.whatsapp_audience_groups (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null references welmity_admin.users,
 name text not null check(length(trim(name)) between 1 and 100), description text not null default '' check(length(description)<=400),
 archived boolean not null default false, revision integer not null default 1 check(revision>0),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(owner_id,id)
);
create table welmity_admin.whatsapp_campaigns (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null references welmity_admin.users,
 name text not null check(length(trim(name)) between 1 and 100), description text not null default '' check(length(description)<=400),
 category text not null check(category in ('UTILITY','MARKETING')), reference text not null default '' check(length(reference)<=64),
 tags text not null default '' check(length(tags)<=160), status text not null default 'draft' check(status='draft'),
 template_id uuid, template_revision integer, foreign key(template_id,template_revision) references welmity_admin.whatsapp_live_template_versions(template_id,revision) match full,
 zone text not null default 'Asia/Kolkata' check(length(zone) between 1 and 80), intended_at timestamptz,
 step integer not null default 0 check(step between 0 and 5), revision integer not null default 1 check(revision>0),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(owner_id,id)
);
create table welmity_admin.whatsapp_audience_group_members (
 owner_id uuid not null, group_id uuid not null, recipient_id uuid not null references welmity_admin.whatsapp_live_recipients,
 primary key(group_id,recipient_id), foreign key(owner_id,group_id) references welmity_admin.whatsapp_audience_groups(owner_id,id)
);
create table welmity_admin.whatsapp_campaign_sources (
 owner_id uuid not null, campaign_id uuid not null, group_id uuid not null, group_revision integer not null check(group_revision>0),
 primary key(campaign_id,group_id), foreign key(owner_id,group_id) references welmity_admin.whatsapp_audience_groups(owner_id,id),
 foreign key(owner_id,campaign_id) references welmity_admin.whatsapp_campaigns(owner_id,id) on delete cascade
);
create table welmity_admin.whatsapp_campaign_recipients (
 owner_id uuid not null, campaign_id uuid not null, recipient_id uuid not null references welmity_admin.whatsapp_live_recipients,
 manual boolean not null, occurrences integer not null check(occurrences between 1 and 51), excluded boolean not null,
 primary key(campaign_id,recipient_id), foreign key(owner_id,campaign_id) references welmity_admin.whatsapp_campaigns(owner_id,id) on delete cascade
);
create table welmity_admin.whatsapp_campaign_events (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null references welmity_admin.users, target uuid not null,
 entity text not null check(entity in ('campaign','group')), operation text not null check(operation in ('create','update','duplicate','delete','archive','restore','rename','refresh')),
 revision integer not null, members integer not null check(members>=0), recorded_at timestamptz not null default clock_timestamp()
);
create index on welmity_admin.whatsapp_campaigns(owner_id,updated_at desc,id);
create index on welmity_admin.whatsapp_audience_groups(owner_id,archived,updated_at desc);
create index on welmity_admin.whatsapp_campaign_events(owner_id,target,recorded_at desc);
create index on welmity_admin.whatsapp_campaign_sources(group_id);
create index on welmity_admin.whatsapp_campaign_recipients(recipient_id);
create index on welmity_admin.whatsapp_audience_group_members(recipient_id);
do $$ declare t text;
begin
 foreach t in array array['whatsapp_audience_groups','whatsapp_campaigns','whatsapp_audience_group_members','whatsapp_campaign_sources','whatsapp_campaign_recipients','whatsapp_campaign_events'] loop
  execute format('alter table welmity_admin.%I enable row level security',t);
  execute format('revoke all on welmity_admin.%I from public,anon,authenticated,service_role,welmity_admin_runtime',t);
  execute format('create policy campaign_owner on welmity_admin.%I to welmity_admin_runtime using (welmity_admin.whatsapp_live_owner() and owner_id::text=current_setting(''welmity.whatsapp_actor'',true))',t);
  execute format('grant select,insert on welmity_admin.%I to welmity_admin_runtime',t);
  if t not in ('whatsapp_campaign_events','whatsapp_audience_groups') then execute format('grant delete on welmity_admin.%I to welmity_admin_runtime',t); end if;
 end loop;
end $$;
grant update(name,description,archived,revision,updated_at) on welmity_admin.whatsapp_audience_groups to welmity_admin_runtime;
grant update(name,description,category,reference,tags,template_id,template_revision,zone,intended_at,step,revision,updated_at) on welmity_admin.whatsapp_campaigns to welmity_admin_runtime;
create function welmity_admin.wa_campaign_revision() returns trigger language plpgsql set search_path='' as $$
begin
 if new.revision<>old.revision+1 then raise exception 'Invalid revision' using errcode='40001'; end if;
 new.updated_at:=clock_timestamp();return new;
end $$;
revoke all on function welmity_admin.wa_campaign_revision() from public,anon,authenticated,service_role,welmity_admin_runtime;
create trigger campaign_revision before update on welmity_admin.whatsapp_campaigns for each row execute function welmity_admin.wa_campaign_revision();
create trigger group_revision before update on welmity_admin.whatsapp_audience_groups for each row execute function welmity_admin.wa_campaign_revision();