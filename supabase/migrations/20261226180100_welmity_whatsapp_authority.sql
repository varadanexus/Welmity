-- Unapplied. Restricted runtime only. No changes to owner RLS or workers.
DO $$ BEGIN
 IF current_user<>'postgres' OR current_database()<>'postgres' OR pg_is_in_recovery()
 OR (SELECT system_identifier::text FROM pg_catalog.pg_control_system()) IS DISTINCT FROM '7709920285411005668'
 OR NOT EXISTS(SELECT FROM supabase_migrations.schema_migrations WHERE version='20261224130000')
 OR to_regclass('welmity_admin.staff_permission_terms') IS NULL OR to_regclass('welmity_admin.wa_campaign_authority') IS NOT NULL
 OR to_regclass('welmity_admin.wa_template_grants') IS NULL THEN RAISE EXCEPTION 'Unexpected WhatsApp baseline'; END IF;
END $$;
-- No runtime authority to set ceilings. Approval applies only to one month and base revision.
CREATE TABLE welmity_admin.wa_budget_approval(month_start date PRIMARY KEY,revision integer NOT NULL,ceiling integer NOT NULL CHECK(ceiling BETWEEN 1 AND 1000000000));
ALTER TABLE welmity_admin.wa_budget_approval ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON welmity_admin.wa_budget_approval FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;
CREATE FUNCTION welmity_admin.wa_daily_staff(k text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE who uuid; rights text[]; fresh boolean; page text:=split_part(k,'.',1);
BEGIN
 IF current_setting('transaction_isolation')<>'read committed' OR k IS NULL THEN RAISE insufficient_privilege; END IF;
 SELECT u.id,s.created_at>=clock_timestamp()-interval '10 minutes',ARRAY(
  SELECT DISTINCT g FROM (SELECT unnest(r.permissions) g UNION ALL SELECT t.permission FROM welmity_admin.staff_permission_terms t WHERE t.user_id=u.id AND t.effect='grant' AND t.starts_at<=statement_timestamp() AND t.ends_at>statement_timestamp()) x
  WHERE NOT EXISTS(SELECT FROM welmity_admin.staff_permission_terms t WHERE t.user_id=u.id AND t.effect='deny' AND t.starts_at<=statement_timestamp() AND t.ends_at>statement_timestamp() AND (g=t.permission OR g=replace(t.permission,'.read','.write'))))
 INTO STRICT who,fresh,rights FROM welmity_admin.sessions s JOIN welmity_admin.users u ON u.id=s.user_id JOIN welmity_admin.roles r ON r.id=u.role_id
 WHERE s.token_hash=current_setting('welmity.register_session',true) AND u.id::text=current_setting('welmity.whatsapp_actor',true) AND s.expires_at>clock_timestamp() AND u.active AND NOT u.qa_account AND NOT u.must_change_password AND NOT r.is_owner FOR SHARE OF s,u,r;
 IF (k=ANY(rights) AND (NOT 'pages.explicit'=ANY(rights) OR ('page:whatsapp/'||page||'.open')=ANY(rights))) IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
 IF k IN ('whatsapp-operations.stop','whatsapp-operations.reduce_budget','whatsapp-operations.limits','whatsapp-operations.resume','whatsapp-operations.increase_budget','whatsapp-live-templates.disable','whatsapp-live-templates.enable','whatsapp-live-templates.submit','whatsapp-live-contacts.grant','whatsapp-live-contacts.reinstate','whatsapp-live-contacts.restore') AND fresh IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
 IF page='whatsapp-inbox' OR page='whatsapp-live-contacts' THEN
  PERFORM 1 FROM welmity_admin.whatsapp_live_role_permissions p JOIN welmity_admin.users u ON p.role_id=u.role_id CROSS JOIN welmity_admin.whatsapp_live_inbox_control i CROSS JOIN welmity_admin.whatsapp_live_release_control l
   WHERE u.id=who AND i.singleton AND l.singleton AND i.enabled AND i.staff_read_enabled AND l.master_enabled AND l.real_contacts_enabled AND p.assignable AND p.plan_read_assigned AND p.staff_read_revision=p.revision
   AND (k NOT IN ('whatsapp-inbox.assign','whatsapp-inbox.reassign') OR p.plan_manage_assigned)
   AND (k<>'whatsapp-inbox.reply' OR p.plan_send_freeform) AND (k<>'whatsapp-inbox.initiate' OR p.plan_send_template) FOR SHARE OF p,i,l;
  IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
 END IF;
 IF page='whatsapp-inbox' AND NOT ('whatsapp-inbox.all'=ANY(rights) OR ('whatsapp-inbox.assigned'=ANY(rights) AND (NOT 'pages.explicit'=ANY(rights) OR 'page:whatsapp-assigned.open'=ANY(rights)))) THEN RAISE insufficient_privilege; END IF;
 RETURN who;
END $$;
REVOKE ALL ON FUNCTION welmity_admin.wa_daily_staff(text) FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;

CREATE FUNCTION welmity_admin.wa_daily(k text,b jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE who uuid; result jsonb; cid uuid:=(b->>'id')::uuid; rev integer:=(b->>'revision')::integer;
 today date:=(clock_timestamp() at time zone 'Asia/Kolkata')::date; mon date:=date_trunc('month',today)::date;
 old_ctl welmity_admin.whatsapp_live_release_control%rowtype; ctl welmity_admin.whatsapp_live_release_control%rowtype;
 previous_state_value text; next_state text; pr integer:=(b->>'profileRevision')::integer;
 bud welmity_admin.whatsapp_live_monthly_budgets%rowtype; thread welmity_admin.whatsapp_live_conversations%rowtype;
 dest uuid:=(b->>'dest')::uuid; g welmity_admin.wa_template_grants%rowtype; wide boolean:=coalesce((b->>'all')::boolean,false);
BEGIN
 PERFORM pg_advisory_xact_lock(28410,77); who:=welmity_admin.wa_daily_staff(k);
 IF k IN ('whatsapp-live-contacts.archive','whatsapp-live-contacts.edit','whatsapp-live-contacts.enroll','whatsapp-live-templates.enable','whatsapp-live-templates.disable','whatsapp-operations.reduce_budget','whatsapp-operations.increase_budget','whatsapp-operations.limits','whatsapp-operations.stop','whatsapp-operations.resume') OR (k='whatsapp-live-contacts.restore' AND cid IS NOT NULL) THEN
  IF b->'confirm' IS DISTINCT FROM 'true'::jsonb THEN RAISE insufficient_privilege; END IF;
 END IF;
 IF length(coalesce(b->>'query',''))>120 OR coalesce((b->>'offset')::int,0) NOT BETWEEN 0 AND 1000000 THEN RAISE invalid_parameter_value;END IF;
 INSERT INTO welmity_admin.audit(actor_id,action,module,target) VALUES(who,split_part(k,'.',2),'whatsapp',coalesce(cid::text,split_part(k,'.',1)));
 IF k='whatsapp-operations.analytics' THEN
  SELECT jsonb_agg(to_jsonb(x)) INTO result FROM (SELECT dispatch_day,coalesce(provider_status,outcome) status,count(*) n FROM welmity_admin.whatsapp_live_dispatch WHERE dispatch_day BETWEEN today-30 AND today GROUP BY 1,2 ORDER BY 1 DESC)x;
  RETURN coalesce(result,'[]');
 ELSIF k IN ('whatsapp-operations.budget','whatsapp-operations.reduce_budget','whatsapp-operations.increase_budget') THEN
  PERFORM welmity_admin.wa_daily_staff('whatsapp-operations.budget');
  SELECT * INTO STRICT bud FROM welmity_admin.whatsapp_live_monthly_budgets WHERE month_start=mon FOR UPDATE;
  IF k<>'whatsapp-operations.budget' THEN
   IF rev IS DISTINCT FROM bud.revision OR b->>'month' IS DISTINCT FROM mon::text THEN RAISE serialization_failure; END IF;
   IF k='whatsapp-operations.increase_budget' THEN
    PERFORM 1 FROM welmity_admin.wa_budget_approval a CROSS JOIN welmity_admin.whatsapp_live_release_control l WHERE a.month_start=mon AND a.revision=rev AND (b->>'cap')::integer BETWEEN bud.cap_units+1 AND a.ceiling AND l.singleton AND l.budget_enabled AND l.daily_limit_enabled AND l.recipient_limit_enabled FOR SHARE OF a,l;
    IF NOT FOUND OR b->>'confirm' IS DISTINCT FROM 'true' THEN RAISE insufficient_privilege; END IF;
   ELSIF ((b->>'cap')::integer BETWEEN 0 AND bud.cap_units-1) IS NOT TRUE THEN RAISE serialization_failure; END IF;
   UPDATE welmity_admin.whatsapp_live_monthly_budgets SET cap_units=(b->>'cap')::integer,revision=revision+1,updated_by=who,updated_at=now() WHERE month_start=mon RETURNING * INTO bud;
   INSERT INTO welmity_admin.whatsapp_live_budget_events(month_start,revision,cap_units,template_units,freeform_units,actor_id) VALUES(mon,bud.revision,bud.cap_units,bud.template_units,bud.freeform_units,who);
  END IF;
  RETURN (SELECT jsonb_build_object('month',mon,'revision',bud.revision,'cap',bud.cap_units,'reservations',count(*),'used',coalesce(sum(CASE WHEN message_type='template' THEN bud.template_units ELSE bud.freeform_units END),0),'enforced',(SELECT budget_enabled FROM welmity_admin.whatsapp_live_release_control WHERE singleton)) FROM welmity_admin.whatsapp_live_dispatch WHERE dispatch_day>=mon AND dispatch_day<mon+interval '1 month');
 ELSIF k IN ('whatsapp-operations.controls','whatsapp-operations.stop','whatsapp-operations.limits','whatsapp-operations.resume') THEN
  PERFORM welmity_admin.wa_daily_staff('whatsapp-operations.controls');
  SELECT * INTO STRICT old_ctl FROM welmity_admin.whatsapp_live_release_control WHERE singleton FOR UPDATE; ctl:=old_ctl;
  IF k<>'whatsapp-operations.controls' THEN
   IF rev IS DISTINCT FROM ctl.revision THEN RAISE serialization_failure; END IF;
   IF k='whatsapp-operations.stop' THEN ctl.outbound_enabled:=false;
   ELSIF k='whatsapp-operations.resume' THEN
    PERFORM welmity_admin.wa_daily_staff('whatsapp-operations.budget');
    SELECT * INTO STRICT bud FROM welmity_admin.whatsapp_live_monthly_budgets WHERE month_start=mon FOR SHARE;
    IF b->>'confirm' IS DISTINCT FROM 'true' OR ctl.outbound_enabled OR NOT (ctl.master_enabled AND ctl.real_contacts_enabled AND ctl.budget_enabled AND ctl.daily_limit_enabled AND ctl.recipient_limit_enabled)
     OR NOT EXISTS(SELECT FROM welmity_admin.whatsapp_live_callback_control WHERE singleton AND status_enabled)
     OR (SELECT coalesce(sum(CASE WHEN message_type='template' THEN bud.template_units ELSE bud.freeform_units END),0) FROM welmity_admin.whatsapp_live_dispatch WHERE dispatch_day>=mon AND dispatch_day<mon+interval '1 month')+least(bud.template_units,bud.freeform_units)>bud.cap_units THEN RAISE insufficient_privilege; END IF;
    ctl.outbound_enabled:=true;
   ELSE
    ctl.daily_limit:=(b->>'daily')::integer;ctl.recipient_daily_limit:=(b->>'personal')::integer;
    IF (ctl.daily_limit BETWEEN 1 AND old_ctl.daily_limit AND ctl.recipient_daily_limit BETWEEN 1 AND least(ctl.daily_limit,old_ctl.recipient_daily_limit)) IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
    ctl.daily_limit_enabled:=true;ctl.recipient_limit_enabled:=true;
   END IF;
   UPDATE welmity_admin.whatsapp_live_release_control SET outbound_enabled=ctl.outbound_enabled,daily_limit_enabled=ctl.daily_limit_enabled,recipient_limit_enabled=ctl.recipient_limit_enabled,daily_limit=ctl.daily_limit,recipient_daily_limit=ctl.recipient_daily_limit,revision=revision+1,updated_at=clock_timestamp() WHERE singleton RETURNING * INTO ctl;
   INSERT INTO welmity_admin.whatsapp_live_configuration_events(actor_id,revision,setting,previous_value,new_value)
    SELECT who,ctl.revision,f,to_jsonb(old_ctl)->f,to_jsonb(ctl)->f FROM unnest(array['outbound_enabled','daily_limit_enabled','recipient_limit_enabled','daily_limit','recipient_daily_limit']) f WHERE to_jsonb(old_ctl)->f IS DISTINCT FROM to_jsonb(ctl)->f;
  END IF;
  RETURN jsonb_build_object('revision',ctl.revision,'outbound',ctl.outbound_enabled,'daily',ctl.daily_limit,'personal',ctl.recipient_daily_limit,'dailyEnabled',ctl.daily_limit_enabled,'personalEnabled',ctl.recipient_limit_enabled);
 ELSIF k='whatsapp-live-contacts.view' OR (k='whatsapp-live-contacts.restore' AND cid IS NULL) THEN
  PERFORM welmity_admin.wa_daily_staff('whatsapp-live-contacts.view');
  RETURN coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM (SELECT id,revision,reference,phone_suffix,category,consent_state,archived FROM welmity_admin.whatsapp_live_recipients WHERE recycled IS NULL AND archived=(k='whatsapp-live-contacts.restore') AND strpos(lower(concat_ws(' ',reference,phone_suffix,category,consent_state)),lower(coalesce(b->>'query','')))>0 ORDER BY updated_at DESC,id LIMIT 200 OFFSET coalesce((b->>'offset')::int,0))x),'[]');
 ELSIF k IN ('whatsapp-live-contacts.archive','whatsapp-live-contacts.restore') THEN
  PERFORM welmity_admin.wa_daily_staff('whatsapp-live-contacts.view');
  UPDATE welmity_admin.whatsapp_live_recipients SET archived=NOT archived,revision=revision+1,updated_by=who,updated_at=now() WHERE id=cid AND revision=rev AND recycled IS NULL AND archived=(k='whatsapp-live-contacts.restore') AND b->>'confirm'='true';
  IF NOT FOUND THEN RAISE serialization_failure; END IF;
 ELSIF k IN ('whatsapp-live-contacts.profile','whatsapp-live-contacts.edit') THEN
  PERFORM welmity_admin.wa_daily_staff('whatsapp-live-contacts.view');
  PERFORM welmity_admin.wa_daily_staff('whatsapp-live-contacts.profile');
  PERFORM 1 FROM welmity_admin.whatsapp_live_recipients WHERE id=cid AND revision=rev AND recycled IS NULL AND NOT archived FOR UPDATE;
  IF NOT FOUND THEN RAISE serialization_failure; END IF;
  IF k='whatsapp-live-contacts.profile' THEN
   RETURN (SELECT jsonb_build_object('cipher',profile_ciphertext,'fp',key_fingerprint,'revision',revision) FROM welmity_admin.whatsapp_live_customer_profiles WHERE recipient_id=cid);
  END IF;
  IF pr IS NULL THEN
   INSERT INTO welmity_admin.whatsapp_live_customer_profiles(recipient_id,profile_ciphertext,key_fingerprint,revision,created_by,updated_by) VALUES(cid,b->>'cipher',b->>'fp',0,who,who);
  ELSE
   UPDATE welmity_admin.whatsapp_live_customer_profiles SET profile_ciphertext=b->>'cipher',key_fingerprint=b->>'fp',revision=revision+1,updated_by=who,updated_at=now() WHERE recipient_id=cid AND revision=pr;
   IF NOT FOUND THEN RAISE serialization_failure; END IF;
  END IF;
 ELSIF k='whatsapp-live-contacts.enroll' THEN
  PERFORM welmity_admin.wa_daily_staff('whatsapp-live-contacts.view');
  INSERT INTO welmity_admin.whatsapp_live_recipients(reference,category,phone_ciphertext,phone_digest,phone_suffix,key_fingerprint,created_by,updated_by) VALUES(b->>'reference',b->>'category',b->>'cipher',b->>'digest',b->>'suffix',b->>'fp',who,who);
 ELSIF k IN ('whatsapp-live-contacts.withdraw','whatsapp-live-contacts.grant','whatsapp-live-contacts.decline','whatsapp-live-contacts.reinstate') THEN
  PERFORM welmity_admin.wa_daily_staff('whatsapp-live-contacts.view');
  IF ((b->>'date')::date BETWEEN date '1970-01-01' AND today) IS NOT TRUE OR b->>'evidence' IS NULL OR b->>'confirm' IS DISTINCT FROM 'true' THEN RAISE insufficient_privilege; END IF;
  SELECT consent_state INTO STRICT previous_state_value FROM welmity_admin.whatsapp_live_recipients WHERE id=cid AND revision=rev AND recycled IS NULL AND NOT archived FOR UPDATE;
  next_state:=CASE WHEN k='whatsapp-live-contacts.withdraw' AND previous_state_value='granted' THEN 'withdrawn'
   WHEN k='whatsapp-live-contacts.decline' AND previous_state_value='not_recorded' THEN 'declined'
   WHEN k='whatsapp-live-contacts.grant' AND previous_state_value='not_recorded' THEN 'granted'
   WHEN k='whatsapp-live-contacts.reinstate' AND previous_state_value IN ('declined','withdrawn') AND EXISTS(SELECT FROM welmity_admin.whatsapp_live_recipient_consent_events WHERE recipient_id=cid AND state=previous_state_value) AND NOT EXISTS(SELECT FROM welmity_admin.whatsapp_live_recipient_consent_events WHERE recipient_id=cid AND greatest(obtained_on,(created_at AT TIME ZONE 'Asia/Kolkata')::date)>=(b->>'date')::date) THEN 'granted' END;
  IF next_state IS NULL OR (next_state='granted' AND b->>'source'='partner_business_contact') THEN RAISE insufficient_privilege; END IF;
  UPDATE welmity_admin.whatsapp_live_recipients SET consent_state=next_state,consent_source=b->>'source',revision=revision+1,updated_by=who,updated_at=now() WHERE id=cid;
  INSERT INTO welmity_admin.whatsapp_live_recipient_consent_events(recipient_id,previous_state,state,source,revision,recorded_by,obtained_on,evidence_ciphertext) VALUES(cid,previous_state_value,next_state,b->>'source',rev+1,who,(b->>'date')::date,b->>'evidence');
 ELSIF k='whatsapp-live-templates.author' THEN
  PERFORM welmity_admin.wa_daily_staff('whatsapp-live-templates.view');
  RETURN coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM (SELECT id,revision,form,state,outcome FROM welmity_admin.whatsapp_template_drafts WHERE owner_id=who AND binding=b->>'binding' AND state<>'deleted' AND form @> '{"category":"UTILITY","kind":"twilio/text"}' ORDER BY updated_at DESC LIMIT 100)x),'[]');
 ELSIF k IN ('whatsapp-live-templates.disable','whatsapp-live-templates.enable') THEN
  PERFORM welmity_admin.wa_daily_staff('whatsapp-live-templates.view');
  SELECT * INTO g FROM welmity_admin.wa_template_grants WHERE template_id=cid ORDER BY version DESC LIMIT 1;
  IF NOT FOUND THEN
   IF k<>'whatsapp-live-templates.enable' OR NOT EXISTS(SELECT FROM welmity_admin.whatsapp_live_template_versions v WHERE v.template_id=cid AND v.revision=rev AND v.snapshot->'variables'='[]'::jsonb) THEN RAISE insufficient_privilege; END IF;
   g.binding:=b->>'binding';g.version:=0;g.enabled:=false;g.fields:='[]';g.revision:=rev;
  END IF;
  IF g.enabled<>(k='whatsapp-live-templates.disable') OR g.version IS DISTINCT FROM (b->>'version')::integer OR g.revision IS DISTINCT FROM rev OR g.binding IS DISTINCT FROM b->>'binding' OR b->>'confirm' IS DISTINCT FROM 'true' OR NOT EXISTS(SELECT FROM welmity_admin.whatsapp_live_templates WHERE id=cid AND content_sid<>b->>'otp') THEN RAISE serialization_failure; END IF;
  INSERT INTO welmity_admin.wa_template_grants(binding,template_id,revision,version,previous,enabled,fields,actor_id) VALUES(g.binding,cid,rev,g.version+1,g.enabled,NOT g.enabled,g.fields,who);
 ELSIF k IN ('whatsapp-live-templates.view','whatsapp-inbox.initiate') THEN
  IF k='whatsapp-inbox.initiate' THEN
   PERFORM welmity_admin.wa_daily_staff(CASE WHEN wide THEN 'whatsapp-inbox.all' ELSE 'whatsapp-inbox.assigned' END);
   PERFORM 1 FROM welmity_admin.whatsapp_live_conversations c JOIN welmity_admin.whatsapp_live_recipients r ON r.id=c.recipient_id WHERE c.id=cid AND c.recycled IS NULL AND r.recycled IS NULL AND (wide OR c.assigned_to=who) AND c.status<>'archived' AND NOT r.archived AND r.consent_state='granted';IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
  END IF;
  RETURN coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM (
   SELECT t.id,t.revision,t.content_sid sid,t.binding,v.snapshot,coalesce(a.version,0) version,coalesce(a.fields,'[]') fields,coalesce(a.enabled,false) enabled
   FROM welmity_admin.whatsapp_live_templates t JOIN welmity_admin.whatsapp_live_template_versions v ON v.template_id=t.id AND v.revision=t.revision
   LEFT JOIN LATERAL (SELECT * FROM welmity_admin.wa_template_grants WHERE template_id=t.id ORDER BY version DESC LIMIT 1)a ON true
   WHERE t.binding=b->>'binding' AND t.content_sid<>b->>'otp' AND (a.enabled OR k='whatsapp-live-templates.view') AND (a.revision=t.revision OR a.version IS NULL AND v.snapshot->'variables'='[]'::jsonb)
    AND v.snapshot @> '{"isolated":false,"status":"approved","category":"utility"}' AND v.snapshot#>>'{components,0,kind}'='twilio/text'
    AND t.seen_at BETWEEN clock_timestamp()-interval '24 hours' AND clock_timestamp() AND t.last_sync=(SELECT id FROM welmity_admin.whatsapp_live_template_sync_events WHERE binding=t.binding AND outcome='success' ORDER BY started_at DESC LIMIT 1) ORDER BY t.id LIMIT 200)x),'[]');
 ELSE
  IF k NOT IN ('whatsapp-inbox.all','whatsapp-inbox.assign','whatsapp-inbox.reassign','whatsapp-inbox.media','whatsapp-inbox.download') THEN RAISE insufficient_privilege; END IF;
  PERFORM welmity_admin.wa_daily_staff(CASE WHEN wide THEN 'whatsapp-inbox.all' ELSE 'whatsapp-inbox.assigned' END);
  IF k='whatsapp-inbox.all' AND cid IS NULL THEN
   RETURN jsonb_build_object('items',coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM (SELECT c.id,r.reference,r.category,c.status,c.updated_at FROM welmity_admin.whatsapp_live_conversations c JOIN welmity_admin.whatsapp_live_recipients r ON r.id=c.recipient_id WHERE c.recycled IS NULL AND r.recycled IS NULL AND c.status<>'archived' AND NOT r.archived AND r.consent_state='granted' ORDER BY c.updated_at DESC,c.id LIMIT 101)x),'[]'));
  END IF;
  SELECT c.* INTO STRICT thread FROM welmity_admin.whatsapp_live_conversations c JOIN welmity_admin.whatsapp_live_recipients r ON r.id=c.recipient_id WHERE c.id=cid AND c.recycled IS NULL AND r.recycled IS NULL AND (wide OR c.assigned_to=who) AND c.status<>'archived' AND NOT r.archived AND r.consent_state='granted' FOR UPDATE OF c,r;
  IF k='whatsapp-inbox.all' THEN
   RETURN jsonb_build_object('conversation',(SELECT jsonb_build_object('id',cid,'revision',thread.revision,'assigned',thread.assigned_to IS NOT NULL,'status',thread.status,'updated_at',thread.updated_at,'reference',reference,'category',category) FROM welmity_admin.whatsapp_live_recipients WHERE id=thread.recipient_id),'messages',coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM (SELECT id,direction,provider_message_sid,dispatch_request_id,body_ciphertext,key_fingerprint,occurred_at,content_removed_at FROM welmity_admin.whatsapp_live_messages WHERE conversation_id=cid AND recycled IS NULL AND created_at>clock_timestamp()-make_interval(days=>(SELECT retention_days FROM welmity_admin.whatsapp_live_inbox_control WHERE singleton)) ORDER BY occurred_at DESC,id DESC LIMIT 101)x),'[]'));
  ELSIF k IN ('whatsapp-inbox.assign','whatsapp-inbox.reassign') THEN
   PERFORM welmity_admin.wa_daily_staff('whatsapp-inbox.all');
   IF thread.revision IS DISTINCT FROM rev OR (thread.assigned_to IS NULL)<>(k='whatsapp-inbox.assign') THEN RAISE serialization_failure; END IF;
   IF dest IS NULL THEN RETURN coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM (SELECT u.id,u.display_name FROM welmity_admin.users u JOIN welmity_admin.roles r ON r.id=u.role_id JOIN welmity_admin.whatsapp_live_role_permissions p ON p.role_id=u.role_id WHERE u.active AND NOT u.must_change_password AND NOT u.qa_account AND NOT r.is_owner AND p.assignable AND p.plan_read_assigned AND p.staff_read_revision=p.revision AND u.id IS DISTINCT FROM thread.assigned_to AND (NOT 'pages.explicit'=ANY(r.permissions) OR 'page:whatsapp-assigned.open'=ANY(r.permissions)) AND strpos(lower(u.display_name),lower(coalesce(b->>'query','')))>0 ORDER BY u.display_name,u.id LIMIT 200)x),'[]');END IF;
   IF dest=thread.assigned_to OR b->'confirm' IS DISTINCT FROM 'true'::jsonb THEN RAISE serialization_failure; END IF;
   PERFORM 1 FROM welmity_admin.users u JOIN welmity_admin.roles r ON r.id=u.role_id JOIN welmity_admin.whatsapp_live_role_permissions p ON p.role_id=r.id WHERE u.id=dest AND u.active AND NOT u.must_change_password AND NOT u.qa_account AND NOT r.is_owner AND p.assignable AND p.plan_read_assigned AND p.staff_read_revision=p.revision AND (NOT 'pages.explicit'=ANY(r.permissions) OR 'page:whatsapp-assigned.open'=ANY(r.permissions)) FOR SHARE OF u,r,p;
   IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
   UPDATE welmity_admin.whatsapp_live_conversations SET assigned_to=dest,revision=revision+1,updated_at=now() WHERE id=cid;
   INSERT INTO welmity_admin.whatsapp_live_conversation_events(conversation_id,event_type,previous_status,new_status,previous_assignee,new_assignee,revision,recorded_by) VALUES(cid,'assignment_changed',thread.status,thread.status,thread.assigned_to,dest,rev+1,who);
  ELSE
   PERFORM welmity_admin.wa_daily_staff('whatsapp-inbox.media');
   SELECT jsonb_agg(CASE WHEN k='whatsapp-inbox.download' THEN to_jsonb(a) ELSE jsonb_build_object('id',a.id,'mime',a.mime,'size',a.size_bytes) END) INTO result FROM welmity_admin.whatsapp_live_attachments a JOIN welmity_admin.whatsapp_live_messages m ON m.id=a.message_id CROSS JOIN welmity_admin.whatsapp_live_inbox_control i WHERE i.singleton AND m.conversation_id=cid AND m.recycled IS NULL AND m.created_at>clock_timestamp()-make_interval(days=>i.retention_days) AND m.content_removed_at IS NULL AND a.state='ready' AND (k='whatsapp-inbox.media' OR a.id=(b->>'attachment')::uuid);
   RETURN coalesce(result,'[]');
  END IF;
 END IF;
 RETURN '{}'::jsonb;
