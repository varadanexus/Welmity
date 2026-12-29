-- 179: same private register, history, delivery triggers and public columns.
BEGIN;
SET LOCAL search_path=pg_catalog,pg_temp;
SET LOCAL lock_timeout='5s';
DO $$ BEGIN
 PERFORM pg_advisory_xact_lock(784392635);
 IF current_user<>'postgres' OR session_user NOT IN ('postgres','cli_login_postgres') OR current_database()<>'postgres'
 OR inet_server_port() IS DISTINCT FROM 5432 OR pg_is_in_recovery()
 OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7709920285411005668'
 OR (SELECT count(*) FROM supabase_migrations.schema_migrations)<>178
 OR (SELECT max(version) FROM supabase_migrations.schema_migrations) IS DISTINCT FROM '20261229050000'
 OR (SELECT count(*) FROM pg_class WHERE oid IN ('welmity_admin.translation_languages'::regclass,'welmity_admin.translations'::regclass,'welmity_admin.translation_history'::regclass) AND relrowsecurity AND relowner='postgres'::regrole)<>3
 OR NOT EXISTS(SELECT FROM pg_trigger WHERE tgrelid='welmity_admin.translations'::regclass AND tgname='translation_change' AND tgenabled='O')
 OR (SELECT count(*) FROM welmity_admin.translation_languages WHERE NOT enabled AND version=1)<>9
 OR EXISTS(SELECT FROM welmity_admin.translations WHERE data->>'status' IS DISTINCT FROM 'Draft' OR version<>1)
 THEN RAISE EXCEPTION 'Expected WELMITY 178 and original private drafts'; END IF;
END $$;
CREATE OR REPLACE VIEW public.welmity_translations WITH(security_barrier=true) AS
 SELECT t.lang,t.path,t.data->>'source' source,t.data->>'clinical' clinical,t.data->>'digest' digest,
 CASE WHEN t.data->>'dictionary'=t.data->>'digest' THEN jsonb_build_object('@format','delta-1') ELSE t.data->'copy' END AS copy
 FROM welmity_admin.translations t JOIN welmity_admin.translation_languages l USING(lang)
 LEFT JOIN public.welmity_clinical c ON c.path=t.path
 WHERE l.enabled AND t.data->>'status'='Published' AND t.data->>'digest' ~ '^[a-f0-9]{64}$'
 AND t.data->>'source' ~ '^[a-f0-9]{64}$' AND jsonb_typeof(t.data->'copy')='object'
 AND (t.path !~ '^/(knowledge|treatments|specialities)/' OR c.edition IS NOT NULL)
 AND (t.data->>'ownerPublication'=t.data->>'digest' OR (
  t.data->>'submitted'=t.data->>'digest' AND t.data->>'review'=t.data->>'digest' AND t.data->>'approval'=t.data->>'digest'
  AND t.data->>'translator'<>t.data->>'reviewer'
  AND (t.path !~ '^/(knowledge|treatments|specialities)/' OR (c.edition->>'revision'=t.data->>'clinical' AND t.data->>'medicine'=t.data->>'digest'))));
WITH activated AS (UPDATE welmity_admin.translation_languages SET enabled=true,version=version+1 WHERE NOT enabled RETURNING lang)
 INSERT INTO welmity_admin.audit(actor_id,action,module,target) SELECT NULL,'translation_languages','translations',lang FROM activated;
COMMIT;