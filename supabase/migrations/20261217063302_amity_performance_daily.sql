create table if not exists welmity_admin.amity_performance_daily (
 day date not null,
 source text not null check(source in ('sandbox','preview')),
 metric text not null check(metric in ('cloudflare','groq','router')),
 outcome text not null check((metric='router' and outcome in ('model','cache','limit','unavailable')) or (metric in ('cloudflare','groq') and outcome in ('accepted','rejected','http_error','network_error'))),
 count integer not null check(count between 1 and 1000),
 total_ms integer not null check(total_ms between 0 and 120000000),
 max_ms integer not null check(max_ms between 0 and 120000),
 check(total_ms>=max_ms and total_ms<=count*120000),
 primary key(day,source,metric,outcome)
);
alter table welmity_admin.amity_performance_daily enable row level security;
revoke all on welmity_admin.amity_performance_daily from public,anon,authenticated,service_role;
grant select,insert on welmity_admin.amity_performance_daily to welmity_admin_runtime;
grant update(count,total_ms,max_ms) on welmity_admin.amity_performance_daily to welmity_admin_runtime;
drop policy if exists amity_performance_runtime on welmity_admin.amity_performance_daily;
create policy amity_performance_runtime on welmity_admin.amity_performance_daily for all to welmity_admin_runtime using(true) with check(true);