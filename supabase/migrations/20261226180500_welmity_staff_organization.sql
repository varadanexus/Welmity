-- Proposal only. Requires L13D-2C-business-roles and the baseline organization writer.
SET LOCAL search_path=pg_catalog,welmity_admin,pg_temp;
DO $$ BEGIN
 IF current_user<>'postgres' OR current_database()<>'postgres' OR pg_is_in_recovery()
 OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7709920285411005668'
 OR NOT EXISTS(SELECT FROM supabase_migrations.schema_migrations WHERE version='20261224130000')
 OR to_regclass('welmity_admin.business_role_scope') IS NULL OR to_regclass('welmity_admin.staff_permission_terms') IS NULL
 OR to_regprocedure('welmity_admin.business_role_change(uuid,uuid,text)') IS NULL
 OR to_regprocedure('welmity_admin.org_validate(uuid,date,boolean)') IS NULL
 OR to_regprocedure('welmity_admin.org_apply(uuid,jsonb,text,uuid)') IS NULL THEN RAISE EXCEPTION 'Missing business roles or organization prerequisites'; END IF;
END $$;
CREATE TABLE welmity_admin.staff_invitations(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid NOT NULL REFERENCES users,
 token_hash text NOT NULL UNIQUE CHECK(token_hash ~ '^[a-f0-9]{64}$'),
 issued_by uuid NOT NULL REFERENCES users,issued_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 expires_at timestamptz NOT NULL,consumed_at timestamptz,cancelled_at timestamptz,
 delivery text NOT NULL DEFAULT 'pending' CHECK(delivery IN ('pending','accepted','failed')),
 account_revision text NOT NULL,approval uuid NOT NULL,
 CHECK(expires_at>issued_at),CHECK(consumed_at IS NULL OR (cancelled_at IS NULL AND delivery='accepted'))
);
CREATE INDEX staff_invitation_history ON staff_invitations(user_id,issued_at DESC,id DESC);
CREATE UNIQUE INDEX staff_invitation_open ON staff_invitations(user_id) WHERE consumed_at IS NULL AND cancelled_at IS NULL;
ALTER TABLE staff_invitations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON staff_invitations FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;

CREATE FUNCTION welmity_admin.staff_invitation_manage(op text,emp uuid,prior uuid,digest text,expiry timestamptz)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,welmity_admin,pg_temp AS $$
DECLARE who uuid;root boolean;rights text[];own_role uuid;t record;i staff_invitations%rowtype;
BEGIN
 IF op IS NULL OR op NOT IN ('status','issue','reissue','cancel') THEN RAISE insufficient_privilege;END IF;
 PERFORM pg_advisory_xact_lock(784392613);
 SELECT u.id,r.is_owner,r.permissions,r.id INTO STRICT who,root,rights,own_role FROM sessions s JOIN users u ON u.id=s.user_id JOIN roles r ON r.id=u.role_id
 WHERE s.token_hash=current_setting('welmity.register_session',true) AND s.expires_at>clock_timestamp() AND u.active AND NOT u.qa_account AND NOT u.must_change_password
 AND (op='status' OR s.created_at>=clock_timestamp()-interval '10 minutes')
 AND (r.is_owner OR (r.permissions @> ARRAY['users.read','users.invite'] AND (NOT 'pages.explicit'=ANY(r.permissions) OR 'page:administration/users.open'=ANY(r.permissions)) AND NOT EXISTS(SELECT FROM staff_permission_terms WHERE user_id=u.id))) FOR SHARE OF s,u,r;
 SELECT u.email,u.active,u.inactive_reason,u.xmin::text rev,b.version INTO t FROM users u JOIN roles r ON r.id=u.role_id JOIN business_role_scope b ON b.role_id=r.id
 WHERE u.id=emp AND emp<>who AND NOT u.qa_account AND NOT r.is_owner AND r.id<>own_role AND b.approved AND NOT b.archived
 AND NOT EXISTS(SELECT FROM users q WHERE q.role_id=r.id AND q.qa_account) AND NOT EXISTS(SELECT FROM staff_permission_terms WHERE user_id=emp)
 AND (root OR (r.permissions<@rights AND NOT EXISTS(SELECT FROM unnest(r.permissions) k WHERE k ~ '^(users|roles|staff_|org_|page:|account[.]|portal-accounts)')))
 FOR SHARE OF u,r,b;
 IF NOT FOUND THEN RETURN NULL;END IF;
 SELECT * INTO i FROM staff_invitations WHERE user_id=emp ORDER BY issued_at DESC,id DESC LIMIT 1 FOR UPDATE;
 IF op='status' THEN
  IF i.id IS NULL THEN RETURN NULL;END IF;
  IF i.delivery='accepted' AND i.consumed_at IS NULL AND i.cancelled_at IS NULL AND i.expires_at>clock_timestamp()
   AND NOT staff_invitation_valid(t.email,i.token_hash) THEN i.delivery:='invalidated'; END IF;
  RETURN jsonb_build_object('id',i.id,'user_id',emp,'expires_at',i.expires_at,'status',CASE WHEN i.consumed_at IS NOT NULL THEN 'completed' WHEN i.cancelled_at IS NOT NULL THEN 'cancelled' WHEN i.expires_at<=clock_timestamp() THEN 'expired' WHEN t.rev<>i.account_revision OR t.version<>i.approval THEN 'invalidated' ELSE i.delivery END);
 END IF;
 IF t.active OR t.inactive_reason IS DISTINCT FROM 'invited' OR prior IS DISTINCT FROM i.id OR (op='issue')<>(prior IS NULL) OR i.consumed_at IS NOT NULL THEN RETURN NULL;END IF;
 UPDATE staff_invitations SET cancelled_at=clock_timestamp() WHERE id=i.id AND cancelled_at IS NULL AND consumed_at IS NULL;
 IF op='cancel' THEN
  IF NOT FOUND THEN RETURN NULL;END IF;
  INSERT INTO audit(actor_id,module,action,target) VALUES(who,'users','staff_invitation_cancelled',emp::text);
  RETURN '{"ok":true}';
 END IF;
 IF expiry IS NULL OR expiry<=clock_timestamp() OR expiry>clock_timestamp()+interval '72 hours' THEN RAISE invalid_parameter_value;END IF;
 INSERT INTO staff_invitations(user_id,token_hash,issued_by,expires_at,account_revision,approval) VALUES(emp,digest,who,expiry,t.rev,t.version);
 INSERT INTO audit(actor_id,module,action,target) VALUES(who,'users','staff_invitation_'||op||'d',emp::text);
 RETURN jsonb_build_object('email',t.email);
