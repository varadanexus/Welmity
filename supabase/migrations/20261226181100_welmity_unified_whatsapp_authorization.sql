-- Owner review only. WELMITY gokdkwtgudroxvkmibmn, welmity_admin, after L13D-2I.
-- No role, release, assignment, appointment or audit data is rewritten.
BEGIN;
SET LOCAL search_path=pg_catalog,pg_temp;
SET LOCAL lock_timeout='5s';
DO $$
DECLARE fn regprocedure;
BEGIN
 IF current_user<>'postgres' OR session_user<>'postgres' OR current_database()<>'postgres' OR pg_is_in_recovery()
 OR current_setting('server_version_num')::int NOT BETWEEN 170000 AND 179999
 OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7709920285411005668'
 OR (SELECT count(*) FROM supabase_migrations.schema_migrations)<>154
 OR (SELECT max(version) FROM supabase_migrations.schema_migrations) IS DISTINCT FROM '20261226181000'
 OR NOT EXISTS(SELECT FROM pg_roles WHERE rolname='welmity_admin_runtime' AND NOT rolsuper AND NOT rolbypassrls)
 THEN RAISE EXCEPTION 'Expected WELMITY L13D-2I'; END IF;
 PERFORM pg_advisory_xact_lock(784392613);
 PERFORM pg_advisory_xact_lock(28410,77);
 FOREACH fn IN ARRAY ARRAY[
  'welmity_admin.wa_daily_staff(text)'::regprocedure,
  'welmity_admin.rbac_staff_scope_v1(text)'::regprocedure,
  'welmity_admin.staff_delivery_v1()'::regprocedure,
  'welmity_admin.whatsapp_live_assignment_guard()'::regprocedure,
  'welmity_admin.delegated_rights_v1(uuid,text[])'::regprocedure
 ] LOOP
  IF NOT EXISTS(SELECT FROM pg_proc WHERE oid=fn AND prosecdef AND proowner=current_user::regrole)
  THEN RAISE EXCEPTION 'Unexpected authority %',fn; END IF;
 END LOOP;
 IF NOT EXISTS(SELECT FROM pg_trigger WHERE tgrelid='welmity_admin.whatsapp_live_conversations'::regclass
  AND tgfoid='welmity_admin.whatsapp_live_assignment_guard()'::regprocedure AND tgenabled IN ('O','A')
  AND tgtype=23 AND (SELECT attnum FROM pg_attribute WHERE attrelid=tgrelid AND attname='assigned_to' AND NOT attisdropped)=ANY(tgattr))
 OR NOT EXISTS(SELECT FROM pg_proc WHERE oid='welmity_admin.whatsapp_live_assignment_eligible(uuid)'::regprocedure
  AND NOT prosecdef AND proowner=current_user::regrole AND prorettype='boolean'::regtype)
 OR position('plan_send_template' in pg_get_functiondef('welmity_admin.wa_daily_staff(text)'::regprocedure))=0
 OR position('staff_read_revision' in pg_get_functiondef('welmity_admin.rbac_staff_scope_v1(text)'::regprocedure))=0
 THEN RAISE EXCEPTION 'Unexpected WhatsApp baseline'; END IF;
END $$;

