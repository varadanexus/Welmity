-- REVIEW ONLY. Not an active migration. Owner cutover: maintenance, drain old writers,
-- review this transaction on the 151 baseline, deploy matching handlers, then reopen.
-- No blanket conversion. Approved roles retain their legacy gates; pending roles keep
-- their existing permissions and are not activated. Owner Save explicitly adopts reads.
-- Never run old application writers against adopted roles. Roll back app and DB together.
BEGIN;
SET LOCAL search_path=pg_catalog,welmity_admin,pg_temp;
SET LOCAL lock_timeout='5s';
DO $$ BEGIN
 IF current_database()<>'postgres' OR current_user<>'postgres' OR pg_is_in_recovery()
 OR current_setting('server_version_num')::integer NOT BETWEEN 170000 AND 179999
 OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7709920285411005668'
 OR (SELECT count(*) FROM supabase_migrations.schema_migrations)<>151
 OR (SELECT max(version) FROM supabase_migrations.schema_migrations) IS DISTINCT FROM '20261226180700'
 OR NOT EXISTS(SELECT FROM pg_roles WHERE rolname='welmity_admin_runtime' AND NOT rolsuper AND NOT rolbypassrls)
 OR to_regprocedure('welmity_admin.business_role_change(uuid,uuid,text)') IS NULL
 OR to_regprocedure('welmity_admin.wa_daily_staff(text)') IS NULL
 OR to_regprocedure('welmity_admin.whatsapp_live_staff_actor()') IS NULL
 OR NOT EXISTS(SELECT FROM pg_trigger WHERE tgrelid='welmity_admin.roles'::regclass AND tgname='business_role' AND tgenabled IN ('O','A'))
 THEN RAISE EXCEPTION 'Unexpected WELMITY baseline'; END IF;
END $$;
SELECT pg_advisory_xact_lock(784392613);
SELECT pg_advisory_xact_lock(28410,77);
-- Compatibility marker only, never a grant. The live role remains the only grant source.
ALTER TABLE welmity_admin.business_role_scope ADD COLUMN role_reads boolean NOT NULL DEFAULT false;
ALTER TABLE welmity_admin.business_role_scope ADD COLUMN catalog_defaults boolean NOT NULL DEFAULT false;

