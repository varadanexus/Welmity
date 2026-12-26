-- Review only. No role is initially eligible for delegated administration.
DO $$ BEGIN
 IF current_user<>'postgres' OR current_database()<>'postgres' OR pg_is_in_recovery()
 OR (SELECT system_identifier::text FROM pg_catalog.pg_control_system()) IS DISTINCT FROM '7709920285411005668'
 OR NOT EXISTS(SELECT FROM supabase_migrations.schema_migrations WHERE version='20261224130000')
 OR to_regclass('welmity_admin.staff_permission_terms') IS NULL OR to_regclass('welmity_admin.staff_access_layers') IS NOT NULL
 THEN RAISE EXCEPTION 'Unexpected business role baseline'; END IF;
END $$;
CREATE TABLE welmity_admin.business_role_scope(
 role_id uuid PRIMARY KEY REFERENCES welmity_admin.roles, approved boolean NOT NULL DEFAULT false,
 archived boolean NOT NULL DEFAULT false, version uuid NOT NULL DEFAULT gen_random_uuid(),
 CHECK(NOT (approved AND archived))
);
INSERT INTO welmity_admin.business_role_scope(role_id)
 SELECT id FROM welmity_admin.roles WHERE NOT is_owner
 ON CONFLICT(role_id) DO NOTHING;
REVOKE ALL ON welmity_admin.business_role_scope FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;
ALTER TABLE welmity_admin.business_role_scope ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON welmity_admin.business_role_scope TO welmity_admin_runtime;
CREATE POLICY business_read ON welmity_admin.business_role_scope FOR SELECT TO welmity_admin_runtime USING(true);
CREATE FUNCTION welmity_admin.business_role_change(rid uuid,expected uuid,mode text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE who uuid; root boolean; rights text[]; own_role uuid; current_scope welmity_admin.business_role_scope;
BEGIN
 PERFORM pg_advisory_xact_lock(784392613);
 IF current_setting('transaction_isolation')<>'read committed' THEN RAISE insufficient_privilege; END IF;
 SELECT u.id,r.is_owner,r.permissions,r.id INTO STRICT who,root,rights,own_role FROM welmity_admin.sessions s JOIN welmity_admin.users u ON u.id=s.user_id JOIN welmity_admin.roles r ON r.id=u.role_id WHERE s.token_hash=current_setting('welmity.register_session',true) AND s.created_at>=clock_timestamp()-interval '10 minutes' AND s.expires_at>clock_timestamp() AND u.active AND NOT u.qa_account AND NOT u.must_change_password FOR SHARE OF s,u,r;
 PERFORM 1 FROM welmity_admin.roles WHERE id=rid AND NOT is_owner AND id<>own_role AND NOT EXISTS(SELECT FROM welmity_admin.users WHERE role_id=rid AND qa_account) FOR UPDATE;
 IF NOT FOUND OR mode IS NULL OR mode NOT IN ('approve','remove','archive','restore') THEN RAISE insufficient_privilege; END IF;
 IF NOT root AND EXISTS(SELECT FROM welmity_admin.staff_permission_terms WHERE user_id=who) THEN RAISE insufficient_privilege; END IF;
 INSERT INTO welmity_admin.business_role_scope(role_id) VALUES(rid) ON CONFLICT(role_id) DO NOTHING;
 SELECT * INTO current_scope FROM welmity_admin.business_role_scope WHERE role_id=rid FOR UPDATE;
 IF current_scope.version IS DISTINCT FROM expected THEN RAISE serialization_failure; END IF;
 IF NOT root AND (mode<>'archive' OR current_scope.approved IS NOT TRUE OR NOT rights @> ARRAY['roles.read','roles.archive'] OR ('pages.explicit'=ANY(rights) AND NOT 'page:administration/roles.open'=ANY(rights)) OR NOT EXISTS(SELECT FROM welmity_admin.roles WHERE id=rid AND permissions<@rights)) THEN RAISE insufficient_privilege; END IF;
 IF mode='archive' AND EXISTS(SELECT FROM welmity_admin.users WHERE role_id=rid) THEN RAISE insufficient_privilege; END IF;
 IF current_scope.archived AND mode<>'restore' THEN RAISE insufficient_privilege; END IF;
 INSERT INTO welmity_admin.business_role_scope(role_id,approved,archived) VALUES(rid,mode='approve',mode='archive') ON CONFLICT(role_id) DO UPDATE SET approved=excluded.approved,archived=excluded.archived,version=excluded.version;
 INSERT INTO welmity_admin.audit(actor_id,module,action,target) VALUES(who,'roles','business_'||mode,rid::text);
END $$;
REVOKE ALL ON FUNCTION welmity_admin.business_role_change(uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION welmity_admin.business_role_change(uuid,uuid,text) TO welmity_admin_runtime;
CREATE FUNCTION welmity_admin.business_role_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF tg_table_name='users' THEN
  PERFORM 1 FROM welmity_admin.roles WHERE id=new.role_id FOR SHARE;
  IF EXISTS(SELECT FROM welmity_admin.business_role_scope WHERE role_id=new.role_id AND archived) THEN RAISE insufficient_privilege; END IF;
 ELSE
  IF EXISTS(SELECT FROM welmity_admin.business_role_scope WHERE role_id=old.id AND archived) THEN RAISE insufficient_privilege; END IF;
  UPDATE welmity_admin.business_role_scope SET approved=false,version=gen_random_uuid() WHERE role_id=old.id;
 END IF;
 RETURN new;
END $$;
REVOKE ALL ON FUNCTION welmity_admin.business_role_guard() FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;
CREATE TRIGGER business_employee BEFORE INSERT OR UPDATE OF role_id ON welmity_admin.users FOR EACH ROW EXECUTE FUNCTION welmity_admin.business_role_guard();
CREATE TRIGGER business_role BEFORE UPDATE OF permissions,name,is_owner ON welmity_admin.roles FOR EACH ROW EXECUTE FUNCTION welmity_admin.business_role_guard();
CREATE FUNCTION welmity_admin.business_role_scope_init() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 INSERT INTO welmity_admin.business_role_scope(role_id) VALUES(new.id) ON CONFLICT(role_id) DO NOTHING;
 RETURN new;
END $$;
REVOKE ALL ON FUNCTION welmity_admin.business_role_scope_init() FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;
CREATE TRIGGER business_role_scope_init AFTER INSERT ON welmity_admin.roles FOR EACH ROW WHEN (NOT new.is_owner) EXECUTE FUNCTION welmity_admin.business_role_scope_init();
