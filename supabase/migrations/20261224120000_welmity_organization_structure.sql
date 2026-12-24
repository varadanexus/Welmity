-- Standard named CLI migration. Leave transaction completion and version registration to db push.
-- Transaction-scoped settings, not SET LOCAL/LOCK utility commands issued at top level.
SELECT pg_catalog.set_config('search_path','pg_catalog,welmity_admin,pg_temp',true),
       pg_catalog.set_config('lock_timeout','3s',true),
       pg_catalog.set_config('createrole_self_grant','',true);

DO $target$ BEGIN
 IF current_user <> 'postgres' OR session_user <> 'postgres' OR current_database() <> 'postgres' OR pg_is_in_recovery()
 OR current_setting('server_version_num') <> '170012'
 OR NOT EXISTS (SELECT FROM pg_roles WHERE rolname=current_user AND rolcreaterole AND NOT rolsuper)
 OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7709920285411005668'
 THEN RAISE EXCEPTION 'Organization migration target or principal mismatch'; END IF;
 IF NOT pg_try_advisory_xact_lock(131303,1) THEN RAISE EXCEPTION 'Organization lock unavailable'; END IF;
 LOCK TABLE supabase_migrations.schema_migrations IN SHARE ROW EXCLUSIVE MODE;
 IF NOT (SELECT count(*)=140 AND encode(sha256(convert_to(string_agg(version,',' ORDER BY version),'UTF8')),'hex')=
 'ec222a55ff2e929b7fbe6d580b7a85b04b1d1a9f7c3d4a3454ff8be5083d83c4' FROM supabase_migrations.schema_migrations)
 THEN RAISE EXCEPTION 'Organization migration baseline mismatch'; END IF;
END $target$;

CREATE ROLE welmity_org_executor NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION;

-- Temporary ownership-transfer privileges; removed before commit. No runtime membership.
GRANT welmity_org_executor TO CURRENT_USER WITH SET TRUE GRANTED BY CURRENT_USER;

GRANT welmity_org_executor TO CURRENT_USER WITH INHERIT TRUE GRANTED BY CURRENT_USER;

GRANT USAGE, CREATE ON SCHEMA welmity_admin TO welmity_org_executor;

CREATE DOMAIN welmity_admin.org_code AS text CHECK (VALUE ~ '^[A-Z0-9][A-Z0-9_-]{0,39}$');

CREATE DOMAIN welmity_admin.org_label AS text CHECK (length(btrim(VALUE)) BETWEEN 1 AND 160);

CREATE DOMAIN welmity_admin.org_period AS daterange CHECK (VALUE IS NULL OR NOT isempty(VALUE) AND lower(VALUE) IS NOT NULL AND isfinite(lower(VALUE)) AND (upper_inf(VALUE) OR isfinite(upper(VALUE))));

CREATE TABLE welmity_admin.org_profiles (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), scope_key text NOT NULL UNIQUE DEFAULT 'WELMITY' CHECK(scope_key='WELMITY'),
 legal_name org_label NOT NULL, division org_label NOT NULL, brand org_label NOT NULL,
 registered_address text CHECK(length(registered_address)<=1600), operational_address text CHECK(length(operational_address)<=1600),
 official_email text CHECK(length(official_email)<=254), official_phone text CHECK(length(official_phone)<=64), website text CHECK(length(website)<=2048),
 country text CHECK(country ~ '^[A-Z]{2}$'), timezone text NOT NULL, operational_status text NOT NULL DEFAULT 'active' CHECK(operational_status IN ('active','inactive')), currency text CHECK(currency ~ '^[A-Z]{3}$'),
 logo_path text CHECK(logo_path ~ '^/brand/[A-Za-z0-9_-]+\.(png|webp|jpg)$'),
 period org_period NOT NULL CHECK(upper_inf(period)), revision integer NOT NULL DEFAULT 1
);

CREATE TABLE welmity_admin.org_identifiers (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org_id uuid NOT NULL REFERENCES org_profiles, kind org_code NOT NULL,
 jurisdiction org_label NOT NULL, identifier org_label NOT NULL, period org_period NOT NULL, revision integer NOT NULL DEFAULT 1,
 UNIQUE(org_id,id)
);

CREATE UNIQUE INDEX org_identifier_key ON org_identifiers(org_id,kind,lower(btrim(jurisdiction)),lower(btrim(identifier)));

CREATE TABLE welmity_admin.org_branches (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org_id uuid NOT NULL REFERENCES org_profiles, code org_code NOT NULL, name org_label NOT NULL,
 office_type text NOT NULL CHECK(office_type IN ('headquarters','regional','domestic','international','virtual')),
 country text CHECK(country ~ '^[A-Z]{2}$'), region org_label, city org_label, address text CHECK(length(address)<=1600),
 official_email text CHECK(length(official_email)<=254), official_phone text CHECK(length(official_phone)<=64), timezone text,
 period org_period NOT NULL, revision integer NOT NULL DEFAULT 1, UNIQUE(org_id,id)
);

CREATE TABLE welmity_admin.org_departments (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org_id uuid NOT NULL REFERENCES org_profiles, code org_code NOT NULL, name org_label NOT NULL,
 parent_id uuid, branch_id uuid, responsibilities text CHECK(length(responsibilities)<=2400), period org_period NOT NULL, revision integer NOT NULL DEFAULT 1,
 UNIQUE(org_id,id), CHECK(parent_id<>id), FOREIGN KEY(org_id,parent_id) REFERENCES org_departments(org_id,id),
 FOREIGN KEY(org_id,branch_id) REFERENCES org_branches(org_id,id)
);

