-- M02.9 migration 171. WELMITY gokdkwtgudroxvkmibmn only. Disabled until owner activation.
BEGIN;
SET LOCAL search_path=pg_catalog,pg_temp;
SET LOCAL lock_timeout='5s';
DO $$ BEGIN
 PERFORM pg_advisory_xact_lock(784392635);
 IF current_user<>'postgres' OR session_user NOT IN ('postgres','cli_login_postgres') OR current_database()<>'postgres'
 OR inet_server_port() IS DISTINCT FROM 5432 OR pg_is_in_recovery()
 OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7709920285411005668'
 OR (SELECT count(*) FROM supabase_migrations.schema_migrations)<>170
 OR (SELECT max(version) FROM supabase_migrations.schema_migrations) IS DISTINCT FROM '20261228040000'
 OR to_regprocedure('pg_catalog.bit_xor(bit)') IS NULL OR to_regprocedure('pg_catalog.sha256(bytea)') IS NULL
 OR NOT EXISTS(SELECT FROM pg_roles WHERE rolname='welmity_admin_runtime' AND NOT rolsuper AND NOT rolbypassrls AND NOT rolcreaterole)
 OR NOT has_schema_privilege('welmity_admin_runtime','welmity_admin','USAGE')
 OR has_schema_privilege('welmity_admin_runtime','welmity_admin','CREATE')
 OR pg_has_role('welmity_admin_runtime','postgres','MEMBER')
 OR (SELECT count(*) FROM pg_class WHERE oid IN ('public.welmity_cms_public'::regclass,'public.welmity_care_guides'::regclass) AND relrowsecurity AND relowner='postgres'::regrole)<>2
 OR EXISTS(SELECT FROM pg_trigger WHERE tgrelid IN ('public.welmity_cms_public'::regclass,'public.welmity_care_guides'::regclass) AND NOT tgisinternal)
 THEN RAISE EXCEPTION 'Expected guarded WELMITY 170'; END IF;
END $$;

-- No extensions, network access, secrets, arbitrary URL ingestion or database scheduler.
CREATE TABLE welmity_admin.search_delivery(
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton), enabled boolean NOT NULL DEFAULT false,
 deployment text, last_signal bigint NOT NULL DEFAULT 0, reconcile_at timestamptz NOT NULL DEFAULT now(),
 reconcile_after text, cards bit(256) NOT NULL DEFAULT 0::bit(256), invalid_cards bigint NOT NULL DEFAULT 0 CHECK(invalid_cards>=0),
 due timestamptz NOT NULL DEFAULT now(), failures integer NOT NULL DEFAULT 0 CHECK(failures BETWEEN 0 AND 5),
 outcome integer, lease uuid, expires timestamptz, prepared boolean NOT NULL DEFAULT false,
 CHECK((lease IS NULL)=(expires IS NULL))
);
INSERT INTO welmity_admin.search_delivery DEFAULT VALUES;
CREATE TABLE welmity_admin.search_paths(
 path text PRIMARY KEY CHECK(path IN ('/','/about','/contact','/faq','/how-it-works','/our-approach','/partners',
 '/services','/second-opinion','/travel-support','/treatments','/knowledge','/destinations','/why-india','/destinations/india')),
 pending timestamptz, generation bigint NOT NULL DEFAULT 0, claimed bigint, lease uuid,
 sent text CHECK(sent ~ '^[a-f0-9]{64}$'), candidate text CHECK(candidate ~ '^[a-f0-9]{64}$')
);
CREATE INDEX search_pending ON welmity_admin.search_paths(pending,path) WHERE pending IS NOT NULL;
CREATE INDEX search_claimed ON welmity_admin.search_paths(lease) WHERE lease IS NOT NULL;
ALTER TABLE welmity_admin.search_delivery ENABLE ROW LEVEL SECURITY;
ALTER TABLE welmity_admin.search_paths ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON welmity_admin.search_delivery,welmity_admin.search_paths FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;

