BEGIN;
SET LOCAL search_path=pg_catalog,pg_temp;
SET LOCAL lock_timeout='5s';
DO $$
DECLARE body text; prior text:=$x$t.approved IS TRUE OR length(coalesce(b->>'sealed','')) NOT BETWEEN 30 AND 8192$x$;
BEGIN
 IF current_user<>'postgres' OR session_user NOT IN ('postgres','cli_login_postgres') OR NOT pg_has_role(session_user,'postgres','SET')
 OR current_database()<>'postgres' OR pg_is_in_recovery() OR current_setting('server_version_num')::int NOT BETWEEN 170000 AND 179999
 OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7709920285411005668'
 OR (SELECT count(*) FROM supabase_migrations.schema_migrations)<>161
 OR (SELECT max(version) FROM supabase_migrations.schema_migrations) IS DISTINCT FROM '20261227200000'
 OR NOT EXISTS(SELECT FROM pg_roles WHERE rolname='welmity_admin_runtime' AND NOT rolsuper AND NOT rolbypassrls)
 THEN RAISE EXCEPTION 'Expected WELMITY migration 161'; END IF;
 PERFORM pg_advisory_xact_lock(784392613);
 PERFORM pg_advisory_xact_lock(784392635);
 body:=pg_get_functiondef('welmity_admin.mail_control_v1(jsonb)'::regprocedure);
 IF cardinality(string_to_array(body,prior))<>2 OR cardinality(string_to_array(body,'AND NOT m.active THEN UPDATE'))<>2 THEN RAISE EXCEPTION 'Unexpected mailbox control'; END IF;
 -- Keep the existing owner, freshness and revision checks. A verified
 -- reconnect never changes approval or employee assignments.
 body:=replace(body,prior,$x$length(coalesce(b->>'sealed','')) NOT BETWEEN 30 AND 8192
   OR b->>'address' IS DISTINCT FROM m.address OR (b->>'version')::uuid IS DISTINCT FROM t.version
   OR coalesce(b->'probe'->>'identity','') NOT IN ('primary','alias')
   OR (t.approved IS TRUE AND (b->'probe'->>'identity' IS DISTINCT FROM 'primary' OR NOT m.active))$x$);
 EXECUTE replace(body,'AND NOT m.active THEN UPDATE',$x$AND (NOT m.active OR op='link') THEN UPDATE$x$);
END $$;
COMMIT;