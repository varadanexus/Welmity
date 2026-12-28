BEGIN;
SET LOCAL search_path=pg_catalog,pg_temp;
SET LOCAL lock_timeout='5s';
DO $$ BEGIN
 PERFORM pg_advisory_xact_lock(784392635);
 IF current_user<>'postgres' OR session_user NOT IN ('postgres','cli_login_postgres') OR current_database()<>'postgres' OR inet_server_port() IS DISTINCT FROM 5432 OR pg_is_in_recovery()
 OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7709920285411005668'
 OR (SELECT count(*) FROM supabase_migrations.schema_migrations)<>169 OR (SELECT max(version) FROM supabase_migrations.schema_migrations)<>'20261228030000'
 OR NOT EXISTS(SELECT FROM pg_roles WHERE rolname='welmity_admin_runtime' AND NOT rolsuper AND NOT rolbypassrls)
 OR NOT EXISTS(SELECT FROM welmity_admin.om_control WHERE channel='campaign' AND suspended AND NOT enabled)
 THEN RAISE EXCEPTION 'Expected WELMITY 169 with Campaigns disabled'; END IF;
END $$;
CREATE TABLE welmity_admin.om_campaign_connection(
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 sealed text CHECK(length(sealed) BETWEEN 48 AND 4096),
 topic text CHECK(topic IS NULL OR (topic ~ '^[0-9]{1,30}$' AND sealed IS NOT NULL)),
 linked timestamptz, CHECK((linked IS NULL)=(sealed IS NULL)));
INSERT INTO welmity_admin.om_campaign_connection DEFAULT VALUES;
REVOKE ALL ON welmity_admin.om_campaign_connection FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;
GRANT SELECT,UPDATE(sealed,topic,linked) ON welmity_admin.om_campaign_connection TO welmity_admin_runtime;
ALTER TABLE welmity_admin.om_campaign_connection ENABLE ROW LEVEL SECURITY;
CREATE POLICY campaign_read ON welmity_admin.om_campaign_connection FOR SELECT TO welmity_admin_runtime
 USING(current_setting('welmity.om_service',true)='dispatch' OR welmity_admin.mail_user_167() IS NOT NULL);
CREATE POLICY campaign_owner ON welmity_admin.om_campaign_connection FOR UPDATE TO welmity_admin_runtime
 USING(EXISTS(SELECT FROM welmity_admin.users u JOIN welmity_admin.roles r ON r.id=u.role_id
  WHERE u.id=welmity_admin.mail_user_167() AND r.is_owner AND u.active AND NOT u.qa_account AND NOT u.must_change_password));
COMMIT;