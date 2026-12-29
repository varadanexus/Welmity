-- M02.11 / 173. Local proposal only. English remains implicit and mandatory.
BEGIN;
SET LOCAL search_path=pg_catalog,pg_temp;
SET LOCAL lock_timeout='5s';
DO $$ BEGIN
 PERFORM pg_advisory_xact_lock(784392635);
 IF current_user<>'postgres' OR session_user NOT IN ('postgres','cli_login_postgres') OR current_database()<>'postgres'
 OR inet_server_port() IS DISTINCT FROM 5432 OR pg_is_in_recovery()
 OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7709920285411005668'
 OR (SELECT count(*) FROM supabase_migrations.schema_migrations)<>172
 OR (SELECT max(version) FROM supabase_migrations.schema_migrations) IS DISTINCT FROM '20261228060000'
 OR NOT EXISTS(SELECT FROM supabase_migrations.schema_migrations WHERE version='20261228050000')
 OR NOT EXISTS(SELECT FROM pg_roles WHERE rolname='welmity_admin_runtime' AND NOT rolsuper AND NOT rolbypassrls AND NOT rolcreaterole)
 OR NOT has_schema_privilege('welmity_admin_runtime','welmity_admin','USAGE')
 OR has_schema_privilege('welmity_admin_runtime','welmity_admin','CREATE') OR pg_has_role('welmity_admin_runtime','postgres','MEMBER')
 OR (SELECT count(*) FROM pg_class WHERE oid IN ('welmity_admin.clinical_register'::regclass,'welmity_admin.search_paths'::regclass) AND relrowsecurity AND relowner='postgres'::regrole)<>2
 OR to_regprocedure('welmity_admin.search_enqueue(text)') IS NULL
 THEN RAISE EXCEPTION 'Expected guarded WELMITY 172'; END IF;
END $$;
CREATE TABLE welmity_admin.translation_languages(
 lang text PRIMARY KEY CHECK(lang IN ('ar','fr','bn','ru','es','pt','sw','hi','ur')),
 enabled boolean NOT NULL DEFAULT false,version integer NOT NULL DEFAULT 1,terms jsonb NOT NULL DEFAULT '{}' CHECK(jsonb_typeof(terms)='object'));
INSERT INTO welmity_admin.translation_languages(lang) SELECT unnest(ARRAY['ar','fr','bn','ru','es','pt','sw','hi','ur']);
CREATE TABLE welmity_admin.translations(
 lang text REFERENCES welmity_admin.translation_languages,path text CHECK(length(path)<=240 AND path ~ '^/((about|contact|faq|how-it-works|our-approach|partners|services|second-opinion|travel-support|treatments|knowledge|destinations|why-india|destinations/india)|(knowledge|treatments|specialities)/[a-z0-9]+(-[a-z0-9]+)*)?$'),
 version integer NOT NULL CHECK(version>0),data jsonb NOT NULL CHECK(jsonb_typeof(data)='object'),PRIMARY KEY(lang,path),
 url text GENERATED ALWAYS AS ('/'||lang||coalesce(nullif(path,'/'),'')) STORED);
CREATE INDEX translation_live ON welmity_admin.translations(url) WHERE data->>'status'='Published';
CREATE TABLE welmity_admin.translation_history(lang text,path text,version integer,actor uuid REFERENCES welmity_admin.users,occurred timestamptz NOT NULL DEFAULT clock_timestamp(),operation text NOT NULL,snapshot jsonb NOT NULL,PRIMARY KEY(lang,path,version),FOREIGN KEY(lang,path) REFERENCES welmity_admin.translations);
ALTER TABLE welmity_admin.translation_languages ENABLE ROW LEVEL SECURITY;
ALTER TABLE welmity_admin.translations ENABLE ROW LEVEL SECURITY;
ALTER TABLE welmity_admin.translation_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON welmity_admin.translation_languages,welmity_admin.translations,welmity_admin.translation_history FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;
GRANT SELECT,UPDATE ON welmity_admin.translation_languages TO welmity_admin_runtime;
GRANT SELECT,INSERT,UPDATE ON welmity_admin.translations TO welmity_admin_runtime;
GRANT SELECT,INSERT ON welmity_admin.translation_history TO welmity_admin_runtime;
CREATE POLICY language_server ON welmity_admin.translation_languages TO welmity_admin_runtime USING(true) WITH CHECK(true);
CREATE POLICY translation_server ON welmity_admin.translations TO welmity_admin_runtime USING(true) WITH CHECK(true);
CREATE POLICY translation_log ON welmity_admin.translation_history TO welmity_admin_runtime USING(true) WITH CHECK(true);
DO $$ DECLARE src text;needle text:='welmity_admin.explicit_campaign_keys()';BEGIN
 src:=pg_get_functiondef('welmity_admin.employee_grants_v1(uuid,text[],text[],boolean)'::regprocedure);
 IF length(src)-length(replace(src,needle,''))<>2*length(needle) OR position('clinical-editorial.archive' IN src)=0 OR position('IF NOT root THEN' IN src)=0 THEN RAISE EXCEPTION 'Review employee grant contract'; END IF;
 EXECUTE replace(src,needle,needle||$keys$||CASE WHEN root THEN ARRAY['page:website/translations.open','translations.read','translations.write','translations.assign','translations.review','translations.approve','translations.publish','translations.withdraw','translations.languages'] ELSE '{}'::text[] END$keys$);
