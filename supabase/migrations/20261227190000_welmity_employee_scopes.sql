-- 160: resolve effective campaign and approved business mailbox scopes.
BEGIN;
SET LOCAL search_path=pg_catalog,pg_temp;
SET LOCAL lock_timeout='5s';
DO $$ BEGIN
 IF current_user<>'postgres' OR session_user NOT IN ('postgres','cli_login_postgres') OR NOT pg_has_role(session_user,'postgres','SET')
 OR current_database()<>'postgres' OR pg_is_in_recovery() OR current_setting('server_version_num')::int NOT BETWEEN 170000 AND 179999
 OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7709920285411005668'
 OR (SELECT count(*) FROM supabase_migrations.schema_migrations)<>159
 OR (SELECT max(version) FROM supabase_migrations.schema_migrations) IS DISTINCT FROM '20261227160000'
 OR NOT EXISTS(SELECT FROM pg_roles WHERE rolname='welmity_admin_runtime' AND NOT rolsuper AND NOT rolbypassrls)
 THEN RAISE EXCEPTION 'Expected WELMITY migration 159'; END IF;
 PERFORM pg_advisory_xact_lock(784392613);
 PERFORM pg_advisory_xact_lock(28412,0);
 PERFORM pg_advisory_xact_lock(28410,77);
 PERFORM pg_advisory_xact_lock(784392635);
END $$;

-- Resolve a missing workspace only after wc_open authenticated the actor.
-- Keep all existing action, material, freshness and execution checks. Never
-- overwrite scoped/expired rows or reinstate a removed delegation.
DO $$
DECLARE body text; needle text:=$q$SELECT space INTO STRICT tenant FROM welmity_admin.wc_workspace WHERE employee=who_id AND expires>clock_timestamp() FOR SHARE;$q$;
BEGIN
 SELECT pg_get_functiondef(oid) INTO STRICT body FROM pg_proc
 WHERE oid='welmity_admin.wc_open(text,text,uuid,boolean)'::regprocedure AND prosecdef AND proowner=current_user::regrole;
 IF cardinality(string_to_array(body,needle))<>2 THEN RAISE EXCEPTION 'Unexpected campaign workspace resolver'; END IF;
 EXECUTE replace(body,needle,$q$
  IF NOT EXISTS(SELECT FROM welmity_admin.wc_workspace WHERE employee=who_id)
   AND NOT EXISTS(SELECT FROM welmity_admin.administrator_appointments WHERE employee=who_id)
   AND NOT EXISTS(SELECT FROM welmity_admin.audit WHERE module='whatsapp-campaigns' AND action='scope_remove' AND strpos(target,who_id::text)>0)
   AND EXISTS(SELECT FROM (SELECT welmity_admin.wa_ems_rights_v1(who_id) AS rights) g
    WHERE 'whatsapp-campaigns.view'=ANY(g.rights) AND (NOT 'pages.explicit'=ANY(g.rights) OR 'page:whatsapp/whatsapp-campaigns.open'=ANY(g.rights))) THEN
   SELECT u.id INTO STRICT tenant FROM welmity_admin.users u JOIN welmity_admin.roles r ON r.id=u.role_id
    WHERE r.is_owner AND NOT u.qa_account AND u.active AND NOT u.must_change_password FOR SHARE OF u,r;
   INSERT INTO welmity_admin.wc_workspace(employee,space,expires,full_workspace,editor_enabled)
    VALUES(who_id,tenant,'infinity',true,true) ON CONFLICT(employee) DO NOTHING;
  END IF;
 $q$||needle);
END $$;

-- A selection is a preference, not a grant. Recheck eligibility on each
-- reservation and use a stable fallback without updating the workspace.
CREATE OR REPLACE FUNCTION welmity_admin.email_selected() RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 WITH valid AS MATERIALIZED (
 SELECT u.id,w.selected,w.version,w.expires_at,w.can_read,w.can_send,m.id box
 FROM welmity_admin.sessions s JOIN welmity_admin.users u ON u.id=s.user_id JOIN welmity_admin.roles r ON r.id=u.role_id
 JOIN welmity_admin.email_workspace w ON w.employee=u.id JOIN welmity_admin.email_business t ON t.approved
 JOIN welmity_admin.email_mailboxes m ON m.id=t.mailbox AND m.active
 WHERE s.token_hash=current_setting('welmity.register_session',true) AND s.expires_at>clock_timestamp() AND u.active
 AND NOT u.must_change_password AND NOT r.is_owner AND NOT u.qa_account
 AND NOT EXISTS(SELECT FROM welmity_admin.users p WHERE lower(p.email)=lower(m.address)) FOR SHARE OF w,t,m,u,r
 ), assigned AS MATERIALIZED (
 SELECT v.box,v.selected,v.version,x.can_read,x.can_send,x.expires_at,2 priority FROM valid v JOIN welmity_admin.email_shared_scope x ON x.employee=v.id AND x.mailbox=v.box
 WHERE x.assigned AND (x.can_read OR x.can_send) AND (x.expires_at IS NULL OR x.expires_at>clock_timestamp()) FOR SHARE OF x
 ), available AS (
 SELECT v.box,v.selected,v.version,v.can_read,v.can_send,v.expires_at,1 priority FROM valid v
 WHERE (v.can_read OR v.can_send) AND (v.expires_at IS NULL OR v.expires_at>clock_timestamp())
 UNION ALL
 SELECT * FROM assigned)
 SELECT jsonb_build_object('mailbox',box,'read',can_read,'send',can_send,'revision',version,'expires_at',expires_at,'shared',true)
 FROM available ORDER BY (box=selected) DESC NULLS LAST,priority,box LIMIT 1
$$;
COMMIT;