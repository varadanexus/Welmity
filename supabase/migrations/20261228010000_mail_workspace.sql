BEGIN;
SET LOCAL search_path=pg_catalog,pg_temp;
SET LOCAL lock_timeout='5s';
DO $$ BEGIN
 IF current_user<>'postgres' OR session_user NOT IN ('postgres','cli_login_postgres') OR current_database()<>'postgres' OR inet_server_port() IS DISTINCT FROM 5432 OR pg_is_in_recovery()
 OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7709920285411005668'
 OR (SELECT count(*) FROM supabase_migrations.schema_migrations)<>166 OR (SELECT max(version) FROM supabase_migrations.schema_migrations)<>'20261228000000'
 OR NOT EXISTS(SELECT FROM pg_roles WHERE rolname='welmity_admin_runtime' AND NOT rolsuper AND NOT rolbypassrls)
 THEN RAISE EXCEPTION 'Expected WELMITY 166'; END IF;
 PERFORM pg_advisory_xact_lock(784392635);
END $$;
-- Server-only projection. Never return connection metadata to the browser.
CREATE FUNCTION welmity_admin.mail_book_167() RETURNS TABLE(id uuid,address text,mailbox uuid,parent text,alias boolean,binding text,revision text,signature text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT DISTINCT ON (lower(d.address)) d.id,d.address,m.id,m.address,d.alias,l.binding::text,
 concat_ws(':',w.version,m.revision,l.checked,d.business),CASE WHEN d.alias THEN '' ELSE m.signature END
 FROM welmity_admin.sessions s JOIN welmity_admin.users u ON u.id=s.user_id JOIN welmity_admin.roles r ON r.id=u.role_id
 LEFT JOIN welmity_admin.mail_person w ON w.employee=u.id
 CROSS JOIN welmity_admin.mail_address d JOIN welmity_admin.email_mailboxes m ON m.id=d.mailbox JOIN welmity_admin.mail_link_v1 l ON l.mailbox=m.id
 WHERE s.token_hash=current_setting('welmity.register_session',true) AND s.expires_at>clock_timestamp() AND u.active AND NOT u.qa_account AND NOT u.must_change_password
 AND m.active AND l.probe->>'identity' IN ('primary','alias') AND (r.is_owner OR CASE WHEN w.wide THEN d.business ELSE EXISTS(SELECT FROM welmity_admin.mail_pair p WHERE p.employee=u.id AND p.address_id=d.id) END)
 ORDER BY lower(d.address),d.alias,(l.probe->>'identity'='primary') DESC,d.id
$$;
CREATE FUNCTION welmity_admin.mail_user_167() RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT u.id FROM welmity_admin.sessions s JOIN welmity_admin.users u ON u.id=s.user_id WHERE s.token_hash=current_setting('welmity.register_session',true) AND s.expires_at>clock_timestamp() AND u.active AND NOT u.qa_account AND NOT u.must_change_password
$$;
CREATE TABLE welmity_admin.mail_personal_167(
 employee uuid NOT NULL REFERENCES welmity_admin.users(id), id uuid NOT NULL, kind text NOT NULL CHECK(kind IN ('draft','settings','submission')),
 identity_id uuid, value jsonb NOT NULL CHECK(jsonb_typeof(value)='object' AND octet_length(value::text)<=100000),
 revision int NOT NULL DEFAULT 1, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(employee,kind,id),CHECK((kind='settings')=(identity_id IS NULL)));
CREATE INDEX mail_personal_by_time ON welmity_admin.mail_personal_167(kind,created_at DESC);
ALTER TABLE welmity_admin.mail_personal_167 ENABLE ROW LEVEL SECURITY;
CREATE POLICY personal ON welmity_admin.mail_personal_167 TO welmity_admin_runtime USING(employee=(SELECT welmity_admin.mail_user_167()) AND (kind='settings' OR created_at>now()-interval '30 days') AND (kind<>'draft' OR identity_id IN (SELECT id FROM welmity_admin.mail_book_167()))) WITH CHECK(employee=(SELECT welmity_admin.mail_user_167()) AND (kind='settings' OR identity_id IN (SELECT id FROM welmity_admin.mail_book_167())));
-- Outcomes are derived from the existing immutable audit events, not client assertions.
CREATE FUNCTION welmity_admin.mail_history_167() RETURNS TABLE(id text,employee text,stamp timestamptz,details jsonb,outcome text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 WITH me AS (SELECT u.id,r.is_owner FROM welmity_admin.users u JOIN welmity_admin.roles r ON r.id=u.role_id WHERE u.id=welmity_admin.mail_user_167()),
 events AS (SELECT a.actor_id,a.target,min(a.created_at) stamp,coalesce(max(a.action) FILTER(WHERE a.action<>'zoho_send_reserved'),'zoho_send_unknown') outcome FROM welmity_admin.audit a,me WHERE a.module='email' AND a.created_at>now()-interval '30 days' AND (me.is_owner OR a.actor_id=me.id) AND a.action IN ('zoho_send_reserved','zoho_send_accepted','zoho_send_unknown','zoho_send_not_submitted','zoho_send_rejected') GROUP BY a.actor_id,a.target)
 SELECT e.target::text,u.display_name::text,e.stamp,p.value,e.outcome FROM events e LEFT JOIN welmity_admin.users u ON u.id=e.actor_id LEFT JOIN welmity_admin.mail_personal_167 p ON p.employee=e.actor_id AND p.kind='submission' AND p.id::text=e.target AND p.created_at>now()-interval '30 days'
$$;
CREATE FUNCTION welmity_admin.mail_expire_167() RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 DELETE FROM welmity_admin.mail_personal_167 WHERE kind<>'settings' AND created_at<=now()-interval '30 days' AND welmity_admin.mail_user_167() IS NOT NULL
$$;
REVOKE ALL ON welmity_admin.mail_personal_167 FROM PUBLIC,anon,authenticated,welmity_admin_runtime;
GRANT SELECT, INSERT(employee,id,kind,identity_id,value),UPDATE(value,revision,updated_at),DELETE ON welmity_admin.mail_personal_167 TO welmity_admin_runtime;
REVOKE ALL ON FUNCTION welmity_admin.mail_user_167(),welmity_admin.mail_book_167(),welmity_admin.mail_history_167(),welmity_admin.mail_expire_167() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION welmity_admin.mail_user_167(),welmity_admin.mail_book_167(),welmity_admin.mail_history_167(),welmity_admin.mail_expire_167() TO welmity_admin_runtime;
COMMIT;
