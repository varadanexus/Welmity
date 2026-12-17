-- Add isolated production aggregates. Existing table RLS and restricted runtime grants remain unchanged.
alter table welmity_admin.amity_policy
 add column public_performance_enabled boolean not null default false,
 add column public_performance_revision integer not null default 0 check(public_performance_revision >= 0);
alter table welmity_admin.amity_performance_daily drop constraint amity_performance_daily_source_check;
alter table welmity_admin.amity_performance_daily add constraint amity_performance_daily_source_check check(source in ('sandbox','preview','production'));
