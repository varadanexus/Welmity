-- Review only. WELMITY gokdkwtgudroxvkmibmn, after migration 152.
BEGIN;
SET LOCAL search_path=pg_catalog,pg_temp;
SET LOCAL lock_timeout='5s';
DO $$ BEGIN
 IF current_user<>'postgres' OR current_database()<>'postgres' OR pg_is_in_recovery()
 OR current_setting('server_version_num')::int NOT BETWEEN 170000 AND 179999
 OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7709920285411005668'
 OR (SELECT count(*) FROM supabase_migrations.schema_migrations)<>152
 OR (SELECT max(version) FROM supabase_migrations.schema_migrations) IS DISTINCT FROM '20261226180800'
 OR NOT EXISTS(SELECT FROM pg_roles WHERE rolname='welmity_admin_runtime' AND NOT rolsuper AND NOT rolbypassrls)
 OR to_regprocedure('welmity_admin.rbac_inbox_v1(uuid,boolean)') IS NULL
 OR to_regprocedure('welmity_admin.rbac_staff_scope_v1(text)') IS NULL
 OR to_regprocedure('welmity_admin.wa_daily_staff(text)') IS NULL
 OR to_regprocedure('welmity_admin.wa_daily(text,jsonb)') IS NULL
 OR to_regprocedure('welmity_admin.whatsapp_live_staff_threads()') IS NULL
 OR to_regprocedure('welmity_admin.workspace_threads_v1(boolean,boolean,boolean)') IS NOT NULL
 THEN RAISE EXCEPTION 'Expected WELMITY migration 152'; END IF;
END $$;