END $$;
CREATE VIEW public.welmity_translations WITH(security_barrier=true) AS
 SELECT t.lang,t.path,t.data->>'source' source,t.data->>'clinical' clinical,t.data->>'digest' digest,t.data->'copy' copy
 FROM welmity_admin.translations t JOIN welmity_admin.translation_languages l USING(lang)
 LEFT JOIN public.welmity_clinical c ON c.path=t.path
 WHERE l.enabled AND t.data->>'status'='Published' AND t.data->>'digest' ~ '^[a-f0-9]{64}$'
 AND t.data->>'submitted'=t.data->>'digest' AND t.data->>'review'=t.data->>'digest' AND t.data->>'approval'=t.data->>'digest'
 AND t.data->>'translator'<>t.data->>'reviewer'
 AND (t.path !~ '^/(knowledge|treatments|specialities)/' OR (c.edition->>'revision'=t.data->>'clinical' AND t.data->>'medicine'=t.data->>'digest'));
REVOKE ALL ON public.welmity_translations FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;
GRANT SELECT ON public.welmity_translations TO anon,authenticated;
DO $$ DECLARE existing text;src text;needle text:='(SELECT path FROM welmity_admin.clinical_register WHERE path>s.reconcile_after';BEGIN
 SELECT pg_get_expr(conbin,conrelid) INTO STRICT existing FROM pg_constraint WHERE conrelid='welmity_admin.search_paths'::regclass AND conname='search_paths_path_check' AND contype='c';
 ALTER TABLE welmity_admin.search_paths DROP CONSTRAINT search_paths_path_check;
 EXECUTE format('ALTER TABLE welmity_admin.search_paths ADD CONSTRAINT search_paths_path_check CHECK ((%s) OR (length(path)<=243 AND path ~ %L))',existing,'^/(ar|fr|bn|ru|es|pt|sw|hi|ur)(/(about|contact|faq|how-it-works|our-approach|partners|services|second-opinion|travel-support|treatments|knowledge|destinations|why-india|destinations/india|(knowledge|treatments|specialities)/[a-z0-9]+(-[a-z0-9]+)*))?$');
 src:=pg_get_functiondef('welmity_admin.search_claim(text,uuid,bigint)'::regprocedure);
 IF position(needle IN src)=0 OR position('seeded AS (' IN src)=0 THEN RAISE EXCEPTION 'Review delivery cursor'; END IF;
 EXECUTE replace(src,needle,$w$(SELECT url AS path FROM welmity_admin.translations WHERE url>s.reconcile_after AND data->>'status'='Published' ORDER BY url LIMIT 100) UNION $w$||needle);
END $$;
CREATE FUNCTION welmity_admin.translation_event() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE p text;changed record;BEGIN
 IF TG_TABLE_NAME='translations' THEN
  IF NEW.data->>'status'='Published' OR OLD.data->>'status'='Published' THEN
   PERFORM welmity_admin.search_enqueue(NEW.url);PERFORM welmity_admin.search_enqueue(NEW.path);
  END IF;
 ELSIF TG_TABLE_NAME='translation_languages' THEN
  FOR p IN SELECT url FROM welmity_admin.translations WHERE lang=NEW.lang AND data->>'status'='Published' ORDER BY url LOOP PERFORM welmity_admin.search_enqueue(p); END LOOP;
 ELSE
  IF NEW.data->>'status'='Published' AND NEW.data->>'revision'=OLD.data->>'revision' THEN RETURN NULL; END IF;
  FOR changed IN UPDATE welmity_admin.translations SET version=version+1,
   data=(data-ARRAY['review','approval','medicine','doctor'])||jsonb_build_object('status','Outdated')
   WHERE path=NEW.path AND data->>'status'<>'Withdrawn' RETURNING lang,path,version,data LOOP
   INSERT INTO welmity_admin.translation_history(lang,path,version,operation,snapshot) VALUES(changed.lang,changed.path,changed.version,'source_invalidated',changed.data);
   INSERT INTO welmity_admin.audit(actor_id,action,module,target) VALUES(NULL,'translation_invalidated','translations',changed.lang||changed.path);
  END LOOP;
 END IF;RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION welmity_admin.translation_event() FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;
CREATE TRIGGER translation_change AFTER INSERT OR UPDATE ON welmity_admin.translations FOR EACH ROW EXECUTE FUNCTION welmity_admin.translation_event();
CREATE TRIGGER translation_switch AFTER UPDATE ON welmity_admin.translation_languages FOR EACH ROW WHEN(NEW.enabled IS DISTINCT FROM OLD.enabled) EXECUTE FUNCTION welmity_admin.translation_event();
CREATE TRIGGER translation_clinical AFTER UPDATE ON welmity_admin.clinical_register FOR EACH ROW WHEN(OLD.data->>'status'='Published') EXECUTE FUNCTION welmity_admin.translation_event();
COMMIT;