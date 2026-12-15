-- PROPOSAL ONLY. Apply after review to the Welmity project, not EMS.
-- No existing rows or account tables are modified. Private drafts and append-only revisions.
create table welmity_admin.cms_drafts (
 key text primary key check (key ~ '^[a-z]+(\.[a-z0-9]+)+$' and length(key)<=80),
 value text not null check (length(value)<=1000),
 version integer not null check (version>=1),
 updated_at timestamptz not null default now(),
 updated_by uuid not null references welmity_admin.users(id)
);
create table welmity_admin.cms_revisions (
 key text not null references welmity_admin.cms_drafts(key),
 value text not null check(length(value)<=1000),
 version integer not null check(version>=1),
 published_at timestamptz not null default now(),
 published_by uuid not null references welmity_admin.users(id),
 primary key(key,version)
);
create table public.welmity_cms_public (
 key text primary key check (key ~ '^[a-z]+(\.[a-z0-9]+)+$' and length(key)<=80),
 value text not null check(length(value)<=1000),
 published_at timestamptz not null default now()
);
alter table welmity_admin.cms_drafts enable row level security;
alter table welmity_admin.cms_revisions enable row level security;
alter table public.welmity_cms_public enable row level security;
revoke all on welmity_admin.cms_drafts,welmity_admin.cms_revisions,public.welmity_cms_public from public,anon,authenticated;
grant select,insert,update on welmity_admin.cms_drafts,public.welmity_cms_public to welmity_admin_runtime;
grant select,insert on welmity_admin.cms_revisions to welmity_admin_runtime;
grant select on public.welmity_cms_public to anon,authenticated;
create policy runtime_read on welmity_admin.cms_drafts for select to welmity_admin_runtime using(true);
create policy runtime_insert on welmity_admin.cms_drafts for insert to welmity_admin_runtime with check(true);
create policy runtime_update on welmity_admin.cms_drafts for update to welmity_admin_runtime using(true) with check(true);
create policy runtime_read on welmity_admin.cms_revisions for select to welmity_admin_runtime using(true);
create policy runtime_insert on welmity_admin.cms_revisions for insert to welmity_admin_runtime with check(true);
create policy published_read on public.welmity_cms_public for select to anon,authenticated,welmity_admin_runtime using(true);
create policy runtime_insert on public.welmity_cms_public for insert to welmity_admin_runtime with check(true);
create policy runtime_update on public.welmity_cms_public for update to welmity_admin_runtime using(true) with check(true);
-- cms.publish is a new app-level permission; existing roles intentionally do not gain it automatically.
-- No drafts, history, user IDs or personal data are readable through the public catalog.
