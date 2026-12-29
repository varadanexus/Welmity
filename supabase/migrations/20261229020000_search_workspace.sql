-- M02.12 / 175. Local proposal. No activation.
BEGIN;
SET LOCAL search_path=pg_catalog,pg_temp;
SET LOCAL lock_timeout='5s';
DO $$ BEGIN
 PERFORM pg_advisory_xact_lock(784392635);
 IF current_user<>'postgres' OR session_user NOT IN ('postgres','cli_login_postgres') OR current_database()<>'postgres'
 OR inet_server_port() IS DISTINCT FROM 5432 OR pg_is_in_recovery()
 OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7709920285411005668'
 OR (SELECT count(*) FROM supabase_migrations.schema_migrations)<>174
 OR (SELECT max(version) FROM supabase_migrations.schema_migrations) IS DISTINCT FROM '20261229010000'
 OR NOT EXISTS(SELECT FROM supabase_migrations.schema_migrations WHERE version='20261228060000')
 OR NOT EXISTS(SELECT FROM supabase_migrations.schema_migrations WHERE version='20261228050000')
 OR NOT EXISTS(SELECT FROM pg_roles WHERE rolname='welmity_admin_runtime' AND NOT rolsuper AND NOT rolbypassrls AND NOT rolcreaterole)
 OR NOT has_schema_privilege('welmity_admin_runtime','welmity_admin','USAGE')
 OR has_schema_privilege('welmity_admin_runtime','welmity_admin','CREATE') OR pg_has_role('welmity_admin_runtime','postgres','MEMBER')
 OR (SELECT count(*) FROM pg_class WHERE oid IN ('welmity_admin.amity_live_enquiries'::regclass,'welmity_admin.translations'::regclass) AND relrowsecurity AND relowner='postgres'::regrole)<>2
 THEN RAISE EXCEPTION 'Expected guarded WELMITY 174'; END IF;
END $$;
DO $$ DECLARE src text;needle text:='welmity_admin.explicit_campaign_keys()';BEGIN
 src:=pg_get_functiondef('welmity_admin.employee_grants_v1(uuid,text[],text[],boolean)'::regprocedure);
 IF length(src)-length(replace(src,needle,''))<>2*length(needle) OR position('translations.languages' IN src)=0 OR position('IF NOT root THEN' IN src)=0 THEN RAISE EXCEPTION 'Review grant contract'; END IF;
 EXECUTE replace(src,needle,needle||$keys$||CASE WHEN root THEN ARRAY['search-overview.read','page:search/search-overview.open','search-pages.read','page:search/search-pages.open','search-keywords.read','page:search/search-keywords.open','search-technical.read','page:search/search-technical.open','search-content.read','page:search/search-content.open','search-international.read','page:search/search-international.open','search-indexing.read','page:search/search-indexing.open','search-schema.read','page:search/search-schema.open','search-redirects.read','page:search/search-redirects.open','search-settings.read','page:search/search-settings.open','search-pages.write','search-pages.bulk','search-keywords.write','search-keywords.import','search-technical.inspect','search-international.write','search-indexing.retry','search-indexing.suspend','search-redirects.write','search-settings.write'] ELSE '{}'::text[] END$keys$);
END $$;
CREATE TABLE welmity_admin.search_records(
 section text CHECK(section IN ('pages','keywords','international','redirects','settings')),
 id text CHECK(length(id) BETWEEN 1 AND 300),version integer NOT NULL CHECK(version>0),
 data jsonb NOT NULL CHECK(jsonb_typeof(data)='object' AND octet_length(data::text)<=16384),
 actor uuid NOT NULL REFERENCES welmity_admin.users, changed timestamptz NOT NULL DEFAULT clock_timestamp(),PRIMARY KEY(section,id));
CREATE TABLE welmity_admin.search_versions(LIKE welmity_admin.search_records INCLUDING CONSTRAINTS, PRIMARY KEY(section,id,version));
CREATE TABLE welmity_admin.search_results(seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, occurred timestamptz DEFAULT clock_timestamp(), outcome integer, failures integer, paths text[]);
ALTER TABLE welmity_admin.search_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE welmity_admin.search_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE welmity_admin.search_results ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON welmity_admin.search_records,welmity_admin.search_versions,welmity_admin.search_results FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;
GRANT SELECT,INSERT,UPDATE ON welmity_admin.search_records TO welmity_admin_runtime;
GRANT SELECT ON welmity_admin.search_versions TO welmity_admin_runtime;
CREATE POLICY search_editor ON welmity_admin.search_records TO welmity_admin_runtime USING(true) WITH CHECK(true);
CREATE POLICY search_history ON welmity_admin.search_versions FOR SELECT TO welmity_admin_runtime USING(true);
CREATE FUNCTION welmity_admin.search_revision() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF TG_OP='UPDATE' AND ((NEW.section,NEW.id) IS DISTINCT FROM (OLD.section,OLD.id) OR NEW.version<>OLD.version+1) THEN RAISE EXCEPTION 'Invalid search revision'; END IF;
 INSERT INTO welmity_admin.search_versions SELECT NEW.*;
 IF NEW.section='pages' AND NEW.id IN ('/','/about','/contact','/faq','/how-it-works','/our-approach','/partners','/services','/second-opinion','/travel-support','/treatments','/knowledge','/destinations','/why-india','/destinations/india') THEN
  PERFORM welmity_admin.search_enqueue(NEW.id);
 END IF;
 RETURN NULL;
