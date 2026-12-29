-- 182 / M02.14J.1. Only the authorised desk needs a cross-language register.
BEGIN;
SET LOCAL search_path=pg_catalog,pg_temp;
SET LOCAL lock_timeout='5s';
DO $$ BEGIN
 PERFORM pg_advisory_xact_lock(784392635);
 IF current_user<>'postgres' OR session_user NOT IN ('postgres','cli_login_postgres') OR current_database()<>'postgres'
 OR inet_server_port() IS DISTINCT FROM 5432 OR pg_is_in_recovery()
 OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7709920285411005668'
 OR (SELECT count(*) FROM supabase_migrations.schema_migrations)<>181
 OR (SELECT max(version) FROM supabase_migrations.schema_migrations) IS DISTINCT FROM '20261229080000'
 OR (SELECT count(*) FROM pg_class WHERE relowner='postgres'::regrole AND reloptions @> ARRAY['security_barrier=true'] AND
  ((oid='public.welmity_translations'::regclass AND md5(pg_get_viewdef(oid))='bacc787f3215c3867e590c84cd6b5bde') OR
   (oid='public.welmity_clinical'::regclass AND md5(pg_get_viewdef(oid))='2c000acd099fff61a7a37e696d6c989f')))<>2
 THEN RAISE EXCEPTION 'Unexpected publication register baseline'; END IF;
END $$;

CREATE FUNCTION welmity_admin.search_register(roots text[],languages text[],first_row integer)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp SET enable_nestloop=off AS $$
 WITH visible AS MATERIALIZED (
  SELECT t.lang,t.path FROM public.welmity_translations t
  JOIN (SELECT DISTINCT unnest(roots) AS path) r ON r.path=t.path
  WHERE t.lang=ANY(languages)
 ), counts AS (SELECT lang,count(*) n FROM visible GROUP BY lang),
 families AS (SELECT path,count(*) n FROM visible GROUP BY path),
 windowed AS (SELECT lang,path FROM visible ORDER BY lang,path LIMIT CASE WHEN first_row<0 THEN 0 ELSE 60 END OFFSET greatest(0,first_row))
 SELECT jsonb_build_object(
  'counts',coalesce((SELECT jsonb_object_agg(lang,n) FROM counts),'{}'::jsonb),
  'families',coalesce((SELECT jsonb_object_agg(path,n) FROM families WHERE first_row>=0),'{}'::jsonb),
  'items',coalesce((SELECT jsonb_agg(w ORDER BY lang,path) FROM windowed w),'[]'::jsonb))
$$;
REVOKE ALL ON FUNCTION welmity_admin.search_register(text[],text[],integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION welmity_admin.search_register(text[],text[],integer) TO welmity_admin_runtime;
COMMIT;