-- Private adapter: no capability registry or grants of its own. An appointment
-- without the WhatsApp resource cannot enlarge the employee's normal scope.
CREATE FUNCTION welmity_admin.wa_ems_rights_v1(person uuid) RETURNS text[]
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $$
DECLARE checked_at timestamptz; base text[]; resources_allowed text[]; appointed_now boolean;
BEGIN
 -- Term and appointment writers lock the employee FOR UPDATE. Take the lock
 -- before reading either table in a fresh READ COMMITTED command snapshot.
 IF current_setting('transaction_isolation')<>'read committed' THEN RETURN ARRAY[]::text[]; END IF;
 SELECT r.permissions INTO base FROM welmity_admin.users u JOIN welmity_admin.roles r ON r.id=u.role_id
 JOIN welmity_admin.business_role_scope b ON b.role_id=r.id
 WHERE u.id=person AND u.active AND NOT u.qa_account AND NOT u.must_change_password AND NOT r.is_owner
 AND b.approved AND NOT b.archived FOR SHARE OF u,r,b;
 IF NOT FOUND THEN RETURN ARRAY[]::text[]; END IF;
 SELECT d.resources INTO resources_allowed FROM welmity_admin.administrator_appointments d
 WHERE d.employee=person AND d.appointed FOR SHARE;
 appointed_now:=FOUND;
 checked_at:=clock_timestamp();
 IF 'pages.explicit'=ANY(base) AND EXISTS(SELECT FROM welmity_admin.staff_permission_terms t
  WHERE t.user_id=person AND t.effect='deny' AND t.permission='pages.explicit'
   AND t.starts_at<=checked_at AND (t.ends_at IS NULL OR t.ends_at>checked_at)) THEN RETURN ARRAY[]::text[]; END IF;
 -- Administrator is a closed registry, not the union of appointment and grants.
 IF appointed_now THEN
  base:=welmity_admin.business_keys_v1(ARRAY(SELECT t.permission FROM welmity_admin.staff_permission_terms t
   WHERE t.user_id=person AND t.effect='deny' AND t.starts_at<=checked_at AND (t.ends_at IS NULL OR t.ends_at>checked_at)));
 END IF;
 RETURN welmity_admin.business_prune_v1(ARRAY(
  SELECT DISTINCT x.key FROM (
   SELECT unnest(base) AS key
   UNION ALL SELECT t.permission FROM welmity_admin.staff_permission_terms t
    WHERE NOT appointed_now AND t.user_id=person AND t.effect='grant' AND t.starts_at<=checked_at AND t.ends_at>checked_at
  ) x WHERE x.key IS NOT NULL AND (NOT appointed_now OR x.key='pages.explicit' OR
   CASE WHEN x.key LIKE 'whatsapp-campaigns.%' OR x.key='page:whatsapp/whatsapp-campaigns.open'
    THEN 'campaigns' ELSE 'whatsapp' END=ANY(resources_allowed))
  AND (x.key='pages.explicit' OR NOT EXISTS(
   SELECT FROM welmity_admin.staff_permission_terms t WHERE t.user_id=person AND t.effect='deny'
    AND t.starts_at<=checked_at AND (t.ends_at IS NULL OR t.ends_at>checked_at)
    AND (t.permission=x.key OR replace(t.permission,'.read','.write')=x.key)))
 ));
END $$;
REVOKE ALL ON FUNCTION welmity_admin.wa_ems_rights_v1(uuid) FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;

-- 'legacy' identifies only the existing deployment/read-release path. It no
-- longer consults the second role register. Preserve the adopted-role stop.
CREATE OR REPLACE FUNCTION welmity_admin.rbac_staff_scope_v1(required_key text) RETURNS text
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path='' AS $$
 WITH principal AS MATERIALIZED (
  SELECT welmity_admin.wa_ems_rights_v1(u.id) rights,
   b.role_reads OR EXISTS(SELECT FROM welmity_admin.administrator_appointments d
    WHERE d.employee=u.id AND d.appointed AND 'whatsapp'=ANY(d.resources)) AS adopted,
   i.staff_read_enabled
  FROM welmity_admin.sessions s JOIN welmity_admin.users u ON u.id=s.user_id
  JOIN welmity_admin.business_role_scope b ON b.role_id=u.role_id
  CROSS JOIN welmity_admin.whatsapp_live_inbox_control i CROSS JOIN welmity_admin.whatsapp_live_release_control l
  WHERE current_setting('transaction_isolation')='read committed'
   AND s.token_hash=current_setting('welmity.register_session',true) AND s.expires_at>clock_timestamp()
   AND u.id::text=current_setting('welmity.whatsapp_actor',true) AND b.approved AND NOT b.archived
   AND i.singleton AND i.enabled AND l.singleton AND l.master_enabled AND l.real_contacts_enabled
  FOR SHARE OF s,u,b,i,l
 ) SELECT CASE WHEN adopted THEN 'role' ELSE 'legacy' END FROM principal
 WHERE (adopted OR staff_read_enabled) AND EXISTS(SELECT FROM unnest(ARRAY[
  'whatsapp-inbox.assigned','whatsapp-inbox.all','whatsapp-live-contacts.view']) k
  WHERE (required_key IS NULL OR required_key=k) AND k=ANY(rights))
$$;
REVOKE ALL ON FUNCTION welmity_admin.rbac_staff_scope_v1(text) FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;

