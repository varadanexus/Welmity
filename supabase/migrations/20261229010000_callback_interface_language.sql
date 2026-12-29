-- M02.11D / 174. Proposal only. Keep callback consent and idempotency separate from attribution.
BEGIN;
SET LOCAL search_path=pg_catalog,pg_temp;
SET LOCAL lock_timeout='5s';
DO $$ BEGIN
 PERFORM pg_advisory_xact_lock(784392635);
 IF current_user<>'postgres' OR session_user NOT IN ('postgres','cli_login_postgres') OR current_database()<>'postgres'
 OR inet_server_port() IS DISTINCT FROM 5432 OR pg_is_in_recovery()
 OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7709920285411005668'
 OR (SELECT count(*) FROM supabase_migrations.schema_migrations)<>173
 OR (SELECT max(version) FROM supabase_migrations.schema_migrations) IS DISTINCT FROM '20261228070000'
 OR NOT EXISTS(SELECT FROM supabase_migrations.schema_migrations WHERE version='20261228060000')
 OR NOT EXISTS(SELECT FROM supabase_migrations.schema_migrations WHERE version='20261228050000')
 OR NOT EXISTS(SELECT FROM pg_roles WHERE rolname='welmity_admin_runtime' AND NOT rolsuper AND NOT rolbypassrls AND NOT rolcreaterole)
 OR NOT has_schema_privilege('welmity_admin_runtime','welmity_admin','USAGE')
 OR has_schema_privilege('welmity_admin_runtime','welmity_admin','CREATE') OR pg_has_role('welmity_admin_runtime','postgres','MEMBER')
 OR (SELECT count(*) FROM pg_class WHERE oid IN ('welmity_admin.amity_live_enquiries'::regclass,'welmity_admin.translations'::regclass) AND relrowsecurity AND relowner='postgres'::regrole)<>2
 THEN RAISE EXCEPTION 'Expected guarded WELMITY 173'; END IF;
END $$;
ALTER TABLE welmity_admin.amity_live_enquiries ADD COLUMN interface_language text
 CHECK (interface_language IN ('en','ar','fr','bn','ru','es','pt','sw','hi','ur'));
GRANT INSERT(interface_language),SELECT(interface_language) ON welmity_admin.amity_live_enquiries TO welmity_admin_runtime;
COMMIT;