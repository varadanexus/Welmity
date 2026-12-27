-- Review only. WELMITY gokdkwtgudroxvkmibmn after 155. Read projections only.
BEGIN;
SET LOCAL search_path=pg_catalog,pg_temp;
SET LOCAL lock_timeout='5s';
DO $$ BEGIN
 IF current_user<>'postgres' OR session_user<>'postgres' OR current_database()<>'postgres' OR pg_is_in_recovery()
 OR current_setting('server_version_num')::int NOT BETWEEN 170000 AND 179999
 OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7709920285411005668'
 OR (SELECT count(*) FROM supabase_migrations.schema_migrations)<>155
 OR (SELECT max(version) FROM supabase_migrations.schema_migrations) IS DISTINCT FROM '20261226181100'
 OR NOT EXISTS(SELECT FROM pg_roles WHERE rolname='welmity_admin_runtime' AND NOT rolsuper AND NOT rolbypassrls)
 OR to_regprocedure('welmity_admin.wa_ems_rights_v1(uuid)') IS NULL
 OR to_regprocedure('welmity_admin.wa_daily_staff(text)') IS NULL
 OR to_regprocedure('welmity_admin.rbac_staff_scope_v1(text)') IS NULL
 OR to_regprocedure('welmity_admin.workspace_history_v1(uuid,boolean,timestamptz,uuid,timestamptz)') IS NULL
 THEN RAISE EXCEPTION 'Expected WELMITY migration 155'; END IF;
 PERFORM pg_advisory_xact_lock(28410,77);
END $$;