CREATE TABLE welmity_admin.org_teams (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org_id uuid NOT NULL REFERENCES org_profiles, code org_code NOT NULL, name org_label NOT NULL,
 department_id uuid NOT NULL, branch_id uuid, responsibilities text CHECK(length(responsibilities)<=2400), period org_period NOT NULL, revision integer NOT NULL DEFAULT 1,
 UNIQUE(org_id,id), FOREIGN KEY(org_id,department_id) REFERENCES org_departments(org_id,id), FOREIGN KEY(org_id,branch_id) REFERENCES org_branches(org_id,id)
);

CREATE TABLE welmity_admin.org_designations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org_id uuid NOT NULL REFERENCES org_profiles, code org_code NOT NULL, title org_label NOT NULL,
 management_level org_label, description text CHECK(length(description)<=2400), period org_period NOT NULL, revision integer NOT NULL DEFAULT 1,
 UNIQUE(org_id,id)
);

CREATE TABLE welmity_admin.org_positions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org_id uuid NOT NULL REFERENCES org_profiles, code org_code NOT NULL,
 designation_id uuid NOT NULL, department_id uuid NOT NULL, branch_id uuid, team_id uuid, period org_period NOT NULL, revision integer NOT NULL DEFAULT 1,
 UNIQUE(org_id,id), FOREIGN KEY(org_id,designation_id) REFERENCES org_designations(org_id,id), FOREIGN KEY(org_id,department_id) REFERENCES org_departments(org_id,id),
 FOREIGN KEY(org_id,branch_id) REFERENCES org_branches(org_id,id), FOREIGN KEY(org_id,team_id) REFERENCES org_teams(org_id,id)
);

CREATE TABLE welmity_admin.org_memberships (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org_id uuid NOT NULL REFERENCES org_profiles, user_id uuid NOT NULL REFERENCES users,
 is_primary boolean NOT NULL, branch_id uuid, department_id uuid, team_id uuid, position_id uuid, predecessor_id uuid,
 period org_period NOT NULL, revision integer NOT NULL DEFAULT 1, UNIQUE(org_id,id), UNIQUE(org_id,predecessor_id), CHECK(predecessor_id<>id),
 CHECK(branch_id IS NOT NULL OR department_id IS NOT NULL), CHECK((team_id IS NULL AND position_id IS NULL) OR department_id IS NOT NULL),
 FOREIGN KEY(org_id,branch_id) REFERENCES org_branches(org_id,id), FOREIGN KEY(org_id,department_id) REFERENCES org_departments(org_id,id),
 FOREIGN KEY(org_id,team_id) REFERENCES org_teams(org_id,id), FOREIGN KEY(org_id,position_id) REFERENCES org_positions(org_id,id), FOREIGN KEY(org_id,predecessor_id) REFERENCES org_memberships(org_id,id)
);

CREATE TABLE welmity_admin.org_leadership_terms (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org_id uuid NOT NULL REFERENCES org_profiles, branch_id uuid, department_id uuid, team_id uuid,
 membership_id uuid NOT NULL, period org_period NOT NULL, revision integer NOT NULL DEFAULT 1, UNIQUE(org_id,id), CHECK(num_nonnulls(branch_id,department_id,team_id)=1),
 FOREIGN KEY(org_id,branch_id) REFERENCES org_branches(org_id,id), FOREIGN KEY(org_id,department_id) REFERENCES org_departments(org_id,id),
 FOREIGN KEY(org_id,team_id) REFERENCES org_teams(org_id,id), FOREIGN KEY(org_id,membership_id) REFERENCES org_memberships(org_id,id)
);

CREATE TABLE welmity_admin.org_reporting_edges (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org_id uuid NOT NULL REFERENCES org_profiles, kind text NOT NULL CHECK(kind IN ('direct','functional')),
 position_id uuid NOT NULL, manager_id uuid NOT NULL, period org_period NOT NULL, revision integer NOT NULL DEFAULT 1, UNIQUE(org_id,id), CHECK(position_id<>manager_id),
 FOREIGN KEY(org_id,position_id) REFERENCES org_positions(org_id,id), FOREIGN KEY(org_id,manager_id) REFERENCES org_positions(org_id,id)
);

CREATE TABLE welmity_admin.org_manager_terms (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org_id uuid NOT NULL REFERENCES org_profiles, kind text NOT NULL CHECK(kind IN ('direct','functional')),
 membership_id uuid NOT NULL, manager_id uuid NOT NULL, period org_period NOT NULL, revision integer NOT NULL DEFAULT 1, UNIQUE(org_id,id), CHECK(membership_id<>manager_id),
 FOREIGN KEY(org_id,membership_id) REFERENCES org_memberships(org_id,id), FOREIGN KEY(org_id,manager_id) REFERENCES org_memberships(org_id,id)
);

CREATE TABLE welmity_admin.org_change_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org_id uuid NOT NULL REFERENCES org_profiles, actor_id uuid NOT NULL REFERENCES users,
 entity text NOT NULL, entity_id uuid NOT NULL, operation text NOT NULL CHECK(operation IN ('create','revise','close')),
 revision integer NOT NULL, old_period daterange, new_period daterange NOT NULL, changed_fields text[] NOT NULL, reason org_code NOT NULL,
 correlation_id uuid NOT NULL, recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(), audit_id uuid NOT NULL UNIQUE REFERENCES audit,
 UNIQUE(org_id,entity,entity_id,revision)
);

CREATE INDEX org_events_timeline ON org_change_events(org_id,recorded_at DESC,id);

CREATE INDEX org_events_actor ON org_change_events(actor_id);

CREATE INDEX org_events_correlation ON org_change_events(correlation_id);

-- Actor is resolved from the existing server-validated session lookup hash, never an input user UUID.
GRANT SELECT(id,display_name,active,qa_account,must_change_password,role_id) ON users TO welmity_org_executor;

