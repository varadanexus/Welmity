create table if not exists welmity_admin.amity_policy (
  id integer primary key check (id=1), enabled boolean not null default false,
  cloudflare boolean not null default true, groq boolean not null default true,
  first_provider text not null default 'cloudflare' check(first_provider in ('cloudflare','groq')),
  visitor_cap integer not null default 12 check(visitor_cap between 1 and 12),
  daily_cap integer not null default 120 check(daily_cap between 1 and 120),
  cf_cap integer not null default 48 check(cf_cap between 1 and 48),
  groq_cap integer not null default 80 check(groq_cap between 1 and 80),
  updated_at timestamptz not null default now()
);
insert into welmity_admin.amity_policy(id) values(1) on conflict do nothing;
create table if not exists welmity_admin.amity_usage (
  day date not null, visitor_hash text not null check(visitor_hash ~ '^[0-9a-f]{64}$'),
  provider text not null check(provider in ('cloudflare','groq')),
  attempts integer not null check(attempts between 1 and 120),
  primary key(day,visitor_hash,provider)
);
alter table welmity_admin.amity_policy enable row level security;
alter table welmity_admin.amity_usage enable row level security;
revoke all on welmity_admin.amity_policy,welmity_admin.amity_usage from public,anon,authenticated,service_role;
grant select,update on welmity_admin.amity_policy to welmity_admin_runtime;
grant select,insert,update,delete on welmity_admin.amity_usage to welmity_admin_runtime;
create policy amity_runtime_policy on welmity_admin.amity_policy for all to welmity_admin_runtime using (true) with check (true);
create policy amity_runtime_usage on welmity_admin.amity_usage for all to welmity_admin_runtime using (true) with check (true);