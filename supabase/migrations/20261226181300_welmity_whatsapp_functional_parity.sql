-- WELMITY gokdkwtgudroxvkmibmn only. Proposal 157, version 20261226181300.
BEGIN;
SET LOCAL search_path=pg_catalog,pg_temp;
SET LOCAL lock_timeout='5s';
DO $$
DECLARE fn regprocedure; body text; needle text; replacement text;
BEGIN
 IF current_user<>'postgres' OR session_user<>'postgres' OR current_database()<>'postgres' OR pg_is_in_recovery()
 OR current_setting('server_version_num')::int NOT BETWEEN 170000 AND 179999
 OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7709920285411005668'
 OR (SELECT count(*) FROM supabase_migrations.schema_migrations)<>156
 OR (SELECT max(version) FROM supabase_migrations.schema_migrations) IS DISTINCT FROM '20261226181200'
 OR NOT EXISTS(SELECT FROM pg_roles WHERE rolname='welmity_admin_runtime' AND NOT rolsuper AND NOT rolbypassrls)
 THEN RAISE EXCEPTION 'Expected WELMITY migration 156'; END IF;
 PERFORM pg_advisory_xact_lock(784392613);
 PERFORM pg_advisory_xact_lock(28412,0);
 PERFORM pg_advisory_xact_lock(28410,77);
 FOREACH fn IN ARRAY ARRAY[
  'welmity_admin.wa_catalogue_read_v1(text,text,uuid,boolean)'::regprocedure,
  'welmity_admin.wa_activity_page_v1(boolean,timestamptz,uuid)'::regprocedure,
  'welmity_admin.wa_activity_history_v1(uuid,boolean,timestamptz,uuid,timestamptz)'::regprocedure,
  'welmity_admin.inbox_lifecycle_v1(boolean,text,uuid,integer,text,uuid,text,integer)'::regprocedure,
  'welmity_admin.wa_ems_rights_v1(uuid)'::regprocedure,'welmity_admin.wa_daily_staff(text)'::regprocedure,
  'welmity_admin.rbac_staff_scope_v1(text)'::regprocedure]
 LOOP
  IF NOT EXISTS(SELECT FROM pg_proc WHERE oid=fn AND prosecdef AND proowner=current_user::regrole)
  THEN RAISE EXCEPTION 'Unexpected authority: %',fn; END IF;
 END LOOP;
 -- Narrow edits preserve existing pruning, appointed-resource filters, ACLs and lifecycle operations.
 FOR fn,needle,replacement IN SELECT * FROM (VALUES
  ('welmity_admin.business_keys_v1(text[])'::regprocedure,$a$'whatsapp-inbox.unsaved','whatsapp-inbox.status'$a$,
   $a$'whatsapp-inbox.unsaved','whatsapp-inbox.unsaved_history','whatsapp-inbox.status'$a$),
  ('welmity_admin.business_prune_v1(text[])'::regprocedure,$a$('whatsapp-inbox.unsaved','whatsapp-live-contacts.view')$a$,
   $a$('whatsapp-inbox.unsaved','whatsapp-live-contacts.view'),('whatsapp-inbox.unsaved_history','whatsapp-inbox.unsaved')$a$),
  ('welmity_admin.inbox_lifecycle_v1(boolean,text,uuid,integer,text,uuid,text,integer)'::regprocedure,
   $a$CASE WHEN 'whatsapp-live-contacts.convert'=ANY(rights) THEN c.id END conversation_id$a$,
   $a$CASE WHEN rights && ARRAY['whatsapp-live-contacts.convert','whatsapp-inbox.unsaved_history'] THEN c.id END conversation_id$a$),
  -- Match 156's pending sidebar release, including for adopted roles.
  ('welmity_admin.inbox_lifecycle_v1(boolean,text,uuid,integer,text,uuid,text,integer)'::regprocedure,
   $a$IF op='unsaved' THEN$a$,
   $a$IF op='unsaved' THEN
    PERFORM 1 FROM welmity_admin.whatsapp_live_inbox_control WHERE singleton AND enabled AND staff_read_enabled FOR SHARE;
    IF NOT FOUND THEN RAISE insufficient_privilege; END IF;$a$)
 ) AS changes(signature,old_text,new_text) LOOP
  SELECT pg_get_functiondef(oid) INTO STRICT body FROM pg_proc WHERE oid=fn AND proowner=current_user::regrole;
  IF cardinality(string_to_array(body,needle))<>2 THEN RAISE EXCEPTION 'Unexpected definition: %',fn; END IF;
  EXECUTE replace(body,needle,replacement);
 END LOOP;