GRANT SELECT(id,is_owner) ON roles TO welmity_org_executor;

GRANT SELECT(token_hash,user_id,expires_at) ON sessions TO welmity_org_executor;

-- SELECT FOR SHARE needs UPDATE privilege on at least one column per locked table.
-- No updates are exposed: restrict every proposed new row, even alongside another permissive policy.
GRANT UPDATE(id) ON users, roles TO welmity_org_executor;

GRANT UPDATE(token_hash) ON sessions TO welmity_org_executor;

DO $locks$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['users','roles','sessions'] LOOP
  EXECUTE format('CREATE POLICY org_lock ON welmity_admin.%I FOR UPDATE TO welmity_org_executor USING (true) WITH CHECK (false)',t);
  EXECUTE format('CREATE POLICY org_no_rewrite ON welmity_admin.%I AS RESTRICTIVE FOR UPDATE TO welmity_org_executor USING (true) WITH CHECK (false)',t);
 END LOOP;
END $locks$;

CREATE POLICY org_session_lookup ON sessions FOR SELECT TO welmity_org_executor USING (token_hash=current_setting('welmity.org_session',true));

CREATE POLICY org_identity_lookup ON users FOR SELECT TO welmity_org_executor USING (true);

CREATE POLICY org_role_lookup ON roles FOR SELECT TO welmity_org_executor USING (true);

GRANT INSERT(id,actor_id,action,module,target) ON audit TO welmity_org_executor;

CREATE POLICY org_audit_append ON audit FOR INSERT TO welmity_org_executor WITH CHECK(module='organization' AND EXISTS (
 SELECT 1 FROM sessions s JOIN users u ON u.id=s.user_id JOIN roles r ON r.id=u.role_id WHERE s.token_hash=current_setting('welmity.org_session',true)
 AND s.expires_at>clock_timestamp() AND u.id=actor_id AND u.active AND NOT u.qa_account AND NOT u.must_change_password AND r.is_owner));

CREATE FUNCTION welmity_admin.org_actor(cap text) RETURNS uuid LANGUAGE sql VOLATILE SET search_path=pg_catalog,welmity_admin,pg_temp AS $$
 SELECT u.id FROM sessions s JOIN users u ON u.id=s.user_id JOIN roles r ON r.id=u.role_id
 WHERE s.token_hash=current_setting('welmity.org_session',true) AND s.expires_at>clock_timestamp()
 AND u.active AND NOT u.qa_account AND NOT u.must_change_password AND r.is_owner
 AND cap IN ('org.structure.read','org.profile.read','org.memberships.read','org.chart.people.read','org.history.read',
 'org.structure.write','org.profile.write','org.memberships.write','org.reporting.write')
$$;

CREATE FUNCTION welmity_admin.org_cap(t text, writing boolean) RETURNS text LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT CASE WHEN t IN ('org_profiles','org_identifiers') THEN 'org.profile.'
 WHEN t IN ('org_memberships','org_leadership_terms','org_manager_terms') AND NOT writing THEN 'org.memberships.'
 WHEN t='org_memberships' THEN 'org.memberships.' WHEN writing AND t IN ('org_reporting_edges','org_manager_terms','org_leadership_terms') THEN 'org.reporting.'
 WHEN t='org_change_events' AND NOT writing THEN 'org.history.'
 WHEN t IN ('org_branches','org_departments','org_teams','org_designations','org_positions','org_reporting_edges') THEN 'org.structure.' END || CASE WHEN writing THEN 'write' ELSE 'read' END
$$;

DO $ddl$
DECLARE t text; col text;
BEGIN
 FOREACH t IN ARRAY ARRAY['org_profiles','org_identifiers','org_branches','org_departments','org_teams','org_designations','org_positions','org_memberships','org_leadership_terms','org_reporting_edges','org_manager_terms','org_change_events'] LOOP
  EXECUTE format('ALTER TABLE welmity_admin.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE welmity_admin.%I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON welmity_admin.%I FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime',t);
  EXECUTE format('GRANT SELECT, INSERT ON welmity_admin.%I TO welmity_org_executor',t);
  EXECUTE format('CREATE POLICY org_read ON welmity_admin.%I FOR SELECT TO welmity_org_executor USING (welmity_admin.org_actor(%L) IS NOT NULL)',t,org_cap(t,false));
  EXECUTE format('CREATE POLICY org_insert ON welmity_admin.%I FOR INSERT TO welmity_org_executor WITH CHECK (welmity_admin.org_actor(%L) IS NOT NULL)',t,coalesce(org_cap(t,true),'org.history.read'));
  IF t<>'org_change_events' THEN
   EXECUTE format('GRANT UPDATE ON welmity_admin.%I TO welmity_org_executor',t);
   EXECUTE format('CREATE POLICY org_update ON welmity_admin.%I FOR UPDATE TO welmity_org_executor USING (welmity_admin.org_actor(%L) IS NOT NULL) WITH CHECK (welmity_admin.org_actor(%L) IS NOT NULL)',t,org_cap(t,true),org_cap(t,true));
   EXECUTE format('CREATE INDEX ON welmity_admin.%I USING gist((period::daterange))',t);
   IF t IN ('org_departments','org_positions','org_designations','org_branches','org_teams') THEN
    EXECUTE format('CREATE INDEX ON welmity_admin.%I (org_id,code,lower(period))',t);
   END IF;
   FOR col IN SELECT a.attname FROM pg_attribute a WHERE a.attrelid=format('welmity_admin.%I',t)::regclass AND a.attnum>0 AND a.attname LIKE '%\_id' AND a.attname<>'org_id' LOOP
    EXECUTE format('CREATE INDEX ON welmity_admin.%I (%I)',t,col);
   END LOOP;
  END IF;
 END LOOP;
