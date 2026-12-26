-- Review only. Existing Drive plan, G9C.2, staff terms and L13D-2B-1 mail required.
-- No migration of environment assignments. Missing records grant nothing.
SET LOCAL search_path=pg_catalog,welmity_admin,pg_temp;
DO $$ BEGIN
 IF current_database()<>'postgres' OR current_user<>'postgres' OR pg_is_in_recovery()
 OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7709920285411005668'
 OR NOT EXISTS(SELECT FROM supabase_migrations.schema_migrations WHERE version='20261224130000')
 OR to_regprocedure('welmity_admin.drive_subfolder_operation_allowed(text,text,text,text)') IS NULL
 OR to_regclass('welmity_admin.staff_permission_terms') IS NULL OR to_regclass('welmity_admin.email_employee_access') IS NULL
 THEN RAISE EXCEPTION 'Unexpected Documents baseline'; END IF;
END $$;
CREATE TABLE welmity_admin.drive_employee_scope(
 employee uuid PRIMARY KEY REFERENCES users, mode text NOT NULL CHECK(mode IN ('none','assigned','full')),
 operations text[] NOT NULL, ends timestamptz CHECK(isfinite(ends)), generation uuid NOT NULL DEFAULT gen_random_uuid()
);
CREATE TABLE welmity_admin.drive_employee_resource(
 employee uuid REFERENCES drive_employee_scope, kind text NOT NULL CHECK(kind IN ('folder','subfolder','document','incoming','outgoing')),
 resource text NOT NULL, department text, child text, ends timestamptz CHECK(isfinite(ends)),
 PRIMARY KEY(employee,kind,resource), CHECK((kind IN ('incoming','outgoing'))=(department IS NULL))
);
ALTER TABLE drive_employee_scope ENABLE ROW LEVEL SECURITY;
ALTER TABLE drive_employee_resource ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON drive_employee_scope,drive_employee_resource FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;

-- Called under a verified transaction-local custom session. A document grant follows
-- neither a move nor a copy. A child grant never permits root or sibling writes.
CREATE FUNCTION welmity_admin.drive_resource_allowed(dept text,sub text,doc uuid) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,welmity_admin,pg_temp AS $$
 SELECT EXISTS(SELECT FROM drive_employee_scope w JOIN users u ON u.id=w.employee JOIN roles r ON r.id=u.role_id JOIN sessions s ON s.user_id=u.id
 WHERE s.token_hash=current_setting('welmity.register_session',true) AND s.expires_at>clock_timestamp()
 AND u.id::text=current_setting('welmity.drive_policy_reader',true) AND u.active AND NOT u.qa_account AND NOT u.must_change_password AND NOT r.is_owner
 AND (w.ends IS NULL OR w.ends>clock_timestamp()) AND 'list'=ANY(w.operations)
 AND (w.mode='full' OR (w.mode='assigned' AND EXISTS(SELECT FROM drive_employee_resource a WHERE a.employee=w.employee AND a.department=dept
 AND (a.ends IS NULL OR a.ends>clock_timestamp()) AND (a.kind='folder' OR (a.kind='subfolder' AND a.child=sub)
 OR (a.kind='document' AND a.resource=doc::text AND a.child IS NOT DISTINCT FROM sub))))))
