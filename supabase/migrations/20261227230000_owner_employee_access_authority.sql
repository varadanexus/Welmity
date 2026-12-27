BEGIN;
SET LOCAL search_path=pg_catalog,pg_temp;
SET LOCAL lock_timeout='5s';
DO $$
BEGIN
 IF current_user<>'postgres' OR session_user NOT IN ('postgres','cli_login_postgres') OR NOT pg_has_role(session_user,'postgres','SET')
 OR current_database()<>'postgres' OR pg_is_in_recovery() OR current_setting('server_version_num')::int NOT BETWEEN 170000 AND 179999
 OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7709920285411005668'
 OR (SELECT count(*) FROM supabase_migrations.schema_migrations)<>162
 OR (SELECT max(version) FROM supabase_migrations.schema_migrations) IS DISTINCT FROM '20261227210000'
 OR NOT EXISTS(SELECT FROM pg_roles WHERE rolname='welmity_admin_runtime' AND NOT rolsuper AND NOT rolbypassrls)
 THEN RAISE EXCEPTION 'Expected WELMITY migration 163'; END IF;
 PERFORM pg_advisory_xact_lock(784392613);
 PERFORM pg_advisory_xact_lock(28410,77);
END $$;

CREATE OR REPLACE FUNCTION welmity_admin.employee_target_v1(emp uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE who uuid; root boolean; rights text[]; target text[];
BEGIN
 SELECT u.id,r.is_owner,welmity_admin.delegated_rights_v1(u.id,r.permissions) INTO who,root,rights
 FROM welmity_admin.sessions s JOIN welmity_admin.users u ON u.id=s.user_id JOIN welmity_admin.roles r ON r.id=u.role_id
 WHERE s.token_hash=current_setting('welmity.register_session',true) AND s.expires_at>clock_timestamp()
 AND u.active AND NOT u.qa_account AND NOT u.must_change_password FOR SHARE OF s,u,r;
 IF NOT FOUND OR emp IS NULL OR emp=who THEN RETURN false; END IF;
 SELECT welmity_admin.employee_rights_v1(u.id,r.permissions) INTO target FROM welmity_admin.users u
 JOIN welmity_admin.roles r ON r.id=u.role_id JOIN welmity_admin.business_role_scope b ON b.role_id=r.id
 WHERE u.id=emp AND u.active AND NOT u.qa_account AND NOT r.is_owner AND b.approved AND NOT b.archived
 AND (root OR NOT EXISTS(SELECT FROM welmity_admin.administrator_appointments d WHERE d.employee=emp AND d.appointed))
 FOR SHARE OF u,r,b;
 IF NOT FOUND THEN RETURN false; END IF;
 IF root THEN RETURN true; END IF;
 RETURN coalesce(rights @> ARRAY['roles.edit','roles.read'] AND (NOT 'pages.explicit'=ANY(rights) OR 'page:administration/roles.open'=ANY(rights))
 AND NOT EXISTS(SELECT FROM unnest(target) k WHERE k LIKE 'roles.%' AND k<>'roles.read' OR k LIKE 'users.%' AND k<>'users.read' OR k LIKE 'staff_admin.%')
 AND NOT EXISTS(SELECT FROM welmity_admin.staff_permission_terms t WHERE t.user_id=who AND t.effect='grant' AND isfinite(t.ends_at) AND t.permission='roles.edit'),false);
END $$;
REVOKE ALL ON FUNCTION welmity_admin.employee_target_v1(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION welmity_admin.employee_target_v1(uuid) TO welmity_admin_runtime;
COMMIT;