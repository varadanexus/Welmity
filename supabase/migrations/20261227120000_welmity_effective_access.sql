-- WELMITY gokdkwtgudroxvkmibmn • 158. Never edit installed migrations.
BEGIN;
SET LOCAL search_path=pg_catalog,pg_temp;
SET LOCAL lock_timeout='5s';
DO $$
BEGIN
 IF current_user<>'postgres' OR session_user<>'postgres' OR current_database()<>'postgres' OR pg_is_in_recovery()
 OR current_setting('server_version_num')::int NOT BETWEEN 170000 AND 179999
 OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7709920285411005668'
 OR (SELECT count(*) FROM supabase_migrations.schema_migrations)<>157
 OR (SELECT max(version) FROM supabase_migrations.schema_migrations) IS DISTINCT FROM '20261226181300'
 OR NOT EXISTS(SELECT FROM pg_roles WHERE rolname='welmity_admin_runtime' AND NOT rolsuper AND NOT rolbypassrls)
 THEN RAISE EXCEPTION 'Expected WELMITY migration 157'; END IF;
 PERFORM pg_advisory_xact_lock(784392613);
 PERFORM pg_advisory_xact_lock(28412,0);
 PERFORM pg_advisory_xact_lock(28410,77);
END $$;

-- v.sync_id is a column too. Rename only the PL/pgSQL variable in 157,
-- keeping the binding, authentication-template exclusion and audit intact.
DO $$
DECLARE body text;
BEGIN
 SELECT pg_get_functiondef(oid) INTO STRICT body FROM pg_proc
 WHERE oid='welmity_admin.wa_catalogue_read_v1(text,text,uuid,boolean)'::regprocedure
 AND prosecdef AND proowner=current_user::regrole;
 IF cardinality(string_to_array(body,'sync_id'))<>6 OR position('full_view boolean; sync_id uuid;' in body)=0
 THEN RAISE EXCEPTION 'Unexpected catalogue definition'; END IF;
 EXECUTE replace(body,'sync_id','latest_catalogue_event_id');
END $$;
-- Retain the existing primary handler (including old revisions). Additional
-- handlers are scoped to this conversation, not to an address prefix or role.
CREATE TABLE welmity_admin.wa_conversation_members (
 conversation uuid NOT NULL REFERENCES welmity_admin.whatsapp_live_conversations(id) ON DELETE CASCADE,
 employee uuid NOT NULL REFERENCES welmity_admin.users(id) ON DELETE CASCADE,
 PRIMARY KEY(conversation,employee)
);
CREATE INDEX wa_member_threads ON welmity_admin.wa_conversation_members(employee,conversation);
ALTER TABLE welmity_admin.wa_conversation_members ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON welmity_admin.wa_conversation_members FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;

