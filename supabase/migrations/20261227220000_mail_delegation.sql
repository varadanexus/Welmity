BEGIN;
SET LOCAL search_path=pg_catalog,pg_temp;
SET LOCAL lock_timeout='5s';
DO $$ BEGIN
 IF current_user<>'postgres' OR session_user NOT IN ('postgres','cli_login_postgres') OR NOT pg_has_role(session_user,'postgres','SET')
 OR current_database()<>'postgres' OR pg_is_in_recovery() OR current_setting('server_version_num')::int NOT BETWEEN 170000 AND 179999
 OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7709920285411005668'
 OR (SELECT count(*) FROM supabase_migrations.schema_migrations)<>162
 OR (SELECT max(version) FROM supabase_migrations.schema_migrations) IS DISTINCT FROM '20261227210000'
 OR NOT EXISTS(SELECT FROM pg_roles WHERE rolname='welmity_admin_runtime' AND NOT rolsuper AND NOT rolbypassrls)
 THEN RAISE EXCEPTION 'Expected WELMITY migration 162'; END IF;
 PERFORM pg_advisory_xact_lock(784392613);
 PERFORM pg_advisory_xact_lock(784392635);
END $$;
-- No legacy approval implies permission to read a complete inbox.
CREATE TABLE welmity_admin.mail_address (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), mailbox uuid NOT NULL REFERENCES welmity_admin.mail_link_v1(mailbox) ON DELETE CASCADE,
 address text NOT NULL, alias boolean NOT NULL, business boolean NOT NULL DEFAULT false, UNIQUE(mailbox,address));
CREATE TABLE welmity_admin.mail_person (
 employee uuid PRIMARY KEY REFERENCES welmity_admin.users(id), wide boolean NOT NULL DEFAULT false,
 selected uuid REFERENCES welmity_admin.mail_address(id) ON DELETE SET NULL, version uuid NOT NULL DEFAULT gen_random_uuid());
CREATE TABLE welmity_admin.mail_pair (
 employee uuid REFERENCES welmity_admin.mail_person(employee) ON DELETE CASCADE,
 address_id uuid REFERENCES welmity_admin.mail_address(id) ON DELETE CASCADE, PRIMARY KEY(employee,address_id));
ALTER TABLE welmity_admin.mail_address ENABLE ROW LEVEL SECURITY;
ALTER TABLE welmity_admin.mail_person ENABLE ROW LEVEL SECURITY;
ALTER TABLE welmity_admin.mail_pair ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON welmity_admin.mail_address,welmity_admin.mail_person,welmity_admin.mail_pair FROM PUBLIC,anon,authenticated,welmity_admin_runtime;
ALTER TABLE welmity_admin.email_preparations ADD COLUMN delegated_address uuid;
GRANT SELECT(delegated_address),UPDATE(delegated_address) ON welmity_admin.email_preparations TO welmity_admin_runtime;

CREATE FUNCTION welmity_admin.refresh_addresses() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE main text; names text[]; kind text:=NEW.probe->>'identity';
BEGIN
 IF kind IS NULL OR kind NOT IN ('primary','alias') THEN RETURN NEW; END IF;
 SELECT address INTO STRICT main FROM welmity_admin.email_mailboxes WHERE id=NEW.mailbox;
 names:=ARRAY[main];
 IF kind='primary' THEN names:=names||ARRAY(SELECT DISTINCT value FROM jsonb_array_elements_text(NEW.probe->'aliases') WHERE value<>main AND length(value)<=254); END IF;
 DELETE FROM welmity_admin.mail_address WHERE mailbox=NEW.mailbox AND (NOT address=ANY(names) OR alias IS DISTINCT FROM (address<>main OR kind='alias'));
 INSERT INTO welmity_admin.mail_address(mailbox,address,alias) SELECT NEW.mailbox,n,n<>main OR kind='alias' FROM unnest(names) n ON CONFLICT DO NOTHING;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION welmity_admin.refresh_addresses() FROM PUBLIC,anon,authenticated,welmity_admin_runtime;
CREATE TRIGGER mail_addresses AFTER INSERT OR UPDATE OF probe ON welmity_admin.mail_link_v1 FOR EACH ROW EXECUTE FUNCTION welmity_admin.refresh_addresses();
UPDATE welmity_admin.mail_link_v1 SET probe=probe WHERE probe->>'identity' IN ('primary','alias');

