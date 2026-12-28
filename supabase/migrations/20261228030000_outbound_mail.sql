BEGIN;
SET LOCAL search_path=pg_catalog,pg_temp;
SET LOCAL lock_timeout='5s';
DO $$ BEGIN
 IF current_user<>'postgres' OR session_user NOT IN ('postgres','cli_login_postgres') OR current_database()<>'postgres' OR inet_server_port() IS DISTINCT FROM 5432 OR pg_is_in_recovery()
 OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7709920285411005668'
 OR (SELECT count(*) FROM supabase_migrations.schema_migrations)<>168 OR (SELECT max(version) FROM supabase_migrations.schema_migrations)<>'20261228020000'
 OR NOT EXISTS(SELECT FROM pg_roles WHERE rolname='welmity_admin_runtime' AND NOT rolsuper AND NOT rolbypassrls)
 THEN RAISE EXCEPTION 'Expected WELMITY 168'; END IF;
 PERFORM pg_advisory_xact_lock(784392635);
END $$;
CREATE TABLE welmity_admin.om_control(
 channel text PRIMARY KEY CHECK(channel IN ('zepto','campaign')), enabled boolean NOT NULL DEFAULT false,
 suspended boolean NOT NULL DEFAULT true, daily int NOT NULL DEFAULT 0 CHECK(daily BETWEEN 0 AND 5000),
 batch int NOT NULL DEFAULT 1 CHECK(batch BETWEEN 1 AND 10), budget int NOT NULL DEFAULT 0 CHECK(budget>=0),
 credits int NOT NULL DEFAULT 0 CHECK(credits>=0), revision int NOT NULL DEFAULT 1,
 domains text[] NOT NULL DEFAULT '{}', checked timestamptz, binding text, heartbeat timestamptz);
INSERT INTO welmity_admin.om_control(channel) VALUES ('zepto'),('campaign');
CREATE TABLE welmity_admin.om_item(
 id uuid PRIMARY KEY, employee uuid NOT NULL, sender uuid NOT NULL, address text NOT NULL,
 channel text NOT NULL REFERENCES welmity_admin.om_control, kind text NOT NULL CHECK(kind IN ('message','template','list','segment')),
 value jsonb NOT NULL CHECK(octet_length(value::text)<3100000), revision integer NOT NULL DEFAULT 1,
 state text NOT NULL DEFAULT 'draft' CHECK(state IN ('draft','queued','paused','cancelled','finished','blocked')),
 authority text, fingerprint text, due timestamptz, updated timestamptz NOT NULL DEFAULT now());
CREATE INDEX om_scope ON welmity_admin.om_item(employee,sender,channel,kind,updated DESC);
CREATE INDEX om_duplicate ON welmity_admin.om_item(fingerprint) WHERE fingerprint IS NOT NULL;
CREATE TABLE welmity_admin.om_member(
 audience uuid NOT NULL REFERENCES welmity_admin.om_item, email text NOT NULL, name text NOT NULL, tag text NOT NULL,
 consent boolean NOT NULL DEFAULT false, evidence text NOT NULL DEFAULT '', changed timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(audience,email));
CREATE TABLE welmity_admin.om_stop(email text PRIMARY KEY,reason text NOT NULL,stamp timestamptz NOT NULL DEFAULT now());
CREATE TABLE welmity_admin.om_job(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), item uuid NOT NULL REFERENCES welmity_admin.om_item,
 email text NOT NULL, name text NOT NULL, due timestamptz NOT NULL, attempts int NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 3),
 state text NOT NULL DEFAULT 'waiting' CHECK(state IN ('waiting','sending','accepted','unknown','rejected','cancelled','suppressed','delivered','bounce','complaint','failed')),
 reference text, note text, updated timestamptz NOT NULL DEFAULT now(), unsubscribe uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(), UNIQUE(item,email));
CREATE INDEX om_due ON welmity_admin.om_job(due,id) WHERE state='waiting';
CREATE TABLE welmity_admin.om_attempt(job uuid REFERENCES welmity_admin.om_job,attempt int,channel text NOT NULL REFERENCES welmity_admin.om_control,
 units int NOT NULL CHECK(units>0), cost int NOT NULL CHECK(cost>0),stamp timestamptz NOT NULL DEFAULT now(), result text NOT NULL DEFAULT 'reserved', PRIMARY KEY(job,attempt));
CREATE INDEX om_usage ON welmity_admin.om_attempt(channel,stamp);
CREATE TABLE welmity_admin.om_event(id text PRIMARY KEY DEFAULT gen_random_uuid()::text,item uuid REFERENCES welmity_admin.om_item,
 job uuid REFERENCES welmity_admin.om_job,actor uuid,kind text NOT NULL,email text,evidence text,stamp timestamptz NOT NULL DEFAULT now());