END $$;

CREATE FUNCTION welmity_admin.staff_invitation_delivery(emp uuid,digest text,accepted boolean) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,welmity_admin,pg_temp AS $$
DECLARE who uuid; outcome text:=CASE WHEN accepted THEN 'accepted' ELSE 'failed' END;
BEGIN
 UPDATE staff_invitations SET delivery=outcome WHERE user_id=emp AND token_hash=digest AND delivery='pending' AND cancelled_at IS NULL AND consumed_at IS NULL AND expires_at>clock_timestamp() RETURNING issued_by INTO who;
 IF NOT FOUND THEN RETURN false;END IF;
 INSERT INTO audit(actor_id,module,action,target) VALUES(who,'users','staff_invitation_delivery_'||outcome,emp::text);
 RETURN true;
END $$;

CREATE FUNCTION welmity_admin.staff_invitation_valid(addr text,digest text) RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,welmity_admin,pg_temp AS $$
 SELECT EXISTS(SELECT FROM staff_invitations i JOIN users u ON u.id=i.user_id JOIN roles r ON r.id=u.role_id JOIN business_role_scope b ON b.role_id=r.id
 WHERE lower(u.email)=lower(addr) AND i.token_hash=digest AND i.delivery='accepted' AND i.consumed_at IS NULL AND i.cancelled_at IS NULL AND i.expires_at>clock_timestamp()
 AND u.xmin::text=i.account_revision AND b.version=i.approval AND b.approved AND NOT b.archived AND NOT u.qa_account AND NOT r.is_owner AND NOT u.active AND u.inactive_reason='invited'
 AND EXISTS(SELECT FROM users issuer JOIN roles authority ON authority.id=issuer.role_id
  WHERE issuer.id=i.issued_by AND issuer.id<>u.id AND issuer.active AND NOT issuer.qa_account AND NOT issuer.must_change_password
  AND authority.id<>r.id AND (authority.is_owner OR (
   authority.permissions @> ARRAY['users.read','users.invite'] AND r.permissions<@authority.permissions
   AND (NOT 'pages.explicit'=ANY(authority.permissions) OR 'page:administration/users.open'=ANY(authority.permissions))
   AND NOT EXISTS(SELECT FROM staff_permission_terms WHERE user_id=issuer.id)
   AND NOT EXISTS(SELECT FROM unnest(r.permissions) k WHERE k ~ '^(users|roles|staff_|org_|page:|account[.]|portal-accounts)')))
  )
 AND NOT EXISTS(SELECT FROM staff_permission_terms WHERE user_id=u.id) AND NOT EXISTS(SELECT FROM users q WHERE q.role_id=r.id AND q.qa_account))