END $ddl$;

-- Check the completed batch, not every intermediate step of a transfer. All FKs are immediate.
CREATE FUNCTION welmity_admin.org_validate(o uuid, business_day date, topology_changed boolean) RETURNS void LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,welmity_admin,pg_temp AS $$
DECLARE t text; k text; parent_table text; key_fields text; bad boolean; d date;
BEGIN
 -- All child periods (except a transfer predecessor) must fit their referenced entity's lifetime.
 FOR t,k,parent_table IN SELECT c.relname,a.attname,p.relname FROM pg_constraint f JOIN pg_class c ON c.oid=f.conrelid
 JOIN pg_class p ON p.oid=f.confrelid JOIN pg_attribute a ON a.attrelid=c.oid AND a.attnum=f.conkey[array_length(f.conkey,1)]
 WHERE f.contype='f' AND c.relnamespace='welmity_admin'::regnamespace AND p.relnamespace=c.relnamespace
 AND c.relname IN ('org_identifiers','org_branches','org_departments','org_teams','org_designations','org_positions','org_memberships','org_leadership_terms','org_reporting_edges','org_manager_terms')
 AND left(p.relname,4)='org_' AND a.attname<>'predecessor_id' LOOP
  EXECUTE format('SELECT EXISTS(SELECT FROM %I c JOIN %I p ON p.id=c.%I WHERE c.org_id=$1 AND NOT(p.period @> c.period))',t,parent_table,k) INTO bad USING o;
  IF bad THEN RAISE EXCEPTION 'Organization reference outside effective dates'; END IF;
 END LOOP;
 FOR t,key_fields IN VALUES ('org_branches','a.code=b.code'),('org_departments','a.code=b.code'),('org_designations','a.code=b.code'),('org_positions','a.code=b.code'),('org_teams','a.department_id=b.department_id AND a.code=b.code'),('org_memberships','a.user_id=b.user_id AND a.is_primary AND b.is_primary'),('org_memberships','a.position_id=b.position_id'),
 ('org_memberships','a.user_id=b.user_id AND ROW(a.branch_id,a.department_id,a.team_id,a.position_id) IS NOT DISTINCT FROM ROW(b.branch_id,b.department_id,b.team_id,b.position_id)'),
 ('org_leadership_terms','(a.branch_id=b.branch_id OR a.department_id=b.department_id OR a.team_id=b.team_id)'),
 ('org_reporting_edges','a.position_id=b.position_id AND a.kind=b.kind'),('org_manager_terms','a.membership_id=b.membership_id AND a.kind=b.kind') LOOP
  EXECUTE format('SELECT EXISTS(SELECT FROM %I a JOIN %I b ON a.org_id=b.org_id AND a.id<b.id AND a.period && b.period WHERE a.org_id=$1 AND %s)',t,t,key_fields) INTO bad USING o;
  IF bad THEN RAISE EXCEPTION 'Overlapping organization assignments'; END IF;
 END LOOP;
 IF EXISTS(SELECT FROM org_departments c JOIN org_departments p ON p.id=c.parent_id WHERE c.org_id=o AND p.branch_id IS NOT NULL AND c.branch_id IS DISTINCT FROM p.branch_id)
 OR EXISTS(SELECT FROM (SELECT org_id,department_id,branch_id FROM org_teams UNION ALL SELECT org_id,department_id,branch_id FROM org_positions UNION ALL SELECT org_id,department_id,branch_id FROM org_memberships) c JOIN org_departments p ON p.id=c.department_id WHERE c.org_id=o AND p.branch_id IS NOT NULL AND c.branch_id IS DISTINCT FROM p.branch_id)
 OR EXISTS(SELECT FROM (SELECT org_id,department_id,branch_id,team_id FROM org_positions UNION ALL SELECT org_id,department_id,branch_id,team_id FROM org_memberships) c JOIN org_teams p ON p.id=c.team_id WHERE c.org_id=o AND (c.department_id IS DISTINCT FROM p.department_id OR (p.branch_id IS NOT NULL AND c.branch_id IS DISTINCT FROM p.branch_id)))
 OR EXISTS(SELECT FROM org_memberships m JOIN org_positions p ON p.id=m.position_id WHERE m.org_id=o AND (m.department_id IS DISTINCT FROM p.department_id OR (p.team_id IS NOT NULL AND m.team_id IS DISTINCT FROM p.team_id) OR (p.branch_id IS NOT NULL AND m.branch_id IS DISTINCT FROM p.branch_id)))
 OR EXISTS(SELECT FROM org_leadership_terms l JOIN org_memberships m ON m.id=l.membership_id WHERE l.org_id=o AND ((l.team_id IS NOT NULL AND l.team_id IS DISTINCT FROM m.team_id) OR (l.department_id IS NOT NULL AND l.department_id IS DISTINCT FROM m.department_id) OR (l.branch_id IS NOT NULL AND l.branch_id IS DISTINCT FROM m.branch_id)))
 OR EXISTS(SELECT FROM org_memberships m JOIN org_memberships prev ON prev.id=m.predecessor_id WHERE m.org_id=o AND (prev.user_id<>m.user_id OR upper(prev.period) IS DISTINCT FROM lower(m.period))) THEN RAISE EXCEPTION 'Incompatible organization scope or transfer'; END IF;
 IF EXISTS(WITH RECURSIVE reach(x,y) AS (SELECT id,parent_id FROM org_departments WHERE org_id=o AND parent_id IS NOT NULL UNION SELECT r.x,p.parent_id FROM reach r JOIN org_departments p ON p.id=r.y WHERE p.parent_id IS NOT NULL) SELECT FROM reach WHERE x=y) THEN RAISE EXCEPTION 'Department cycle'; END IF;

 -- Topology is constant between change points. Include ENDS: an expiring override can expose a cycle.
 IF NOT topology_changed THEN RETURN; END IF;
  FOR d IN SELECT business_day UNION SELECT DISTINCT day FROM (SELECT period FROM org_memberships WHERE org_id=o UNION ALL SELECT period FROM org_manager_terms WHERE org_id=o UNION ALL SELECT period FROM org_reporting_edges WHERE org_id=o) q CROSS JOIN LATERAL (VALUES(lower(period)),(upper(period))) b(day) WHERE day>business_day LOOP
  IF EXISTS(WITH RECURSIVE seats AS (SELECT * FROM org_reporting_edges WHERE org_id=o AND period @> d),
   members AS (SELECT * FROM org_memberships WHERE org_id=o AND period @> d), named AS (SELECT * FROM org_manager_terms WHERE org_id=o AND period @> d),
   edges(layer,x,y) AS (SELECT 1,position_id,manager_id FROM seats UNION ALL SELECT 2,s.user_id,m.user_id FROM named n JOIN members s ON s.id=n.membership_id JOIN members m ON m.id=n.manager_id
    UNION ALL SELECT 2,s.user_id,m.user_id FROM seats e JOIN members s ON s.position_id=e.position_id JOIN members m ON m.position_id=e.manager_id WHERE NOT EXISTS(SELECT FROM named n WHERE n.membership_id=s.id AND n.kind=e.kind)),
   reach(layer,x,y) AS (SELECT * FROM edges UNION SELECT r.layer,r.x,e.y FROM reach r JOIN edges e ON e.layer=r.layer AND e.x=r.y) SELECT FROM reach WHERE x=y) THEN RAISE EXCEPTION 'Effective reporting cycle'; END IF;
 END LOOP;