END $$;
REVOKE ALL ON FUNCTION welmity_admin.wa_daily(text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION welmity_admin.wa_daily(text,jsonb) TO welmity_admin_runtime;
CREATE FUNCTION welmity_admin.wa_staff_draft(op text,b jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE who uuid; d welmity_admin.whatsapp_template_drafts%rowtype; form_data jsonb:=b->'form';
BEGIN
 who:=welmity_admin.wa_daily_staff('whatsapp-live-templates.author');
 PERFORM welmity_admin.wa_daily_staff('whatsapp-live-templates.view');
 IF op='save' THEN
  IF (form_data @> '{"category":"UTILITY","kind":"twilio/text","fields":[],"buttons":[],"header":"","footer":""}' AND form_data->'fields'='[]'::jsonb AND form_data->'buttons'='[]'::jsonb AND strpos(form_data->>'body','{{')=0) IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
  IF b->>'id' IS NULL THEN
   INSERT INTO welmity_admin.whatsapp_template_drafts(binding,owner_id,form) VALUES(b->>'binding',who,form_data);
   RETURN '{}'::jsonb;
  END IF;
 ELSE PERFORM welmity_admin.wa_daily_staff('whatsapp-live-templates.submit'); END IF;
 SELECT * INTO STRICT d FROM welmity_admin.whatsapp_template_drafts WHERE owner_id=who AND binding=b->>'binding' AND id=(b->>'id')::uuid AND revision=(b->>'revision')::integer AND state<>'deleted' AND form @> '{"category":"UTILITY","kind":"twilio/text"}' FOR UPDATE;
 IF op='save' AND d.state IN ('draft','create_failed') THEN
  UPDATE welmity_admin.whatsapp_template_drafts SET form=form_data,state='draft',outcome='saved' WHERE id=d.id RETURNING * INTO d;
 ELSIF op='duplicate' THEN
  RETURN to_jsonb(EXISTS(SELECT FROM welmity_admin.whatsapp_live_templates t JOIN welmity_admin.whatsapp_live_template_versions v ON v.template_id=t.id AND v.revision=t.revision WHERE t.binding=d.binding AND v.snapshot->>'whatsappName'=d.form->>'name'));
 ELSIF op='gate' THEN
  RETURN to_jsonb(d.state=b->>'state' AND (b->>'held'='false' OR d.updated_at>clock_timestamp()-interval '30 seconds') AND EXISTS(SELECT FROM welmity_admin.whatsapp_live_release_control WHERE singleton AND template_creation_enabled));
 ELSIF op='move' AND b->>'state' IN ('creating','created','create_failed','create_unknown','approving','approval_failed','approval_unknown','submitted') THEN
  UPDATE welmity_admin.whatsapp_template_drafts SET state=b->>'state',outcome=b->>'outcome',content_sid=b->>'sid' WHERE id=d.id RETURNING * INTO d;
 ELSIF op IS DISTINCT FROM 'read' THEN RAISE insufficient_privilege; END IF;
 RETURN jsonb_build_object('id',d.id,'form',d.form,'revision',d.revision,'state',d.state,'sid',d.content_sid,'outcome',d.outcome);
END $$;
REVOKE ALL ON FUNCTION welmity_admin.wa_staff_draft(text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION welmity_admin.wa_staff_draft(text,jsonb) TO welmity_admin_runtime;
