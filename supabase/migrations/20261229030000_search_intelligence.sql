-- M02.13 / 176. Local proposal. No activation.
BEGIN;
SET LOCAL search_path=pg_catalog,pg_temp;
SET LOCAL lock_timeout='5s';
DO $$ BEGIN
 PERFORM pg_advisory_xact_lock(784392635);
 IF current_user<>'postgres' OR session_user NOT IN ('postgres','cli_login_postgres') OR current_database()<>'postgres'
 OR inet_server_port() IS DISTINCT FROM 5432 OR pg_is_in_recovery()
 OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7709920285411005668'
 OR (SELECT count(*) FROM supabase_migrations.schema_migrations)<>175
 OR (SELECT max(version) FROM supabase_migrations.schema_migrations) IS DISTINCT FROM '20261229020000'
 OR NOT EXISTS(SELECT FROM supabase_migrations.schema_migrations WHERE version='20261228060000')
 OR NOT EXISTS(SELECT FROM supabase_migrations.schema_migrations WHERE version='20261228050000')
 OR NOT EXISTS(SELECT FROM pg_roles WHERE rolname='welmity_admin_runtime' AND NOT rolsuper AND NOT rolbypassrls AND NOT rolcreaterole)
 OR NOT has_schema_privilege('welmity_admin_runtime','welmity_admin','USAGE')
 OR has_schema_privilege('welmity_admin_runtime','welmity_admin','CREATE') OR pg_has_role('welmity_admin_runtime','postgres','MEMBER')
 OR (SELECT count(*) FROM pg_class WHERE oid IN ('welmity_admin.amity_live_enquiries'::regclass,'welmity_admin.translations'::regclass) AND relrowsecurity AND relowner='postgres'::regrole)<>2
 OR (SELECT count(*) FROM pg_class WHERE oid IN ('welmity_admin.search_records'::regclass,'welmity_admin.search_versions'::regclass) AND relrowsecurity AND relowner='postgres'::regrole)<>2
 OR NOT EXISTS(SELECT FROM pg_trigger WHERE tgrelid='welmity_admin.search_records'::regclass AND tgname='search_record_change' AND tgenabled='O')
 THEN RAISE EXCEPTION 'Expected guarded WELMITY 175'; END IF;
END $$;
DO $$ DECLARE src text;needle text:='welmity_admin.explicit_campaign_keys()';BEGIN
 src:=pg_get_functiondef('welmity_admin.employee_grants_v1(uuid,text[],text[],boolean)'::regprocedure);
 IF length(src)-length(replace(src,needle,''))<>2*length(needle) OR position('search-settings.write' IN src)=0 OR position('IF NOT root THEN' IN src)=0 THEN RAISE EXCEPTION 'Review grant contract'; END IF;
 EXECUTE replace(src,needle,needle||$keys$||CASE WHEN root THEN ARRAY['search-performance.read','page:search/search-performance.open','search-backlinks.read','page:search/search-backlinks.open','search-competitors.read','page:search/search-competitors.open','search-performance.sync','search-performance.import','search-performance.connections','search-backlinks.write','search-backlinks.bulk','search-backlinks.import','search-backlinks.export','search-competitors.write'] ELSE '{}'::text[] END$keys$);
END $$;
ALTER TABLE welmity_admin.search_records DROP CONSTRAINT search_records_section_check;
DO $$ DECLARE k name; BEGIN
 SELECT conname INTO STRICT k FROM pg_constraint WHERE conrelid='welmity_admin.search_versions'::regclass AND contype='c' AND conkey=ARRAY[1]::smallint[];
 EXECUTE format('ALTER TABLE welmity_admin.search_versions DROP CONSTRAINT %I',k);
END $$;
ALTER TABLE welmity_admin.search_records ADD CHECK(section IN ('pages','keywords','international','redirects','settings','competitors','backlinks'));
ALTER TABLE welmity_admin.search_versions ADD CHECK(section IN ('pages','keywords','international','redirects','settings','competitors','backlinks'));
CREATE UNIQUE INDEX search_research_unique ON welmity_admin.search_records(section,(data->>'source'),(coalesce(data->>'destination',''))) WHERE section IN ('backlinks','competitors');
CREATE TABLE welmity_admin.search_connections(
 provider text PRIMARY KEY CHECK(provider IN ('Google','Bing')), enabled boolean NOT NULL DEFAULT false,
 retention integer NOT NULL DEFAULT 90 CHECK(retention BETWEEN 7 AND 180), last_ok timestamptz, problem text, lease uuid,
 next_at timestamptz NOT NULL DEFAULT now(), usage_day date, calls integer DEFAULT 0, revision integer NOT NULL DEFAULT 1, recent jsonb NOT NULL DEFAULT '{}');
INSERT INTO welmity_admin.search_connections(provider) VALUES ('Google'),('Bing');
CREATE TABLE welmity_admin.search_samples(
 provider text REFERENCES welmity_admin.search_connections, channel text CHECK(channel IN ('API','CSV')),
 kind text CHECK(kind IN ('date','page','query','country','device','sitemap','crawl','inspection','inbound')),
 day date NOT NULL, part text NOT NULL CHECK(length(part)<=300), payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='array' AND jsonb_array_length(payload)<=500 AND octet_length(payload::text)<=524288),
 updated timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(provider,channel,kind,day,part));
ALTER TABLE welmity_admin.search_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE welmity_admin.search_samples ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON welmity_admin.search_connections,welmity_admin.search_samples FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;
GRANT SELECT,UPDATE ON welmity_admin.search_connections TO welmity_admin_runtime;
GRANT SELECT,INSERT,UPDATE,DELETE ON welmity_admin.search_samples TO welmity_admin_runtime;
CREATE POLICY search_connection_runtime ON welmity_admin.search_connections TO welmity_admin_runtime USING(true) WITH CHECK(true);
CREATE POLICY search_sample_runtime ON welmity_admin.search_samples TO welmity_admin_runtime USING(true) WITH CHECK(true);
-- Historical research, not a staff action. Null actor only for initial research snapshots.
ALTER TABLE welmity_admin.search_records ALTER COLUMN actor DROP NOT NULL;
ALTER TABLE welmity_admin.search_versions ALTER COLUMN actor DROP NOT NULL;
ALTER TABLE welmity_admin.search_records ADD CHECK(actor IS NOT NULL OR (version=1 AND section IN ('competitors','backlinks') AND id LIKE 'm024-%'));
ALTER TABLE welmity_admin.search_versions ADD CHECK(actor IS NOT NULL OR (version=1 AND section IN ('competitors','backlinks') AND id LIKE 'm024-%'));
ALTER POLICY search_editor ON welmity_admin.search_records WITH CHECK(actor IS NOT NULL);
-- Historical register rows are installed privately, not distributed with the schema.
COMMIT;