CREATE FUNCTION welmity_admin.mail_delegate(b jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE who uuid; root boolean; fresh boolean; op text:=b->>'op'; emp uuid:=(b->>'employee')::uuid; mid uuid:=(b->>'id')::uuid;
 options jsonb; w welmity_admin.mail_person; ids uuid[]; pool uuid[]; valid uuid[]; picked jsonb;
BEGIN
 PERFORM pg_advisory_xact_lock(784392635);
 SELECT u.id,r.is_owner,s.created_at>clock_timestamp()-interval '10 minutes' INTO STRICT who,root,fresh
 FROM welmity_admin.sessions s JOIN welmity_admin.users u ON u.id=s.user_id JOIN welmity_admin.roles r ON r.id=u.role_id
 WHERE s.token_hash=current_setting('welmity.register_session',true) AND s.expires_at>clock_timestamp() AND u.active AND NOT u.qa_account AND NOT u.must_change_password FOR SHARE OF u,r,s;
 IF root THEN
  IF op NOT IN ('inspect','save') OR welmity_admin.employee_target_v1(emp) IS NOT TRUE OR emp=who OR NOT EXISTS(SELECT FROM welmity_admin.users u JOIN welmity_admin.roles r ON r.id=u.role_id WHERE u.id=emp AND u.active AND NOT u.qa_account AND NOT r.is_owner) THEN RAISE insufficient_privilege; END IF;
 ELSE
  IF op NOT IN ('choices','choose','resolve') THEN RAISE insufficient_privilege; END IF;
  emp:=who;
 END IF;
 SELECT * INTO w FROM welmity_admin.mail_person WHERE employee=emp FOR UPDATE;
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',d.id,'name',d.address,'alias',d.alias,'business',d.business,'assigned',p.employee IS NOT NULL,'revision',m.revision,'verified',l.checked) ORDER BY d.address,d.id),'[]'),coalesce(array_agg(d.id),'{}') INTO options,valid
 FROM welmity_admin.mail_address d JOIN welmity_admin.email_mailboxes m ON m.id=d.mailbox JOIN welmity_admin.mail_link_v1 l ON l.mailbox=m.id
 LEFT JOIN welmity_admin.mail_pair p ON p.employee=emp AND p.address_id=d.id
 WHERE m.active AND l.probe->>'identity' IN ('primary','alias') AND (root OR CASE WHEN w.wide THEN d.business ELSE p.employee IS NOT NULL END);
 IF op IN ('inspect','choices') THEN
  RETURN jsonb_build_object('items',options,'wide',coalesce(w.wide,false),'version',w.version,'selected',coalesce((SELECT w.selected WHERE w.selected=ANY(valid)),(options->0->>'id')::uuid));
 ELSIF op='save' AND root AND fresh AND b->>'wide' IN ('true','false') THEN
  ids:=ARRAY(SELECT value::uuid FROM jsonb_array_elements_text(b->'ids'));
  pool:=ARRAY(SELECT value::uuid FROM jsonb_array_elements_text(b->'pool'));
  IF NOT (ids<@valid AND pool<@valid) OR (b->>'version')::uuid IS DISTINCT FROM w.version THEN RAISE serialization_failure; END IF;
  UPDATE welmity_admin.mail_address SET business=id=ANY(pool) WHERE id=ANY(valid) AND business IS DISTINCT FROM (id=ANY(pool));
  INSERT INTO welmity_admin.mail_person(employee,wide) VALUES(emp,(b->>'wide')::boolean) ON CONFLICT(employee) DO UPDATE SET wide=excluded.wide,version=gen_random_uuid(),selected=NULL;
  DELETE FROM welmity_admin.mail_pair WHERE employee=emp;
  IF NOT (b->>'wide')::boolean THEN INSERT INTO welmity_admin.mail_pair SELECT emp,x FROM unnest(ids) x; END IF;
 ELSIF op='choose' AND NOT root AND mid=ANY(valid) AND (b->>'version')::uuid=w.version THEN
  UPDATE welmity_admin.mail_person SET selected=mid,version=gen_random_uuid() WHERE employee=who;
 ELSIF op='resolve' AND NOT root THEN
  mid:=coalesce(mid,(SELECT w.selected WHERE w.selected=ANY(valid)),(options->0->>'id')::uuid);
  IF mid IS NULL OR NOT mid=ANY(valid) THEN RETURN NULL; END IF;
  SELECT jsonb_build_object('id',d.id,'address',d.address,'alias',d.alias,'parent',m.address,'mailbox',m.id,'label',CASE WHEN d.alias THEN d.address ELSE m.label END,'revision',w.version,'sealed',l.sealed,'binding',l.binding) INTO STRICT picked
  FROM welmity_admin.mail_address d JOIN welmity_admin.email_mailboxes m ON m.id=d.mailbox JOIN welmity_admin.mail_link_v1 l ON l.mailbox=m.id WHERE d.id=mid;
  RETURN picked;
 ELSE RAISE insufficient_privilege; END IF;
 INSERT INTO welmity_admin.audit(actor_id,module,action,target) VALUES(who,'email','delegation_'||op,emp::text);
 RETURN '{"ok":true}';
END $$;
REVOKE ALL ON FUNCTION welmity_admin.mail_delegate(jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION welmity_admin.mail_delegate(jsonb) TO welmity_admin_runtime;
COMMIT;