CREATE FUNCTION welmity_admin.rbac_adopt_v1(target uuid,reads boolean,catalogs boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid; enable_reads boolean; enable_catalogs boolean;
BEGIN
 PERFORM pg_advisory_xact_lock(784392613);
 SELECT u.id INTO STRICT actor FROM welmity_admin.sessions s JOIN welmity_admin.users u ON u.id=s.user_id JOIN welmity_admin.roles r ON r.id=u.role_id
 WHERE s.token_hash=current_setting('welmity.register_session',true) AND s.expires_at>clock_timestamp() AND s.created_at>=clock_timestamp()-interval '10 minutes'
 AND u.active AND NOT u.must_change_password AND NOT u.qa_account AND r.is_owner FOR SHARE OF s,u,r;
 PERFORM 1 FROM welmity_admin.roles r WHERE r.id=target AND NOT r.is_owner AND NOT EXISTS(SELECT FROM welmity_admin.users q WHERE q.role_id=r.id AND q.qa_account) FOR UPDATE;
 IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
 IF reads IS NULL OR catalogs IS NULL OR NOT (reads OR catalogs) THEN RAISE invalid_parameter_value; END IF;
 SELECT reads AND NOT role_reads,catalogs AND NOT catalog_defaults INTO enable_reads,enable_catalogs
 FROM welmity_admin.business_role_scope WHERE role_id=target AND approved AND NOT archived FOR UPDATE;
 IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
 IF NOT (enable_reads OR enable_catalogs) THEN RETURN; END IF;
 UPDATE welmity_admin.business_role_scope SET role_reads=role_reads OR enable_reads,catalog_defaults=catalog_defaults OR enable_catalogs,version=gen_random_uuid()
 WHERE role_id=target AND approved AND NOT archived;
 IF NOT FOUND THEN RAISE serialization_failure; END IF;
 INSERT INTO welmity_admin.audit(actor_id,module,action,target,access_change) VALUES(actor,'roles','business_read_cutover',target::text,jsonb_build_object('whatsapp',enable_reads,'catalogs',enable_catalogs));
END $$;

-- Only ordinary, non-privileged grants. No management, communications, protected
-- accounts, individual overrides, scoped administrators or editing occupied roles.
-- Shared by role saves and both stages of invitation authorization. No table access.
CREATE FUNCTION welmity_admin.rbac_ordinary_v1(grants text[],rights text[]) RETURNS boolean
LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE k text; resource text; verb text; area text; page text; restricted boolean;
BEGIN
 IF (grants<@rights) IS NOT TRUE OR array_position(rights,NULL) IS NOT NULL OR array_position(grants,NULL) IS NOT NULL THEN RETURN false;END IF;
 restricted:='pages.explicit'=ANY(grants);
 IF cardinality(grants)>0 AND 'pages.explicit'=ANY(rights) AND NOT restricted THEN RETURN false;END IF;
 FOREACH k IN ARRAY grants LOOP
  IF k='pages.explicit' THEN CONTINUE;END IF;
  IF k LIKE 'page:%' THEN
   IF NOT restricted OR k !~ '^page:(hospitals/(hospitals|hospital-credentials|hospital-commercial)|doctors/(doctors|doctor-credentials|doctor-affiliations|doctor-schedules|doctor-commercial)|treatments/treatments|patients/(cases|patient-cases|enquiries)|referrals/referrals|pricing/(packages|treatment-pricing)|website/(cms|media|seo)|governance/(audit|settings)|amity-ai/amity-(analytics|conversion|engagement|personality|knowledge|languages|performance)|contact-directory/directory-business|leads/leads-(overview|all|patients|hospitals|referrals|concierge|others|new|mine|followups|pipeline|closed|assignments|reports|activity|settings))[.]open$' THEN RETURN false;END IF;
   CONTINUE;
  END IF;
  -- These registered actions have no independent page in actionPages.
  IF k IN ('dashboard.read','retention.publish') THEN CONTINUE;END IF;
  IF k IN ('cases.view_assigned','cases.view_all','cases.assign','cases.update') THEN
   IF NOT (grants && ARRAY['cases.view_assigned','cases.view_all']) OR (restricted AND NOT 'page:patients/patient-cases.open'=ANY(grants)) THEN RETURN false;END IF;
   CONTINUE;
  END IF;
  IF k !~ '^[a-z][a-z0-9-]*[.][a-z_]+$' THEN RETURN false;END IF;
  resource:=split_part(k,'.',1);verb:=split_part(k,'.',2);
  IF resource='leads' THEN
   IF verb NOT IN ('read','write','view_all','view_assigned','assign','reassign','update','followups','notes','convert','reports','audit','settings')
    OR NOT (grants && ARRAY['leads.view_all','leads.view_assigned']) OR (verb='reassign' AND NOT 'leads.assign'=ANY(grants))
    OR (verb='write' AND NOT 'leads.read'=ANY(grants)) THEN RETURN false;END IF;
   IF restricted THEN
    page:=CASE verb WHEN 'assign' THEN 'assignments' WHEN 'audit' THEN 'activity' WHEN 'reports' THEN 'reports' WHEN 'settings' THEN 'settings' WHEN 'followups' THEN 'followups' END;
    IF page IS NOT NULL AND NOT ('page:leads/leads-'||page||'.open')=ANY(grants) THEN RETURN false;END IF;
    IF verb IN ('view_all','view_assigned') AND NOT EXISTS(SELECT FROM unnest(grants) g WHERE g ~ '^page:leads/leads-(mine|overview|followups|pipeline|closed)[.]open$' OR (verb='view_all' AND g ~ '^page:leads/leads-(all|patients|hospitals|referrals|concierge|others|new)[.]open$')) THEN RETURN false;END IF;
   END IF;
   CONTINUE;
  END IF;
  area:=CASE WHEN resource IN ('hospitals','hospital-credentials','hospital-commercial') THEN 'hospitals'
   WHEN resource IN ('doctors','doctor-credentials','doctor-affiliations','doctor-schedules','doctor-commercial') THEN 'doctors'
   WHEN resource IN ('treatments','referrals') THEN resource WHEN resource IN ('cms','media','seo') THEN 'website'
   WHEN resource IN ('audit','settings') THEN 'governance' WHEN resource IN ('enquiries','cases') THEN 'patients'
   WHEN resource IN ('packages','treatment-pricing') THEN 'pricing' WHEN resource='directory-business' THEN 'contact-directory'
   WHEN resource ~ '^amity-(analytics|conversion|engagement|personality|knowledge|languages|performance)$' THEN 'amity-ai' END;
  IF area IS NULL OR verb NOT IN ('read','write','verify','publish') OR NOT (resource||'.read')=ANY(grants)
   OR (verb IN ('verify','publish') AND NOT (resource||'.write')=ANY(grants))
   OR (restricted AND NOT ('page:'||area||'/'||resource||'.open')=ANY(grants)) THEN RETURN false;END IF;
 END LOOP;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION welmity_admin.rbac_ordinary_v1(text[],text[]) FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;

-- Change only the delegated target predicate, both at issue and at redemption.
-- Leave the Owner branch, account/version binding, delivery and token lifecycle intact.
DO $invite$
DECLARE fn regprocedure; body text; replacement text; issuer_role text; ceiling text;
 original constant text:=$old$NOT EXISTS(SELECT FROM unnest(r.permissions) k WHERE k ~ '^(users|roles|staff_|org_|page:|account[.]|portal-accounts)')$old$;
BEGIN
 FOREACH fn IN ARRAY ARRAY['welmity_admin.staff_invitation_manage(text,uuid,uuid,text,timestamptz)'::regprocedure,
                           'welmity_admin.staff_invitation_valid(text,text)'::regprocedure] LOOP
  SELECT pg_get_functiondef(p.oid) INTO STRICT body FROM pg_proc p WHERE p.oid=fn AND p.prosecdef AND p.proowner=current_user::regrole;
  IF array_length(string_to_array(body,original),1) IS DISTINCT FROM 2 OR position('page:administration/users.open' in body)=0
   OR position('users.invite' in body)=0 OR position('staff_permission_terms' in body)=0 THEN RAISE EXCEPTION 'Unexpected invitation policy: %',fn;END IF;
  IF fn='welmity_admin.staff_invitation_valid(text,text)'::regprocedure THEN
   issuer_role:='authority.id';ceiling:='authority.permissions';
  ELSE
   issuer_role:='own_role';ceiling:='rights';
  END IF;
  replacement:=format($new$(NOT b.catalog_defaults AND NOT b.role_reads
   AND EXISTS(SELECT FROM welmity_admin.business_role_scope issuer_scope WHERE issuer_scope.role_id=%1$s AND issuer_scope.approved AND NOT issuer_scope.archived)
   AND NOT EXISTS(SELECT FROM welmity_admin.users protected WHERE protected.role_id=%1$s AND protected.qa_account)
   AND welmity_admin.rbac_ordinary_v1(r.permissions,%2$s))$new$,issuer_role,ceiling);
  EXECUTE replace(body,original,replacement);
 END LOOP;
END $invite$;

CREATE FUNCTION welmity_admin.rbac_save_v1(target uuid,expected uuid,title text,requested text[],operation text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid; own uuid; rights text[]; previous text[]:='{}'; result uuid;
BEGIN
 PERFORM pg_advisory_xact_lock(784392613); PERFORM pg_advisory_xact_lock(28410,77);
 IF current_setting('transaction_isolation')<>'read committed' OR operation IS NULL OR operation NOT IN ('create','edit','duplicate') OR requested IS NULL OR title IS NULL OR length(trim(title)) NOT BETWEEN 2 AND 80 THEN RAISE insufficient_privilege;END IF;
 SELECT u.id,r.id,r.permissions INTO STRICT actor,own,rights FROM welmity_admin.sessions s JOIN welmity_admin.users u ON u.id=s.user_id JOIN welmity_admin.roles r ON r.id=u.role_id
 WHERE s.token_hash=current_setting('welmity.register_session',true) AND s.expires_at>clock_timestamp() AND s.created_at>=clock_timestamp()-interval '10 minutes'
 AND u.active AND NOT u.must_change_password AND NOT u.qa_account AND NOT r.is_owner AND NOT EXISTS(SELECT FROM welmity_admin.staff_permission_terms WHERE user_id=u.id)
  AND (NOT 'pages.explicit'=ANY(r.permissions) OR 'page:administration/roles.open'=ANY(r.permissions))
  AND r.permissions @> ARRAY['roles.read','roles.'||operation]
  AND NOT EXISTS(SELECT FROM welmity_admin.users q WHERE q.role_id=r.id AND q.qa_account)
  AND EXISTS(SELECT FROM welmity_admin.business_role_scope b WHERE b.role_id=r.id AND b.approved AND NOT b.archived FOR SHARE)
  FOR SHARE OF s,u,r;
 IF operation='create' THEN
  IF target IS NOT NULL OR expected IS NOT NULL THEN RAISE insufficient_privilege;END IF;
 ELSE
  SELECT r.permissions INTO STRICT previous FROM welmity_admin.roles r JOIN welmity_admin.business_role_scope b ON r.id=b.role_id
  WHERE r.id=target AND r.id<>own AND NOT r.is_owner AND b.version=expected AND b.approved AND NOT b.archived AND NOT b.catalog_defaults AND NOT b.role_reads
  AND NOT EXISTS(SELECT FROM welmity_admin.users q WHERE q.role_id=r.id AND (q.qa_account OR operation='edit')) FOR UPDATE OF r,b;
  IF operation='duplicate' AND requested IS DISTINCT FROM previous AND NOT (cardinality(previous)=0 AND requested=ARRAY['pages.explicit'] AND 'pages.explicit'=ANY(rights)) THEN RAISE insufficient_privilege;END IF;
 END IF;
 -- Never let a narrower editor take over a broader role, even to replace its grants.
 IF NOT welmity_admin.rbac_ordinary_v1(previous,rights) OR NOT welmity_admin.rbac_ordinary_v1(requested,rights)
 OR ('pages.explicit'=ANY(rights) AND NOT 'pages.explicit'=ANY(requested)) THEN RAISE insufficient_privilege;END IF;
 IF operation='edit' THEN
  UPDATE welmity_admin.roles SET name=title,permissions=requested WHERE id=target AND NOT is_owner RETURNING id INTO STRICT result;
 ELSE
  INSERT INTO welmity_admin.roles(name,permissions) VALUES(title,requested) RETURNING id INTO STRICT result;
 END IF;
 UPDATE welmity_admin.business_role_scope SET approved=true,version=gen_random_uuid() WHERE role_id=result AND NOT approved AND NOT archived;
 IF NOT FOUND THEN RAISE serialization_failure;END IF;
 INSERT INTO welmity_admin.audit(actor_id,module,action,target) VALUES(actor,'roles','business_delegated_save',result::text);
 RETURN result;
END $$;

-- NULL = legacy release path only. An adopted role never falls back to legacy
-- authorization after revocation. Global contact/inbox safety stops remain binding.
CREATE FUNCTION welmity_admin.rbac_staff_scope_v1(required_key text) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 WITH principal AS (
  SELECT r.id,b.role_reads,ARRAY(SELECT k FROM unnest(r.permissions) k WHERE k IS NOT NULL AND NOT EXISTS(
   SELECT FROM welmity_admin.staff_permission_terms t WHERE t.user_id=u.id AND t.permission=k AND t.effect='deny' AND t.starts_at<=statement_timestamp() AND t.ends_at>statement_timestamp())) rights
  FROM welmity_admin.sessions s JOIN welmity_admin.users u ON u.id=s.user_id JOIN welmity_admin.roles r ON r.id=u.role_id JOIN welmity_admin.business_role_scope b ON b.role_id=r.id
  WHERE current_setting('transaction_isolation')='read committed' AND s.token_hash=current_setting('welmity.register_session',true) AND u.id::text=current_setting('welmity.whatsapp_actor',true)
  AND s.expires_at>statement_timestamp() AND u.active AND NOT u.must_change_password AND NOT u.qa_account AND NOT r.is_owner AND NOT b.archived AND (NOT b.role_reads OR b.approved)
  AND EXISTS(SELECT FROM welmity_admin.whatsapp_live_inbox_control WHERE singleton AND enabled AND (b.role_reads OR staff_read_enabled))
  AND EXISTS(SELECT FROM welmity_admin.whatsapp_live_release_control WHERE singleton AND master_enabled AND real_contacts_enabled)
  AND (b.role_reads OR EXISTS(SELECT FROM welmity_admin.whatsapp_live_role_permissions p WHERE p.role_id=r.id AND p.assignable AND p.plan_read_assigned AND p.staff_read_revision=p.revision))
  AND (NOT 'pages.explicit'=ANY(r.permissions) OR NOT EXISTS(SELECT FROM welmity_admin.staff_permission_terms t WHERE t.user_id=u.id AND t.permission='pages.explicit' AND t.effect='deny' AND t.starts_at<=statement_timestamp() AND t.ends_at>statement_timestamp()))
 ) SELECT CASE WHEN role_reads THEN 'role' ELSE 'legacy' END FROM principal
 WHERE EXISTS(SELECT FROM (VALUES ('whatsapp-live-contacts.view','page:whatsapp/whatsapp-live-contacts.open'),('whatsapp-inbox.all','page:whatsapp/whatsapp-inbox.open'),('whatsapp-inbox.assigned','page:whatsapp/whatsapp-inbox.open')) v(k,page)
  WHERE (required_key IS NULL OR required_key=k) AND k=ANY(rights) AND (NOT 'pages.explicit'=ANY(rights) OR (page=ANY(rights) AND (k<>'whatsapp-inbox.assigned' OR 'page:whatsapp-assigned.open'=ANY(rights)))))
$$;
REVOKE ALL ON FUNCTION welmity_admin.rbac_staff_scope_v1(text) FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;
CREATE FUNCTION welmity_admin.rbac_read_v1() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT CASE welmity_admin.rbac_staff_scope_v1(NULL) WHEN 'role' THEN true WHEN 'legacy' THEN NULL::boolean ELSE false END
$$;
REVOKE ALL ON FUNCTION welmity_admin.rbac_read_v1(),welmity_admin.rbac_adopt_v1(uuid,boolean,boolean),welmity_admin.rbac_save_v1(uuid,uuid,text,text[],text) FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;
GRANT EXECUTE ON FUNCTION welmity_admin.rbac_read_v1(),welmity_admin.rbac_adopt_v1(uuid,boolean,boolean),welmity_admin.rbac_save_v1(uuid,uuid,text,text[],text) TO welmity_admin_runtime;

-- Preserve the installed daily contract byte-for-byte outside its read-plan check.
-- Reject drift rather than attempting to patch an unknown function definition.
DO $patch$
DECLARE body text; original text; replacement text;
BEGIN
 SELECT pg_get_functiondef(p.oid) INTO STRICT body FROM pg_proc p WHERE p.oid='welmity_admin.wa_daily_staff(text)'::regprocedure AND p.prosecdef;
 original:=$old$IF page='whatsapp-inbox' OR page='whatsapp-live-contacts' THEN$old$;
 replacement:=$new$IF k IN ('whatsapp-inbox.all','whatsapp-inbox.assigned','whatsapp-inbox.media','whatsapp-inbox.download','whatsapp-live-contacts.view','whatsapp-live-contacts.profile') AND welmity_admin.rbac_read_v1() IS NOT NULL THEN
  IF welmity_admin.rbac_staff_scope_v1(CASE WHEN page='whatsapp-live-contacts' THEN 'whatsapp-live-contacts.view' WHEN k IN ('whatsapp-inbox.all','whatsapp-inbox.assigned') THEN k ELSE NULL END) IS DISTINCT FROM 'role' THEN RAISE insufficient_privilege;END IF;
  PERFORM 1 FROM welmity_admin.whatsapp_live_inbox_control i CROSS JOIN welmity_admin.whatsapp_live_release_control l
   WHERE i.singleton AND l.singleton AND i.enabled AND l.master_enabled AND l.real_contacts_enabled FOR SHARE OF i,l;
  IF NOT FOUND THEN RAISE insufficient_privilege;END IF;
 ELSIF page='whatsapp-inbox' OR page='whatsapp-live-contacts' THEN$new$;
 IF array_length(string_to_array(body,original),1) IS DISTINCT FROM 2 OR position('welmity.register_session' in body)=0 OR position('p.plan_send_freeform' in body)=0 OR position('p.plan_manage_assigned' in body)=0 OR position('staff_permission_terms' in body)=0 THEN RAISE EXCEPTION 'Unexpected daily authorization definition';END IF;
 EXECUTE replace(body,original,replacement);
END $patch$;

-- Same assignment, consent, retention and read audit for both record scopes.
CREATE FUNCTION welmity_admin.rbac_inbox_scoped_v1(cid uuid,wide boolean,legacy_assigned boolean) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE who uuid; result jsonb;
BEGIN
 PERFORM pg_advisory_xact_lock(28410,77);
 IF wide IS NULL THEN RAISE insufficient_privilege;END IF;
 who:=welmity_admin.wa_daily_staff(CASE WHEN wide THEN 'whatsapp-inbox.all' ELSE 'whatsapp-inbox.assigned' END);
 IF who IS NULL OR NOT coalesce(welmity_admin.rbac_staff_scope_v1(CASE WHEN wide THEN 'whatsapp-inbox.all' ELSE 'whatsapp-inbox.assigned' END)='role'
  OR (legacy_assigned AND NOT wide AND welmity_admin.rbac_staff_scope_v1('whatsapp-inbox.assigned')='legacy'),false) THEN RAISE insufficient_privilege;END IF;
 IF cid IS NULL THEN
  SELECT jsonb_build_object('items',coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.updated_at DESC,x.id),'[]'::jsonb)) INTO result FROM (
   SELECT c.id,r.reference,r.category,c.status,c.updated_at FROM welmity_admin.whatsapp_live_conversations c JOIN welmity_admin.whatsapp_live_recipients r ON r.id=c.recipient_id
   WHERE (wide OR c.assigned_to=who) AND c.recycled IS NULL AND r.recycled IS NULL AND c.status<>'archived' AND NOT r.archived AND r.consent_state='granted' ORDER BY c.updated_at DESC,c.id LIMIT 101)x;
 ELSE
  SELECT jsonb_build_object('conversation',jsonb_build_object('id',c.id,'revision',c.revision,'assigned',c.assigned_to IS NOT NULL,'status',c.status,'updated_at',c.updated_at,'reference',r.reference,'category',r.category),
   'messages',coalesce((SELECT jsonb_agg(to_jsonb(m) ORDER BY m.occurred_at DESC,m.id DESC) FROM (
    SELECT id,direction,provider_message_sid,dispatch_request_id,body_ciphertext,key_fingerprint,occurred_at,content_removed_at FROM welmity_admin.whatsapp_live_messages
    WHERE conversation_id=cid AND recycled IS NULL AND created_at>clock_timestamp()-make_interval(days=>(SELECT retention_days FROM welmity_admin.whatsapp_live_inbox_control WHERE singleton)) ORDER BY occurred_at DESC,id DESC LIMIT 101)m),'[]'::jsonb)) INTO result
  FROM welmity_admin.whatsapp_live_conversations c JOIN welmity_admin.whatsapp_live_recipients r ON r.id=c.recipient_id WHERE c.id=cid AND (wide OR c.assigned_to=who) AND c.recycled IS NULL AND r.recycled IS NULL AND c.status<>'archived' AND NOT r.archived AND r.consent_state='granted' FOR SHARE OF c,r;
 END IF;
 IF result IS NOT NULL THEN INSERT INTO welmity_admin.whatsapp_live_staff_read_events(actor_id,conversation_id) VALUES(who,cid);END IF;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION welmity_admin.rbac_inbox_scoped_v1(uuid,boolean,boolean) FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;