END $$;

-- Saved history and receipts stay on 156. Only a scoped pending sender can reach this read.
CREATE FUNCTION welmity_admin.wa_pending_history_v1(cid uuid,wide boolean,boundary timestamptz,edge uuid,as_of timestamptz)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE who uuid; rights text[]; result jsonb;
BEGIN
 IF cid IS NULL OR wide IS NULL OR (boundary IS NULL)<>(edge IS NULL) OR (edge IS NOT NULL AND as_of IS NULL)
 THEN RAISE invalid_parameter_value; END IF;
 -- The page/history transaction already holds 28410,77. Never invert lifecycle lock order.
 PERFORM pg_advisory_xact_lock(28410,77);
 who:=welmity_admin.wa_daily_staff(CASE WHEN wide THEN 'whatsapp-inbox.all' ELSE 'whatsapp-inbox.assigned' END);
 rights:=welmity_admin.wa_ems_rights_v1(who);
 -- business_prune_v1 already enforces unsaved -> contacts.view and inbox scope.
 IF ('whatsapp-inbox.unsaved_history'=ANY(rights)) IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
 as_of:=least(as_of,statement_timestamp());
 SELECT jsonb_build_object('asOf',as_of,'conversation',jsonb_build_object('id',c.id,'category','unsaved','status',c.status,
   'pending_sender',true,'suffix',u.phone_suffix,'updated_at',greatest(c.created_at,c.last_inbound_at,h.latest)), 'messages',h.items)
 INTO result FROM welmity_admin.whatsapp_live_conversations c
 JOIN welmity_admin.whatsapp_live_unknown_contacts u ON u.id=c.unknown_contact_id AND u.conversation_id=c.id
 CROSS JOIN welmity_admin.whatsapp_live_inbox_control i CROSS JOIN welmity_admin.whatsapp_live_release_control l
 CROSS JOIN LATERAL (
  WITH retained AS (SELECT m.id,m.direction,m.provider_message_sid,m.occurred_at,m.body_ciphertext,m.key_fingerprint,m.content_removed_at
   FROM welmity_admin.whatsapp_live_messages m WHERE m.conversation_id=c.id AND m.direction='inbound'
   AND m.dispatch_request_id IS NULL AND m.recycled IS NULL AND m.content_removed_at IS NULL AND m.created_at<=as_of
   AND m.created_at>clock_timestamp()-make_interval(days=>i.retention_days))
  SELECT (SELECT max(occurred_at) FROM retained) latest,
   coalesce(jsonb_agg(x ORDER BY occurred_at DESC,id DESC),'[]'::jsonb) items
  FROM (SELECT * FROM retained WHERE edge IS NULL OR (occurred_at,id)<(boundary,edge) ORDER BY occurred_at DESC,id DESC LIMIT 51) x
 ) h
 WHERE c.id=cid AND (wide OR c.assigned_to=who) AND c.recycled IS NULL AND c.status<>'archived' AND c.recipient_id IS NULL
 AND u.state='pending' AND u.recipient_id IS NULL AND u.last_inbound_at>clock_timestamp()-make_interval(days=>i.retention_days)
 AND i.singleton AND i.enabled AND i.staff_read_enabled AND i.unknown_capture_enabled AND l.singleton AND l.master_enabled AND l.real_contacts_enabled AND l.inbound_enabled
 AND h.latest IS NOT NULL FOR SHARE OF c,u,i,l;
 IF result IS NOT NULL THEN
  INSERT INTO welmity_admin.whatsapp_live_staff_read_events(actor_id,conversation_id) VALUES(who,cid);
  INSERT INTO welmity_admin.audit(actor_id,module,action,target) VALUES(who,'whatsapp','pending_read',cid::text);
 END IF;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION welmity_admin.wa_pending_history_v1(uuid,boolean,timestamptz,uuid,timestamptz) FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;
