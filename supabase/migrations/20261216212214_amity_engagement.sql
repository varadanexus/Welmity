create table if not exists welmity_admin.amity_engagement (
 id integer primary key check(id=1),
 welcome text not null default 'standard' check(welcome in ('standard','concise','supportive')),
 invitation text not null default 'standard' check(invitation in ('standard','minimal','off')),
 button text not null default 'contact' check(button in ('contact','assistance')),
 directory text not null default 'warm' check(directory in ('warm','concise')),
 updated_at timestamptz not null default now()
);
insert into welmity_admin.amity_engagement(id) values(1) on conflict do nothing;
alter table welmity_admin.amity_engagement enable row level security;
revoke all on welmity_admin.amity_engagement from public,anon,authenticated,service_role;
grant select,update on welmity_admin.amity_engagement to welmity_admin_runtime;
drop policy if exists amity_engagement_runtime on welmity_admin.amity_engagement;
create policy amity_engagement_runtime on welmity_admin.amity_engagement for all to welmity_admin_runtime using (true) with check (true);