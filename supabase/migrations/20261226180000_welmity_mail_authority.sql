-- Source proposal only, 143-version baseline. No backfill, credentials or default assignments.
DO $$ BEGIN
 IF current_user<>'postgres' OR current_database()<>'postgres' OR pg_is_in_recovery()
 OR (SELECT system_identifier::text FROM pg_catalog.pg_control_system()) IS DISTINCT FROM '7709920285411005668'
 OR (SELECT count(*) FROM supabase_migrations.schema_migrations)<>143
 OR (SELECT max(version) FROM supabase_migrations.schema_migrations) IS DISTINCT FROM '20261224130000'
 OR to_regclass('welmity_admin.staff_permission_terms') IS NULL
 OR NOT EXISTS(SELECT FROM pg_roles WHERE rolname='welmity_admin_runtime' AND NOT rolsuper AND NOT rolbypassrls)
 THEN RAISE EXCEPTION 'Unexpected Advanced Administration baseline'; END IF;
END $$;
ALTER TABLE welmity_admin.email_preparations ADD COLUMN trashed boolean NOT NULL DEFAULT false CHECK(NOT trashed OR (kind='draft' AND state='archived'));
GRANT UPDATE(trashed) ON welmity_admin.email_preparations TO welmity_admin_runtime;
CREATE TABLE welmity_admin.email_employee_access(
 employee uuid PRIMARY KEY REFERENCES welmity_admin.users(id),
 mailbox uuid REFERENCES welmity_admin.email_mailboxes(id),
 can_read boolean NOT NULL,can_send boolean NOT NULL,
 expires_at timestamptz,
 revision integer NOT NULL CHECK(revision>0),
 changed_by uuid NOT NULL REFERENCES welmity_admin.users(id), changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK((mailbox IS NOT NULL)=(can_read OR can_send))
);
ALTER TABLE welmity_admin.email_employee_access ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON welmity_admin.email_employee_access FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;
-- Explicitly approved shared corporate accounts only. No runtime writes or implicit pairs.
CREATE TABLE welmity_admin.email_shared_scope(
 employee uuid REFERENCES welmity_admin.users, mailbox uuid REFERENCES welmity_admin.email_mailboxes,
 can_read boolean NOT NULL, can_send boolean NOT NULL, expires_at timestamptz, PRIMARY KEY(employee,mailbox), CHECK(can_read OR can_send)
);
ALTER TABLE welmity_admin.email_shared_scope ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON welmity_admin.email_shared_scope FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;
-- No DELETE: a revocation must never resurrect an older environment assignment.
CREATE FUNCTION welmity_admin.email_assignment(p_employee uuid,p_revision integer DEFAULT NULL,p_mailbox uuid DEFAULT NULL,p_read boolean DEFAULT false,p_send boolean DEFAULT false,p_expires_at timestamptz DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE who uuid; owner_access boolean; fresh boolean; saved welmity_admin.email_employee_access%rowtype;
 rights text[]; addr text; choices jsonb:='[]'; shared boolean; scope welmity_admin.email_shared_scope%rowtype;
BEGIN
 IF p_revision IS NOT NULL THEN
  PERFORM pg_advisory_xact_lock(784392635);
  IF p_expires_at IS NOT NULL AND (NOT isfinite(p_expires_at) OR p_expires_at<=clock_timestamp()) THEN RAISE invalid_parameter_value; END IF;
 END IF;
 SELECT u.id,r.is_owner,s.created_at>=clock_timestamp()-interval '10 minutes' INTO STRICT who,owner_access,fresh
 FROM welmity_admin.sessions s JOIN welmity_admin.users u ON u.id=s.user_id JOIN welmity_admin.roles r ON r.id=u.role_id
 WHERE s.token_hash=current_setting('welmity.register_session',true) AND s.expires_at>clock_timestamp()
 AND u.active AND NOT u.qa_account AND NOT u.must_change_password FOR SHARE OF u,r,s;
 IF p_employee IS NULL OR (p_revision IS NOT NULL AND (who=p_employee OR fresh IS NOT TRUE OR current_setting('transaction_isolation')<>'read committed')) THEN RAISE insufficient_privilege; END IF;
 SELECT * INTO saved FROM welmity_admin.email_employee_access WHERE employee=p_employee FOR SHARE;
 IF who<>p_employee THEN
  SELECT u.email INTO STRICT addr FROM welmity_admin.users u JOIN welmity_admin.roles r ON r.id=u.role_id
   WHERE u.id=p_employee AND NOT u.qa_account AND NOT r.is_owner AND (owner_access OR NOT (r.permissions && ARRAY['email-accounts.assign','email-accounts.assign_shared','users.write','roles.write']) AND NOT EXISTS(SELECT FROM welmity_admin.staff_permission_terms t WHERE t.user_id=u.id AND t.effect='grant' AND t.permission IN ('email-accounts.assign','email-accounts.assign_shared','users.write','roles.write') AND t.ends_at>statement_timestamp())) FOR SHARE OF u,r;
  SELECT ARRAY(SELECT g FROM (SELECT unnest(r.permissions) g UNION SELECT permission FROM welmity_admin.staff_permission_terms WHERE user_id=who AND effect='grant' AND starts_at<=statement_timestamp() AND ends_at>statement_timestamp()) x WHERE NOT EXISTS(SELECT FROM welmity_admin.staff_permission_terms WHERE user_id=who AND permission=g AND effect='deny' AND starts_at<=statement_timestamp() AND ends_at>statement_timestamp())) INTO STRICT rights FROM welmity_admin.users u JOIN welmity_admin.roles r ON r.id=u.role_id WHERE u.id=who;
  IF NOT owner_access AND ('email-accounts.assignments'=ANY(rights) AND (NOT 'pages.explicit'=ANY(rights) OR 'page:email/email-accounts.open'=ANY(rights)) AND (p_revision IS NULL OR 'email-accounts.assign'=ANY(rights))) IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
  shared:=owner_access OR 'email-accounts.assign_shared'=ANY(rights);
  IF shared THEN
   SELECT coalesce(jsonb_agg(jsonb_build_object('id',m.id,'address',m.address,'read',x.can_read,'send',x.can_send)),'[]') INTO choices FROM welmity_admin.email_shared_scope x JOIN welmity_admin.email_mailboxes m ON m.id=x.mailbox WHERE x.employee=p_employee AND m.active AND (x.expires_at IS NULL OR x.expires_at>clock_timestamp()) AND NOT EXISTS(SELECT FROM welmity_admin.users WHERE lower(email)=lower(m.address));
  ELSIF saved.mailbox IS NOT NULL AND NOT EXISTS(SELECT FROM welmity_admin.email_mailboxes WHERE id=saved.mailbox AND address=addr) THEN
   IF p_revision IS NOT NULL THEN RAISE insufficient_privilege; END IF;
   RETURN '{"restricted":true}'::jsonb;
  END IF;
 END IF;
 IF p_revision IS NOT NULL THEN
   SELECT * INTO scope FROM welmity_admin.email_shared_scope WHERE employee=p_employee AND mailbox=p_mailbox AND (expires_at IS NULL OR expires_at>clock_timestamp()) FOR SHARE;
  PERFORM 1 FROM welmity_admin.users u JOIN welmity_admin.roles r ON r.id=u.role_id
   WHERE u.id=p_employee AND NOT u.qa_account AND NOT r.is_owner AND (p_mailbox IS NULL OR
    (u.active AND NOT u.must_change_password AND EXISTS(SELECT FROM welmity_admin.email_mailboxes m WHERE m.id=p_mailbox AND m.active AND (m.address=u.email OR shared AND scope.employee IS NOT NULL AND (NOT p_read OR scope.can_read) AND (NOT p_send OR scope.can_send) AND NOT EXISTS(SELECT FROM welmity_admin.users WHERE email=m.address)) FOR SHARE))) FOR SHARE OF u,r;
  IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
  IF p_revision<>coalesce((SELECT revision FROM welmity_admin.email_employee_access WHERE employee=p_employee),0) THEN RAISE serialization_failure; END IF;
  INSERT INTO welmity_admin.email_employee_access(employee,mailbox,can_read,can_send,expires_at,revision,changed_by)
   VALUES(p_employee,p_mailbox,p_read,p_send,CASE WHEN p_mailbox IS NULL THEN NULL ELSE p_expires_at END,p_revision+1,who)
   ON CONFLICT(employee) DO UPDATE SET mailbox=p_mailbox,can_read=p_read,can_send=p_send,expires_at=CASE WHEN p_mailbox IS NULL THEN NULL ELSE p_expires_at END,revision=p_revision+1,changed_by=who,changed_at=clock_timestamp();
  INSERT INTO welmity_admin.audit(actor_id,module,action,target) VALUES(who,'email','email_assignment_changed',jsonb_build_array(p_employee,p_mailbox,p_read,p_send,p_revision+1)::text);
 END IF;
 SELECT * INTO saved FROM welmity_admin.email_employee_access WHERE employee=p_employee FOR SHARE;
 IF saved.expires_at<=clock_timestamp() THEN
  RETURN jsonb_build_object('choices',choices,'revision',saved.revision,'mailbox',saved.mailbox,'read',false,'send',false,'expires_at',saved.expires_at);
 END IF;
 IF who=p_employee THEN
  IF NOT FOUND THEN RETURN NULL; END IF;
   SELECT x.* INTO scope FROM welmity_admin.email_shared_scope x JOIN welmity_admin.email_mailboxes m ON m.id=x.mailbox WHERE x.employee=who AND x.mailbox=saved.mailbox AND (x.expires_at IS NULL OR x.expires_at>clock_timestamp()) AND m.active AND NOT EXISTS(SELECT FROM welmity_admin.users WHERE email=m.address) FOR SHARE OF x,m;
   IF FOUND THEN RETURN jsonb_build_object('shared',true,'mailbox',saved.mailbox,'read',saved.can_read AND scope.can_read,'send',saved.can_send AND scope.can_send,'expires_at',least(saved.expires_at,scope.expires_at),'revision',saved.revision); END IF;
   IF saved.mailbox IS NOT NULL AND NOT EXISTS(SELECT FROM welmity_admin.email_mailboxes m JOIN welmity_admin.users u ON u.email=m.address WHERE m.active AND m.id=saved.mailbox AND u.id=who) THEN RETURN jsonb_build_object('revision',saved.revision,'read',false,'send',false,'expires_at',saved.expires_at); END IF;
 END IF;
  RETURN jsonb_build_object('choices',choices,'mailbox',saved.mailbox,'read',saved.can_read,'send',saved.can_send,'expires_at',saved.expires_at,'revision',saved.revision);
END $$;
REVOKE ALL ON FUNCTION welmity_admin.email_assignment(uuid,integer,uuid,boolean,boolean,timestamptz) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION welmity_admin.email_assignment(uuid,integer,uuid,boolean,boolean,timestamptz) TO welmity_admin_runtime;
-- Only explicitly designated corporate accounts can participate in workspace scope.
CREATE TABLE welmity_admin.email_business(mailbox uuid PRIMARY KEY REFERENCES welmity_admin.email_mailboxes,approved boolean NOT NULL,version uuid NOT NULL DEFAULT gen_random_uuid());
CREATE TABLE welmity_admin.email_workspace(employee uuid PRIMARY KEY REFERENCES welmity_admin.users,can_read boolean NOT NULL,can_send boolean NOT NULL,expires_at timestamptz,version uuid NOT NULL DEFAULT gen_random_uuid());
ALTER TABLE welmity_admin.email_workspace ADD COLUMN selected uuid REFERENCES welmity_admin.email_mailboxes;
ALTER TABLE welmity_admin.email_shared_scope ADD COLUMN version uuid NOT NULL DEFAULT gen_random_uuid();
ALTER TABLE welmity_admin.email_business ENABLE ROW LEVEL SECURITY;
ALTER TABLE welmity_admin.email_workspace ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON welmity_admin.email_business,welmity_admin.email_workspace FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;
CREATE FUNCTION welmity_admin.email_scope(b jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE who uuid; root boolean; fresh boolean; op text:=b->>'op'; emp uuid:=(b->>'employee')::uuid; mid uuid:=(b->>'mailbox')::uuid; rd boolean:=(b->>'read')::boolean; snd boolean:=(b->>'send')::boolean; ver uuid:=(b->>'version')::uuid; options jsonb;
BEGIN
 PERFORM pg_advisory_xact_lock(784392635);
 SELECT u.id,r.is_owner,s.created_at>clock_timestamp()-interval '10 minutes' INTO STRICT who,root,fresh FROM welmity_admin.sessions s JOIN welmity_admin.users u ON u.id=s.user_id JOIN welmity_admin.roles r ON r.id=u.role_id WHERE s.token_hash=current_setting('welmity.register_session',true) AND s.expires_at>clock_timestamp() AND u.active AND NOT u.qa_account AND NOT u.must_change_password FOR SHARE OF u,r,s;
 IF NOT root THEN
  emp:=who;
  IF op NOT IN ('choices','choose') OR op IS NULL THEN RAISE insufficient_privilege; END IF;
 ELSE
  IF NOT EXISTS(SELECT FROM welmity_admin.users u JOIN welmity_admin.roles r ON r.id=u.role_id WHERE u.id=emp AND NOT r.is_owner AND NOT u.qa_account FOR SHARE OF u,r) THEN RAISE insufficient_privilege; END IF;
 END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',m.id,'name',m.address,'approved',t.approved,'version',t.version,'pair',x.version,'read',x.can_read,'send',x.can_send) ORDER BY m.address),'[]') INTO options
  FROM welmity_admin.email_mailboxes m LEFT JOIN welmity_admin.email_business t ON t.mailbox=m.id LEFT JOIN welmity_admin.email_shared_scope x ON x.mailbox=m.id AND x.employee=emp AND (root OR x.expires_at IS NULL OR x.expires_at>clock_timestamp())
  WHERE m.active AND NOT EXISTS(SELECT FROM welmity_admin.users u WHERE lower(u.email)=lower(m.address)) AND (root OR t.approved AND EXISTS(SELECT FROM welmity_admin.email_workspace w WHERE w.employee=emp AND (w.expires_at IS NULL OR w.expires_at>clock_timestamp()) AND (w.can_read OR w.can_send)));
 IF op='choices' THEN RETURN jsonb_build_object('items',options,'workspace',(SELECT to_jsonb(w)-'employee' FROM welmity_admin.email_workspace w WHERE employee=emp)); END IF;
 IF NOT fresh OR b->'confirm' IS DISTINCT FROM 'true'::jsonb OR rd IS NULL OR snd IS NULL THEN RAISE insufficient_privilege; END IF;
  IF op='workspace' AND root THEN
  IF ver IS DISTINCT FROM (SELECT version FROM welmity_admin.email_workspace WHERE employee=emp) THEN RAISE serialization_failure; END IF;
   INSERT INTO welmity_admin.email_workspace(employee,can_read,can_send,expires_at) VALUES(emp,rd,snd,(b->>'expiresAt')::timestamptz) ON CONFLICT(employee) DO UPDATE SET can_read=excluded.can_read,can_send=excluded.can_send,expires_at=excluded.expires_at,version=excluded.version,selected=NULL;
 ELSE
  IF NOT EXISTS(SELECT FROM jsonb_array_elements(options) x WHERE x->>'id'=mid::text) THEN RAISE insufficient_privilege; END IF;
  IF op='business' AND root THEN
   IF ver IS DISTINCT FROM (SELECT version FROM welmity_admin.email_business WHERE mailbox=mid) THEN RAISE serialization_failure; END IF;
   INSERT INTO welmity_admin.email_business VALUES(mid,rd,gen_random_uuid()) ON CONFLICT(mailbox) DO UPDATE SET approved=rd,version=excluded.version;
   IF NOT rd THEN DELETE FROM welmity_admin.email_shared_scope WHERE mailbox=mid; UPDATE welmity_admin.email_workspace SET selected=NULL,version=gen_random_uuid() WHERE selected=mid; END IF;
  ELSIF op='pair' AND root AND EXISTS(SELECT FROM welmity_admin.email_business WHERE mailbox=mid AND approved) THEN
    IF ver IS DISTINCT FROM (SELECT version FROM welmity_admin.email_shared_scope WHERE employee=emp AND mailbox=mid) THEN RAISE serialization_failure; END IF;
   DELETE FROM welmity_admin.email_shared_scope WHERE employee=emp AND mailbox=mid;
    IF rd OR snd THEN INSERT INTO welmity_admin.email_shared_scope(employee,mailbox,can_read,can_send,expires_at) VALUES(emp,mid,rd,snd,(b->>'expiresAt')::timestamptz); END IF;
  ELSIF op='choose' AND NOT root THEN
   IF NOT EXISTS(SELECT FROM welmity_admin.email_workspace WHERE employee=who AND version=ver AND (can_read OR can_send)) THEN RAISE serialization_failure; END IF;
   UPDATE welmity_admin.email_workspace SET selected=mid,version=gen_random_uuid() WHERE employee=who;
  ELSE RAISE insufficient_privilege; END IF;
 END IF;
  IF op='pair' OR (op='business' AND NOT rd) THEN
   UPDATE welmity_admin.email_employee_access SET revision=revision+1,mailbox=NULL,can_read=false,can_send=false,expires_at=NULL,changed_by=who,changed_at=clock_timestamp()
   WHERE mailbox=mid AND (op='business' OR employee=emp);
  END IF;
 INSERT INTO welmity_admin.audit(actor_id,module,action,target) VALUES(who,'email','scope_'||op,jsonb_build_array(emp,mid,rd,snd)::text);
 RETURN '{"ok":true}';
END $$;
CREATE FUNCTION welmity_admin.email_selected() RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
  SELECT jsonb_build_object('mailbox',m.id,'read',w.can_read,'send',w.can_send,'revision',w.version,'expires_at',w.expires_at,'shared',true)
 FROM welmity_admin.sessions s JOIN welmity_admin.users u ON u.id=s.user_id JOIN welmity_admin.roles r ON r.id=u.role_id JOIN welmity_admin.email_workspace w ON w.employee=u.id JOIN welmity_admin.email_business t ON t.mailbox=w.selected AND t.approved JOIN welmity_admin.email_mailboxes m ON m.id=t.mailbox AND m.active
  WHERE s.token_hash=current_setting('welmity.register_session',true) AND s.expires_at>clock_timestamp() AND u.active AND NOT u.must_change_password AND NOT r.is_owner AND NOT u.qa_account AND (w.expires_at IS NULL OR w.expires_at>clock_timestamp()) AND NOT EXISTS(SELECT FROM welmity_admin.users p WHERE lower(p.email)=lower(m.address)) FOR SHARE OF w,t,m
$$;
REVOKE ALL ON FUNCTION welmity_admin.email_selected() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION welmity_admin.email_selected() TO welmity_admin_runtime;
REVOKE ALL ON FUNCTION welmity_admin.email_scope(jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION welmity_admin.email_scope(jsonb) TO welmity_admin_runtime;