-- Only trusted triggers and reconciliation can enqueue. Serialize before touching path rows.
CREATE FUNCTION welmity_admin.search_enqueue(p text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 PERFORM 1 FROM welmity_admin.search_delivery WHERE enabled FOR UPDATE;
 IF NOT FOUND THEN RETURN; END IF;
 INSERT INTO welmity_admin.search_paths AS q(path,pending) VALUES(p,clock_timestamp())
 ON CONFLICT(path) DO UPDATE SET generation=q.generation+1,pending=coalesce(q.pending,excluded.pending);
 -- Hint only. Cleared by commit/rollback; never authorizes publication or supplies a URL.
 PERFORM set_config('welmity.search_pending','yes',true);
END $$;

-- A commutative change detector, not an authentication token. Unique slug and sort rank
-- are part of each public card. Removing and re-adding the same card cancels out.
CREATE FUNCTION welmity_admin.search_card(g public.welmity_care_guides) RETURNS bit(256)
 LANGUAGE sql STABLE STRICT SET search_path=pg_catalog,pg_temp AS $$
 SELECT ('x'||encode(sha256(convert_to(jsonb_build_array(g.slug,g.name,g.category,g.description,g.icon,g.sort_order)::text,'UTF8')),'hex'))::bit(256)
$$;
REVOKE ALL ON FUNCTION welmity_admin.search_card(public.welmity_care_guides) FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;
CREATE FUNCTION welmity_admin.search_changed() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE k text; p text;
BEGIN
 IF TG_OP='TRUNCATE' THEN
  IF TG_RELID='public.welmity_care_guides'::regclass THEN
   UPDATE welmity_admin.search_delivery SET cards=0::bit(256),invalid_cards=0;
  END IF;
  UPDATE welmity_admin.search_delivery SET reconcile_at=now() WHERE enabled;
  UPDATE welmity_admin.search_paths SET generation=generation+1,pending=now() WHERE lease IS NOT NULL;
 ELSIF TG_RELID='public.welmity_care_guides'::regclass THEN
  IF TG_OP='UPDATE' AND (OLD.published,OLD.slug,OLD.name,OLD.category,OLD.description,OLD.icon,OLD.sort_order,btrim(OLD.questions)='')
    IS NOT DISTINCT FROM (NEW.published,NEW.slug,NEW.name,NEW.category,NEW.description,NEW.icon,NEW.sort_order,btrim(NEW.questions)='') THEN RETURN NULL; END IF;
  -- Maintain baseline even while transport is suspended. Never store card data.
  IF TG_OP<>'INSERT' AND OLD.published THEN
   UPDATE welmity_admin.search_delivery SET cards=cards # welmity_admin.search_card(OLD::public.welmity_care_guides),
    invalid_cards=invalid_cards-(btrim(OLD.name)='' OR btrim(OLD.description)='' OR btrim(OLD.questions)='')::int;
  END IF;
  IF TG_OP<>'DELETE' AND NEW.published THEN
   UPDATE welmity_admin.search_delivery SET cards=cards # welmity_admin.search_card(NEW::public.welmity_care_guides),
    invalid_cards=invalid_cards+(btrim(NEW.name)='' OR btrim(NEW.description)='' OR btrim(NEW.questions)='')::int;
  END IF;
  IF (TG_OP<>'INSERT' AND OLD.published) OR (TG_OP<>'DELETE' AND NEW.published) THEN
   PERFORM welmity_admin.search_enqueue('/treatments');
  END IF;
 ELSE
  IF TG_OP='UPDATE' AND (OLD.key,OLD.value) IS NOT DISTINCT FROM (NEW.key,NEW.value) THEN RETURN NULL; END IF;
  FOR k IN SELECT DISTINCT v FROM unnest(ARRAY[CASE WHEN TG_OP<>'INSERT' THEN OLD.key END,
    CASE WHEN TG_OP<>'DELETE' THEN NEW.key END]) v WHERE v IS NOT NULL LOOP
   p:=split_part(regexp_replace(k,'^seo\.',''),'.',1);
   IF p IN ('home','nav') THEN PERFORM welmity_admin.search_enqueue('/');
   ELSIF p IN ('about','services') THEN PERFORM welmity_admin.search_enqueue('/'||p); END IF;
  END LOOP;
 END IF;
 RETURN NULL;
END $$;
CREATE TRIGGER search_guides AFTER INSERT OR UPDATE OR DELETE ON public.welmity_care_guides FOR EACH ROW EXECUTE FUNCTION welmity_admin.search_changed();
CREATE TRIGGER search_cms AFTER INSERT OR UPDATE OR DELETE ON public.welmity_cms_public FOR EACH ROW EXECUTE FUNCTION welmity_admin.search_changed();
CREATE TRIGGER search_guides_reset AFTER TRUNCATE ON public.welmity_care_guides FOR EACH STATEMENT EXECUTE FUNCTION welmity_admin.search_changed();
CREATE TRIGGER search_cms_reset AFTER TRUNCATE ON public.welmity_cms_public FOR EACH STATEMENT EXECUTE FUNCTION welmity_admin.search_changed();

-- CREATE TRIGGER holds the publication write lock through this single initial scan.
UPDATE welmity_admin.search_delivery SET (cards,invalid_cards)=(
 SELECT coalesce(bit_xor(welmity_admin.search_card(g)),0::bit(256)),
  count(*) FILTER (WHERE btrim(name)='' OR btrim(description)='' OR btrim(questions)='')
 FROM public.welmity_care_guides g WHERE published);

CREATE FUNCTION welmity_admin.search_claim(b text,n uuid,stamp bigint) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE s welmity_admin.search_delivery; items jsonb; cards text; p text;
BEGIN
 SELECT * INTO STRICT s FROM welmity_admin.search_delivery FOR UPDATE;
 IF NOT s.enabled THEN RETURN NULL; END IF;
 IF n IS NULL OR b IS NULL OR b !~ '^[a-f0-9]{24}$' OR stamp IS NULL OR stamp<=s.last_signal
    OR abs(extract(epoch FROM clock_timestamp())*1000-stamp)>90000 THEN RAISE EXCEPTION 'Invalid publication wake'; END IF;
 UPDATE welmity_admin.search_delivery SET last_signal=stamp;
 IF s.expires>clock_timestamp() OR s.due>clock_timestamp() OR s.failures>=5 THEN RETURN NULL; END IF;
 IF s.lease IS NOT NULL THEN
  UPDATE welmity_admin.search_paths SET lease=NULL,claimed=NULL,candidate=NULL WHERE lease=s.lease;
  s.failures:=s.failures+1;
  UPDATE welmity_admin.search_delivery SET failures=s.failures,lease=NULL,expires=NULL,prepared=false,outcome=0,
   due=s.expires+make_interval(secs=>3600*(1<<(s.failures-1))) RETURNING due INTO s.due;
  IF s.failures>=5 OR s.due>clock_timestamp() THEN RETURN NULL; END IF;
 END IF;
 IF s.deployment IS DISTINCT FROM b OR s.reconcile_at<=clock_timestamp() THEN
  FOREACH p IN ARRAY ARRAY['/','/about','/contact','/faq','/how-it-works','/our-approach','/partners','/services',
   '/second-opinion','/travel-support','/treatments','/knowledge','/destinations','/why-india','/destinations/india'] LOOP
   PERFORM welmity_admin.search_enqueue(p);
  END LOOP;
  -- Continue any prior sweep rather than starving later keys on frequent deploys.
  s.reconcile_after:=coalesce(s.reconcile_after,'');
  UPDATE welmity_admin.search_delivery SET deployment=b,reconcile_at=clock_timestamp()+interval '1 day';
 END IF;
 IF s.reconcile_after IS NOT NULL THEN
  -- Also reconcile acknowledged historical paths for withdrawals, bounded per wake.
  WITH windowed AS (SELECT path FROM welmity_admin.search_paths WHERE path>s.reconcile_after ORDER BY path LIMIT 100),
  refreshed AS (UPDATE welmity_admin.search_paths q SET pending=coalesce(q.pending,clock_timestamp())
    FROM windowed w WHERE q.path=w.path AND q.sent IS NOT NULL AND q.pending IS NULL RETURNING q.path)
  SELECT CASE WHEN count(*)=100 THEN max(path) END INTO p FROM windowed;
  UPDATE welmity_admin.search_delivery SET reconcile_after=p;
 END IF;
 WITH picked AS (SELECT path FROM welmity_admin.search_paths WHERE pending IS NOT NULL ORDER BY pending,path LIMIT 100),
 batch AS (UPDATE welmity_admin.search_paths q SET claimed=generation,lease=n,candidate=NULL FROM picked
   WHERE q.path=picked.path RETURNING q.path,q.sent)
 SELECT jsonb_object_agg(path,sent) INTO items FROM batch;
 IF items IS NULL THEN RETURN NULL; END IF;
 IF items ? '/treatments' THEN
  -- Missing revision causes a bounded source failure after the claim has committed.
  IF s.invalid_cards=0 THEN cards:=s.cards::text; END IF;
 END IF;
 UPDATE welmity_admin.search_delivery SET lease=n,prepared=false,expires=clock_timestamp()+interval '60 seconds';
 RETURN jsonb_build_object('items',items,'cards',cards,'failures',s.failures);
END $$;

-- Compare generations after the public lookup. Never hold database locks over HTTP.
CREATE FUNCTION welmity_admin.search_prepare(n uuid, data jsonb) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 PERFORM 1 FROM welmity_admin.search_delivery WHERE enabled AND lease=n AND NOT prepared
  AND expires>clock_timestamp()+interval '15 seconds' FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 IF data IS NULL OR jsonb_typeof(data)<>'object' OR pg_column_size(data)>65536
  OR (SELECT count(*) FROM jsonb_object_keys(data))<>(SELECT count(*) FROM welmity_admin.search_paths WHERE lease=n)
  OR EXISTS(SELECT FROM welmity_admin.search_paths WHERE lease=n AND
    (NOT (data ? path) OR (data->path <> 'null'::jsonb AND (jsonb_typeof(data->path)<>'string' OR data->>path !~ '^[0-9a-f]{64}$'))))
 THEN RAISE EXCEPTION 'Unexpected publication claim'; END IF;
 IF EXISTS(SELECT FROM welmity_admin.search_paths WHERE lease=n AND generation<>claimed) THEN
  UPDATE welmity_admin.search_paths SET lease=NULL,claimed=NULL,candidate=NULL WHERE lease=n;
  UPDATE welmity_admin.search_delivery SET lease=NULL,expires=NULL WHERE lease=n;
  RETURN false;
 END IF;
 UPDATE welmity_admin.search_paths SET candidate=data->>path WHERE lease=n;
 UPDATE welmity_admin.search_delivery SET prepared=true WHERE lease=n;
 RETURN true;
END $$;

CREATE FUNCTION welmity_admin.search_finish(n uuid, code integer, wait_seconds integer) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE s welmity_admin.search_delivery; ok boolean; pause boolean;
BEGIN
 SELECT * INTO s FROM welmity_admin.search_delivery WHERE enabled AND lease=n AND expires>clock_timestamp() FOR UPDATE;
 IF NOT FOUND THEN RETURN; END IF;
 IF code IS NULL OR (code<>0 AND code NOT BETWEEN 100 AND 599) OR wait_seconds IS NULL OR wait_seconds NOT BETWEEN -1 AND 31536000 THEN
  RAISE EXCEPTION 'Invalid publication result'; END IF;
 ok:=code IN (200,202,204);
 IF ok AND (NOT s.prepared OR (code=204 AND EXISTS(SELECT FROM welmity_admin.search_paths WHERE lease=n AND sent IS DISTINCT FROM candidate))) THEN
  RAISE EXCEPTION 'Unprepared publication result'; END IF;
 pause:=wait_seconds=-1 OR (code NOT IN (0,408,429) AND code<500);
 -- A new edit during HTTP stays pending, but remember the exact version actually sent.
 UPDATE welmity_admin.search_paths SET sent=CASE WHEN ok THEN candidate ELSE sent END,
  pending=CASE WHEN ok AND generation=claimed THEN NULL ELSE pending END,
  candidate=NULL,claimed=NULL,lease=NULL WHERE lease=n;
 UPDATE welmity_admin.search_delivery SET lease=NULL,expires=NULL,prepared=false,outcome=code,
  failures=CASE WHEN ok THEN 0 WHEN pause THEN 5 ELSE s.failures+1 END,
  due=CASE WHEN ok THEN clock_timestamp() WHEN wait_seconds=-1 THEN 'infinity'::timestamptz
    ELSE clock_timestamp()+make_interval(secs=>greatest(wait_seconds,3600*(1<<s.failures))) END WHERE lease=n;
END $$;

REVOKE ALL ON FUNCTION welmity_admin.search_enqueue(text),welmity_admin.search_changed(),
 welmity_admin.search_claim(text,uuid,bigint),welmity_admin.search_prepare(uuid,jsonb),welmity_admin.search_finish(uuid,integer,integer)
 FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;
GRANT EXECUTE ON FUNCTION welmity_admin.search_claim(text,uuid,bigint),welmity_admin.search_prepare(uuid,jsonb),
 welmity_admin.search_finish(uuid,integer,integer) TO welmity_admin_runtime;
DO $$
DECLARE r text; t regclass; f regprocedure;
BEGIN
 FOREACH r IN ARRAY ARRAY['anon','authenticated','service_role','welmity_admin_runtime'] LOOP
  FOREACH t IN ARRAY ARRAY['welmity_admin.search_paths'::regclass,'welmity_admin.search_delivery'::regclass] LOOP
   IF has_table_privilege(r,t,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') OR has_any_column_privilege(r,t,'SELECT,INSERT,UPDATE,REFERENCES') THEN
    RAISE EXCEPTION 'Unexpected search ledger access'; END IF;
  END LOOP;
  FOREACH f IN ARRAY ARRAY['welmity_admin.search_card(public.welmity_care_guides)'::regprocedure,
   'welmity_admin.search_enqueue(text)'::regprocedure,'welmity_admin.search_changed()'::regprocedure,
   'welmity_admin.search_claim(text,uuid,bigint)'::regprocedure,'welmity_admin.search_prepare(uuid,jsonb)'::regprocedure,
   'welmity_admin.search_finish(uuid,integer,integer)'::regprocedure] LOOP
   IF has_function_privilege(r,f,'EXECUTE') IS DISTINCT FROM (r='welmity_admin_runtime' AND f NOT IN
     ('welmity_admin.search_card(public.welmity_care_guides)'::regprocedure,
      'welmity_admin.search_enqueue(text)'::regprocedure,'welmity_admin.search_changed()'::regprocedure)) THEN
    RAISE EXCEPTION 'Unexpected search function privileges'; END IF;
  END LOOP;
 END LOOP;
END $$;
COMMIT;