$$;
REVOKE ALL ON FUNCTION drive_resource_allowed(text,text,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION drive_resource_allowed(text,text,uuid) TO welmity_admin_runtime;
CREATE POLICY drive_employee_files ON drive_document_registry AS RESTRICTIVE FOR ALL TO welmity_admin_runtime
 USING (coalesce(current_setting('welmity.drive_policy_reader',true),'')='' OR drive_resource_allowed(folder_id,subfolder_id,id))
 WITH CHECK (coalesce(current_setting('welmity.drive_policy_reader',true),'')='' OR drive_resource_allowed(folder_id,subfolder_id,id));
-- The baseline subfolder guard looks up the mapping even for single-document access.
-- Do not hide mappings in that guard; destination listings use drive_resource_allowed explicitly.
CREATE POLICY drive_employee_create ON drive_folder_registry AS RESTRICTIVE FOR INSERT TO welmity_admin_runtime
 WITH CHECK (coalesce(current_setting('welmity.drive_policy_reader',true),'')='' OR drive_resource_allowed(department_id,NULL,NULL));
CREATE POLICY drive_employee_versions ON drive_document_versions AS RESTRICTIVE FOR ALL TO welmity_admin_runtime
 USING (coalesce(current_setting('welmity.drive_policy_reader',true),'')='' OR
  (drive_resource_allowed(folder_id,subfolder_id,document_id) AND drive_subfolder_operation_allowed(folder_id,subfolder_id,subfolder_name,'version')))
 WITH CHECK (coalesce(current_setting('welmity.drive_policy_reader',true),'')='' OR
  (drive_resource_allowed(folder_id,subfolder_id,document_id) AND drive_subfolder_operation_allowed(folder_id,subfolder_id,subfolder_name,'version')));

CREATE FUNCTION welmity_admin.drive_access(emp uuid,b jsonb DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
 SET search_path=pg_catalog,welmity_admin,pg_temp AS $$
DECLARE who uuid; root boolean; fresh boolean; eligible boolean; w drive_employee_scope; op text:=b->>'op';
 k text:=b->>'kind'; rid text:=b->>'id'; dept text:=b->>'department'; sub text:=b->>'child'; until_at timestamptz:=(b->>'ends')::timestamptz;
 acts text[]; m uuid; snapshot jsonb; available boolean;
BEGIN
 IF NOT EXISTS(SELECT FROM pg_policy WHERE polrelid='drive_document_registry'::regclass AND polname='drive_employee_files' AND NOT polpermissive)
 OR NOT EXISTS(SELECT FROM pg_policy WHERE polrelid='drive_folder_registry'::regclass AND polname='drive_employee_create' AND NOT polpermissive)
 OR NOT EXISTS(SELECT FROM pg_policy WHERE polrelid='drive_document_versions'::regclass AND polname='drive_employee_versions' AND NOT polpermissive)
 OR NOT EXISTS(SELECT FROM pg_policy WHERE polrelid='drive_document_registry'::regclass AND polname='drive_registry_subfolder_operations' AND NOT polpermissive)
 OR EXISTS(SELECT FROM pg_class WHERE oid IN ('drive_document_registry'::regclass,'drive_document_versions'::regclass,'drive_folder_registry'::regclass,'drive_employee_resource'::regclass,'drive_employee_scope'::regclass) AND NOT relrowsecurity)
 OR EXISTS(SELECT FROM pg_roles WHERE rolname='welmity_admin_runtime' AND (rolsuper OR rolbypassrls)) THEN RAISE insufficient_privilege; END IF;
 SELECT u.id,r.is_owner,s.created_at>=clock_timestamp()-interval '10 minutes' INTO STRICT who,root,fresh
 FROM sessions s JOIN users u ON u.id=s.user_id JOIN roles r ON r.id=u.role_id WHERE s.token_hash=current_setting('welmity.register_session',true)
 AND s.expires_at>clock_timestamp() AND u.active AND NOT u.qa_account AND NOT u.must_change_password;
 IF emp IS NULL OR (NOT root AND (who<>emp OR b IS NOT NULL OR who::text IS DISTINCT FROM current_setting('welmity.drive_policy_reader',true))) THEN RAISE insufficient_privilege; END IF;
 IF b IS NOT NULL THEN
  IF NOT root OR fresh IS NOT TRUE OR b->'confirm' IS DISTINCT FROM 'true'::jsonb OR current_setting('transaction_isolation')<>'read committed' THEN RAISE insufficient_privilege; END IF;
  PERFORM pg_advisory_xact_lock(61702842);
  PERFORM 1 FROM sessions s JOIN users u ON u.id=s.user_id JOIN roles r ON r.id=u.role_id WHERE s.token_hash=current_setting('welmity.register_session',true) AND u.id=who AND s.expires_at>clock_timestamp() AND s.created_at>=clock_timestamp()-interval '10 minutes' AND r.is_owner AND u.active AND NOT u.qa_account AND NOT u.must_change_password FOR SHARE OF s,u,r;
  IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
 END IF;
 SELECT u.active AND NOT u.must_change_password INTO STRICT eligible FROM users u JOIN roles r ON r.id=u.role_id WHERE u.id=emp AND NOT r.is_owner AND NOT u.qa_account FOR SHARE OF u,r;
 SELECT * INTO w FROM drive_employee_scope WHERE employee=emp FOR SHARE;
 IF b IS NOT NULL THEN
  IF w.generation IS DISTINCT FROM (b->>'generation')::uuid OR NOT EXISTS(SELECT FROM drive_policy_plan WHERE singleton AND revision=(b->>'revision')::int FOR SHARE) THEN RAISE serialization_failure; END IF;
  IF until_at IS NOT NULL AND (NOT isfinite(until_at) OR until_at<=clock_timestamp()) THEN RAISE invalid_parameter_value; END IF;
  IF op='scope' THEN
   IF b->>'mode'='none' THEN acts:='{}'; until_at:=NULL;
   ELSE
    IF NOT eligible OR jsonb_typeof(b->'operations') IS DISTINCT FROM 'array' THEN RAISE insufficient_privilege; END IF;
    acts:=ARRAY(SELECT DISTINCT jsonb_array_elements_text(b->'operations'));
    IF array_position(acts,NULL) IS NOT NULL OR NOT 'list'=ANY(acts) OR NOT acts <@ ARRAY['list','download','star','rename','copy','move','email-scope','email-send','incoming-scope','incoming-messages','incoming-list','incoming-download','incoming-save','version-scope','version-list','version-download','version-activate','transfer-scope','write-scope','subfolder-transfer-list','subfolder-copy','subfolder-move','subfolder-write-list','subfolder-create','lifecycle-list','upload','version-upload','subfolder-upload','archive','recycle','restore'] THEN RAISE insufficient_privilege; END IF;
   END IF;
   INSERT INTO drive_employee_scope(employee,mode,operations,ends) VALUES(emp,b->>'mode',acts,until_at)
    ON CONFLICT(employee) DO UPDATE SET mode=excluded.mode,operations=excluded.operations,ends=excluded.ends,generation=gen_random_uuid();
   IF b->>'mode'='none' THEN DELETE FROM drive_employee_resource WHERE employee=emp; END IF;
  ELSIF op IN ('grant','revoke') AND w.employee IS NOT NULL THEN
   IF op='revoke' THEN
    DELETE FROM drive_employee_resource WHERE employee=emp AND kind=k AND resource=rid;
    IF NOT FOUND THEN RAISE serialization_failure; END IF;
   ELSE
    IF NOT eligible OR w.mode='none' OR w.ends<=clock_timestamp() OR until_at>w.ends THEN RAISE insufficient_privilege; END IF;
    IF k IN ('incoming','outgoing') THEN
     SELECT x.id INTO STRICT m FROM email_mailboxes x JOIN users u ON u.email=x.address JOIN email_employee_access t ON t.employee=u.id AND t.mailbox=x.id
      WHERE x.id=rid::uuid AND x.active AND u.id=emp AND (t.expires_at IS NULL OR t.expires_at>clock_timestamp()) AND CASE WHEN k='incoming' THEN t.can_read ELSE t.can_send END FOR SHARE OF x,t;
     dept:=NULL;sub:=NULL;rid:=m::text;
     DELETE FROM drive_employee_resource WHERE employee=emp AND kind=k;
    ELSE
     IF dept IS NULL OR dept NOT IN ('1wM2LBerqlY4CFsJNHf8hvJmNLLKqqyht','10xEfKnM23r95-mgMb042y2AJGKpXyQJT','1XvhNtFUSPBFE8vWvlSDnhqAGRtFMvrDE','1C64Ek6XFSlVr1RHcYsQH1iiz4I1VnP_5') THEN RAISE insufficient_privilege; END IF;
     IF k='folder' AND rid=dept AND sub IS NULL THEN NULL;
     ELSIF k='subfolder' AND rid=sub AND EXISTS(SELECT FROM drive_folder_registry WHERE department_id=dept AND drive_id=sub) THEN NULL;
     ELSIF k='document' AND EXISTS(SELECT FROM drive_document_registry WHERE id::text=rid AND folder_id=dept AND subfolder_id IS NOT DISTINCT FROM sub AND status IN ('ready','archived','recycled') FOR SHARE) THEN NULL;
     ELSE RAISE insufficient_privilege; END IF;
    END IF;
    INSERT INTO drive_employee_resource VALUES(emp,k,rid,dept,sub,until_at) ON CONFLICT(employee,kind,resource) DO UPDATE SET ends=excluded.ends,department=excluded.department,child=excluded.child;
   END IF;
   UPDATE drive_employee_scope SET generation=gen_random_uuid() WHERE employee=emp;
  ELSE RAISE invalid_parameter_value; END IF;
  INSERT INTO audit(actor_id,module,action,target) VALUES(who,'document-management','drive_access_'||op,jsonb_build_array(emp,b->>'mode',k,rid,until_at,acts,w.generation)::text);
  RETURN '{"ok":true}';
 END IF;
 available:=coalesce(eligible AND w.mode<>'none' AND (w.ends IS NULL OR w.ends>clock_timestamp()),false);
 SELECT coalesce(jsonb_agg(jsonb_build_object('kind',a.kind,'id',a.resource,'department',a.department,'child',a.child,'ends',a.ends,
 'active',available AND (a.ends IS NULL OR a.ends>clock_timestamp()) AND CASE WHEN a.kind IN ('incoming','outgoing') THEN EXISTS(
 SELECT FROM email_mailboxes x JOIN users u ON u.email=x.address JOIN email_employee_access t ON t.employee=u.id AND t.mailbox=x.id
 WHERE u.id=emp AND x.id::text=a.resource AND x.active AND (t.expires_at IS NULL OR t.expires_at>clock_timestamp()) AND CASE WHEN a.kind='incoming' THEN t.can_read ELSE t.can_send END)
 WHEN a.kind='document' THEN EXISTS(SELECT FROM drive_document_registry d WHERE d.id=a.resource::uuid AND d.folder_id=a.department AND d.subfolder_id IS NOT DISTINCT FROM a.child AND d.status IN ('ready','archived','recycled')) ELSE true END) ORDER BY a.kind,a.resource),'[]') INTO snapshot FROM drive_employee_resource a WHERE a.employee=emp;
 RETURN jsonb_build_object('mode',coalesce(w.mode,'none'),'active',available,'ends',w.ends,'generation',w.generation,'operations',coalesce(w.operations,'{}'),'resources',snapshot,
 'mail',CASE WHEN root THEN (SELECT jsonb_build_object('id',t.mailbox,'incoming',t.can_read,'outgoing',t.can_send) FROM email_employee_access t JOIN email_mailboxes x ON x.id=t.mailbox AND x.active JOIN users u ON u.id=t.employee AND u.email=x.address WHERE t.employee=emp AND (t.expires_at IS NULL OR t.expires_at>clock_timestamp())) END);
END $$;
REVOKE ALL ON FUNCTION drive_access(uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION drive_access(uuid,jsonb) TO welmity_admin_runtime;