END $$;

-- One fixed lock for the singleton division, including first-profile creation. No lock rows/seeds.
-- Requests are a bounded list of {entity,id,expected_revision,fields}; expected_revision=0 creates.
CREATE FUNCTION welmity_admin.org_apply(o uuid, changes jsonb, reason_code text, correlation uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,welmity_admin,pg_temp AS $$
DECLARE business_day date; zone_name text; locked_actor uuid; topology_changed boolean:=false; item jsonb; t text; payload jsonb; oldrow jsonb; newrow jsonb; uid uuid; key_id uuid; ver integer; a uuid;
 cols text; expr text; setters text; fields text[]; allowed text[]; changed text[]; op text; audit_key uuid; was daterange; wanted daterange;
 closed_ids uuid[]:='{}'; created_ids uuid[]:='{}'; linked_from uuid[]:='{}'; prev_id uuid;
BEGIN
 IF org_actor('org.structure.read') IS NULL THEN RAISE insufficient_privilege; END IF;
 IF current_setting('transaction_isolation')<>'read committed' THEN RAISE EXCEPTION 'Organization writes require READ COMMITTED'; END IF;
 IF o IS NULL OR correlation IS NULL OR reason_code IS NULL OR reason_code NOT IN ('SETUP','CORRECTION','TRANSFER','REASSIGN','ARCHIVE','RESTRUCTURE') OR jsonb_typeof(changes) IS DISTINCT FROM 'array' THEN RAISE invalid_parameter_value; END IF;
 IF jsonb_array_length(changes) NOT BETWEEN 1 AND 100 OR octet_length(changes::text)>262144 THEN RAISE invalid_parameter_value; END IF;
 PERFORM pg_advisory_xact_lock(131303,1);
 SELECT u.id INTO locked_actor FROM sessions s JOIN users u ON u.id=s.user_id JOIN roles r ON r.id=u.role_id
 WHERE s.token_hash=current_setting('welmity.org_session',true) AND u.active AND NOT u.qa_account AND NOT u.must_change_password AND r.is_owner AND s.expires_at>clock_timestamp() FOR SHARE OF s,u,r;
 IF locked_actor IS NULL OR org_actor('org.structure.read') IS DISTINCT FROM locked_actor THEN RAISE insufficient_privilege; END IF;
 SELECT timezone INTO zone_name FROM org_profiles WHERE id=o;
 IF NOT FOUND THEN
  IF changes->0->>'entity' IS DISTINCT FROM 'org_profiles' OR changes->0->>'expected_revision' IS DISTINCT FROM '0' THEN RAISE EXCEPTION 'Bootstrap requires profile first'; END IF;
  zone_name:=changes->0->'fields'->>'timezone';
 END IF;
 IF zone_name IS NULL OR NOT (zone_name='UTC' OR zone_name ~ '^[A-Za-z_]+/[A-Za-z0-9_+/-]+$') OR zone_name ~ '^(posix|right)/' OR NOT EXISTS(SELECT FROM pg_timezone_names WHERE name=zone_name) THEN RAISE EXCEPTION 'Explicit named organization timezone required'; END IF;
 business_day:=(transaction_timestamp() AT TIME ZONE zone_name)::date;
 FOR item IN SELECT value FROM jsonb_array_elements(changes) LOOP
  t:=item->>'entity'; key_id:=(item->>'id')::uuid; ver:=(item->>'expected_revision')::integer; payload:=item->'fields';
  a:=org_actor(org_cap(t,true));
  IF a IS NULL OR org_actor(org_cap(t,false)) IS NULL THEN RAISE insufficient_privilege; END IF;
  IF key_id IS NULL OR ver IS NULL OR ver<0 OR jsonb_typeof(payload) IS DISTINCT FROM 'object' OR payload='{}'::jsonb THEN RAISE invalid_parameter_value; END IF;
  IF t='org_profiles' AND key_id<>o THEN RAISE invalid_parameter_value; END IF;
  IF t='org_profiles' AND ver>0 AND (payload ? 'timezone' OR payload ? 'period') THEN RAISE EXCEPTION 'Profile calendar and lifetime are fixed; use operational_status'; END IF;
  topology_changed:=topology_changed OR t IN ('org_memberships','org_reporting_edges','org_manager_terms');
  -- No caller-supplied system columns or SQL. Only these exact fields can enter dynamic SQL.
  allowed:=string_to_array(CASE t
   WHEN 'org_profiles' THEN 'operational_status legal_name division brand registered_address operational_address official_email official_phone website country timezone currency logo_path'
   WHEN 'org_identifiers' THEN 'kind jurisdiction identifier'
   WHEN 'org_branches' THEN 'code name office_type country region city address official_email official_phone timezone'
   WHEN 'org_departments' THEN 'code name parent_id branch_id responsibilities'
   WHEN 'org_teams' THEN 'code name department_id branch_id responsibilities'
   WHEN 'org_designations' THEN 'code title management_level description'
   WHEN 'org_positions' THEN 'code designation_id department_id branch_id team_id'
   WHEN 'org_memberships' THEN 'user_id is_primary branch_id department_id team_id position_id predecessor_id'
   WHEN 'org_leadership_terms' THEN 'membership_id branch_id department_id team_id'
   WHEN 'org_reporting_edges' THEN 'kind position_id manager_id'
   WHEN 'org_manager_terms' THEN 'kind membership_id manager_id' END,' ') || ARRAY['period'];
  SELECT array_agg(f ORDER BY f) INTO fields FROM jsonb_object_keys(payload) f;
  IF allowed IS NULL OR NOT(fields <@ allowed) THEN RAISE invalid_parameter_value; END IF;
  IF payload->>'timezone' IS NOT NULL AND NOT EXISTS(SELECT FROM pg_timezone_names WHERE name=payload->>'timezone') THEN RAISE invalid_parameter_value; END IF;
  oldrow:=NULL; was:=NULL;
   IF ver=0 THEN
   wanted:=(payload->>'period')::daterange;
   IF wanted IS NULL OR lower(wanted) < business_day THEN RAISE EXCEPTION 'New organization terms cannot be backdated'; END IF;
   IF t='org_memberships' THEN
    prev_id:=(payload->>'predecessor_id')::uuid;
    IF (reason_code='TRANSFER') <> (prev_id IS NOT NULL) THEN RAISE EXCEPTION 'Transfer classification requires an explicit predecessor and vice versa'; END IF;
    created_ids:=array_append(created_ids,key_id);
    IF prev_id IS NOT NULL THEN linked_from:=array_append(linked_from,prev_id); END IF;
    uid:=(payload->>'user_id')::uuid;
    PERFORM id FROM users WHERE id=uid AND active AND NOT qa_account FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Ineligible internal account'; END IF;
   END IF;
   payload:=payload||jsonb_build_object('id',key_id);
   IF t<>'org_profiles' THEN payload:=payload||jsonb_build_object('org_id',o); END IF;
   SELECT string_agg(format('%I',f),',' ORDER BY f),string_agg(format('v.%I',f),',' ORDER BY f) INTO cols,expr FROM jsonb_object_keys(payload) f;
   EXECUTE format('INSERT INTO welmity_admin.%1$I AS n (%2$s) SELECT %3$s FROM jsonb_populate_record(NULL::welmity_admin.%1$I,$1) v RETURNING to_jsonb(n)',t,cols,expr) INTO STRICT newrow USING payload;
   op:='create'; changed:=fields;
  ELSE
   EXECUTE format('SELECT to_jsonb(n) FROM welmity_admin.%I n WHERE id=$1 AND revision=$2 AND %I=$3',t,CASE WHEN t='org_profiles' THEN 'id' ELSE 'org_id' END) INTO oldrow USING key_id,ver,o;
   IF oldrow IS NULL THEN RAISE EXCEPTION 'Missing record or stale revision'; END IF;
   was:=(oldrow->>'period')::daterange;
   IF upper(was)<=business_day THEN RAISE EXCEPTION 'Historical record is closed'; END IF;
   IF fields && ARRAY['code','parent_id','department_id','team_id','branch_id','designation_id','position_id','user_id','membership_id','manager_id','is_primary','kind','predecessor_id'] THEN RAISE EXCEPTION 'Close the term and create a successor'; END IF;
   IF payload ? 'period' THEN
    wanted:=(payload->>'period')::daterange;
    IF wanted IS NULL OR lower(wanted) IS DISTINCT FROM lower(was) OR NOT(was @> wanted) OR upper(wanted)<business_day THEN RAISE EXCEPTION 'Only prospective closure is permitted'; END IF;
   END IF;
   SELECT string_agg(format('%1$I=v.%1$I',f),',') INTO setters FROM unnest(fields) f;
   EXECUTE format('UPDATE welmity_admin.%1$I n SET %2$s, revision=n.revision+1 FROM jsonb_populate_record(NULL::welmity_admin.%1$I,$1) v WHERE n.id=$2 AND n.revision=$3 RETURNING to_jsonb(n)',t,setters) INTO STRICT newrow USING payload,key_id,ver;
   SELECT array_agg(f ORDER BY f) INTO changed FROM unnest(fields) f WHERE oldrow->f IS DISTINCT FROM newrow->f;
   IF changed IS NULL THEN RAISE EXCEPTION 'No organization change'; END IF;
   op:=CASE WHEN 'period'=ANY(changed) THEN 'close' ELSE 'revise' END;
   IF t='org_memberships' THEN
    IF op<>'close' OR key_id=ANY(closed_ids) THEN RAISE EXCEPTION 'Expected one distinct membership closure'; END IF;
    closed_ids:=array_append(closed_ids,key_id);
   END IF;
  END IF;
  audit_key:=gen_random_uuid();
  INSERT INTO audit(id,actor_id,action,module,target) VALUES(audit_key,a,'org_'||op,'organization',key_id::text);
  INSERT INTO org_change_events(org_id,actor_id,entity,entity_id,operation,revision,old_period,new_period,changed_fields,reason,correlation_id,audit_id)
   VALUES(o,a,t,key_id,op,ver+1,was,(newrow->>'period')::daterange,changed,reason_code,correlation,audit_key);
 END LOOP;
 -- Compare actual writes from this invocation, not caller-reusable audit correlations.
 IF created_ids && closed_ids THEN RAISE EXCEPTION 'Cannot create and close the same membership in one batch'; END IF;
 IF reason_code='TRANSFER' THEN
  IF cardinality(closed_ids)=0 OR cardinality(closed_ids)<>cardinality(linked_from)
  OR NOT(closed_ids @> linked_from AND linked_from @> closed_ids)
  THEN RAISE EXCEPTION 'Transfer requires one new linked successor for every distinct predecessor closed here'; END IF;
 ELSIF EXISTS(SELECT FROM org_memberships p JOIN org_memberships s ON s.org_id=p.org_id AND s.user_id=p.user_id
  WHERE p.org_id=o AND p.id=ANY(closed_ids) AND s.id=ANY(created_ids) AND upper(p.period)=lower(s.period))
 THEN RAISE EXCEPTION 'Adjacent replacement in this batch requires explicit transfer classification'; END IF;
 PERFORM org_validate(o,business_day,topology_changed);
 IF org_actor('org.structure.read') IS DISTINCT FROM locked_actor THEN RAISE insufficient_privilege; END IF;
END $$;

-- Scoped, bounded keyset reads. Employee identifiers are restricted to membership operations;
-- no join to the identity register or traversal of domain data is exposed to runtime.
CREATE FUNCTION welmity_admin.org_page(o uuid,t text,after_id uuid DEFAULT NULL,page_size integer DEFAULT 50) RETURNS SETOF jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,welmity_admin,pg_temp AS $$
BEGIN
 IF org_actor(org_cap(t,false)) IS NULL THEN RAISE insufficient_privilege; END IF;
 IF o IS NULL OR page_size IS NULL OR page_size NOT BETWEEN 1 AND 100 THEN RAISE invalid_parameter_value; END IF;
 RETURN QUERY EXECUTE format('SELECT to_jsonb(n) FROM welmity_admin.%I n WHERE %I=$1 AND ($2 IS NULL OR id>$2) ORDER BY id LIMIT $3',t,CASE WHEN t='org_profiles' THEN 'id' ELSE 'org_id' END) USING o,after_id,page_size;
END $$;

CREATE FUNCTION welmity_admin.org_discover() RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,welmity_admin,pg_temp AS $$
BEGIN
 IF org_actor('org.profile.read') IS NULL THEN RAISE insufficient_privilege; END IF;
 RETURN (SELECT id FROM org_profiles WHERE scope_key='WELMITY');
END $$;

CREATE FUNCTION welmity_admin.org_finish() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,welmity_admin,pg_temp AS $$
BEGIN
 IF org_actor('org.structure.write') IS DISTINCT FROM NEW.actor_id THEN RAISE insufficient_privilege; END IF;
 RETURN NULL;
END $$;

CREATE CONSTRAINT TRIGGER org_commit_authority AFTER INSERT ON org_change_events DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION org_finish();

-- One statement snapshot. No unconfigured profile is represented as a dashboard of zeroes.
CREATE FUNCTION welmity_admin.org_overview(o uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,welmity_admin,pg_temp AS $$
DECLARE d date; result jsonb;
BEGIN
 IF org_actor('org.structure.read') IS NULL OR org_actor('org.memberships.read') IS NULL THEN RAISE insufficient_privilege; END IF;
 SELECT (now() AT TIME ZONE timezone)::date INTO STRICT d FROM org_profiles WHERE id=o;
 WITH seats AS (SELECT id FROM org_positions WHERE org_id=o AND period @> d),
 members AS (SELECT m.user_id,m.position_id FROM org_memberships m JOIN users u ON m.user_id=u.id WHERE m.org_id=o AND m.period @> d AND u.active AND NOT u.qa_account),
 counts AS (SELECT (SELECT count(*) FROM seats) AS seats,(SELECT count(DISTINCT position_id) FROM members WHERE position_id IN (SELECT id FROM seats)) AS occupied,(SELECT count(DISTINCT user_id) FROM members) AS staff)
 SELECT jsonb_build_object('day',d,'observed',now(),'metrics',jsonb_build_object('Branches',(SELECT count(*) FROM org_branches WHERE org_id=o AND period @> d),'Departments',(SELECT count(*) FROM org_departments WHERE org_id=o AND period @> d),'Teams',(SELECT count(*) FROM org_teams WHERE org_id=o AND period @> d),'Designations',(SELECT count(*) FROM org_designations WHERE org_id=o AND period @> d),'Positions',seats,'Occupied',occupied,'Vacant',seats-occupied,'Assigned staff',staff,'Unassigned staff',(SELECT count(*) FROM users WHERE active AND NOT qa_account)-staff)) INTO result FROM counts;
 RETURN result || jsonb_build_object('distribution',(SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.branch,x.department),'[]') FROM (SELECT coalesce(b.label,'Organization-wide') AS branch,coalesce(dp.label,'No department') AS department,count(DISTINCT m.user_id) AS staff FROM org_memberships m JOIN users u ON u.id=m.user_id AND u.active AND NOT u.qa_account LEFT JOIN org_departments dp ON dp.id=m.department_id LEFT JOIN org_branches b ON b.id=coalesce(m.branch_id,dp.branch_id) WHERE m.org_id=o AND m.period @> d GROUP BY b.id,b.label,dp.id,dp.label) x),'recent',(SELECT coalesce(jsonb_agg(to_jsonb(e) ORDER BY e.recorded_at DESC,e.id DESC),'[]') FROM (SELECT id,entity,operation,recorded_at FROM org_change_events WHERE org_id=o AND org_actor('org.history.read') IS NOT NULL ORDER BY recorded_at DESC,id DESC LIMIT 8) e));
