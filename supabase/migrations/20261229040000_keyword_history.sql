-- M02.14B / 177. Historical keyword snapshots only. No research payload.
BEGIN;
SET LOCAL search_path=pg_catalog,pg_temp;
SET LOCAL lock_timeout='5s';
DO $$ BEGIN
 PERFORM pg_advisory_xact_lock(784392635);
 IF current_user<>'postgres' OR session_user NOT IN ('postgres','cli_login_postgres') OR current_database()<>'postgres'
 OR inet_server_port() IS DISTINCT FROM 5432 OR pg_is_in_recovery()
 OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7709920285411005668'
 OR (SELECT count(*) FROM supabase_migrations.schema_migrations)<>176
 OR (SELECT max(version) FROM supabase_migrations.schema_migrations) IS DISTINCT FROM '20261229030000'
 OR NOT EXISTS(SELECT FROM supabase_migrations.schema_migrations WHERE version='20261228060000')
 OR NOT EXISTS(SELECT FROM supabase_migrations.schema_migrations WHERE version='20261228050000')
 OR NOT EXISTS(SELECT FROM pg_roles WHERE rolname='welmity_admin_runtime' AND NOT rolsuper AND NOT rolbypassrls AND NOT rolcreaterole)
 OR NOT has_schema_privilege('welmity_admin_runtime','welmity_admin','USAGE')
 OR has_schema_privilege('welmity_admin_runtime','welmity_admin','CREATE') OR pg_has_role('welmity_admin_runtime','postgres','MEMBER')
 OR (SELECT count(*) FROM pg_class WHERE oid IN ('welmity_admin.amity_live_enquiries'::regclass,'welmity_admin.translations'::regclass) AND relrowsecurity AND relowner='postgres'::regrole)<>2
 OR (SELECT count(*) FROM pg_class WHERE oid IN ('welmity_admin.search_records'::regclass,'welmity_admin.search_versions'::regclass) AND relrowsecurity AND relowner='postgres'::regrole)<>2
 OR NOT EXISTS(SELECT FROM pg_trigger WHERE tgrelid='welmity_admin.search_records'::regclass AND tgname='search_record_change' AND tgenabled='O')
 THEN RAISE EXCEPTION 'Expected guarded WELMITY 176'; END IF;
END $$;
ALTER TABLE welmity_admin.search_records DROP CONSTRAINT search_records_check,
 ADD CONSTRAINT search_records_check CHECK(actor IS NOT NULL OR (version=1 AND (
  (section IN ('competitors','backlinks') AND id LIKE 'm024-%') OR
  (section='keywords' AND id ~ '^m024-keyword-[0-9]+-[0-9]+$'))));
ALTER TABLE welmity_admin.search_versions DROP CONSTRAINT search_versions_check,
 ADD CONSTRAINT search_versions_check CHECK(actor IS NOT NULL OR (version=1 AND (
  (section IN ('competitors','backlinks') AND id LIKE 'm024-%') OR
  (section='keywords' AND id ~ '^m024-keyword-[0-9]+-[0-9]+$'))));
-- Runtime INSERT/UPDATE still requires a staff actor under search_editor.
COMMIT;
