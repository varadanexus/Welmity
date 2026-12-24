-- L13D: no backfill, role grants, session changes or changes to organization records.
DO $$ BEGIN
 IF current_user<>'postgres' OR session_user NOT IN ('postgres','cli_login_postgres') OR NOT pg_has_role(session_user,'postgres','SET') OR current_database()<>'postgres' OR pg_is_in_recovery()
 OR current_setting('server_version_num')<>'170012'
 OR (SELECT system_identifier::text FROM pg_catalog.pg_control_system())<>'7709920285411005668'
 OR NOT (SELECT count(*)=142
         AND encode(sha256(convert_to(string_agg(m.version,',' ORDER BY m.version),'UTF8')),'hex')='1e12e201e38f27d0590cfb740dec8c6426006364f7398327ee940ac2abb41e63'
         AND bool_and(m.version IN ('20261224120000','20261224120100') OR m.version<'20261224120000')
         AND bool_or(m.version='20261224120000')
         AND bool_or(m.version='20261224120100')
         FROM supabase_migrations.schema_migrations AS m)
 THEN RAISE EXCEPTION 'Unexpected Welmity target, principal or 142-migration baseline'; END IF;
END $$;

ALTER TABLE welmity_admin.users ADD COLUMN inactive_reason text CHECK (inactive_reason IS NULL OR (inactive_reason IN ('invited','suspended','deactivated') AND NOT active));

ALTER TABLE welmity_admin.audit ADD COLUMN access_change jsonb;

CREATE TABLE welmity_admin.staff_permission_terms (
 user_id uuid NOT NULL REFERENCES welmity_admin.users(id), permission text NOT NULL CHECK(permission IN ('media.read','seo.read')),
 effect text NOT NULL CHECK(effect IN ('grant','deny')), starts_at timestamptz NOT NULL, ends_at timestamptz NOT NULL CHECK(ends_at>starts_at),
 PRIMARY KEY(user_id,permission)
);

ALTER TABLE welmity_admin.staff_permission_terms ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON welmity_admin.staff_permission_terms FROM PUBLIC,anon,authenticated;

GRANT SELECT,INSERT,UPDATE,DELETE ON welmity_admin.staff_permission_terms TO welmity_admin_runtime;

CREATE POLICY runtime_access_terms ON welmity_admin.staff_permission_terms TO welmity_admin_runtime USING(true) WITH CHECK(true);

CREATE INDEX audit_staff_access_target ON welmity_admin.audit(target,created_at DESC) WHERE module='users';