END $$;

CREATE FUNCTION welmity_admin.org_chart(o uuid,d date) RETURNS SETOF jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,welmity_admin,pg_temp AS $$
BEGIN
 IF org_actor('org.structure.read') IS NULL OR org_actor('org.chart.people.read') IS NULL THEN RAISE insufficient_privilege; END IF;
 RETURN QUERY SELECT jsonb_build_object('id',p.id,'label',p.label,'code',p.code,'department',dp.label,'branch',b.label,'person',u.display_name,'head',EXISTS(SELECT FROM org_leadership_terms h WHERE h.org_id=o AND h.membership_id=m.id AND h.period @> d),'direct',dr.manager_id,'functional',fr.manager_id,'directPerson',coalesce(du.display_name,sd.display_name),'functionalPerson',coalesce(fu.display_name,sf.display_name))
 FROM org_positions p JOIN org_departments dp ON dp.id=p.department_id LEFT JOIN org_branches b ON b.id=coalesce(p.branch_id,dp.branch_id)
 LEFT JOIN org_memberships m ON m.org_id=o AND m.position_id=p.id AND m.period @> d LEFT JOIN users u ON u.id=m.user_id AND u.active AND NOT u.qa_account
 LEFT JOIN org_reporting_edges dr ON dr.org_id=o AND dr.position_id=p.id AND dr.kind='direct' AND dr.period @> d LEFT JOIN org_reporting_edges fr ON fr.org_id=o AND fr.position_id=p.id AND fr.kind='functional' AND fr.period @> d
 LEFT JOIN org_manager_terms mt ON mt.org_id=o AND mt.membership_id=m.id AND mt.kind='direct' AND mt.period @> d LEFT JOIN org_memberships dm ON dm.id=mt.manager_id LEFT JOIN users du ON du.id=dm.user_id
 LEFT JOIN org_manager_terms ft ON ft.org_id=o AND ft.membership_id=m.id AND ft.kind='functional' AND ft.period @> d LEFT JOIN org_memberships fm ON fm.id=ft.manager_id LEFT JOIN users fu ON fu.id=fm.user_id
 LEFT JOIN org_memberships ds ON ds.org_id=o AND ds.position_id=dr.manager_id AND ds.period @> d LEFT JOIN users sd ON sd.id=ds.user_id LEFT JOIN org_memberships fs ON fs.org_id=o AND fs.position_id=fr.manager_id AND fs.period @> d LEFT JOIN users sf ON sf.id=fs.user_id
 WHERE p.org_id=o AND p.period @> d ORDER BY p.code,p.id;
