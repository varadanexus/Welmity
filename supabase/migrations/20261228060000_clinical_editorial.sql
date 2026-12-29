-- M02.10 / 172. No approvals, employee grants or release paths are seeded.
BEGIN;
SET LOCAL search_path=pg_catalog,pg_temp;
SET LOCAL lock_timeout='5s';
DO $$ BEGIN
 PERFORM pg_advisory_xact_lock(784392635);
 IF current_user<>'postgres' OR session_user NOT IN ('postgres','cli_login_postgres') OR current_database()<>'postgres'
 OR inet_server_port() IS DISTINCT FROM 5432 OR pg_is_in_recovery()
 OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7709920285411005668'
 OR (SELECT count(*) FROM supabase_migrations.schema_migrations)<>171
 OR (SELECT max(version) FROM supabase_migrations.schema_migrations) IS DISTINCT FROM '20261228050000'
 OR NOT EXISTS(SELECT FROM supabase_migrations.schema_migrations WHERE version='20261228040000')
 OR NOT EXISTS(SELECT FROM pg_roles WHERE rolname='welmity_admin_runtime' AND NOT rolsuper AND NOT rolbypassrls AND NOT rolcreaterole)
 OR NOT has_schema_privilege('welmity_admin_runtime','welmity_admin','USAGE')
 OR has_schema_privilege('welmity_admin_runtime','welmity_admin','CREATE') OR pg_has_role('welmity_admin_runtime','postgres','MEMBER')
 OR NOT EXISTS(SELECT FROM pg_trigger WHERE tgrelid='public.welmity_care_guides'::regclass AND tgname='search_guides' AND tgenabled='O')
 OR to_regprocedure('welmity_admin.search_enqueue(text)') IS NULL
 OR (SELECT count(*) FROM pg_class WHERE oid IN ('public.welmity_care_guides'::regclass,'welmity_admin.drive_document_registry'::regclass,'welmity_admin.search_paths'::regclass) AND relrowsecurity AND relowner='postgres'::regrole)<>3
 THEN RAISE EXCEPTION 'Expected guarded WELMITY 171'; END IF;
END $$;

CREATE TABLE welmity_admin.clinical_register(
 path text PRIMARY KEY CHECK(path ~ '^/(knowledge|treatments|specialities)/[a-z0-9]+(-[a-z0-9]+)*$' AND length(path)<=240),
 version integer NOT NULL CHECK(version>0), data jsonb NOT NULL CHECK(jsonb_typeof(data)='object'),
 CHECK(data->>'status' IN ('Draft','Awaiting Review','Under Review','Corrections Required','Approved','Published','Withdrawn','Archived','Expired','Suspended'))
);
CREATE INDEX clinical_document ON welmity_admin.clinical_register ((data->>'document')) WHERE data ? 'document';
CREATE TABLE welmity_admin.clinical_history(
 path text NOT NULL REFERENCES welmity_admin.clinical_register, version integer NOT NULL,
 occurred timestamptz NOT NULL DEFAULT clock_timestamp(), actor uuid REFERENCES welmity_admin.users,
 operation text NOT NULL, note text NOT NULL, snapshot jsonb NOT NULL, PRIMARY KEY(path,version)
);
ALTER TABLE welmity_admin.clinical_register ENABLE ROW LEVEL SECURITY;
ALTER TABLE welmity_admin.clinical_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON welmity_admin.clinical_register,welmity_admin.clinical_history FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;
GRANT SELECT,INSERT,UPDATE ON welmity_admin.clinical_register TO welmity_admin_runtime;
GRANT SELECT,INSERT ON welmity_admin.clinical_history TO welmity_admin_runtime;
CREATE POLICY clinical_server ON welmity_admin.clinical_register TO welmity_admin_runtime USING(true) WITH CHECK(true);
CREATE POLICY clinical_history_read ON welmity_admin.clinical_history FOR SELECT TO welmity_admin_runtime USING(true);
CREATE POLICY clinical_history_append ON welmity_admin.clinical_history FOR INSERT TO welmity_admin_runtime WITH CHECK(true);