CREATE INDEX om_history ON welmity_admin.om_event(item,stamp DESC);
-- The runtime is not a table owner. Job processing has no browser session.
DO $$ DECLARE t text; clause text; BEGIN
 FOREACH t IN ARRAY ARRAY['om_control','om_item','om_member','om_stop','om_job','om_attempt','om_event'] LOOP
  EXECUTE format('ALTER TABLE welmity_admin.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON welmity_admin.%I FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime',t);
  EXECUTE format('GRANT SELECT,INSERT ON welmity_admin.%I TO welmity_admin_runtime',t);
  IF t<>'om_event' THEN EXECUTE format('GRANT UPDATE ON welmity_admin.%I TO welmity_admin_runtime',t); END IF;
  clause:=CASE t WHEN 'om_item' THEN 'employee=welmity_admin.mail_user_167() AND sender IN (SELECT id FROM welmity_admin.mail_book_167())'
   WHEN 'om_member' THEN 'audience IN (SELECT id FROM welmity_admin.om_item)'
   WHEN 'om_job' THEN 'item IN (SELECT id FROM welmity_admin.om_item)'
   WHEN 'om_event' THEN 'item IN (SELECT id FROM welmity_admin.om_item) OR (item IS NULL AND actor=welmity_admin.mail_user_167())'
   ELSE 'welmity_admin.mail_user_167() IS NOT NULL' END;
  EXECUTE format('CREATE POLICY om_access ON welmity_admin.%I TO welmity_admin_runtime USING ((%s) OR current_setting(''welmity.om_service'',true)=''dispatch'')',t,clause);
 END LOOP;
END $$;
-- Re-evaluate live authority and the exact existing register assignment without storing a login token.
CREATE FUNCTION welmity_admin.om_authority(emp uuid,identity_id uuid,expected text)
RETURNS TABLE(root boolean,rights text[],person text) LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 SELECT r.is_owner,CASE WHEN r.is_owner THEN '{}'::text[] ELSE welmity_admin.delegated_rights_v1(u.id,r.permissions) END,u.display_name::text
 FROM welmity_admin.users u JOIN welmity_admin.roles r ON r.id=u.role_id LEFT JOIN welmity_admin.mail_person w ON w.employee=u.id
 JOIN welmity_admin.mail_address d ON d.id=identity_id JOIN welmity_admin.email_mailboxes m ON m.id=d.mailbox JOIN welmity_admin.mail_link_v1 l ON l.mailbox=m.id
 WHERE current_setting('welmity.om_service',true)='dispatch' AND u.id=emp AND u.active AND NOT u.qa_account AND NOT u.must_change_password
 AND m.active AND d.address=expected AND l.probe->>'identity' IN ('primary','alias') AND (r.is_owner OR CASE WHEN w.wide THEN d.business ELSE EXISTS(SELECT FROM welmity_admin.mail_pair p WHERE p.employee=u.id AND p.address_id=d.id) END)
$$;
REVOKE ALL ON FUNCTION welmity_admin.om_authority(uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION welmity_admin.om_authority(uuid,uuid,text) TO welmity_admin_runtime;
-- Extend the same closed vocabulary used by Employee Access and appointments.
DO $$ DECLARE src text; anchor text:=$q$'email-inbox.manage'$q$; extra text; BEGIN
 SELECT string_agg(quote_literal(k),',' ORDER BY k) INTO extra FROM (
  SELECT CASE WHEN op='page' THEN 'page:email/email-'||p||'.open' ELSE 'email-'||p||'.'||op END k
  FROM (VALUES ('zepto-overview',''),('zepto-compose','compose edit attach send schedule'),('zepto-outbox','cancel retry history'),
   ('zepto-templates','create edit delete'),('zepto-settings','verify limits suspend activate'),('campaign-overview',''),
   ('campaign-create','compose edit send schedule'),('campaign-all','duplicate pause resume cancel retry history'),
   ('campaign-audience','lists segments import consent'),('campaign-templates','create edit delete'),('campaign-analytics','deliveries'),
   ('campaign-suppression','suppress'),('campaign-settings','verify limits suspend activate')) v(p,ops),
   unnest(string_to_array(trim('page view '||ops),' ')) op
 ) x;
 src:=pg_get_functiondef('welmity_admin.business_keys_v1(text[])'::regprocedure);
 IF cardinality(string_to_array(src,anchor))<>2 OR position('email-zepto' in src)>0 THEN RAISE EXCEPTION 'Unexpected business vocabulary'; END IF;
 EXECUTE replace(src,anchor,anchor||','||extra);
END $$;
COMMIT;