-- Keysets are positions only, never evidence of access. No new table grants.
CREATE INDEX workspace_threads_order ON welmity_admin.whatsapp_live_conversations(updated_at DESC,id) WHERE recycled IS NULL AND status<>'archived';
CREATE INDEX workspace_history_order ON welmity_admin.whatsapp_live_messages(conversation_id,occurred_at DESC,id DESC) WHERE recycled IS NULL;
CREATE INDEX workspace_contact_seek ON welmity_admin.whatsapp_live_recipients(archived,id) WHERE recycled IS NULL;
CREATE FUNCTION welmity_admin.workspace_threads_page_v1(wide boolean,contacts boolean,profiles boolean,boundary timestamptz,edge uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE who uuid; mode text; allowed jsonb; result jsonb; required_key text:=CASE WHEN wide THEN 'whatsapp-inbox.all' ELSE 'whatsapp-inbox.assigned' END;
BEGIN
 PERFORM pg_advisory_xact_lock(28410,77);
 mode:=welmity_admin.rbac_staff_scope_v1(required_key);
 IF wide IS NULL OR mode IS NULL OR mode NOT IN ('role','legacy') OR contacts IS NULL OR profiles IS NULL OR (profiles AND NOT contacts) THEN RAISE insufficient_privilege; END IF;
 who:=welmity_admin.wa_daily_staff(required_key);
 IF who IS NULL THEN RAISE insufficient_privilege; END IF;
 IF (boundary IS NULL)<>(edge IS NULL) THEN RAISE invalid_parameter_value; END IF;
 IF edge IS NULL THEN
  IF mode='role' THEN allowed:=welmity_admin.rbac_inbox_v1(NULL,wide);
  ELSIF wide THEN allowed:=welmity_admin.wa_daily(required_key,'{"all":true}'::jsonb);
  ELSE allowed:=welmity_admin.whatsapp_live_staff_threads(); END IF;
 ELSE
  SELECT jsonb_build_object('items',coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.updated_at DESC,t.id),'[]'::jsonb)) INTO allowed FROM (
   SELECT c.id,r.reference,r.category,c.status,c.updated_at FROM welmity_admin.whatsapp_live_conversations c
   JOIN welmity_admin.whatsapp_live_recipients r ON r.id=c.recipient_id
   WHERE (wide OR c.assigned_to=who) AND c.recycled IS NULL AND c.status<>'archived'
    AND r.recycled IS NULL AND NOT r.archived AND r.consent_state='granted'
    AND c.updated_at<=boundary AND (c.updated_at<boundary OR c.id>edge)
   ORDER BY c.updated_at DESC,c.id LIMIT 101)t;
  INSERT INTO welmity_admin.whatsapp_live_staff_read_events(actor_id) VALUES(who);
  IF wide AND mode='legacy' THEN INSERT INTO welmity_admin.audit(actor_id,action,module,target) VALUES(who,'all','whatsapp','whatsapp-inbox'); END IF;
 END IF;
 IF jsonb_typeof(allowed->'items') IS DISTINCT FROM 'array' THEN RAISE insufficient_privilege; END IF;
 IF contacts IS TRUE THEN
  BEGIN
   contacts:=welmity_admin.rbac_staff_scope_v1('whatsapp-live-contacts.view') IS NOT DISTINCT FROM mode
    AND welmity_admin.wa_daily_staff('whatsapp-live-contacts.view') IS NOT DISTINCT FROM who;
  EXCEPTION WHEN insufficient_privilege THEN contacts:=false; END;
  IF contacts AND profiles THEN
   BEGIN
    profiles:=welmity_admin.wa_daily_staff('whatsapp-live-contacts.profile') IS NOT DISTINCT FROM who;
   EXCEPTION WHEN insufficient_privilege THEN profiles:=false; END;
  END IF;
 END IF;
 SELECT jsonb_build_object('items',coalesce(jsonb_agg(x.item||jsonb_build_object(
  'suffix',CASE WHEN contacts AND x.n<=100 THEN r.phone_suffix END,
  'profile',CASE WHEN contacts AND profiles AND p.recipient_id IS NOT NULL THEN jsonb_build_object('id',p.recipient_id,'cipher',p.profile_ciphertext,'fp',p.key_fingerprint) END,
  'last',CASE WHEN m.content_removed_at IS NULL THEN to_jsonb(m) END) ORDER BY x.n),'[]'::jsonb)) INTO result
 FROM jsonb_array_elements(allowed->'items') WITH ORDINALITY x(item,n)
 JOIN welmity_admin.whatsapp_live_conversations c ON c.id=(x.item->>'id')::uuid
 JOIN welmity_admin.whatsapp_live_recipients r ON r.id=c.recipient_id AND r.reference=x.item->>'reference'
 LEFT JOIN welmity_admin.whatsapp_live_customer_profiles p ON x.n<=100 AND contacts AND profiles AND p.recipient_id=r.id
 LEFT JOIN LATERAL (SELECT direction,provider_message_sid,dispatch_request_id,body_ciphertext,key_fingerprint,content_removed_at
   FROM welmity_admin.whatsapp_live_messages WHERE conversation_id=c.id AND recycled IS NULL
   AND created_at>clock_timestamp()-make_interval(days=>(SELECT retention_days FROM welmity_admin.whatsapp_live_inbox_control WHERE singleton))
   ORDER BY occurred_at DESC,id DESC LIMIT 1) m ON x.n<=100
 WHERE x.n<=101 AND (wide OR c.assigned_to=who) AND c.recycled IS NULL AND c.status<>'archived'
 AND c.updated_at=(x.item->>'updated_at')::timestamptz
 AND r.recycled IS NULL AND NOT r.archived AND r.consent_state='granted';
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION welmity_admin.workspace_threads_page_v1(boolean,boolean,boolean,timestamptz,uuid) FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;
GRANT EXECUTE ON FUNCTION welmity_admin.workspace_threads_page_v1(boolean,boolean,boolean,timestamptz,uuid) TO welmity_admin_runtime;
CREATE FUNCTION welmity_admin.workspace_threads_v1(wide boolean,contacts boolean,profiles boolean)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 SELECT welmity_admin.workspace_threads_page_v1(wide,contacts,profiles,NULL,NULL)
$$;
REVOKE ALL ON FUNCTION welmity_admin.workspace_threads_v1(boolean,boolean,boolean) FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;
GRANT EXECUTE ON FUNCTION welmity_admin.workspace_threads_v1(boolean,boolean,boolean) TO welmity_admin_runtime;
-- Freeze arrivals for navigation, not authorization or the retention cutoff.
CREATE FUNCTION welmity_admin.workspace_history_v1(cid uuid,wide boolean,boundary timestamptz,edge uuid,as_of timestamptz)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE who uuid; result jsonb; required_key text:=CASE WHEN wide THEN 'whatsapp-inbox.all' ELSE 'whatsapp-inbox.assigned' END;
BEGIN
 PERFORM pg_advisory_xact_lock(28410,77);
 IF cid IS NULL OR wide IS NULL OR (boundary IS NULL)<>(edge IS NULL) OR (edge IS NOT NULL AND as_of IS NULL)
  OR coalesce(welmity_admin.rbac_staff_scope_v1(required_key),'') NOT IN ('role','legacy') THEN RAISE insufficient_privilege; END IF;
 who:=welmity_admin.wa_daily_staff(required_key);
 IF who IS NULL THEN RAISE insufficient_privilege; END IF;
 IF wide AND welmity_admin.rbac_staff_scope_v1(required_key)='legacy' THEN
  INSERT INTO welmity_admin.audit(actor_id,action,module,target) VALUES(who,'all','whatsapp',cid::text);
 END IF;
 as_of:=least(as_of,statement_timestamp());
 SELECT jsonb_build_object('asOf',as_of,'conversation',jsonb_build_object('id',c.id,'revision',c.revision,'assigned',c.assigned_to IS NOT NULL,
  'status',c.status,'updated_at',c.updated_at,'reference',r.reference,'category',r.category),
  'messages',coalesce((SELECT jsonb_agg(to_jsonb(m) ORDER BY m.occurred_at DESC,m.id DESC) FROM (
   SELECT id,direction,provider_message_sid,dispatch_request_id,body_ciphertext,key_fingerprint,occurred_at,content_removed_at
   FROM welmity_admin.whatsapp_live_messages WHERE conversation_id=cid AND recycled IS NULL AND created_at<=as_of
    AND created_at>clock_timestamp()-make_interval(days=>(SELECT retention_days FROM welmity_admin.whatsapp_live_inbox_control WHERE singleton))
    AND (edge IS NULL OR (occurred_at,id)<(boundary,edge))
   ORDER BY occurred_at DESC,id DESC LIMIT 51)m),'[]'::jsonb)) INTO result
 FROM welmity_admin.whatsapp_live_conversations c JOIN welmity_admin.whatsapp_live_recipients r ON r.id=c.recipient_id
 WHERE c.id=cid AND (wide OR c.assigned_to=who) AND c.recycled IS NULL AND c.status<>'archived'
  AND r.recycled IS NULL AND NOT r.archived AND r.consent_state='granted' FOR SHARE OF c,r;
 IF result IS NOT NULL THEN INSERT INTO welmity_admin.whatsapp_live_staff_read_events(actor_id,conversation_id) VALUES(who,cid); END IF;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION welmity_admin.workspace_history_v1(uuid,boolean,timestamptz,uuid,timestamptz) FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;