GRANT EXECUTE ON FUNCTION welmity_admin.wa_pending_history_v1(uuid,boolean,timestamptz,uuid,timestamptz) TO welmity_admin_runtime;

-- Register: approved Utility text only, as specified by templates.view. Picker:
-- validate the inbox scope, not eligibility to dispatch. No send ticket or provider SID.
CREATE OR REPLACE FUNCTION welmity_admin.wa_catalogue_read_v1(account_key text,otp_sid text,chat uuid,wide boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE who uuid; rights text[]; full_view boolean; sync_id uuid; result jsonb;
BEGIN
 PERFORM pg_advisory_xact_lock(28410,77);
 IF wide IS NULL OR (account_key ~ '^[0-9a-f]{64}$' AND otp_sid ~* '^HX[0-9a-f]{32}$') IS NOT TRUE THEN RAISE invalid_parameter_value; END IF;
 IF chat IS NULL THEN
  who:=welmity_admin.wa_daily_staff('whatsapp-live-templates.view');
  full_view:=true;
 ELSE
  who:=welmity_admin.wa_daily_staff(CASE WHEN wide THEN 'whatsapp-inbox.all' ELSE 'whatsapp-inbox.assigned' END);
  rights:=welmity_admin.wa_ems_rights_v1(who);
  full_view:='whatsapp-live-templates.view'=ANY(rights);
  IF (full_view OR 'whatsapp-inbox.initiate'=ANY(rights)) IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
  PERFORM 1 FROM welmity_admin.whatsapp_live_conversations c
   WHERE c.id=chat AND (wide OR c.assigned_to=who) AND c.recycled IS NULL AND c.status<>'archived'
   AND (EXISTS(SELECT FROM welmity_admin.whatsapp_live_recipients r WHERE r.id=c.recipient_id AND r.recycled IS NULL AND NOT r.archived)
    OR (c.recipient_id IS NULL AND 'whatsapp-inbox.unsaved_history'=ANY(rights)
     AND EXISTS(SELECT FROM welmity_admin.whatsapp_live_unknown_contacts u CROSS JOIN welmity_admin.whatsapp_live_inbox_control i
      CROSS JOIN welmity_admin.whatsapp_live_release_control l WHERE u.id=c.unknown_contact_id AND u.conversation_id=c.id AND u.state='pending'
      AND u.recipient_id IS NULL AND i.singleton AND i.unknown_capture_enabled AND l.singleton AND l.inbound_enabled
      AND u.last_inbound_at>clock_timestamp()-make_interval(days=>i.retention_days)
      AND EXISTS(SELECT FROM welmity_admin.whatsapp_live_messages b WHERE b.conversation_id=c.id AND b.direction='inbound'
       AND b.dispatch_request_id IS NULL AND b.recycled IS NULL AND b.content_removed_at IS NULL AND b.created_at>clock_timestamp()-make_interval(days=>i.retention_days))))) FOR SHARE OF c;
  IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
 END IF;
 IF who IS NULL THEN RAISE insufficient_privilege; END IF;
 -- The EMS helper does not require the staff read switch for template views
 -- or adopted inbox roles. Lock the operational release for both read paths.
 PERFORM 1 FROM welmity_admin.whatsapp_live_inbox_control i
 WHERE i.singleton AND i.enabled AND i.staff_read_enabled FOR SHARE OF i;
 IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
 SELECT e.id INTO sync_id FROM welmity_admin.whatsapp_live_template_sync_events e
  WHERE e.binding=account_key AND e.outcome='success' ORDER BY e.started_at DESC,e.id DESC LIMIT 1;
 IF sync_id IS NULL AND NOT EXISTS(SELECT FROM welmity_admin.whatsapp_live_templates t WHERE t.binding=account_key)
 THEN RAISE EXCEPTION 'Catalogue binding unavailable' USING ERRCODE='PWA01'; END IF;
 IF EXISTS(SELECT FROM welmity_admin.whatsapp_live_templates t WHERE t.binding=account_key
  AND NOT EXISTS(SELECT FROM welmity_admin.whatsapp_live_template_versions v WHERE v.binding=t.binding AND v.template_id=t.id AND v.revision=t.revision))
 THEN RAISE EXCEPTION 'Catalogue revision unavailable' USING ERRCODE='PWA02'; END IF;
 SELECT coalesce(jsonb_agg(x ORDER BY lower(x.snapshot->>'name'),x.id),'[]'::jsonb) INTO result FROM (
  SELECT t.id,t.revision,t.seen_at AS seen,t.last_sync IS DISTINCT FROM sync_id AS missing,
   jsonb_set(v.snapshot,'{components}',jsonb_build_array(txt.part)) AS snapshot,
   jsonb_array_length(v.snapshot->'components')<>1 AS multiple_types,
   (t.seen_at BETWEEN clock_timestamp()-interval '24 hours' AND clock_timestamp() AND t.last_sync=sync_id) IS TRUE AS fresh,
   g.enabled,g.fields,g.version,g.revision AS authorized,m.purpose,m.provider_verified AS verified
  FROM welmity_admin.whatsapp_live_templates t JOIN welmity_admin.whatsapp_live_template_versions v
   ON v.template_id=t.id AND v.revision=t.revision AND v.binding=t.binding
  CROSS JOIN LATERAL (SELECT part FROM jsonb_array_elements(v.snapshot->'components') a(part)
    WHERE part->>'kind'='twilio/text' LIMIT 1) txt
  LEFT JOIN LATERAL (SELECT a.enabled,a.fields,a.version,a.revision FROM welmity_admin.wa_template_grants a
   WHERE a.template_id=t.id AND a.binding=t.binding ORDER BY a.version DESC LIMIT 1) g ON true
  LEFT JOIN LATERAL (SELECT o.purpose,o.provider_verified FROM welmity_admin.whatsapp_operational_templates o
   WHERE lower(o.content_sid)=lower(t.content_sid) ORDER BY o.provider_verified DESC NULLS LAST,o.purpose LIMIT 1) m ON true
  WHERE t.binding=account_key AND lower(t.content_sid)<>lower(otp_sid) AND v.snapshot->'isolated'='false'::jsonb
   AND v.snapshot->>'status'='approved' AND v.snapshot->>'category'='utility'
   AND coalesce(v.snapshot->>'approvedType','') !~* 'authentication|otp'
   AND NOT EXISTS(SELECT FROM jsonb_array_elements(v.snapshot->'components') a(part) WHERE part->>'kind' ~* 'authentication|otp')
   -- Initiate alone sees mapped or explicitly authorized records, not the full register.
   AND (full_view OR (g.enabled AND g.revision=t.revision) OR m.purpose IS NOT NULL)
 ) x;
 INSERT INTO welmity_admin.audit(actor_id,module,action,target) VALUES(who,'whatsapp','catalogue_read',coalesce(chat::text,'register'));
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION welmity_admin.wa_catalogue_read_v1(text,text,uuid,boolean) FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;
GRANT EXECUTE ON FUNCTION welmity_admin.wa_catalogue_read_v1(text,text,uuid,boolean) TO welmity_admin_runtime;
COMMIT;