-- Extend only the existing Owner's employee grant editor. business_keys_v1 also feeds
-- automatic delegated authority, so never add the new clinical powers there.
DO $$
DECLARE src text; needle text:='welmity_admin.explicit_campaign_keys()';
BEGIN
 src:=pg_get_functiondef('welmity_admin.employee_grants_v1(uuid,text[],text[],boolean)'::regprocedure);
 IF (length(src)-length(replace(src,needle,'')))<>2*length(needle) OR position('IF NOT root THEN' IN src)=0 THEN
  RAISE EXCEPTION 'Review employee grant contract';
 END IF;
 EXECUTE replace(src,needle,needle||$keys$||CASE WHEN root THEN ARRAY['page:website/clinical-editorial.open',
 'clinical-editorial.read','clinical-editorial.write','clinical-editorial.assign','clinical-editorial.review',
 'clinical-editorial.approve','clinical-editorial.publish','clinical-editorial.withdraw','clinical-editorial.archive'] ELSE '{}'::text[] END$keys$);
END $$;

-- Owner view with explicit field projection. A null edition is a tombstone, never draft data.
CREATE VIEW public.welmity_clinical WITH(security_barrier=true) AS
 SELECT path,CASE WHEN data->>'status'='Published' AND data->>'approved'=data->>'revision'
  AND data->>'revision' ~ '^[a-f0-9]{64}$' AND data->>'reviewer'=data->>'signedBy'
  AND data->>'verifiedFor'=data->>'revision' AND (data->>'expires')::date>(statement_timestamp() AT TIME ZONE 'UTC')::date
 THEN jsonb_build_object('title',data#>>'{copy,title}','summary',data#>>'{copy,summary}','body',data#>>'{copy,body}',
  'sources',data#>>'{copy,sources}','scope',data#>>'{copy,scope}','disclosure',data#>>'{copy,disclosure}',
  'author',data#>>'{credit,author}','reviewer',data#>>'{credit,reviewer}','qualification',data#>>'{credit,qualification}',
  'speciality',data#>>'{credit,speciality}','reviewedOn',data->>'reviewedOn','expires',data->>'expires',
  'publishedOn',data->>'publishedOn','revision',data->>'revision','source',data->>'source') END AS edition
 FROM welmity_admin.clinical_register WHERE data->>'managed'='true';
REVOKE ALL ON public.welmity_clinical FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;
GRANT SELECT ON public.welmity_clinical TO anon,authenticated;

-- Only reviewed route families. Application releasePaths remains independently closed.
DO $$ DECLARE existing text; BEGIN
 SELECT pg_get_expr(conbin,conrelid) INTO STRICT existing FROM pg_constraint
 WHERE conrelid='welmity_admin.search_paths'::regclass AND conname='search_paths_path_check' AND contype='c';
 ALTER TABLE welmity_admin.search_paths DROP CONSTRAINT search_paths_path_check;
 EXECUTE format('ALTER TABLE welmity_admin.search_paths ADD CONSTRAINT search_paths_path_check CHECK ((%s) OR (length(path)<=240 AND path ~ %L))',existing,'^/(knowledge|treatments|specialities)/[a-z0-9]+(-[a-z0-9]+)*$');
END $$;
CREATE FUNCTION welmity_admin.clinical_event() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF NEW.data->>'managed'='true' AND (NEW.data->>'status'='Published' OR OLD.data->>'status'='Published' OR OLD.data->>'managed' IS DISTINCT FROM 'true') THEN
  IF TG_OP='UPDATE' AND NEW.data->>'status'=OLD.data->>'status' AND NEW.data->>'revision'=OLD.data->>'revision' THEN RETURN NULL; END IF;
  PERFORM welmity_admin.search_enqueue(NEW.path);
  PERFORM welmity_admin.search_enqueue(CASE WHEN NEW.path LIKE '/knowledge/%' THEN '/knowledge' ELSE '/treatments' END);
 END IF;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION welmity_admin.clinical_event() FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;
CREATE TRIGGER clinical_event AFTER INSERT OR UPDATE ON welmity_admin.clinical_register FOR EACH ROW EXECUTE FUNCTION welmity_admin.clinical_event();