GRANT EXECUTE ON FUNCTION welmity_admin.workspace_history_v1(uuid,boolean,timestamptz,uuid,timestamptz) TO welmity_admin_runtime;

-- Bounded candidate metadata only. Profile reads still use wa_daily individually.
CREATE FUNCTION welmity_admin.workspace_contacts_v1(inactive boolean,edge uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE who uuid;
BEGIN
 PERFORM pg_advisory_xact_lock(28410,77);
 IF inactive IS NULL OR welmity_admin.rbac_staff_scope_v1('whatsapp-live-contacts.view') IS NULL THEN RAISE insufficient_privilege; END IF;
 who:=welmity_admin.wa_daily_staff('whatsapp-live-contacts.view');
 IF who IS NULL OR (inactive AND welmity_admin.wa_daily_staff('whatsapp-live-contacts.restore') IS DISTINCT FROM who) THEN RAISE insufficient_privilege; END IF;
 INSERT INTO welmity_admin.audit(actor_id,action,module,target) VALUES(who,CASE WHEN inactive THEN 'restore' ELSE 'view' END,'whatsapp','whatsapp-live-contacts');
 RETURN (SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.id),'[]'::jsonb) FROM (
  SELECT id,revision,reference,phone_suffix,category,consent_state,archived FROM welmity_admin.whatsapp_live_recipients
  WHERE recycled IS NULL AND archived=inactive AND id>=coalesce(edge,'00000000-0000-0000-0000-000000000000'::uuid)
   AND (edge IS NULL OR id>edge) ORDER BY id LIMIT 101)t);
END $$;
REVOKE ALL ON FUNCTION welmity_admin.workspace_contacts_v1(boolean,uuid) FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;
GRANT EXECUTE ON FUNCTION welmity_admin.workspace_contacts_v1(boolean,uuid) TO welmity_admin_runtime;
COMMIT;