CREATE FUNCTION welmity_admin.wa_member(cid uuid,person uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT FROM welmity_admin.wa_conversation_members m WHERE m.conversation=cid AND m.employee=person)
$$;
REVOKE ALL ON FUNCTION welmity_admin.wa_member(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;

-- Promotion to primary consumes the secondary membership. A later unassignment
-- cannot silently leave the former primary authorized by a duplicate row.
CREATE FUNCTION welmity_admin.wa_primary_member_v1() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 DELETE FROM welmity_admin.wa_conversation_members WHERE conversation=NEW.id AND employee=NEW.assigned_to;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION welmity_admin.wa_primary_member_v1() FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;
CREATE TRIGGER wa_primary_member_v1 AFTER UPDATE OF assigned_to ON welmity_admin.whatsapp_live_conversations
 FOR EACH ROW WHEN (NEW.assigned_to IS NOT NULL AND OLD.assigned_to IS DISTINCT FROM NEW.assigned_to)
 EXECUTE FUNCTION welmity_admin.wa_primary_member_v1();
-- Membership is only a row filter. Every caller still checks the live actor,
-- page, action and wide flag before accessing any conversation or message.
DO $$
DECLARE fn regprocedure; body text;
BEGIN
 FOR fn,body IN SELECT p.oid::regprocedure,pg_get_functiondef(p.oid) FROM pg_proc p
 WHERE p.pronamespace='welmity_admin'::regnamespace AND p.prosecdef AND p.proowner=current_user::regrole
 AND p.proname IN ('wa_daily','wa_daily_message','wa_activity_page_v1','wa_activity_history_v1','wa_pending_history_v1',
   'wa_catalogue_read_v1','workspace_threads_v1','workspace_threads_page_v1','workspace_history_v1','rbac_inbox_scoped_v1',
   'forward_source_v1','inbox_lifecycle_v1','inbox_personal_v1','whatsapp_live_convert_unknown_staff')
 LOOP
  body:=replace(body,'(wide OR c.assigned_to=who)','(wide OR c.assigned_to=who OR welmity_admin.wa_member(c.id,who))');
  body:=replace(body,'(wide OR assigned_to=who)','(wide OR assigned_to=who OR welmity_admin.wa_member(cid,who))');
  body:=replace(body,'(p_wide OR c.assigned_to=v_actor)','(p_wide OR c.assigned_to=v_actor OR welmity_admin.wa_member(c.id,v_actor))');
  EXECUTE body;
 END LOOP;
END $$;
-- No arbitrary membership lookups from the application role.
CREATE FUNCTION welmity_admin.wa_my_member(cid uuid) RETURNS boolean
LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 SELECT welmity_admin.wa_member(cid,welmity_admin.wa_daily_staff('whatsapp-inbox.assigned'))
$$;
REVOKE ALL ON FUNCTION welmity_admin.wa_my_member(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION welmity_admin.wa_my_member(uuid) TO welmity_admin_runtime;
CREATE FUNCTION welmity_admin.wa_assignments_v1(emp uuid,after_id uuid,chat uuid,expected integer,add_member boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid; wide boolean; rights text[]; item welmity_admin.whatsapp_live_conversations; result jsonb;
BEGIN
 PERFORM pg_advisory_xact_lock(28410,77);
 SELECT u.id INTO STRICT actor FROM welmity_admin.sessions s JOIN welmity_admin.users u ON u.id=s.user_id
 JOIN welmity_admin.roles r ON r.id=u.role_id WHERE s.token_hash=current_setting('welmity.register_session',true)
 AND s.expires_at>clock_timestamp() AND u.active AND NOT u.qa_account AND NOT u.must_change_password FOR SHARE OF s,u,r;
 SELECT r.is_owner INTO STRICT wide FROM welmity_admin.users u JOIN welmity_admin.roles r ON r.id=u.role_id WHERE u.id=actor;
 IF NOT wide THEN
  rights:=welmity_admin.wa_ems_rights_v1(actor);
  wide:='whatsapp-inbox.all'=ANY(rights);
  IF (rights && ARRAY['whatsapp-inbox.assign','whatsapp-inbox.reassign']) IS NOT TRUE
   OR (chat IS NOT NULL AND ((CASE WHEN add_member THEN 'whatsapp-inbox.assign' ELSE 'whatsapp-inbox.reassign' END)=ANY(rights)) IS NOT TRUE)
  THEN RAISE insufficient_privilege; END IF;
 END IF;
 IF welmity_admin.employee_target_v1(emp) IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
 PERFORM set_config('welmity.whatsapp_actor',actor::text,true);
 IF NOT EXISTS(SELECT FROM welmity_admin.users u JOIN welmity_admin.roles r ON r.id=u.role_id
   WHERE u.id=emp AND NOT u.qa_account AND NOT r.is_owner FOR SHARE OF u,r) THEN RAISE insufficient_privilege; END IF;
 IF chat IS NOT NULL THEN
  SELECT * INTO STRICT item FROM welmity_admin.whatsapp_live_conversations WHERE id=chat AND recycled IS NULL AND (wide OR assigned_to=actor OR welmity_admin.wa_member(chat,actor)) FOR UPDATE;
  IF add_member IS NULL OR item.revision IS DISTINCT FROM expected THEN RAISE serialization_failure; END IF;
  IF add_member THEN
   IF welmity_admin.wa_ems_assignee_v1(emp) IS NOT TRUE OR item.assigned_to=emp THEN RAISE insufficient_privilege; END IF;
   INSERT INTO welmity_admin.wa_conversation_members VALUES(chat,emp);
  ELSE
   DELETE FROM welmity_admin.wa_conversation_members WHERE conversation=chat AND employee=emp;
   IF NOT FOUND AND item.assigned_to IS DISTINCT FROM emp THEN RAISE serialization_failure; END IF;
  END IF;
  UPDATE welmity_admin.whatsapp_live_conversations SET revision=revision+1,updated_at=clock_timestamp(),
   assigned_to=CASE WHEN NOT add_member AND assigned_to=emp THEN NULL ELSE assigned_to END WHERE id=chat;
  INSERT INTO welmity_admin.audit(actor_id,module,action,target) VALUES(actor,'whatsapp',CASE WHEN add_member THEN 'assign' ELSE 'unassign' END,chat::text||':'||emp::text);
 END IF;
 SELECT coalesce(jsonb_agg(x ORDER BY x.id),'[]'::jsonb) INTO result FROM (
  SELECT c.id,c.revision,c.status,coalesce(r.reference,'Unsaved') AS label,coalesce(r.phone_suffix,u.phone_suffix) AS suffix,
   (c.assigned_to IS NOT DISTINCT FROM emp OR welmity_admin.wa_member(c.id,emp)) AS assigned
  FROM welmity_admin.whatsapp_live_conversations c LEFT JOIN welmity_admin.whatsapp_live_recipients r ON r.id=c.recipient_id
  LEFT JOIN welmity_admin.whatsapp_live_unknown_contacts u ON u.id=c.unknown_contact_id AND u.conversation_id=c.id
  WHERE c.recycled IS NULL AND (wide OR c.assigned_to=actor OR welmity_admin.wa_member(c.id,actor)) AND (after_id IS NULL OR c.id>after_id) ORDER BY c.id LIMIT 51
 ) x;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION welmity_admin.wa_assignments_v1(uuid,uuid,uuid,integer,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION welmity_admin.wa_assignments_v1(uuid,uuid,uuid,integer,boolean) TO welmity_admin_runtime;
-- Keep the existing role identity (including its MFA policy) and the existing
-- exception table. Protected permanent edits use the session-bound writer.
ALTER TABLE welmity_admin.staff_permission_terms DROP CONSTRAINT staff_permission_terms_permission_check,
 ADD CONSTRAINT employee_key_length CHECK(length(permission) BETWEEN 1 AND 180);
ALTER POLICY runtime_access_terms ON welmity_admin.staff_permission_terms USING(true)
 WITH CHECK(permission IN ('media.read','seo.read') AND isfinite(ends_at));
CREATE POLICY protect_employee_edits ON welmity_admin.staff_permission_terms AS RESTRICTIVE FOR DELETE
 TO welmity_admin_runtime USING(permission IN ('media.read','seo.read') AND isfinite(ends_at));
CREATE POLICY protect_employee_updates ON welmity_admin.staff_permission_terms AS RESTRICTIVE FOR UPDATE
 TO welmity_admin_runtime USING(permission IN ('media.read','seo.read') AND isfinite(ends_at))
 WITH CHECK(permission IN ('media.read','seo.read') AND isfinite(ends_at));

-- This guard is shared by inspection, assignments and the grant writer. The
-- manager's own permissions are resolved from the locked session, never JSON.
CREATE FUNCTION welmity_admin.employee_target_v1(emp uuid) RETURNS boolean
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
 AND NOT EXISTS(SELECT FROM welmity_admin.administrator_appointments d WHERE d.employee=emp AND d.appointed) FOR SHARE OF u,r,b;
 IF NOT FOUND THEN RETURN false; END IF;
 IF root THEN RETURN true; END IF;
 RETURN coalesce(rights @> ARRAY['roles.edit','roles.read'] AND (NOT 'pages.explicit'=ANY(rights) OR 'page:administration/roles.open'=ANY(rights))
 AND NOT EXISTS(SELECT FROM unnest(target) k WHERE k LIKE 'roles.%' AND k<>'roles.read' OR k LIKE 'users.%' AND k<>'users.read' OR k LIKE 'staff_admin.%')
 AND NOT EXISTS(SELECT FROM welmity_admin.staff_permission_terms t WHERE t.user_id=who AND t.effect='grant' AND isfinite(t.ends_at) AND t.permission='roles.edit'),false);
END $$;
REVOKE ALL ON FUNCTION welmity_admin.employee_target_v1(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION welmity_admin.employee_target_v1(uuid) TO welmity_admin_runtime;

-- NULL preserves the installed policy. Suspension never deletes resource assignments.
ALTER TABLE welmity_admin.wc_workspace ADD COLUMN editor_enabled boolean;
CREATE FUNCTION welmity_admin.employee_campaign_v1(emp uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF welmity_admin.employee_target_v1(emp) IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
 RETURN (SELECT jsonb_build_object('revision',w.xmin::text,'active',w.expires>clock_timestamp() AND w.editor_enabled IS NOT FALSE,
  'central',w.editor_enabled IS TRUE AND w.full_workspace AND w.expires>clock_timestamp()) FROM welmity_admin.wc_workspace w WHERE w.employee=emp FOR SHARE);
END $$;
REVOKE ALL ON FUNCTION welmity_admin.employee_campaign_v1(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION welmity_admin.employee_campaign_v1(uuid) TO welmity_admin_runtime;
CREATE FUNCTION welmity_admin.employee_grants_v1(emp uuid,added text[],removed text[],campaign_edit boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE principal uuid; tenant uuid; final_keys text[]; selected_keys text[]; root boolean; authority text[]; preset text[]; changed text[]:=added||removed;
BEGIN
 PERFORM pg_advisory_xact_lock(784392613);
 PERFORM pg_advisory_xact_lock(28410,77);
 SELECT u.id,r.is_owner,welmity_admin.delegated_rights_v1(u.id,r.permissions) INTO STRICT principal,root,authority FROM welmity_admin.sessions s JOIN welmity_admin.users u ON u.id=s.user_id
 JOIN welmity_admin.roles r ON r.id=u.role_id WHERE s.token_hash=current_setting('welmity.register_session',true)
 AND s.expires_at>clock_timestamp() AND u.active AND NOT u.qa_account AND NOT u.must_change_password FOR SHARE OF s,u,r;
 SELECT r.permissions INTO STRICT preset FROM welmity_admin.users u JOIN welmity_admin.roles r ON r.id=u.role_id
 JOIN welmity_admin.business_role_scope b ON b.role_id=r.id AND b.approved AND NOT b.archived
 WHERE u.id=emp AND u.active AND NOT u.qa_account AND NOT r.is_owner
 AND NOT EXISTS(SELECT FROM welmity_admin.administrator_appointments d WHERE d.employee=emp AND d.appointed)
 FOR UPDATE OF u FOR SHARE OF r,b;
 IF welmity_admin.employee_target_v1(emp) IS NOT TRUE OR array_position(changed,NULL) IS NOT NULL THEN RAISE insufficient_privilege; END IF;
 IF NOT root THEN
  -- Checking the raw key alone is insufficient when a page is denied.
  authority:=welmity_admin.business_prune_v1(authority);
  IF 'cases.view_all'=ANY(authority) THEN authority:=array_append(authority,'cases.view_assigned'); END IF;
  IF 'leads.view_all'=ANY(authority) THEN authority:=array_append(authority,'leads.view_assigned'); END IF;
  IF 'whatsapp-inbox.all'=ANY(authority) THEN authority:=array_append(authority,'whatsapp-inbox.assigned'); END IF;
  IF authority IS NULL OR NOT changed<@authority
   OR EXISTS(SELECT FROM unnest(added) k WHERE k LIKE 'document_ops.%' OR k='page:document-management/documents-registry.open') AND NOT EXISTS(
    SELECT FROM welmity_admin.drive_employee_scope own WHERE own.employee=principal AND own.ends IS NULL AND
    (own.mode='full' OR own.mode='assigned' AND NOT EXISTS(SELECT FROM welmity_admin.drive_employee_scope other WHERE other.employee=emp AND other.mode='full')))
   OR EXISTS(SELECT FROM unnest(added) k WHERE k LIKE '%.write' AND NOT (replace(k,'.write','.selected')=ANY(added||welmity_admin.employee_rights_v1(emp,preset))))
   OR EXISTS(SELECT FROM unnest(added) k WHERE k LIKE 'whatsapp-%' AND NOT k=ANY(welmity_admin.wa_ems_rights_v1(principal)) AND NOT (k='whatsapp-inbox.assigned' AND 'whatsapp-inbox.all'=ANY(welmity_admin.wa_ems_rights_v1(principal))))
   OR EXISTS(SELECT FROM unnest(added) k WHERE k LIKE 'page:%' AND EXISTS(
    SELECT FROM unnest(welmity_admin.employee_rights_v1(emp,preset)) existing WHERE NOT existing=ANY(authority) AND existing LIKE split_part(split_part(k,'/',2),'.',1)||'.%')) OR EXISTS(SELECT FROM unnest(changed) k WHERE k ~ '^(users\.|roles\.|staff_|page:administration/(users|roles)|page:security|amity_enterprise\.)')
   OR EXISTS(SELECT FROM welmity_admin.staff_permission_terms WHERE user_id=principal AND permission=ANY(added) AND effect='grant' AND isfinite(ends_at))
  THEN RAISE insufficient_privilege; END IF;
 END IF;
 IF added IS NULL OR removed IS NULL OR added && removed OR NOT added<@(welmity_admin.business_keys_v1('{}')||welmity_admin.explicit_campaign_keys())
 OR NOT removed<@(welmity_admin.business_keys_v1('{}')||welmity_admin.explicit_campaign_keys()||ARRAY['cases.update'])
 OR EXISTS(SELECT FROM unnest(removed) k WHERE k LIKE '%.selected')
 OR removed && ARRAY['pages.explicit','document_ops.explicit'] THEN RAISE insufficient_privilege; END IF;
 IF EXISTS(SELECT FROM welmity_admin.staff_permission_terms WHERE user_id=emp AND permission=ANY(changed)
   AND isfinite(ends_at) AND ends_at>statement_timestamp()) THEN RAISE serialization_failure; END IF;
 DELETE FROM welmity_admin.staff_permission_terms WHERE user_id=emp AND permission=ANY(changed);
 INSERT INTO welmity_admin.staff_permission_terms(user_id,permission,effect,starts_at,ends_at)
 SELECT emp,k,CASE WHEN k=ANY(added) THEN 'grant' ELSE 'deny' END,statement_timestamp(),'infinity'
 FROM unnest(changed) k WHERE (k=ANY(added)) IS DISTINCT FROM (k=ANY(preset));
 final_keys:=welmity_admin.employee_rights_v1(emp,preset);
 -- An unrelated Save cannot widen a document operation ceiling.
 IF EXISTS(SELECT FROM unnest(added) k WHERE k LIKE 'document_ops.%' AND k<>'document_ops.explicit') AND 'document_ops.list'=ANY(final_keys) THEN
  INSERT INTO welmity_admin.drive_employee_scope AS d(employee,mode,operations)
  VALUES(emp,CASE WHEN root OR EXISTS(SELECT FROM welmity_admin.drive_employee_scope own WHERE own.employee=principal AND own.mode='full' AND own.ends IS NULL) THEN 'full' ELSE 'assigned' END,
   ARRAY(SELECT substr(k,14) FROM unnest(added) k WHERE k LIKE 'document_ops.%' AND k<>'document_ops.explicit' UNION SELECT 'list'))
  ON CONFLICT(employee) DO UPDATE SET operations=ARRAY(SELECT DISTINCT op FROM unnest(d.operations||ARRAY(
    SELECT substr(k,14) FROM unnest(added) k WHERE k LIKE 'document_ops.%' AND k<>'document_ops.explicit')) op),generation=gen_random_uuid()
  WHERE d.mode<>'none' AND (d.ends IS NULL OR d.ends>clock_timestamp()) AND d.appointment_revision IS NULL;
 END IF;
 IF campaign_edit IS TRUE OR EXISTS(SELECT FROM unnest(changed) k WHERE k LIKE 'whatsapp-campaigns.%' OR k='page:whatsapp/whatsapp-campaigns.open') THEN
  IF 'whatsapp-campaigns.view'=ANY(final_keys) AND (NOT 'pages.explicit'=ANY(final_keys) OR 'page:whatsapp/whatsapp-campaigns.open'=ANY(final_keys)) THEN
   IF campaign_edit IS TRUE THEN
    SELECT u.id INTO STRICT tenant FROM welmity_admin.users u JOIN welmity_admin.roles r ON r.id=u.role_id
     WHERE r.is_owner AND NOT u.qa_account AND u.active AND NOT u.must_change_password FOR SHARE OF u,r;
    selected_keys:=ARRAY(SELECT k FROM unnest(final_keys) k WHERE k LIKE 'whatsapp-campaigns.%');
    IF NOT root AND (NOT selected_keys<@welmity_admin.wa_ems_rights_v1(principal)
     OR NOT EXISTS(SELECT FROM welmity_admin.wc_workspace WHERE employee=principal AND space=tenant AND full_workspace AND editor_enabled IS NOT FALSE AND expires='infinity' FOR SHARE)
     OR EXISTS(SELECT FROM welmity_admin.staff_permission_terms WHERE user_id=principal AND effect='grant' AND isfinite(ends_at) AND (permission=ANY(selected_keys) OR permission='page:whatsapp/whatsapp-campaigns.open')))
    THEN RAISE insufficient_privilege; END IF;
    INSERT INTO welmity_admin.wc_workspace AS w(employee,space,expires,full_workspace,editor_enabled)
    VALUES(emp,tenant,'infinity',true,true) ON CONFLICT(employee) DO UPDATE SET
     expires=CASE WHEN w.expires>clock_timestamp() THEN w.expires ELSE 'infinity'::timestamptz END,
     full_workspace=true,editor_enabled=true,generation=gen_random_uuid()
    WHERE w.space=tenant AND w.appointment_revision IS NULL;
    IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
   END IF;
  ELSE
   UPDATE welmity_admin.wc_workspace SET editor_enabled=false,generation=gen_random_uuid() WHERE employee=emp;
  END IF;
 END IF;
 INSERT INTO welmity_admin.audit(actor_id,module,action,target,access_change)
 VALUES(principal,'users','employee_grants',emp::text,jsonb_build_object('added',added,'removed',removed,'campaignEdit',campaign_edit));
END $$;
REVOKE ALL ON FUNCTION welmity_admin.employee_grants_v1(uuid,text[],text[],boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION welmity_admin.employee_grants_v1(uuid,text[],text[],boolean) TO welmity_admin_runtime;
-- Current role plus active grants minus active denials. Narrowing markers
-- survive a denial. Do not change the separate protected appointment path.
CREATE FUNCTION welmity_admin.employee_rights_v1(emp uuid,base text[]) RETURNS text[]
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 WITH terms AS MATERIALIZED (SELECT permission,effect FROM welmity_admin.staff_permission_terms
  WHERE user_id=emp AND starts_at<=statement_timestamp() AND ends_at>statement_timestamp()),
 candidates AS (SELECT unnest(base) k UNION SELECT permission FROM terms WHERE effect='grant'),
 expanded AS (SELECT unnest(CASE WHEN k='cases.update' AND EXISTS(SELECT FROM terms WHERE effect='deny'
  AND permission IN ('cases.stage','cases.close','cases.review')) THEN ARRAY['cases.stage','cases.close','cases.review'] ELSE ARRAY[k] END) p FROM candidates)
 SELECT ARRAY(SELECT DISTINCT p FROM expanded WHERE p IN ('pages.explicit','document_ops.explicit') OR p LIKE '%.selected'
 OR NOT EXISTS(SELECT FROM terms WHERE effect='deny' AND (permission=p OR replace(permission,'.read','.write')=p
 OR permission='cases.update' AND p IN ('cases.stage','cases.close','cases.review') AND NOT EXISTS(SELECT FROM terms WHERE permission=p AND effect='grant'))) ORDER BY p)
$$;
REVOKE ALL ON FUNCTION welmity_admin.employee_rights_v1(uuid,text[]) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION welmity_admin.employee_rights_v1(uuid,text[]) TO welmity_admin_runtime;
DO $$
DECLARE body text; fn regprocedure; needle text; replacement text;
BEGIN
 FOR fn,needle,replacement IN SELECT * FROM (VALUES
  ('welmity_admin.business_prune_v1(text[])'::regprocedure,$a$('cases.assign','cases.view_all'),('leads.create','leads.view_all'),('leads.create','leads.contact'),$a$, ''),
  ('welmity_admin.business_keys_v1(text[])'::regprocedure,$a$k='leads.create' AND blocked && ARRAY['leads.phone','leads.email','leads.contact','leads.view_all','page:leads/leads-all.open']$a$,$a$k='leads.create' AND 'page:leads/leads-all.open'=ANY(blocked)$a$),
  ('welmity_admin.ems_create_lead(uuid,uuid,jsonb)'::regprocedure,$a$ARRAY['leads.create','leads.view_all','leads.contact']$a$,$a$ARRAY['leads.create']$a$),
  ('welmity_admin.business_prune_v1(text[])'::regprocedure,$a$('whatsapp-inbox.reply','whatsapp-inbox.send'),$a$, ''),
  ('welmity_admin.business_prune_v1(text[])'::regprocedure,$a$('whatsapp-inbox.initiate','whatsapp-inbox.send'),('whatsapp-inbox.attach','whatsapp-inbox.reply'),('whatsapp-inbox.forward','whatsapp-inbox.reply'),$a$, ''),
  ('welmity_admin.business_prune_v1(text[])'::regprocedure,$a$('whatsapp-inbox.assign','whatsapp-inbox.all'),('whatsapp-inbox.reassign','whatsapp-inbox.all'),$a$, ''),
  ('welmity_admin.business_prune_v1(text[])'::regprocedure,$a$('whatsapp-live-templates.submit','whatsapp-live-templates.author'),$a$, ''),
  ('welmity_admin.business_prune_v1(text[])'::regprocedure,$a$('email-accounts.assign_shared','email-accounts.assign'),$a$, ''),
  ('welmity_admin.business_prune_v1(text[])'::regprocedure,$a$('email-compose.attach','email-compose.send'),('email-compose.forward','email-compose.send'),$a$, ''),
  ('welmity_admin.business_prune_v1(text[])'::regprocedure,$a$('email-archive.restore','email-drafts.view'),('email-trash.restore','email-drafts.view'),$a$, ''),
  ('welmity_admin.business_prune_v1(text[])'::regprocedure,$a$('document_ops.email-send','document_ops.download'),$a$, ''),
  ('welmity_admin.business_prune_v1(text[])'::regprocedure,$a$('document_ops.version-download','document_ops.download'),$a$, ''),
  ('welmity_admin.wa_daily_staff(text)'::regprocedure,$a$NOT 'whatsapp-inbox.send'=ANY(rights) OR $a$, ''),
  ('welmity_admin.wa_daily(text,jsonb)'::regprocedure,$a$PERFORM welmity_admin.wa_daily_staff('whatsapp-inbox.all');$a$, ''),
  ('welmity_admin.wa_daily(text,jsonb)'::regprocedure,$a$ELSIF k='whatsapp-live-templates.author' THEN$a$,$a$ELSIF k IN ('whatsapp-live-templates.author','whatsapp-live-templates.submit') THEN$a$),
  ('welmity_admin.wa_staff_draft(text,jsonb)'::regprocedure,$a$who:=welmity_admin.wa_daily_staff('whatsapp-live-templates.author');$a$,
    $a$who:=welmity_admin.wa_daily_staff(CASE WHEN op IN ('save','duplicate') THEN 'whatsapp-live-templates.author' ELSE 'whatsapp-live-templates.submit' END);$a$),
  ('welmity_admin.wa_daily_message(text,text,jsonb)'::regprocedure,$a$INSERT INTO welmity_admin.whatsapp_live_dispatch(request_id,recipient_id,purpose,created_by,message_type,$a$,
   $a$PERFORM set_config('welmity.dispatch_action',CASE WHEN media THEN 'whatsapp-inbox.attach' WHEN b ? 'source' THEN 'whatsapp-inbox.forward' ELSE k END,true);
  INSERT INTO welmity_admin.whatsapp_live_dispatch(request_id,recipient_id,purpose,created_by,message_type,$a$),
  ('welmity_admin.whatsapp_live_budget_guard()'::regprocedure,$a$CASE WHEN new.message_type='freeform' THEN 'whatsapp-inbox.reply' ELSE 'whatsapp-inbox.initiate' END$a$,
   $a$CASE WHEN new.message_type<>'freeform' THEN 'whatsapp-inbox.initiate'
    WHEN current_setting('welmity.dispatch_action',true) IN ('whatsapp-inbox.attach','whatsapp-inbox.forward') THEN current_setting('welmity.dispatch_action',true)
    ELSE 'whatsapp-inbox.reply' END$a$),
  ('welmity_admin.wa_daily_message(text,text,jsonb)'::regprocedure,$a$PERFORM welmity_admin.wa_daily_staff('whatsapp-inbox.reply');$a$, ''),
  ('welmity_admin.forward_source_v1(boolean,uuid,uuid,uuid)'::regprocedure,$a$ OR who IS DISTINCT FROM welmity_admin.wa_daily_staff('whatsapp-inbox.reply')$a$, ''),
  ('welmity_admin.whatsapp_live_convert_unknown_staff(uuid,integer,text,text,text,uuid,boolean)'::regprocedure,
    $a$ARRAY[required_key,'whatsapp-inbox.unsaved','whatsapp-live-contacts.view','whatsapp-live-contacts.convert']$a$,
    $a$ARRAY[required_key,'whatsapp-live-contacts.view','whatsapp-live-contacts.convert']$a$),
  ('welmity_admin.wa_staff_start(uuid,integer)'::regprocedure,$a$PERFORM welmity_admin.wa_daily_cost('template',rid,NULL);$a$, ''),
  ('welmity_admin.wa_staff_start(uuid,integer)'::regprocedure,$a$INSERT INTO welmity_admin.whatsapp_live_conversations(recipient_id) VALUES(rid);$a$,
    $a$WITH created AS (INSERT INTO welmity_admin.whatsapp_live_conversations(recipient_id) VALUES(rid) RETURNING id)
       INSERT INTO welmity_admin.wa_conversation_members SELECT id,who FROM created WHERE 'whatsapp-inbox.assigned'=ANY(welmity_admin.wa_ems_rights_v1(who));$a$),
  ('welmity_admin.whatsapp_live_assignment_guard()'::regprocedure,$a$OR welmity_admin.whatsapp_live_owner() IS NOT TRUE)$a$,
   $a$OR (welmity_admin.whatsapp_live_owner() IS NOT TRUE AND NOT (welmity_admin.employee_target_v1(old.assigned_to) IS TRUE
     AND welmity_admin.wa_daily_staff('whatsapp-inbox.reassign') IS NOT NULL AND (welmity_admin.wa_member(old.id,current_setting('welmity.whatsapp_actor')::uuid) OR welmity_admin.wa_daily_staff('whatsapp-inbox.all') IS NOT NULL))))$a$),
  ('welmity_admin.delegated_rights_v1(uuid,text[])'::regprocedure,'IF NOT FOUND THEN RETURN base;',
   'IF NOT FOUND THEN RETURN welmity_admin.employee_rights_v1(uid,base);'),
  ('welmity_admin.wa_ems_rights_v1(uuid)'::regprocedure,'-- Administrator is a closed registry, not the union of appointment and grants.',
   'IF NOT appointed_now THEN RETURN welmity_admin.business_prune_v1(welmity_admin.employee_rights_v1(person,base)); END IF;'),
  ('welmity_admin.business_prune_v1(text[])'::regprocedure,$a$('email-inbox.reply','email-compose.send'),$a$, ''),
  ('welmity_admin.business_prune_v1(text[])'::regprocedure,$a$('whatsapp-inbox.assigned','page:whatsapp-assigned.open'),$a$, ''),
  ('welmity_admin.business_prune_v1(text[])'::regprocedure,$a$('whatsapp-live-contacts.start','whatsapp-inbox.all'),('whatsapp-live-contacts.start','whatsapp-inbox.initiate'),$a$, ''),
  ('welmity_admin.business_prune_v1(text[])'::regprocedure,$a$('whatsapp-live-contacts.convert','whatsapp-inbox.unsaved'),$a$, ''),
  ('welmity_admin.wa_staff_start(uuid,integer)'::regprocedure,$a$PERFORM welmity_admin.wa_daily_staff('whatsapp-inbox.all');$a$, ''),
  ('welmity_admin.wa_staff_start(uuid,integer)'::regprocedure,$a$PERFORM welmity_admin.wa_daily_staff('whatsapp-inbox.initiate');$a$, ''),
  ('welmity_admin.contact_start_v1(uuid,integer)'::regprocedure,$a$who:=welmity_admin.wa_daily_staff('whatsapp-inbox.all');$a$,$a$who:=welmity_admin.wa_daily_staff('whatsapp-live-contacts.start');$a$),
  ('welmity_admin.wa_daily_staff(text)'::regprocedure,$a$'whatsapp-inbox.forward','whatsapp-live-contacts.start'$a$,$a$'whatsapp-inbox.forward'$a$),
  ('welmity_admin.business_prune_v1(text[])'::regprocedure,$a$('whatsapp-inbox.phone','whatsapp-live-contacts.view'),('whatsapp-inbox.search','whatsapp-live-contacts.view'),('whatsapp-inbox.unsaved','whatsapp-live-contacts.view'),('whatsapp-inbox.unsaved_history','whatsapp-inbox.unsaved')$a$,$a$('whatsapp-inbox.unsaved_history','whatsapp-inbox.unsaved')$a$),
  ('welmity_admin.wa_activity_page_v1(boolean,timestamptz,uuid)'::regprocedure,$a$contacts AND 'whatsapp-inbox.unsaved'=ANY(rights) AND i.staff_read_enabled$a$,$a$'whatsapp-inbox.unsaved'=ANY(rights) AND i.staff_read_enabled$a$),
  ('welmity_admin.wa_activity_page_v1(boolean,timestamptz,uuid)'::regprocedure,$a$contacts AND 'whatsapp-inbox.search'$a$,$a$'whatsapp-inbox.search'$a$),
  ('welmity_admin.wa_activity_page_v1(boolean,timestamptz,uuid)'::regprocedure,'CASE WHEN contacts THEN coalesce(r.phone_suffix,u.phone_suffix) END','coalesce(r.phone_suffix,u.phone_suffix)'),
  ('welmity_admin.wa_activity_history_v1(uuid,boolean,timestamptz,uuid,timestamptz)'::regprocedure,$a$IF welmity_admin.rbac_staff_scope_v1('whatsapp-live-contacts.view') IS NULL OR$a$,'IF'),
  ('welmity_admin.inbox_lifecycle_v1(boolean,text,uuid,integer,text,uuid,text,integer)'::regprocedure,$a$ OR welmity_admin.rbac_staff_scope_v1('whatsapp-live-contacts.view') IS NULL$a$,''),
  ('welmity_admin.inbox_personal_v1(boolean,uuid[],text,uuid,boolean)'::regprocedure,$a$reveal:='whatsapp-inbox.phone'=ANY(rights) AND welmity_admin.rbac_staff_scope_v1('whatsapp-live-contacts.view') IS NOT NULL;$a$,$a$reveal:='whatsapp-inbox.phone'=ANY(rights);$a$)
 ) x(signature,old_text,new_text) LOOP
  SELECT pg_get_functiondef(oid) INTO STRICT body FROM pg_proc WHERE oid=fn AND proowner=current_user::regrole;
  IF cardinality(string_to_array(body,needle))<>2 THEN RAISE EXCEPTION 'Unexpected definition: % (%)',fn,needle; END IF;
  EXECUTE replace(body,needle,replacement);
 END LOOP;
END $$;
-- Keep the page check, not the legacy business-to-business edges.
DO $$
DECLARE body text; first_at int; last_at int;
BEGIN
 body:=pg_get_functiondef('welmity_admin.business_prune_v1(text[])'::regprocedure);
 first_at:=strpos(body,$q$AND (k<>'leads.bulk_assign'$q$);
 last_at:=strpos(body,$q$AND (m NOT IN ('whatsapp-live-contacts','whatsapp-live-templates','whatsapp-campaigns'$q$);
 IF first_at=0 OR last_at<=first_at THEN RAISE EXCEPTION 'Unknown campaign edges'; END IF;
 EXECUTE left(body,first_at-1)||substr(body,last_at);
END $$;
-- Assigned coordinators lose SELECT visibility at the moment of handoff. Do not
-- broaden UPDATE WITH CHECK or history RLS to allow a post-transfer read.
CREATE FUNCTION welmity_admin.transfer_case_v1(cid uuid,expected text,destination uuid,reason_text text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE who uuid;
BEGIN
 SELECT u.id INTO STRICT who FROM welmity_admin.sessions s JOIN welmity_admin.users u ON u.id=s.user_id
 JOIN welmity_admin.roles r ON r.id=u.role_id WHERE s.token_hash=current_setting('welmity.register_session',true)
 AND u.id::text=current_setting('welmity.lead_owner',true) AND s.expires_at>clock_timestamp() AND u.active
 AND NOT u.qa_account AND NOT u.must_change_password AND NOT r.is_owner FOR SHARE OF s,u,r;
 IF welmity_admin.patient_right_v1('cases.assign') IS NOT TRUE OR welmity_admin.patient_right_v1('cases.view_assigned') IS NOT TRUE
 OR destination IS NOT DISTINCT FROM who OR coalesce(length(trim(reason_text)),0) NOT BETWEEN 1 AND 500
 OR NOT EXISTS(SELECT FROM welmity_admin.users u JOIN welmity_admin.roles r ON r.id=u.role_id WHERE u.id=destination AND u.active AND NOT u.qa_account AND NOT u.must_change_password AND welmity_admin.assignment_reader_v1(u.id,true) FOR SHARE OF u,r)
 THEN RAISE insufficient_privilege; END IF;
 UPDATE welmity_admin.patient_coordination_cases c SET coordinator=destination,updated_at=now()
 WHERE c.id=cid AND c.coordinator=who AND c.xmin::text=expected AND NOT c.qa_record AND c.closed_at IS NULL
 AND c.policy_version IS NOT NULL AND (c.remove_at IS NULL OR c.remove_at>clock_timestamp());
 IF NOT FOUND THEN RAISE serialization_failure; END IF;
 INSERT INTO welmity_admin.case_assignment_history(case_id,previous_coordinator,new_coordinator,reason,actor_id) VALUES(cid,who,destination,trim(reason_text),who);
END $$;
REVOKE ALL ON FUNCTION welmity_admin.transfer_case_v1(uuid,text,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION welmity_admin.transfer_case_v1(uuid,text,uuid,text) TO welmity_admin_runtime;
-- Paid actions are explicit grants, not implicit additions to appointments.
CREATE FUNCTION welmity_admin.explicit_campaign_keys() RETURNS text[] LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT ARRAY['whatsapp-campaigns.launch','whatsapp-campaigns.schedule','whatsapp-campaigns.resume','whatsapp-campaigns.release','whatsapp-campaigns.configure']
$$;
REVOKE ALL ON FUNCTION welmity_admin.explicit_campaign_keys() FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;

-- Forward authorization is bound to a verified source; never turn it into
-- freeform Reply. Both the review and handoff recheck the same action.
DO $$
DECLARE body text;
BEGIN
 SELECT pg_get_functiondef(oid) INTO STRICT body FROM pg_proc WHERE oid='welmity_admin.wa_daily_message(text,text,jsonb)'::regprocedure AND prosecdef AND proowner=current_user::regrole;
 IF position('wa_daily_staff(k)' in body)=0 OR position('wa_daily_cost' in body)=0 THEN RAISE EXCEPTION 'Unexpected dispatch contract'; END IF;
 EXECUTE replace(body,'welmity_admin.wa_daily_staff(k)',$a$welmity_admin.wa_daily_staff(CASE WHEN k='whatsapp-inbox.reply' AND b ? 'source' THEN 'whatsapp-inbox.forward' ELSE k END)$a$);
END $$;
-- Leave wc_has, wc_seed, wc_duties and all existing resource boundaries intact.
DO $$
DECLARE body text; needle text;
BEGIN
 SELECT pg_get_functiondef(oid) INTO STRICT body FROM pg_proc WHERE oid='welmity_admin.wc_right(uuid,uuid,text)'::regprocedure AND prosecdef AND proowner=current_user::regrole;
 needle:='w.space=tenant AND w.expires>clock_timestamp()';
 IF cardinality(string_to_array(body,needle))<>2 THEN RAISE EXCEPTION 'Unexpected campaign workspace'; END IF;
 body:=replace(body,needle,needle||' AND w.editor_enabled IS NOT FALSE');
 needle:=$a$AND k NOT IN ('launch','schedule','resume','release','configure') AND rights @>$a$;
 IF cardinality(string_to_array(body,needle))<>2 THEN RAISE EXCEPTION 'Unexpected campaign grant definition'; END IF;
  EXECUTE replace(body,needle,$q$AND (k NOT IN ('launch','schedule','resume','release','configure') OR EXISTS(
   SELECT FROM welmity_admin.wc_workspace ed WHERE ed.employee=person AND ed.space=tenant AND ed.editor_enabled IS TRUE)) AND rights @>$q$);
END $$;
-- Preserve existing pair approvals as approvals, not assignments. A new
-- explicit assignment can be selected without a workspace-wide ceiling.
ALTER TABLE welmity_admin.email_shared_scope ADD COLUMN assigned boolean NOT NULL DEFAULT false;
DO $$
DECLARE body text; needle text; replacement text;
BEGIN
 SELECT pg_get_functiondef(oid) INTO STRICT body FROM pg_proc WHERE oid='welmity_admin.email_scope(jsonb)'::regprocedure AND prosecdef AND proowner=current_user::regrole;
 FOR needle,replacement IN SELECT * FROM (VALUES
  ($a$IF op NOT IN ('choices','choose') OR op IS NULL$a$,$a$IF (NOT root AND (op NOT IN ('choices','choose') OR op IS NULL))$a$),
  ($a$emp:=who;$a$,$a$IF emp IS NOT NULL AND op IN ('choices','workspace','assignBox') THEN
    IF welmity_admin.employee_target_v1(emp) IS NOT TRUE OR NOT EXISTS(
     SELECT FROM welmity_admin.users u JOIN welmity_admin.roles r ON r.id=u.role_id LEFT JOIN welmity_admin.email_workspace w ON w.employee=u.id
     CROSS JOIN LATERAL (SELECT welmity_admin.delegated_rights_v1(u.id,r.permissions) keys) g
     WHERE u.id=who AND 'email-accounts.assign_shared'=ANY(g.keys)
      AND (op='choices' OR (op='workspace' AND NOT rd AND NOT snd) OR (w.can_read AND w.can_send AND w.expires_at IS NULL) OR
        (op='assignBox' AND EXISTS(SELECT FROM welmity_admin.email_shared_scope own WHERE own.employee=who AND own.mailbox=mid AND own.assigned AND own.can_read AND own.can_send AND own.expires_at IS NULL)))
      AND (NOT 'pages.explicit'=ANY(g.keys) OR 'page:email/email-accounts.open'=ANY(g.keys)))
    THEN RAISE insufficient_privilege; END IF;
    root:=true;
   ELSE emp:=who; END IF;$a$),
  ($a$'pair',x.version$a$,$a$'pair',x.version,'assigned',coalesce(x.assigned,false) OR EXISTS(SELECT FROM welmity_admin.email_employee_access direct WHERE direct.employee=emp AND direct.mailbox=m.id AND (direct.expires_at IS NULL OR direct.expires_at>clock_timestamp())),'directRevision',(SELECT direct.revision FROM welmity_admin.email_employee_access direct WHERE direct.employee=emp AND direct.mailbox=m.id)$a$),
  ($a$root OR t.approved AND EXISTS(SELECT FROM welmity_admin.email_workspace$a$,$a$root OR t.approved AND x.assigned OR t.approved AND EXISTS(SELECT FROM welmity_admin.email_workspace$a$),
  ($a$IF NOT fresh OR b->'confirm'$a$,$a$IF (op<>'choose' AND NOT fresh) OR b->'confirm'$a$),
  ($a$ELSIF op='pair' AND root$a$,$a$ELSIF op='assignBox' AND root AND EXISTS(SELECT FROM welmity_admin.email_business WHERE mailbox=mid AND approved) THEN
    IF ver IS DISTINCT FROM (SELECT version FROM welmity_admin.email_shared_scope WHERE employee=emp AND mailbox=mid) THEN RAISE serialization_failure; END IF;
    IF rd THEN
     INSERT INTO welmity_admin.email_workspace(employee,can_read,can_send) VALUES(emp,false,false) ON CONFLICT(employee) DO NOTHING;
     INSERT INTO welmity_admin.email_shared_scope(employee,mailbox,can_read,can_send,assigned) VALUES(emp,mid,true,true,true)
     ON CONFLICT(employee,mailbox) DO UPDATE SET assigned=true,can_read=true,can_send=true,expires_at=NULL,version=gen_random_uuid();
    ELSE
     DELETE FROM welmity_admin.email_shared_scope WHERE employee=emp AND mailbox=mid AND assigned;
     IF NOT FOUND AND NOT EXISTS(SELECT FROM welmity_admin.email_employee_access d WHERE d.employee=emp AND d.mailbox=mid) THEN RAISE serialization_failure; END IF;
     UPDATE welmity_admin.email_employee_access SET revision=revision+1,mailbox=NULL,can_read=false,can_send=false,expires_at=NULL,changed_by=who,changed_at=clock_timestamp() WHERE employee=emp AND mailbox=mid;
    END IF;
    UPDATE welmity_admin.email_workspace SET version=gen_random_uuid(),selected=CASE WHEN selected=mid AND NOT rd THEN NULL ELSE selected END WHERE employee=emp;
  ELSIF op='pair' AND root$a$),
  ($a$employee=who AND version=ver AND (can_read OR can_send)$a$,$a$employee=who AND version=ver$a$)
 ) x(before_text,after_text) LOOP
  IF cardinality(string_to_array(body,needle))<>2 THEN RAISE EXCEPTION 'Unexpected mailbox scope definition'; END IF;
  body:=replace(body,needle,replacement);
 END LOOP;
 EXECUTE body;
END $$;
CREATE OR REPLACE FUNCTION welmity_admin.email_selected() RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 WITH valid AS MATERIALIZED (
 SELECT u.id,w.selected,w.version,w.expires_at,w.can_read,w.can_send,m.id box
 FROM welmity_admin.sessions s JOIN welmity_admin.users u ON u.id=s.user_id JOIN welmity_admin.roles r ON r.id=u.role_id
 JOIN welmity_admin.email_workspace w ON w.employee=u.id JOIN welmity_admin.email_business t ON t.mailbox=w.selected AND t.approved
 JOIN welmity_admin.email_mailboxes m ON m.id=t.mailbox AND m.active
 WHERE s.token_hash=current_setting('welmity.register_session',true) AND s.expires_at>clock_timestamp() AND u.active
 AND NOT u.must_change_password AND NOT r.is_owner AND NOT u.qa_account
 AND NOT EXISTS(SELECT FROM welmity_admin.users p WHERE lower(p.email)=lower(m.address)) FOR SHARE OF w,t,m,u,r
 ), available AS (
 SELECT v.box,v.version,v.can_read,v.can_send,v.expires_at,1 priority FROM valid v
 WHERE (v.can_read OR v.can_send) AND (v.expires_at IS NULL OR v.expires_at>clock_timestamp())
 UNION ALL
 SELECT v.box,v.version,x.can_read,x.can_send,x.expires_at,2 FROM valid v JOIN welmity_admin.email_shared_scope x ON x.employee=v.id AND x.mailbox=v.box
 WHERE x.assigned AND (x.expires_at IS NULL OR x.expires_at>clock_timestamp()))
 SELECT jsonb_build_object('mailbox',box,'read',can_read,'send',can_send,'revision',version,'expires_at',expires_at,'shared',true)
 FROM available ORDER BY priority LIMIT 1
$$;

-- The installed release switch, session freshness, approval records, quotas,
-- execution participants, consent and all material checks remain authoritative.
DO $$
DECLARE fn regprocedure; needle text; replacement text; body text; a int; z int;
BEGIN
 body:=pg_get_functiondef('welmity_admin.wc_right(uuid,uuid,text)'::regprocedure);
 a:=strpos(body,$q$AND CASE WHEN k IN ('map','override','approve','launch','schedule')$q$);
 z:=strpos(body,$q$AND (NOT 'pages.explicit'=ANY(rights)$q$);
 IF a=0 OR z<=a THEN RAISE EXCEPTION 'Unexpected campaign dependencies'; END IF;
  EXECUTE left(body,a-1)||'AND (EXISTS(SELECT FROM welmity_admin.wc_workspace ed WHERE ed.employee=person AND ed.space=tenant AND ed.editor_enabled IS TRUE) OR ('||substr(body,a+4,z-a-4)||')) '||substr(body,z);
 FOR fn,needle,replacement IN SELECT * FROM (VALUES
 ('welmity_admin.wc_open(text,text,uuid,boolean)'::regprocedure,
  $q$IF NOT welmity_admin.wc_right(who_id,tenant,k) THEN RAISE insufficient_privilege; END IF;$q$,
  $q$IF NOT welmity_admin.wc_right(who_id,tenant,k) THEN
   SELECT v INTO k FROM unnest(CASE
    WHEN action='assess' THEN ARRAY['map','override','approve','launch','schedule']
    WHEN action='controls' THEN ARRAY['configure','release']
    WHEN action='preferences' THEN ARRAY['granted','withdrawn','declined','blocked','released']
    WHEN action='list' AND is_group THEN ARRAY['group_create','group_edit','group_duplicate','group_archive','group_restore','sources']
    WHEN action='sources' THEN ARRAY['sources']
    WHEN action='audience' THEN ARRAY['recipients','sources','group_create','group_edit']
    WHEN action='contactDirectory' THEN ARRAY['recipients','sources','group_create','group_edit','granted','withdrawn','declined','blocked','released']
    ELSE ARRAY[]::text[] END) v WHERE welmity_admin.wc_right(who_id,tenant,v) LIMIT 1;
   IF k IS NULL THEN RAISE insufficient_privilege; END IF;
  END IF;$q$),
 ('welmity_admin.wc_open(text,text,uuid,boolean)'::regprocedure,$q$ELSIF action='list' THEN k:=CASE WHEN is_group THEN 'audience' ELSE 'view' END;$q$,$q$ELSIF action='list' THEN NULL;$q$),
 ('welmity_admin.wc_open(text,text,uuid,boolean)'::regprocedure,$q$WHEN action='read' THEN ARRAY['review']$q$,$q$WHEN action='read' THEN ARRAY['review','approve','launch','schedule','map','override']$q$),
 ('welmity_admin.wc_open(text,text,uuid,boolean)'::regprocedure,$q$'timing','review'] WHEN action='option' THEN ARRAY['template','enable','disable','review']$q$,$q$'timing','review','approve','launch','schedule','map','override'] WHEN action='option' THEN ARRAY['template','enable','disable','review','approve','launch','schedule','map','override']$q$),
 ('welmity_admin.wc_open(text,text,uuid,boolean)'::regprocedure,$q$action='option' AND welmity_admin.wc_right(who_id,tenant,'review')$q$,$q$action='option' AND EXISTS(SELECT FROM unnest(ARRAY['review','approve','launch','schedule','map','override']) v WHERE welmity_admin.wc_right(who_id,tenant,v))$q$),
 ('welmity_admin.wc_open(text,text,uuid,boolean)'::regprocedure,
  $q$IF action IN ('map','confirmReview','launch') AND NOT welmity_admin.wc_right(who_id,tenant,'review') THEN RAISE insufficient_privilege; END IF;$q$, ''),
 ('welmity_admin.wc_open(text,text,uuid,boolean)'::regprocedure,
  $q$IF action IN ('preferenceChange','export','saveControls','releaseStop') AND NOT welmity_admin.wc_right(who_id,tenant,CASE action WHEN 'preferenceChange' THEN 'preferences' WHEN 'export' THEN 'delivery' ELSE 'controls' END) THEN RAISE insufficient_privilege; END IF;$q$,
  $q$IF action='preferenceChange' AND NOT EXISTS(SELECT FROM unnest(ARRAY['granted','withdrawn','declined','blocked','released']) v WHERE welmity_admin.wc_right(who_id,tenant,v)) THEN RAISE insufficient_privilege; END IF;$q$),
 ('welmity_admin.wc_preference_lock(uuid,text)'::regprocedure,$q$ OR NOT welmity_admin.wc_right(a.who,a.space,'preferences')$q$, ''),
 ('welmity_admin.wc_valid(uuid)'::regprocedure,$q$ OR (p.action IN ('launch','schedule','approve') AND (NOT welmity_admin.wc_right(p.person,p.tenant,'review') OR NOT welmity_admin.wc_material(p.person,p.tenant,cid,'review')))$q$, ''),
 ('welmity_admin.wc_record()'::regprocedure,$q$ OR NOT welmity_admin.wc_right(a.who,a.space,'review')$q$, ''),
 ('welmity_admin.wc_recheck(text)'::regprocedure,$q$ OR NOT welmity_admin.wc_right(a.who,a.space,'review')$q$, ''),
 ('welmity_admin.wc_recheck(text)'::regprocedure,$q$ OR NOT welmity_admin.wc_material(a.who,a.space,a.target,'review')$q$, '')
 ) x(sig,old_text,new_text) LOOP
  SELECT pg_get_functiondef(oid) INTO STRICT body FROM pg_proc WHERE oid=fn AND prosecdef AND proowner=current_user::regrole;
  IF cardinality(string_to_array(body,needle))<>2 THEN RAISE EXCEPTION 'Unexpected campaign definition %',fn; END IF;
  -- A legacy execution must still satisfy its original review grant and resource checks.
  IF fn IN ('welmity_admin.wc_valid(uuid)'::regprocedure,'welmity_admin.wc_record()'::regprocedure,'welmity_admin.wc_recheck(text)'::regprocedure) THEN
   replacement:=' OR (NOT EXISTS(SELECT FROM welmity_admin.wc_workspace ed WHERE ed.editor_enabled IS TRUE AND ed.employee='||
    CASE WHEN fn='welmity_admin.wc_valid(uuid)'::regprocedure THEN 'p.person AND ed.space=p.tenant' ELSE 'a.who AND ed.space=a.space' END||
    ') AND ('||substr(needle,5)||'))';
  END IF;
  EXECUTE replace(body,needle,replacement);
 END LOOP;
END $$;

-- Delegated managers may assign only storage already available to them. A
-- manager never acquires the owner's authority over credentials or approvals.
DO $$
DECLARE body text; needle text;
BEGIN
 SELECT pg_get_functiondef(oid) INTO STRICT body FROM pg_proc WHERE oid='welmity_admin.drive_access(uuid,jsonb)'::regprocedure AND prosecdef AND proowner=current_user::regrole;
 needle:='IF emp IS NULL OR (NOT root AND';
 IF cardinality(string_to_array(body,needle))<>2 OR strpos(body,'AND r.is_owner AND u.active')=0 THEN RAISE EXCEPTION 'Unknown storage assignment policy'; END IF;
 body:=replace(body,needle,$q$IF NOT root AND emp<>who AND welmity_admin.employee_target_v1(emp) IS TRUE THEN
  IF NOT EXISTS(SELECT FROM users u JOIN roles r ON r.id=u.role_id
   CROSS JOIN LATERAL (SELECT welmity_admin.delegated_rights_v1(u.id,r.permissions) rights) g
   WHERE u.id=who AND 'document_ops.list'=ANY(g.rights) AND (NOT 'pages.explicit'=ANY(g.rights) OR 'page:document-management/documents-registry.open'=ANY(g.rights)))
  THEN RAISE insufficient_privilege; END IF;
  IF b IS NOT NULL AND op IN ('scope','grant') THEN
   IF NOT EXISTS(SELECT FROM drive_employee_scope own WHERE own.employee=who AND own.ends IS NULL AND
     (own.mode='full' OR own.mode='assigned' AND (op='scope' AND b->>'mode' IN ('none','assigned') OR op='grant' AND EXISTS(
      SELECT FROM drive_employee_resource x WHERE x.employee=who AND x.ends IS NULL AND x.department=dept AND
      (x.kind='folder' OR x.kind='subfolder' AND x.child=sub OR x.kind=k AND x.resource=rid)))) FOR SHARE)
    OR NOT EXISTS(SELECT FROM users u JOIN roles r ON r.id=u.role_id WHERE u.id=emp AND welmity_admin.employee_rights_v1(emp,r.permissions) @> ARRAY['document_ops.explicit','document_ops.list'])
    OR k IN ('incoming','outgoing') AND NOT EXISTS(SELECT FROM users u JOIN roles r ON r.id=u.role_id WHERE u.id=who AND 'email-accounts.assign'=ANY(welmity_admin.delegated_rights_v1(who,r.permissions)))
   THEN RAISE insufficient_privilege; END IF;
  END IF;
  root:=true;
 END IF;
 IF emp IS NULL OR (NOT root AND$q$);
 EXECUTE replace(body,'AND r.is_owner AND u.active','AND (r.is_owner OR welmity_admin.employee_target_v1(emp) IS TRUE) AND u.active');
END $$;
COMMIT;