CREATE FUNCTION welmity_admin.rbac_inbox_v1(cid uuid,wide boolean) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 SELECT welmity_admin.rbac_inbox_scoped_v1(cid,wide,false)
$$;
REVOKE ALL ON FUNCTION welmity_admin.rbac_inbox_v1(uuid,boolean) FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;
GRANT EXECUTE ON FUNCTION welmity_admin.rbac_inbox_v1(uuid,boolean) TO welmity_admin_runtime;
-- Replace in place: no callable copy of the old plan-only authorization remains.
CREATE OR REPLACE FUNCTION welmity_admin.whatsapp_live_staff_actor() RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT CASE WHEN welmity_admin.rbac_staff_scope_v1('whatsapp-inbox.assigned') IS NOT NULL THEN current_setting('welmity.whatsapp_actor',true)::uuid END
$$;
CREATE OR REPLACE FUNCTION welmity_admin.whatsapp_live_staff_navigation() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT welmity_admin.rbac_staff_scope_v1(NULL) IS NOT NULL
$$;
CREATE OR REPLACE FUNCTION welmity_admin.whatsapp_live_staff_threads() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(28410,77);
 IF welmity_admin.whatsapp_live_staff_actor() IS NULL THEN RETURN NULL;END IF;
 RETURN welmity_admin.rbac_inbox_scoped_v1(NULL,false,true);
END $$;
CREATE OR REPLACE FUNCTION welmity_admin.whatsapp_live_staff_thread(p_conversation uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(28410,77);
 IF p_conversation IS NULL OR welmity_admin.whatsapp_live_staff_actor() IS NULL THEN RETURN NULL;END IF;
 RETURN welmity_admin.rbac_inbox_scoped_v1(p_conversation,false,true);
END $$;
REVOKE ALL ON FUNCTION welmity_admin.whatsapp_live_staff_actor() FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;
REVOKE ALL ON FUNCTION welmity_admin.whatsapp_live_staff_navigation(),welmity_admin.whatsapp_live_staff_threads(),welmity_admin.whatsapp_live_staff_thread(uuid) FROM PUBLIC,anon,authenticated,service_role;
COMMIT;