END $$;

CREATE FUNCTION welmity_admin.org_people(q text) RETURNS TABLE(id uuid,label text) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,welmity_admin,pg_temp AS $$
BEGIN
 IF org_actor('org.memberships.read') IS NULL OR org_actor('org.chart.people.read') IS NULL THEN RAISE insufficient_privilege; END IF;
 RETURN QUERY SELECT u.id,u.display_name::text FROM users u WHERE u.active AND NOT u.qa_account AND length(q) BETWEEN 2 AND 160 AND strpos(lower(u.display_name),lower(q))>0 ORDER BY u.display_name,u.id LIMIT 30;
END $$;

DO $priv$
DECLARE sig text;
BEGIN
 FOREACH sig IN ARRAY ARRAY['org_finish()','org_discover()','org_actor(text)','org_cap(text,boolean)','org_validate(uuid,date,boolean)','org_apply(uuid,jsonb,text,uuid)','org_page(uuid,text,uuid,integer)','org_overview(uuid)','org_people(text)','org_chart(uuid,date)'] LOOP
  EXECUTE 'ALTER FUNCTION welmity_admin.'||sig||' OWNER TO welmity_org_executor';
  EXECUTE 'REVOKE ALL ON FUNCTION welmity_admin.'||sig||' FROM PUBLIC, anon, authenticated, service_role, welmity_admin_runtime';
 END LOOP;
END $priv$;

GRANT EXECUTE ON FUNCTION org_discover(),org_apply(uuid,jsonb,text,uuid),org_page(uuid,text,uuid,integer),org_overview(uuid),org_people(text),org_chart(uuid,date) TO welmity_admin_runtime;

REVOKE CREATE ON SCHEMA welmity_admin FROM welmity_org_executor;

REVOKE welmity_org_executor FROM CURRENT_USER GRANTED BY CURRENT_USER;

DO $membership$ DECLARE e oid:='welmity_org_executor'::regrole; BEGIN
 IF (SELECT count(*) FROM pg_auth_members WHERE roleid=e)<>1
 OR NOT EXISTS(SELECT FROM pg_auth_members m JOIN pg_roles g ON g.oid=m.grantor
  WHERE m.roleid=e AND m.member=current_user::regrole AND g.oid=10 AND g.rolsuper
  AND m.admin_option AND NOT m.inherit_option AND NOT m.set_option)
 OR EXISTS(SELECT FROM pg_auth_members WHERE member=e)
 THEN RAISE EXCEPTION 'Unexpected final organization executor membership'; END IF;
END $membership$;