$$;
CREATE FUNCTION welmity_admin.staff_invitation_complete(addr text,digest text,ph text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,welmity_admin,pg_temp AS $$
DECLARE emp uuid;
BEGIN
 PERFORM pg_advisory_xact_lock(784392613);
 SELECT u.id INTO emp FROM users u JOIN roles r ON r.id=u.role_id JOIN business_role_scope b ON b.role_id=r.id JOIN staff_invitations i ON i.user_id=u.id WHERE i.token_hash=digest FOR UPDATE OF u,i FOR SHARE OF r,b;
 -- Lock only after the lifecycle advisory lock, not during the preliminary token check.
 PERFORM 1 FROM staff_invitations i JOIN users issuer ON issuer.id=i.issued_by JOIN roles authority ON authority.id=issuer.role_id
 WHERE i.token_hash=digest AND i.user_id=emp FOR SHARE OF issuer,authority;
 IF NOT FOUND THEN RETURN NULL; END IF;
 IF emp IS NULL OR ph IS NULL OR ph !~ '^scrypt-v1\$[a-f0-9]{32}\$[a-f0-9]{128}$' OR NOT staff_invitation_valid(addr,digest) THEN RETURN NULL;END IF;
 UPDATE staff_invitations SET consumed_at=clock_timestamp() WHERE token_hash=digest AND consumed_at IS NULL AND cancelled_at IS NULL AND expires_at>clock_timestamp();
 IF NOT FOUND THEN RETURN NULL;END IF;
 UPDATE users SET password_hash=ph,active=true,must_change_password=false,inactive_reason=NULL,email_verified_at=clock_timestamp() WHERE id=emp AND NOT active AND NOT qa_account AND inactive_reason='invited';
 IF NOT FOUND THEN RAISE serialization_failure;END IF;
 DELETE FROM sessions WHERE user_id=emp;
 INSERT INTO audit(actor_id,module,action,target) VALUES(emp,'users','staff_invitation_completed',emp::text);
 RETURN emp;
END $$;
REVOKE ALL ON FUNCTION staff_invitation_manage(text,uuid,uuid,text,timestamptz),staff_invitation_delivery(uuid,text,boolean),staff_invitation_valid(text,text),staff_invitation_complete(text,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION staff_invitation_manage(text,uuid,uuid,text,timestamptz),staff_invitation_delivery(uuid,text,boolean),staff_invitation_valid(text,text),staff_invitation_complete(text,text,text) TO welmity_admin_runtime;

-- Even legacy lifecycle writes cannot turn an outstanding invitation into a login.
CREATE FUNCTION welmity_admin.staff_invitation_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,welmity_admin,pg_temp AS $$
BEGIN
 IF OLD.inactive_reason='invited' AND (NEW.active OR NEW.inactive_reason IS DISTINCT FROM 'invited') AND NOT EXISTS(
  SELECT FROM staff_invitations i JOIN users u ON u.id=i.user_id WHERE i.user_id=OLD.id AND i.consumed_at IS NOT NULL AND i.account_revision=u.xmin::text AND i.delivery='accepted' AND i.consumed_at>=transaction_timestamp()
 ) THEN RAISE insufficient_privilege;END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION staff_invitation_guard() FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;
CREATE TRIGGER staff_invitation_boundary BEFORE UPDATE OF active,inactive_reason ON users FOR EACH ROW EXECUTE FUNCTION staff_invitation_guard();

-- Both org_apply and ops_apply retain their own scope, revision, period and
-- permission checks. Validate persisted references, not client-supplied deltas.
-- Require the baseline's serialized whole-batch effective graph validator.
CREATE FUNCTION welmity_admin.org_assignment_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,welmity_admin,pg_temp AS $$
DECLARE who uuid;root boolean;rights text[];own_role uuid;emp uuid;targets uuid[];refs uuid[];span daterange:=NEW.period;verb text;
BEGIN
 PERFORM pg_advisory_xact_lock(131303,1);
 verb:=CASE WHEN TG_OP='INSERT' THEN 'create' ELSE 'close' END;
 SELECT u.id,r.is_owner,r.permissions,r.id INTO STRICT who,root,rights,own_role FROM sessions s JOIN users u ON u.id=s.user_id JOIN roles r ON r.id=u.role_id
 WHERE s.token_hash=current_setting('welmity.org_session',true) AND s.expires_at>clock_timestamp() AND u.active AND NOT u.qa_account AND NOT u.must_change_password
 AND (r.is_owner OR (r.permissions @> ARRAY[TG_TABLE_NAME||'.read',TG_TABLE_NAME||'.'||verb] AND NOT EXISTS(SELECT FROM staff_permission_terms WHERE user_id=u.id))) FOR SHARE OF s,u,r;
 IF TG_OP='UPDATE' THEN
  IF (to_jsonb(OLD)-'period'-'revision') IS DISTINCT FROM (to_jsonb(NEW)-'period'-'revision') OR NEW.revision<>OLD.revision+1 OR NOT OLD.period @> NEW.period OR lower(NEW.period)<>lower(OLD.period) THEN RAISE insufficient_privilege;END IF;
  span:=OLD.period;
 END IF;
 IF TG_TABLE_NAME='org_memberships' THEN
  targets:=ARRAY[NEW.user_id];
 ELSIF TG_TABLE_NAME='org_reporting_edges' THEN
  IF NEW.position_id=NEW.manager_id THEN RAISE check_violation;END IF;
  refs:=ARRAY[NEW.position_id,NEW.manager_id];
  IF (SELECT count(*) FROM org_positions WHERE org_id=NEW.org_id AND id=ANY(refs))<>2 THEN RAISE insufficient_privilege;END IF;
  targets:=ARRAY(SELECT DISTINCT user_id FROM org_memberships WHERE org_id=NEW.org_id AND position_id=ANY(refs) AND period && span);
 ELSIF TG_TABLE_NAME='org_positions' THEN
  targets:=ARRAY(SELECT DISTINCT user_id FROM org_memberships WHERE org_id=NEW.org_id AND position_id=NEW.id AND period && span);
 ELSE
  refs:=ARRAY[NEW.membership_id];
  IF TG_TABLE_NAME='org_manager_terms' THEN refs:=array_append(refs,NEW.manager_id);END IF;
  targets:=ARRAY(SELECT DISTINCT user_id FROM org_memberships WHERE org_id=NEW.org_id AND id=ANY(refs));
  IF cardinality(targets)<>cardinality(refs) THEN RAISE check_violation;END IF;
 END IF;
 FOREACH emp IN ARRAY targets LOOP
  PERFORM 1 FROM users u JOIN roles r ON r.id=u.role_id LEFT JOIN business_role_scope b ON b.role_id=r.id
   WHERE u.id=emp AND emp<>who AND NOT u.qa_account AND NOT r.is_owner AND NOT EXISTS(SELECT FROM users q WHERE q.role_id=r.id AND q.qa_account)
   AND (root AND TG_OP='UPDATE' OR (u.active AND NOT u.must_change_password AND b.approved AND NOT b.archived))
   AND (root OR (r.id<>own_role AND r.permissions<@rights AND NOT rights<@r.permissions AND NOT EXISTS(SELECT FROM staff_permission_terms WHERE user_id=emp)))
   FOR SHARE OF u,r;
  IF NOT FOUND THEN RAISE insufficient_privilege;END IF;
 END LOOP;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION org_assignment_guard() FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;
DO $$ DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['org_positions','org_memberships','org_leadership_terms','org_manager_terms','org_reporting_edges'] LOOP
  EXECUTE format('CREATE TRIGGER staff_org_assignment AFTER INSERT OR UPDATE ON welmity_admin.%I FOR EACH ROW EXECUTE FUNCTION welmity_admin.org_assignment_guard()',t);
 END LOOP;
END $$;
CREATE FUNCTION welmity_admin.org_assignment_ready() RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,welmity_admin,pg_temp AS $$
 SELECT to_regprocedure('welmity_admin.org_validate(uuid,date,boolean)') IS NOT NULL AND
  to_regprocedure('welmity_admin.org_apply(uuid,jsonb,text,uuid)') IS NOT NULL AND
  NOT row_security_active('welmity_admin.org_memberships'::regclass) AND NOT row_security_active('welmity_admin.org_positions'::regclass) AND
  NOT EXISTS(SELECT FROM unnest(ARRAY['org_positions','org_memberships','org_leadership_terms','org_manager_terms','org_reporting_edges']) t WHERE NOT EXISTS(
   SELECT FROM pg_trigger g WHERE g.tgrelid=to_regclass('welmity_admin.'||t) AND g.tgname='staff_org_assignment' AND g.tgenabled IN ('O','A') AND g.tgfoid='welmity_admin.org_assignment_guard()'::regprocedure AND g.tgtype=21))
$$;
REVOKE ALL ON FUNCTION org_assignment_ready() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION org_assignment_ready() TO welmity_admin_runtime;
DO $$ BEGIN IF org_assignment_ready() IS NOT TRUE THEN RAISE EXCEPTION 'Incomplete organization guards'; END IF; END $$;