CREATE OR REPLACE FUNCTION welmity_admin.wa_daily_staff(k text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE who uuid; fresh boolean; rights text[]; page text:=split_part(k,'.',1); scope_key text;
BEGIN
 IF current_setting('transaction_isolation')<>'read committed' OR k IS NULL OR page NOT IN
  ('whatsapp-inbox','whatsapp-live-contacts','whatsapp-live-templates','whatsapp-operations')
 THEN RAISE insufficient_privilege; END IF;
 SELECT u.id,s.created_at>=clock_timestamp()-interval '10 minutes' INTO STRICT who,fresh
 FROM welmity_admin.sessions s JOIN welmity_admin.users u ON u.id=s.user_id JOIN welmity_admin.roles r ON r.id=u.role_id
 WHERE s.token_hash=current_setting('welmity.register_session',true) AND s.expires_at>clock_timestamp()
  AND u.id::text=current_setting('welmity.whatsapp_actor',true) AND u.active AND NOT u.qa_account
  AND NOT u.must_change_password AND NOT r.is_owner FOR SHARE OF s,u,r;
 rights:=welmity_admin.wa_ems_rights_v1(who);
 IF (k=ANY(rights)) IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
 IF k IN ('whatsapp-operations.stop','whatsapp-operations.reduce_budget','whatsapp-operations.limits',
  'whatsapp-operations.resume','whatsapp-operations.increase_budget','whatsapp-live-templates.disable',
  'whatsapp-live-templates.enable','whatsapp-live-templates.submit','whatsapp-live-contacts.grant',
  'whatsapp-live-contacts.reinstate','whatsapp-live-contacts.restore') AND fresh IS NOT TRUE
 THEN RAISE insufficient_privilege; END IF;
 IF k IN ('whatsapp-inbox.reply','whatsapp-inbox.initiate','whatsapp-inbox.attach','whatsapp-inbox.forward','whatsapp-live-contacts.start')
 AND (NOT 'whatsapp-inbox.send'=ANY(rights) OR welmity_admin.staff_delivery_v1() IS NOT TRUE)
 THEN RAISE insufficient_privilege; END IF;
 IF page IN ('whatsapp-inbox','whatsapp-live-contacts') THEN
  -- Specific RPCs also authorize the requested wide/assigned key and check both
  -- ends of a forward. An action key alone never selects a wider record set.
  scope_key:=CASE WHEN page='whatsapp-live-contacts' THEN 'whatsapp-live-contacts.view'
   WHEN k IN ('whatsapp-inbox.assigned','whatsapp-inbox.all') THEN k
   WHEN 'whatsapp-inbox.all'=ANY(rights) THEN 'whatsapp-inbox.all' ELSE 'whatsapp-inbox.assigned' END;
  IF welmity_admin.rbac_staff_scope_v1(scope_key) IS NULL THEN RAISE insufficient_privilege; END IF;
  -- Preserve 2I's platform stop on non-read operations; never consult a role plan.
  IF k NOT IN ('whatsapp-inbox.all','whatsapp-inbox.assigned','whatsapp-inbox.media','whatsapp-inbox.download',
   'whatsapp-live-contacts.view','whatsapp-live-contacts.profile','whatsapp-live-contacts.phone')
   AND NOT EXISTS(SELECT FROM welmity_admin.whatsapp_live_inbox_control WHERE singleton AND enabled AND staff_read_enabled)
  THEN RAISE insufficient_privilege; END IF;
 END IF;
 RETURN who;
END $$;
REVOKE ALL ON FUNCTION welmity_admin.wa_daily_staff(text) FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;

-- Assignment never grants access. Validate the destination independently of
-- the assigner; an all-records reader need not also hold assigned-only access.
CREATE FUNCTION welmity_admin.wa_ems_assignee_v1(person uuid) RETURNS boolean
LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 SELECT (welmity_admin.wa_ems_rights_v1(person) && ARRAY['whatsapp-inbox.assigned','whatsapp-inbox.all']) IS TRUE
$$;
REVOKE ALL ON FUNCTION welmity_admin.wa_ems_assignee_v1(uuid) FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;

CREATE OR REPLACE FUNCTION welmity_admin.whatsapp_live_assignment_eligible(p_user uuid)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF welmity_admin.whatsapp_live_owner() IS NOT TRUE THEN RETURN false; END IF;
 RETURN EXISTS(SELECT FROM welmity_admin.users u JOIN welmity_admin.roles r ON r.id=u.role_id
  WHERE u.id=p_user AND u.active AND NOT u.must_change_password AND r.is_owner)
  OR welmity_admin.wa_ems_assignee_v1(p_user);
END $$;
REVOKE ALL ON FUNCTION welmity_admin.whatsapp_live_assignment_eligible(uuid) FROM PUBLIC,anon,authenticated,service_role;

-- Replace only the destination policy, not the revision, confirmation,
-- assignee-change, actor, audit or conversation checks in the two callers.
DO $targets$
DECLARE fn regprocedure; body text; expected integer; old_test text:=
 'p.assignable AND p.plan_read_assigned AND p.staff_read_revision=p.revision';
BEGIN
 FOREACH fn IN ARRAY ARRAY['welmity_admin.wa_daily(text,jsonb)'::regprocedure,
  'welmity_admin.whatsapp_live_assignment_guard()'::regprocedure] LOOP
  SELECT pg_get_functiondef(oid) INTO STRICT body FROM pg_proc WHERE oid=fn AND prosecdef AND proowner=current_user::regrole;
  expected:=CASE WHEN fn='welmity_admin.wa_daily(text,jsonb)'::regprocedure THEN 2 ELSE 1 END;
  IF expected=1 THEN
   IF cardinality(string_to_array(body,'IF new.assigned_to IS NULL OR (tg_op='))<>2 THEN RAISE EXCEPTION 'Unexpected unassignment guard'; END IF;
   body:=replace(body,'IF new.assigned_to IS NULL OR (tg_op=',$guard$IF tg_op='UPDATE' AND old.assigned_to IS NOT NULL AND new.assigned_to IS NULL
    AND (current_setting('transaction_isolation')<>'read committed' OR welmity_admin.whatsapp_live_owner() IS NOT TRUE)
   THEN RAISE insufficient_privilege; END IF;
   IF new.assigned_to IS NULL OR (tg_op=$guard$);
  END IF;
  IF cardinality(string_to_array(body,old_test))<>expected+1 OR position('whatsapp-inbox.reassign' in body)=0
   OR position('FOR SHARE OF u,r,p' in body)=0 THEN RAISE EXCEPTION 'Unexpected assignment policy %',fn; END IF;
  body:=replace(body,' JOIN welmity_admin.whatsapp_live_role_permissions p ON p.role_id=u.role_id','');
  body:=replace(body,' JOIN welmity_admin.whatsapp_live_role_permissions p ON p.role_id=r.id','');
  body:=replace(body,old_test,'welmity_admin.wa_ems_assignee_v1(u.id)');
  body:=replace(body,$old$ AND (NOT 'pages.explicit'=ANY(r.permissions) OR 'page:whatsapp-assigned.open'=ANY(r.permissions))$old$,'');
  body:=replace(body,'FOR SHARE OF u,r,p','FOR SHARE OF u,r');
  IF position('whatsapp_live_role_permissions' in body)>0 OR position('page:whatsapp-assigned.open' in body)>0
   THEN RAISE EXCEPTION 'Residual destination plan %',fn; END IF;
  EXECUTE body;
 END LOOP;
END $targets$;

-- Keep the existing record predicates, row locks, retention, conversion,
-- personal checkpoints and audit writes. Replace only the rights projection.
DO $actions$
DECLARE fn regprocedure; body text; prefix text; suffix text; actor text; projection text;
BEGIN
 FOR fn,actor,suffix IN SELECT * FROM (VALUES
  ('welmity_admin.inbox_personal_v1(boolean,uuid[],text,uuid,boolean)'::regprocedure,'u',',
  statement_timestamp()-make_interval(days=>i.retention_days) INTO STRICT rights,cutoff'),
  ('welmity_admin.inbox_lifecycle_v1(boolean,text,uuid,integer,text,uuid,text,integer)'::regprocedure,'u',' INTO STRICT rights'),
  ('welmity_admin.whatsapp_live_convert_unknown_staff(uuid,integer,text,text,text,uuid,boolean)'::regprocedure,'x',' INTO STRICT rights')
 ) AS policies(proc_id,alias_name,tail) LOOP
  SELECT pg_get_functiondef(oid) INTO STRICT body FROM pg_proc WHERE oid=fn AND prosecdef AND proowner=current_user::regrole;
  body:=replace(body,E'\r\n',E'\n'); suffix:=replace(suffix,E'\r\n',E'\n');
  prefix:=CASE WHEN actor='x' THEN 'SELECT ARRAY(SELECT k FROM unnest(welmity_admin.delegated_rights_v1(x.id,r.permissions))'
   ELSE 'SELECT ARRAY(SELECT p FROM unnest(welmity_admin.delegated_rights_v1(u.id,r.permissions))' END;
  IF cardinality(string_to_array(body,prefix))<>2 OR cardinality(string_to_array(body,suffix))<>2
   OR position('rbac_staff_scope_v1(required_key)' in body)=0 THEN RAISE EXCEPTION 'Unexpected rights projection %',fn; END IF;
  projection:=prefix||split_part(split_part(body,prefix,2),suffix,1);
  IF position('staff_permission_terms' in projection)=0 OR position(';' in projection)>0
   THEN RAISE EXCEPTION 'Unexpected permission terms %',fn; END IF;
  EXECUTE replace(body,projection,'SELECT coalesce(welmity_admin.wa_ems_rights_v1('||actor||'.id),ARRAY[]::text[])');
 END LOOP;
END $actions$;

-- Campaign records are not inbox conversations. Never infer tenant, workspace,
-- duty or material access from inbox.all. Keep the Owner-only execution ceiling.
DO $campaign$
DECLARE body text; prefix text:='CROSS JOIN LATERAL (SELECT ARRAY(SELECT p FROM (';
 tail text:=' rights) a'; projection text;
BEGIN
 SELECT pg_get_functiondef(oid) INTO STRICT body FROM pg_proc
 WHERE oid='welmity_admin.wc_right(uuid,uuid,text)'::regprocedure AND prosecdef AND proowner=current_user::regrole;
 IF cardinality(string_to_array(body,prefix))<>2 OR cardinality(string_to_array(body,tail))<>2
  OR position('wc_workspace' in body)=0 OR position('r.is_owner AND u.id=tenant' in body)=0
  OR position($guard$k NOT IN ('launch','schedule','resume','release','configure')$guard$ in body)=0
 THEN RAISE EXCEPTION 'Unexpected campaign policy'; END IF;
 projection:=prefix||split_part(split_part(body,prefix,2),tail,1);
 IF position('delegated_rights_v1' in projection)=0 OR position(';' in projection)>0 THEN RAISE EXCEPTION 'Unknown campaign projection'; END IF;
 body:=replace(body,projection,'CROSS JOIN LATERAL (SELECT welmity_admin.wa_ems_rights_v1(u.id)');
 EXECUTE replace(body,'w.expires>statement_timestamp()','w.expires>clock_timestamp()');
END $campaign$;

-- The assigned route authenticates the complete returned row in its existing
-- review ticket. Recompute the stamp at review, reserve and handoff, never from
-- client input. Leave proof-only settlement available after revocation.
DO $dispatch$
DECLARE body text; needle text:=$old$RETURN jsonb_build_object('mime',upload.mime,'size',upload.size_bytes,'phone_ciphertext',rec.phone_ciphertext$old$;
BEGIN
 SELECT pg_get_functiondef(oid) INTO STRICT body FROM pg_proc
 WHERE oid='welmity_admin.wa_daily_message(text,text,jsonb)'::regprocedure AND prosecdef AND proowner=current_user::regrole;
 IF cardinality(string_to_array(body,needle))<>2 OR position('wa_daily_staff(k)' in body)=0
  OR position('rbac_staff_scope_v1' in body)=0 OR position('wa_daily_cost' in body)=0 OR position('settlement_hash' in body)=0
 THEN RAISE EXCEPTION 'Unexpected dispatch policy'; END IF;
 -- A wait on a conversation, upload or reservation may span a term boundary.
 EXECUTE replace(body,needle,$recheck$IF welmity_admin.wa_daily_staff(k) IS DISTINCT FROM who
  OR welmity_admin.wa_daily_staff(CASE WHEN wide THEN 'whatsapp-inbox.all' ELSE 'whatsapp-inbox.assigned' END) IS DISTINCT FROM who
  OR (b ? 'source' AND welmity_admin.wa_daily_staff('whatsapp-inbox.forward') IS DISTINCT FROM who)
 THEN RAISE insufficient_privilege; END IF;
 $recheck$||needle||$stamp$,
  'authorization', (SELECT jsonb_build_array(u.role_id,scope.version,d.revision)
    FROM welmity_admin.users u JOIN welmity_admin.business_role_scope scope ON scope.role_id=u.role_id
    LEFT JOIN welmity_admin.administrator_appointments d ON d.employee=u.id AND d.appointed
    WHERE u.id=who AND scope.approved AND NOT scope.archived)$stamp$);
END $dispatch$;
COMMIT;