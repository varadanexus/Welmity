BEGIN;
SET LOCAL search_path=pg_catalog,pg_temp;
SET LOCAL lock_timeout='5s';
DO $$
BEGIN
 IF current_user<>'postgres' OR session_user NOT IN ('postgres','cli_login_postgres') OR NOT pg_has_role(session_user,'postgres','SET')
 OR current_database()<>'postgres' OR inet_server_port() IS DISTINCT FROM 5432 OR pg_is_in_recovery() OR current_setting('server_version_num')::int NOT BETWEEN 170000 AND 179999
 OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7709920285411005668'
 OR (SELECT count(*) FROM supabase_migrations.schema_migrations)<>165
 OR (SELECT max(version) FROM supabase_migrations.schema_migrations) IS DISTINCT FROM '20261227240000'
 OR NOT EXISTS(SELECT FROM pg_roles WHERE rolname='welmity_admin_runtime' AND NOT rolsuper AND NOT rolbypassrls)
 OR (SELECT count(*) FROM pg_trigger WHERE tgrelid='welmity_admin.sessions'::regclass AND tgname IN ('guard_mfa_session','guard_trial_session_expiry') AND tgenabled IN ('O','A'))<>2
 THEN RAISE EXCEPTION 'Expected WELMITY migration 165 and session guards'; END IF;
 PERFORM pg_advisory_xact_lock(784392613);
END $$;

-- Existing individual policies and drafts must not silently become role-wide.
ALTER TABLE welmity_admin.admin_mfa_role_policies ADD COLUMN role_wide boolean NOT NULL DEFAULT false,
 ADD CHECK (NOT role_wide OR trial_user_id IS NULL);
ALTER TABLE welmity_admin.admin_session_role_policies ADD COLUMN role_wide boolean NOT NULL DEFAULT false,
 ADD CHECK (NOT role_wide OR trial_user_id IS NULL);

-- Apply the same limits to every issuer. Never extend an issuer's shorter expiry.
CREATE FUNCTION welmity_admin.security_session_bounds_v1() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE p record; deadline timestamptz;
BEGIN
 PERFORM pg_advisory_xact_lock(784392613);
 SELECT s.absolute_minutes,s.idle_minutes,m.required,m.grace_days,m.updated_at,u.created_at,
   EXISTS(SELECT FROM welmity_admin.admin_mfa_active a WHERE a.user_id=u.id) enrolled INTO p
 FROM welmity_admin.users u JOIN welmity_admin.roles r ON r.id=u.role_id
 LEFT JOIN welmity_admin.admin_session_role_policies s ON s.role_id=r.id AND (s.role_wide OR s.trial_user_id=u.id)
 LEFT JOIN welmity_admin.admin_mfa_role_policies m ON m.role_id=r.id AND (m.role_wide OR m.trial_user_id=u.id)
 WHERE u.id=NEW.user_id AND NOT u.qa_account AND NOT r.is_owner;
 IF NOT FOUND THEN RETURN NEW; END IF;
 deadline:=NEW.expires_at;
 IF p.required AND NOT p.enrolled THEN
  deadline:=least(deadline,greatest(p.updated_at,p.created_at)+make_interval(days=>p.grace_days));
  IF deadline<=clock_timestamp() THEN RAISE EXCEPTION 'Role requires MFA enrollment' USING ERRCODE='42501'; END IF;
 END IF;
 IF p.idle_minutes IS NOT NULL AND NEW.trial_absolute_until IS NULL THEN
  NEW.trial_absolute_until:=least(deadline,NEW.created_at+make_interval(mins=>p.absolute_minutes));
  IF NEW.trial_absolute_until>=NEW.created_at+make_interval(mins=>p.idle_minutes) THEN
   NEW.trial_idle_minutes:=p.idle_minutes;
   deadline:=least(NEW.trial_absolute_until,NEW.created_at+make_interval(mins=>p.idle_minutes));
  ELSE NEW.trial_absolute_until:=NULL; END IF;
 END IF;
 NEW.expires_at:=deadline;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION welmity_admin.security_session_bounds_v1() FROM PUBLIC;
CREATE TRIGGER security_session_bounds_v1 BEFORE INSERT ON welmity_admin.sessions
 FOR EACH ROW EXECUTE FUNCTION welmity_admin.security_session_bounds_v1();
COMMIT;