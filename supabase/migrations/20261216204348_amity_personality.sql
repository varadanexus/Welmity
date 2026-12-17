create table if not exists welmity_admin.amity_personality (
 id integer primary key check(id=1),
 tone text not null default 'warm' check(tone in ('warm','professional','balanced')),
 length text not null default 'balanced' check(length in ('brief','balanced')),
 language text not null default 'match' check(language in ('match','english')),
 followup text not null default 'gentle' check(followup in ('gentle','minimal')),
 updated_at timestamptz not null default now()
);
insert into welmity_admin.amity_personality(id) values(1) on conflict do nothing;
alter table welmity_admin.amity_personality enable row level security;
revoke all on welmity_admin.amity_personality from public,anon,authenticated,service_role;
grant select,update on welmity_admin.amity_personality to welmity_admin_runtime;
drop policy if exists amity_personality_runtime on welmity_admin.amity_personality;
create policy amity_personality_runtime on welmity_admin.amity_personality for all to welmity_admin_runtime using (true) with check (true);