END $$;
CREATE TRIGGER search_record_change AFTER INSERT OR UPDATE ON welmity_admin.search_records FOR EACH ROW EXECUTE FUNCTION welmity_admin.search_revision();
-- Only public presentation fields. No research, market, actor, reason, draft or provider configuration.
CREATE VIEW public.welmity_search_copy WITH(security_barrier=true) AS
 SELECT id AS path,data->>'source' AS source,data->>'title' AS title,data->>'description' AS description,data->>'socialTitle' AS social_title,data->>'socialDescription' AS social_description
 FROM welmity_admin.search_records WHERE section='pages' AND data->>'mode'='Manual' AND data->>'source' ~ '^[a-f0-9]{64}$';
CREATE VIEW public.welmity_search_aliases WITH(security_barrier=true) AS
 SELECT id AS path,data->>'destination' AS destination,data->>'code' AS code FROM welmity_admin.search_records WHERE section='redirects' AND data->>'status'='Active';
REVOKE ALL ON public.welmity_search_copy,public.welmity_search_aliases FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;
GRANT SELECT ON public.welmity_search_copy,public.welmity_search_aliases TO anon,authenticated;
-- Capture changed paths before search_finish clears its candidates. No change (204) is not a submission.
ALTER TABLE welmity_admin.search_delivery ADD COLUMN report_paths text[];
CREATE FUNCTION welmity_admin.search_result() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE n bigint;
BEGIN
 IF NEW.prepared AND NOT OLD.prepared THEN
  NEW.report_paths:=ARRAY(SELECT path FROM welmity_admin.search_paths WHERE lease=NEW.lease AND candidate IS DISTINCT FROM sent ORDER BY path);
 ELSIF OLD.lease IS NOT NULL AND NEW.lease IS NULL THEN
  IF OLD.prepared OR NEW.failures>OLD.failures THEN
   INSERT INTO welmity_admin.search_results(outcome,failures,paths) VALUES(NEW.outcome,NEW.failures,OLD.report_paths) RETURNING seq INTO n;
   DELETE FROM welmity_admin.search_results WHERE seq<=n-500;
  END IF;
  NEW.report_paths:=NULL;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER search_result BEFORE UPDATE ON welmity_admin.search_delivery FOR EACH ROW EXECUTE FUNCTION welmity_admin.search_result();
CREATE FUNCTION welmity_admin.search_snapshot() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT jsonb_build_object('enabled',enabled,'failures',failures,'due',due,'outcome',outcome,'busy',lease IS NOT NULL,'pending',(SELECT count(*) FROM welmity_admin.search_paths WHERE pending IS NOT NULL),
 'queue',coalesce((SELECT jsonb_agg(q) FROM (SELECT path,pending,sent IS NOT NULL acknowledged,lease IS NOT NULL claimed FROM welmity_admin.search_paths ORDER BY pending NULLS LAST,path LIMIT 250) q),'[]'),
 'history',coalesce((SELECT jsonb_agg(h) FROM (SELECT occurred,outcome,failures,paths FROM welmity_admin.search_results ORDER BY seq DESC LIMIT 50) h),'[]')) FROM welmity_admin.search_delivery
$$;
CREATE FUNCTION welmity_admin.search_control(op text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF op='suspend' THEN
  UPDATE welmity_admin.search_delivery SET enabled=false WHERE enabled AND lease IS NULL;
 ELSIF op='retry' THEN
  UPDATE welmity_admin.search_delivery SET failures=0 WHERE enabled AND lease IS NULL AND failures>0 AND due<=clock_timestamp() AND EXISTS(SELECT FROM welmity_admin.search_paths WHERE pending IS NOT NULL);
  IF FOUND THEN PERFORM set_config('welmity.search_pending','yes',true); RETURN true; END IF;
  RETURN false;
 ELSE RETURN false; END IF;
 RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION welmity_admin.search_control(text),welmity_admin.search_snapshot(),welmity_admin.search_revision(),welmity_admin.search_result() FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;
GRANT EXECUTE ON FUNCTION welmity_admin.search_control(text),welmity_admin.search_snapshot() TO welmity_admin_runtime;
COMMIT;
