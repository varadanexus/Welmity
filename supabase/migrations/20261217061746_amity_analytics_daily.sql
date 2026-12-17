create table if not exists welmity_admin.amity_analytics_daily (
 day date not null,
 source text not null check(source in ('sandbox','preview')),
 event text not null check(event in ('first_turn','next_turn','reply_completed','form_opened')),
 count integer not null check(count between 1 and 1000),
 primary key(day,source,event)
);
alter table welmity_admin.amity_analytics_daily enable row level security;
revoke all on welmity_admin.amity_analytics_daily from public,anon,authenticated,service_role;
grant select,insert on welmity_admin.amity_analytics_daily to welmity_admin_runtime;
grant update(count) on welmity_admin.amity_analytics_daily to welmity_admin_runtime;
drop policy if exists amity_analytics_runtime on welmity_admin.amity_analytics_daily;
create policy amity_analytics_runtime on welmity_admin.amity_analytics_daily for all to welmity_admin_runtime using(true) with check(true);