-- 181: additive aggregate fields only. Preserve the existing definer, ACL and capped details.
BEGIN;
SET LOCAL search_path=pg_catalog,pg_temp;
SET LOCAL lock_timeout='5s';
DO $$ BEGIN
 PERFORM pg_advisory_xact_lock(784392635);
 IF current_user<>'postgres' OR session_user NOT IN ('postgres','cli_login_postgres') OR current_database()<>'postgres'
 OR inet_server_port() IS DISTINCT FROM 5432 OR pg_is_in_recovery()
 OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7709920285411005668'
 OR (SELECT count(*) FROM supabase_migrations.schema_migrations)<>180
 OR (SELECT max(version) FROM supabase_migrations.schema_migrations) IS DISTINCT FROM '20261229070000'
 OR md5(pg_get_functiondef('welmity_admin.search_snapshot()'::regprocedure)) IS DISTINCT FROM '9c76f253eb18685126d72f4a6c9a1a55'
 OR (SELECT count(*) FROM pg_class WHERE oid IN ('welmity_admin.search_paths'::regclass,'welmity_admin.search_results'::regclass,'welmity_admin.search_delivery'::regclass) AND relrowsecurity AND relowner='postgres'::regrole)<>3
 THEN RAISE EXCEPTION 'Unexpected search snapshot baseline'; END IF;
END $$;
CREATE OR REPLACE FUNCTION welmity_admin.search_snapshot() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT jsonb_build_object('enabled',enabled,'failures',failures,'due',due,'outcome',outcome,'busy',lease IS NOT NULL,
 'registered',n.registered,'acknowledged',n.ack,'pending',n.pending,'checking',n.checking,'changed',n.changed,
 'lastSuccess',(SELECT max(occurred) FROM welmity_admin.search_results WHERE outcome IN (200,202)),
 'queue',coalesce((SELECT jsonb_agg(q) FROM (SELECT path,pending,sent IS NOT NULL acknowledged,lease IS NOT NULL claimed FROM welmity_admin.search_paths ORDER BY pending NULLS LAST,path LIMIT 250) q),'[]'),
 'history',coalesce((SELECT jsonb_agg(h) FROM (SELECT occurred,outcome,failures,paths FROM welmity_admin.search_results ORDER BY seq DESC LIMIT 50) h),'[]')) FROM welmity_admin.search_delivery CROSS JOIN
 (SELECT count(*) registered,count(sent) ack,count(pending) pending,
 count(*) FILTER(WHERE pending IS NOT NULL AND candidate IS NULL AND sent IS NOT NULL) checking,
 count(*) FILTER(WHERE pending IS NOT NULL AND candidate IS NOT NULL AND candidate IS DISTINCT FROM sent) changed FROM welmity_admin.search_paths) n
$$;
COMMIT;