-- Separate evidence from the fresh, enabled-only wa_daily dispatch lookup.
CREATE FUNCTION welmity_admin.wa_catalogue_read_v1(account_key text,otp_sid text,chat uuid,wide boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE who uuid; sync_id uuid; result jsonb; can_manage boolean;
BEGIN
 PERFORM pg_advisory_xact_lock(28410,77);
 IF wide IS NULL OR (account_key ~ '^[0-9a-f]{64}$' AND otp_sid ~* '^HX[0-9a-f]{32}$') IS NOT TRUE THEN RAISE invalid_parameter_value; END IF;
 IF chat IS NULL THEN
  who:=welmity_admin.wa_daily_staff('whatsapp-live-templates.view');
  can_manage:=true;
 ELSE
  who:=welmity_admin.wa_daily_staff('whatsapp-inbox.initiate');
  IF who IS DISTINCT FROM welmity_admin.wa_daily_staff(CASE WHEN wide THEN 'whatsapp-inbox.all' ELSE 'whatsapp-inbox.assigned' END) THEN RAISE insufficient_privilege; END IF;
  PERFORM 1 FROM welmity_admin.whatsapp_live_conversations c JOIN welmity_admin.whatsapp_live_recipients r ON r.id=c.recipient_id
   WHERE c.id=chat AND (wide OR c.assigned_to=who) AND c.recycled IS NULL AND c.status<>'archived'
    AND r.recycled IS NULL AND NOT r.archived AND r.consent_state='granted' FOR SHARE OF c,r;
  IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
  can_manage:='whatsapp-live-templates.view'=ANY(welmity_admin.wa_ems_rights_v1(who));
 END IF;
 IF who IS NULL THEN RAISE insufficient_privilege; END IF;
 SELECT id INTO sync_id FROM welmity_admin.whatsapp_live_template_sync_events WHERE binding=account_key AND outcome='success' ORDER BY started_at DESC LIMIT 1;
 SELECT jsonb_agg(x ORDER BY lower(x.snapshot->>'name'),x.id) INTO result FROM (
  SELECT t.id,t.revision,t.seen_at AS seen,t.last_sync IS DISTINCT FROM sync_id AS missing,v.snapshot,
   (t.seen_at BETWEEN clock_timestamp()-interval '24 hours' AND clock_timestamp() AND t.last_sync=sync_id) IS TRUE AS fresh,
   g.enabled,g.fields,g.version,g.revision AS authorized,m.purpose,m.provider_verified AS verified
  FROM welmity_admin.whatsapp_live_templates t JOIN welmity_admin.whatsapp_live_template_versions v ON v.template_id=t.id AND v.revision=t.revision AND v.binding=t.binding
  LEFT JOIN LATERAL (SELECT * FROM welmity_admin.wa_template_grants WHERE template_id=t.id AND binding=t.binding ORDER BY version DESC LIMIT 1) g ON true
  LEFT JOIN LATERAL (SELECT purpose,provider_verified FROM welmity_admin.whatsapp_operational_templates
   WHERE lower(content_sid)=lower(t.content_sid) ORDER BY provider_verified DESC NULLS LAST,purpose LIMIT 1) m ON true
  WHERE t.binding=account_key AND lower(t.content_sid)<>lower(otp_sid) AND v.snapshot->>'isolated'='false'
   AND v.snapshot->>'status'='approved' AND v.snapshot->>'category'='utility'
   AND jsonb_array_length(v.snapshot->'components')=1 AND v.snapshot#>>'{components,0,kind}'='twilio/text'
   AND (can_manage OR (g.enabled AND g.revision=t.revision) OR m.provider_verified)
 ) x;
 IF result IS NULL THEN RAISE EXCEPTION 'No visible catalogue evidence' USING ERRCODE='PWA01'; END IF;
 INSERT INTO welmity_admin.audit(actor_id,module,action,target) VALUES(who,'whatsapp','catalogue_read',coalesce(chat::text,'register'));
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION welmity_admin.wa_catalogue_read_v1(text,text,uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION welmity_admin.wa_catalogue_read_v1(text,text,uuid,boolean) TO welmity_admin_runtime;

-- Page on message activity, not management edits. Pending senders retain the
-- lifecycle listing's metadata-only ceiling; never join them to saved history.
CREATE FUNCTION welmity_admin.wa_activity_page_v1(wide boolean,boundary timestamptz,edge uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE who uuid; rights text[]; result jsonb; contacts boolean; pending boolean; days integer;
BEGIN
 PERFORM pg_advisory_xact_lock(28410,77);
 IF wide IS NULL OR (edge IS NULL)<>(boundary IS NULL) THEN RAISE invalid_parameter_value; END IF;
 who:=welmity_admin.wa_daily_staff(CASE WHEN wide THEN 'whatsapp-inbox.all' ELSE 'whatsapp-inbox.assigned' END);
 rights:=welmity_admin.wa_ems_rights_v1(who);
 contacts:=welmity_admin.rbac_staff_scope_v1('whatsapp-live-contacts.view') IS NOT NULL;
 SELECT i.retention_days,contacts AND 'whatsapp-inbox.unsaved'=ANY(rights) AND i.staff_read_enabled AND i.unknown_capture_enabled AND l.inbound_enabled
 INTO STRICT days,pending FROM welmity_admin.whatsapp_live_inbox_control i CROSS JOIN welmity_admin.whatsapp_live_release_control l
 WHERE i.singleton AND i.enabled AND l.singleton AND l.master_enabled AND l.real_contacts_enabled FOR SHARE OF i,l;
  -- Compute a change token over scoped keys in the same snapshot as the page.
  -- Do not materialize message bodies or profiles for the entire inbox.
  WITH eligible AS MATERIALIZED (
   SELECT c.id,greatest(m.occurred_at,c.last_inbound_at,c.created_at) AS activity,m.id AS mid
   FROM welmity_admin.whatsapp_live_conversations c
   LEFT JOIN welmity_admin.whatsapp_live_recipients r ON r.id=c.recipient_id
   LEFT JOIN welmity_admin.whatsapp_live_unknown_contacts u ON pending AND c.recipient_id IS NULL AND u.id=c.unknown_contact_id AND u.conversation_id=c.id
   LEFT JOIN LATERAL (SELECT id,occurred_at FROM welmity_admin.whatsapp_live_messages
    WHERE conversation_id=c.id AND recycled IS NULL AND (r.id IS NOT NULL OR
     (direction='inbound' AND content_removed_at IS NULL AND created_at>statement_timestamp()-make_interval(days=>days)))
    ORDER BY occurred_at DESC,id DESC LIMIT 1) m ON true
   WHERE (wide OR c.assigned_to=who) AND c.recycled IS NULL AND c.status<>'archived'
    AND ((r.id IS NOT NULL AND r.recycled IS NULL AND NOT r.archived AND r.consent_state='granted') OR
     (pending AND u.state='pending' AND u.recipient_id IS NULL AND u.last_inbound_at>statement_timestamp()-make_interval(days=>days) AND m.id IS NOT NULL))
  ), page AS MATERIALIZED (
  SELECT c.id,c.status,c.assigned_to IS NOT NULL AS assigned,coalesce(r.category,'unsaved') AS category,
   CASE WHEN contacts AND 'whatsapp-inbox.search'=ANY(rights) THEN r.reference END AS reference,
   CASE WHEN contacts THEN coalesce(r.phone_suffix,u.phone_suffix) END AS suffix,
   u.id IS NOT NULL AS pending_sender,k.activity AS updated_at,
   CASE WHEN p.recipient_id IS NOT NULL THEN jsonb_build_object('id',p.recipient_id,'cipher',p.profile_ciphertext,'fp',p.key_fingerprint) END AS profile,
   CASE WHEN r.id IS NOT NULL AND m.content_removed_at IS NULL AND m.created_at>clock_timestamp()-make_interval(days=>days)
    THEN to_jsonb(m)-'created_at' END AS last
  FROM eligible k JOIN welmity_admin.whatsapp_live_conversations c ON c.id=k.id
  LEFT JOIN welmity_admin.whatsapp_live_recipients r ON r.id=c.recipient_id
  LEFT JOIN welmity_admin.whatsapp_live_unknown_contacts u ON pending AND c.recipient_id IS NULL AND u.id=c.unknown_contact_id AND u.conversation_id=c.id
  LEFT JOIN welmity_admin.whatsapp_live_customer_profiles p ON contacts AND 'whatsapp-live-contacts.profile'=ANY(rights) AND p.recipient_id=r.id
  LEFT JOIN LATERAL (SELECT direction,provider_message_sid,dispatch_request_id,body_ciphertext,key_fingerprint,content_removed_at,created_at,occurred_at
   FROM welmity_admin.whatsapp_live_messages WHERE id=k.mid AND conversation_id=c.id AND recycled IS NULL) m ON r.id IS NOT NULL
  WHERE (wide OR c.assigned_to=who) AND c.recycled IS NULL AND c.status<>'archived'
   AND ((r.id IS NOT NULL AND r.recycled IS NULL AND NOT r.archived AND r.consent_state='granted') OR
    (pending AND u.state='pending' AND u.recipient_id IS NULL))
   AND (edge IS NULL OR k.activity<boundary OR (k.activity=boundary AND c.id>edge))
  ORDER BY k.activity DESC,c.id LIMIT 101 FOR SHARE OF c
 ) SELECT jsonb_build_object('items',coalesce(jsonb_agg(page ORDER BY updated_at DESC,id),'[]'::jsonb),
   'ordering',(SELECT encode(sha256(convert_to(coalesce(string_agg(id::text||':'||extract(epoch FROM activity)::text,',' ORDER BY activity DESC,id),''),'UTF8')),'hex') FROM eligible))
 INTO result FROM page;
 INSERT INTO welmity_admin.whatsapp_live_staff_read_events(actor_id) VALUES(who);
 INSERT INTO welmity_admin.audit(actor_id,module,action,target) VALUES(who,'whatsapp',CASE WHEN wide THEN 'all' ELSE 'assigned' END,'whatsapp-inbox');
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION welmity_admin.wa_activity_page_v1(boolean,timestamptz,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION welmity_admin.wa_activity_page_v1(boolean,timestamptz,uuid) TO welmity_admin_runtime;

-- Enrich only rows already authorized by the installed scoped history RPC.
CREATE FUNCTION welmity_admin.wa_activity_history_v1(cid uuid,wide boolean,boundary timestamptz,edge uuid,as_of timestamptz)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb; messages jsonb; activity timestamptz;
BEGIN
 result:=welmity_admin.workspace_history_v1(cid,wide,boundary,edge,as_of);
 IF result IS NULL THEN RETURN NULL; END IF;
 SELECT greatest(c.last_inbound_at,c.created_at,(SELECT max(occurred_at) FROM welmity_admin.whatsapp_live_messages WHERE conversation_id=c.id AND recycled IS NULL))
 INTO STRICT activity FROM welmity_admin.whatsapp_live_conversations c WHERE c.id=cid;
 SELECT coalesce(jsonb_agg(x.msg||jsonb_build_object('providerStatus',d.provider_status,'outcome',d.outcome,'template',d.message_type='template',
  'submission',CASE WHEN u.request_id IS NULL THEN NULL WHEN d.provider_message_sid IS NOT NULL THEN 'linked'
    WHEN d.outcome IN ('reserved','uncertain') THEN 'ambiguous' ELSE u.submission END) ORDER BY x.n),'[]'::jsonb)
 INTO messages FROM jsonb_array_elements(result->'messages') WITH ORDINALITY x(msg,n)
 JOIN welmity_admin.whatsapp_live_conversations c ON c.id=cid
 LEFT JOIN welmity_admin.whatsapp_live_dispatch d ON x.msg->>'direction'='outbound' AND d.request_id=(x.msg->>'dispatch_request_id')::uuid AND d.recipient_id=c.recipient_id
 LEFT JOIN welmity_admin.whatsapp_outbound_uploads u ON u.request_id=d.request_id;
 IF welmity_admin.rbac_staff_scope_v1('whatsapp-live-contacts.view') IS NULL OR
    ('whatsapp-inbox.search'=ANY(welmity_admin.wa_ems_rights_v1(current_setting('welmity.whatsapp_actor')::uuid))) IS NOT TRUE THEN
  result:=result#-'{conversation,reference}';
 END IF;
 RETURN jsonb_set(jsonb_set(result,'{messages}',messages),'{conversation,updated_at}',to_jsonb(activity));
END $$;
REVOKE ALL ON FUNCTION welmity_admin.wa_activity_history_v1(uuid,boolean,timestamptz,uuid,timestamptz) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION welmity_admin.wa_activity_history_v1(uuid,boolean,timestamptz,uuid,timestamptz) TO welmity_admin_runtime;
COMMIT;