-- Include publications made while disabled and previously withheld paths in 171's
-- existing deployment/daily cursor. Do not add a timer or queue drafts.
CREATE INDEX clinical_live ON welmity_admin.clinical_register(path) WHERE data->>'status'='Published';
DO $$
DECLARE src text; needle text:='SELECT path FROM welmity_admin.search_paths WHERE path>s.reconcile_after ORDER BY path LIMIT 100';
BEGIN
 src:=pg_get_functiondef('welmity_admin.search_claim(text,uuid,bigint)'::regprocedure);
 IF position(needle IN src)=0 OR position('AND q.sent IS NOT NULL AND q.pending IS NULL' IN src)=0 THEN RAISE EXCEPTION 'Review delivery cursor'; END IF;
 src:=replace(src,needle,$window$
  SELECT path FROM (
   (SELECT path FROM welmity_admin.search_paths WHERE path>s.reconcile_after AND sent IS NOT NULL ORDER BY path LIMIT 100)
   UNION
   (SELECT path FROM welmity_admin.clinical_register WHERE path>s.reconcile_after AND data->>'status'='Published' ORDER BY path LIMIT 100)
  ) AS sweep ORDER BY path LIMIT 100$window$);
 src:=replace(src,'refreshed AS (UPDATE welmity_admin.search_paths q SET pending=coalesce(q.pending,clock_timestamp())',
  'seeded AS (INSERT INTO welmity_admin.search_paths(path,pending) SELECT path,clock_timestamp() FROM windowed ON CONFLICT DO NOTHING), refreshed AS (UPDATE welmity_admin.search_paths q SET pending=coalesce(q.pending,clock_timestamp())');
 IF position('seeded AS (' IN src)=0 THEN RAISE EXCEPTION 'Review clinical seed'; END IF;
 EXECUTE replace(src,'AND q.sent IS NOT NULL AND q.pending IS NULL','AND q.pending IS NULL');
END $$;

-- Irreversible invalidation, even on edit-then-revert. No medical or document data in audit targets.
CREATE FUNCTION welmity_admin.clinical_invalidate() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE target text; doc text; changed record;
BEGIN
 IF TG_RELID='public.welmity_care_guides'::regclass THEN
  IF TG_OP='UPDATE' AND (OLD.slug,OLD.name,OLD.description,OLD.questions,OLD.category,OLD.published)
   IS NOT DISTINCT FROM (NEW.slug,NEW.name,NEW.description,NEW.questions,NEW.category,NEW.published) THEN RETURN NULL; END IF;
  target:='/treatments/'||OLD.slug;
 ELSE
  IF TG_OP='UPDATE' AND (OLD.sha256,OLD.status,OLD.version_no) IS NOT DISTINCT FROM (NEW.sha256,NEW.status,NEW.version_no) THEN RETURN NULL; END IF;
  doc:=OLD.id::text;
 END IF;
 FOR changed IN UPDATE welmity_admin.clinical_register SET version=version+1,
  data=(data-ARRAY['approved','verifiedFor','signedBy','document','proof','reviewedOn','expires']) ||
   jsonb_build_object('status',CASE WHEN data->>'status' IN ('Suspended','Archived','Withdrawn') THEN data->>'status' ELSE 'Draft' END)
  WHERE path=target OR (data ? 'document' AND data->>'document'=doc) RETURNING path,version,data LOOP
  INSERT INTO welmity_admin.clinical_history(path,version,operation,note,snapshot) VALUES(changed.path,changed.version,'invalidate','Source or evidence changed',changed.data);
  INSERT INTO welmity_admin.audit(actor_id,action,module,target) VALUES(NULL,'clinical_invalidated','clinical-editorial',changed.path);
 END LOOP;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION welmity_admin.clinical_invalidate() FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;
CREATE TRIGGER clinical_source AFTER UPDATE OR DELETE ON public.welmity_care_guides FOR EACH ROW EXECUTE FUNCTION welmity_admin.clinical_invalidate();
CREATE TRIGGER clinical_proof AFTER UPDATE OR DELETE ON welmity_admin.drive_document_registry FOR EACH ROW EXECUTE FUNCTION welmity_admin.clinical_invalidate();
COMMIT;