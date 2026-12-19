-- L8D.3: navigation-only capability, shares the L8D.2 authorization predicate.
-- No data collection, new release flags, or changes to owner RLS.
create function welmity_admin.whatsapp_live_staff_navigation()
returns boolean language sql stable security definer set search_path='' as $fn$
 select current_setting('transaction_isolation')='read committed'
 and welmity_admin.whatsapp_live_staff_actor() is not null
$fn$;
revoke all on function welmity_admin.whatsapp_live_staff_navigation() from public,anon,authenticated,service_role,welmity_admin_runtime;
grant execute on function welmity_admin.whatsapp_live_staff_navigation() to welmity_admin_runtime;
