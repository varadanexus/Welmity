-- Review separately AFTER L13D-2B-1-whatsapp.sql. Baseline 143. No owner predicate or table policy changes.
-- Two existing BEFORE triggers require explicit non-owner branches. Never install automatically.
DO $$ BEGIN
 IF current_user<>'postgres' OR current_database()<>'postgres' OR pg_is_in_recovery()
 OR (SELECT system_identifier::text FROM pg_catalog.pg_control_system()) IS DISTINCT FROM '7709920285411005668'
 OR NOT EXISTS(SELECT FROM supabase_migrations.schema_migrations WHERE version='20261224130000')
 OR to_regprocedure('welmity_admin.wa_daily(text,jsonb)') IS NULL OR to_regclass('welmity_admin.wc_execution') IS NOT NULL
 OR to_regprocedure('welmity_admin.whatsapp_outbound_cleanup_claim(uuid,boolean)') IS NULL
 OR to_regprocedure('welmity_admin.whatsapp_outbound_cleanup_finish(uuid,uuid,text)') IS NULL
 OR NOT EXISTS(SELECT FROM pg_trigger WHERE tgrelid='welmity_admin.whatsapp_live_dispatch'::regclass AND tgfoid='welmity_admin.whatsapp_live_budget_guard()'::regprocedure AND tgenabled IN ('O','A'))
 OR NOT EXISTS(SELECT FROM pg_trigger WHERE tgrelid='welmity_admin.whatsapp_live_conversations'::regclass AND tgfoid='welmity_admin.whatsapp_live_assignment_guard()'::regprocedure AND tgenabled IN ('O','A'))
 THEN RAISE EXCEPTION 'Missing WhatsApp daily or baseline guards'; END IF;
END $$;
-- Preserve actor attribution; only the owner maintenance path can claim expired staff uploads.
ALTER TABLE welmity_admin.whatsapp_outbound_uploads ADD COLUMN staff_staged boolean NOT NULL DEFAULT false;
CREATE OR REPLACE FUNCTION welmity_admin.whatsapp_outbound_cleanup_claim(p_lease uuid,p_allow_storage boolean)
RETURNS TABLE(id uuid,drive_id text,drive_parent text,cipher_sha text,size_bytes int)
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE aid uuid;
BEGIN
 IF welmity_admin.whatsapp_live_owner() IS NOT TRUE OR p_lease IS NULL THEN RAISE insufficient_privilege; END IF;
 SELECT u.id INTO aid FROM welmity_admin.whatsapp_outbound_uploads u
 WHERE (u.actor_id::text=current_setting('welmity.whatsapp_actor',true) OR u.staff_staged)
 AND u.request_id IS NULL AND u.proof_digest IS NULL AND u.cleanup_done_at IS NULL AND u.cleanup_after<=clock_timestamp()
 AND (u.lease_until IS NULL OR u.lease_until<=clock_timestamp()-interval '5 minutes')
 AND (u.state IN ('cancelled','removed') OR (u.state IN ('working','failed','ready') AND u.created_at<=clock_timestamp()-interval '30 minutes'))
 AND (p_allow_storage IS TRUE OR u.drive_id IS NULL OR NOT EXISTS(SELECT FROM welmity_admin.whatsapp_outbound_media_events e WHERE e.upload_id=u.id AND e.event='cleanup_deferred'))
 AND NOT EXISTS(SELECT FROM welmity_admin.whatsapp_live_dispatch d WHERE d.request_id=u.id)
 AND NOT EXISTS(SELECT FROM welmity_admin.whatsapp_live_attachments a WHERE a.id=u.id OR a.drive_id=u.drive_id)
 ORDER BY u.cleanup_after,u.created_at,u.id LIMIT 1 FOR UPDATE OF u SKIP LOCKED;
 IF aid IS NULL THEN RETURN; END IF;
 INSERT INTO welmity_admin.whatsapp_outbound_media_events(upload_id,event) VALUES(aid,'cleanup_claimed');
 RETURN QUERY UPDATE welmity_admin.whatsapp_outbound_uploads u SET state='removed',wrapped_key=NULL,key_fingerprint=NULL,source_sha=repeat('0',64),lease=NULL,lease_until=NULL,cleanup_lease=p_lease,cleanup_after=clock_timestamp()+interval '2 minutes' WHERE u.id=aid RETURNING u.id,u.drive_id,u.drive_parent,u.cipher_sha,u.size_bytes;
END $$;
CREATE OR REPLACE FUNCTION welmity_admin.whatsapp_outbound_cleanup_finish(p_id uuid,p_lease uuid,p_result text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF welmity_admin.whatsapp_live_owner() IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
 IF p_result IS NULL OR p_result NOT IN ('cleanup_no_file','cleanup_trashed','cleanup_failed','cleanup_deferred') THEN RETURN false; END IF;
 UPDATE welmity_admin.whatsapp_outbound_uploads u SET cleanup_lease=NULL,
 cleanup_done_at=CASE WHEN p_result IN ('cleanup_no_file','cleanup_trashed') THEN clock_timestamp() END,
 cleanup_after=clock_timestamp()+CASE WHEN p_result='cleanup_failed' THEN interval '1 hour' ELSE interval '0 seconds' END
 WHERE u.id=p_id AND (u.actor_id::text=current_setting('welmity.whatsapp_actor',true) OR u.staff_staged) AND u.state='removed'
 AND u.request_id IS NULL AND u.cleanup_lease=p_lease AND u.cleanup_after>clock_timestamp() AND (p_result<>'cleanup_no_file' OR u.drive_id IS NULL);
 IF NOT FOUND THEN RETURN false; END IF;
 INSERT INTO welmity_admin.whatsapp_outbound_media_events(upload_id,event) VALUES(p_id,p_result);
 RETURN true;
END $$;
-- Separate proof for terminal accounting only. Never use a callback reference as authorization.
CREATE TABLE welmity_admin.wa_staff_submission(
 request_id uuid PRIMARY KEY REFERENCES welmity_admin.whatsapp_live_dispatch(request_id) ON DELETE CASCADE,
 settlement_hash text NOT NULL CHECK(settlement_hash ~ '^[0-9a-f]{64}$')
);
ALTER TABLE welmity_admin.wa_staff_submission ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON welmity_admin.wa_staff_submission FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;
CREATE OR REPLACE FUNCTION welmity_admin.whatsapp_live_assignment_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF new.assigned_to IS NULL OR (tg_op='UPDATE' AND new.assigned_to IS NOT DISTINCT FROM old.assigned_to) THEN RETURN new; END IF;
 IF current_setting('transaction_isolation')<>'read committed' THEN RAISE insufficient_privilege; END IF;
 IF welmity_admin.whatsapp_live_owner() IS TRUE THEN
  PERFORM 1 FROM welmity_admin.users u JOIN welmity_admin.roles r ON r.id=u.role_id WHERE u.id=new.assigned_to FOR SHARE OF u,r;
  IF NOT FOUND OR NOT welmity_admin.whatsapp_live_assignment_eligible(new.assigned_to) THEN RAISE EXCEPTION 'Role is not eligible for WhatsApp assignment' USING errcode='22023'; END IF;
 ELSE
  IF tg_op<>'UPDATE' OR old.status='archived' THEN RAISE insufficient_privilege; END IF;
  PERFORM welmity_admin.wa_daily_staff('whatsapp-inbox.all');
  PERFORM welmity_admin.wa_daily_staff(CASE WHEN old.assigned_to IS NULL THEN 'whatsapp-inbox.assign' ELSE 'whatsapp-inbox.reassign' END);
  PERFORM 1 FROM welmity_admin.users u JOIN welmity_admin.roles r ON r.id=u.role_id JOIN welmity_admin.whatsapp_live_role_permissions p ON p.role_id=r.id WHERE u.id=new.assigned_to AND u.active AND NOT u.qa_account AND NOT u.must_change_password AND NOT r.is_owner AND p.assignable AND p.plan_read_assigned AND p.staff_read_revision=p.revision FOR SHARE OF u,r,p;
  IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
 END IF;
 RETURN new;
END $$;

CREATE FUNCTION welmity_admin.wa_daily_cost(kind text,recipient uuid,held uuid) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE today date:=(clock_timestamp() at time zone 'Asia/Kolkata')::date; mon date:=date_trunc('month',today)::date;
 b welmity_admin.whatsapp_live_monthly_budgets%rowtype; l welmity_admin.whatsapp_live_release_control%rowtype; used bigint; price integer; daily bigint; personal bigint;
BEGIN
 PERFORM pg_advisory_xact_lock(28410,77);
 SELECT * INTO STRICT l FROM welmity_admin.whatsapp_live_release_control WHERE singleton AND master_enabled AND real_contacts_enabled AND outbound_enabled AND budget_enabled AND daily_limit_enabled AND recipient_limit_enabled AND (kind='freeform' OR (kind='template' AND template_enabled)) FOR SHARE;
 SELECT * INTO STRICT b FROM welmity_admin.whatsapp_live_monthly_budgets WHERE month_start=mon FOR SHARE;
 SELECT coalesce(sum(CASE WHEN message_type='template' THEN b.template_units ELSE b.freeform_units END),0),count(*) FILTER(WHERE dispatch_day=today),count(*) FILTER(WHERE dispatch_day=today AND recipient_id=recipient) INTO used,daily,personal FROM welmity_admin.whatsapp_live_dispatch WHERE dispatch_day>=mon AND dispatch_day<mon+interval '1 month' AND request_id IS DISTINCT FROM held;
 price:=CASE WHEN kind='template' THEN b.template_units ELSE b.freeform_units END;
 IF used+price>b.cap_units OR daily>=l.daily_limit OR personal>=l.recipient_daily_limit OR EXISTS(SELECT FROM welmity_admin.whatsapp_live_dispatch WHERE recipient_id=recipient AND request_id IS DISTINCT FROM held AND outcome IN ('reserved','uncertain')) THEN RAISE insufficient_privilege; END IF;
 RETURN price;
END $$;
REVOKE ALL ON FUNCTION welmity_admin.wa_daily_cost(text,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;
CREATE FUNCTION welmity_admin.wa_staff_start(rid uuid,rev integer) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE who uuid;
BEGIN
 PERFORM pg_advisory_xact_lock(28410,77);
 who:=welmity_admin.wa_daily_staff('whatsapp-live-contacts.start');
 PERFORM welmity_admin.wa_daily_staff('whatsapp-live-contacts.view');
 PERFORM welmity_admin.wa_daily_staff('whatsapp-inbox.all');
 PERFORM welmity_admin.wa_daily_staff('whatsapp-inbox.initiate');
 PERFORM 1 FROM welmity_admin.whatsapp_live_recipients WHERE id=rid AND revision=rev AND consent_state='granted' AND NOT archived AND recycled IS NULL FOR UPDATE;
 IF NOT FOUND OR EXISTS(SELECT FROM welmity_admin.whatsapp_live_conversations WHERE recipient_id=rid) OR NOT EXISTS(SELECT FROM welmity_admin.whatsapp_operational_templates WHERE provider_verified AND content_sid IS NOT NULL) THEN RAISE insufficient_privilege; END IF;
 PERFORM welmity_admin.wa_daily_cost('template',rid,NULL);
 INSERT INTO welmity_admin.whatsapp_live_conversations(recipient_id) VALUES(rid);
 INSERT INTO welmity_admin.whatsapp_contact_activity(recipient_id,actor_id,operation,revision) VALUES(rid,who,'started',rev);
END $$;
REVOKE ALL ON FUNCTION welmity_admin.wa_staff_start(uuid,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION welmity_admin.wa_staff_start(uuid,integer) TO welmity_admin_runtime;
CREATE OR REPLACE FUNCTION welmity_admin.whatsapp_live_budget_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF new.dispatch_day IS DISTINCT FROM (now() at time zone 'Asia/Kolkata')::date THEN RAISE EXCEPTION 'Invalid reservation date' USING errcode='PWB01'; END IF;
 IF welmity_admin.whatsapp_live_owner() IS TRUE THEN PERFORM welmity_admin.whatsapp_live_budget_check(new.message_type);
 ELSE
  IF new.campaign_job_id IS NOT NULL OR new.purpose NOT IN ('customer_service','approved_template') OR new.callback_correlation_digest IS NULL OR new.created_by IS DISTINCT FROM welmity_admin.wa_daily_staff(CASE WHEN new.message_type='freeform' THEN 'whatsapp-inbox.reply' ELSE 'whatsapp-inbox.initiate' END) THEN RAISE insufficient_privilege; END IF;
  PERFORM welmity_admin.wa_daily_cost(new.message_type,new.recipient_id,NULL);
 END IF;
 RETURN new;
END $$;

CREATE FUNCTION welmity_admin.wa_daily_message(k text,phase text,b jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE who uuid; cid uuid:=(b->>'id')::uuid; req uuid:=(b->>'request')::uuid; dig text:=b->>'digest';
 kind text:=CASE WHEN k='whatsapp-inbox.initiate' THEN 'template' ELSE 'freeform' END;
 media boolean:=k='whatsapp-inbox.attach'; upload welmity_admin.whatsapp_outbound_uploads%rowtype; mid uuid;
 v welmity_admin.whatsapp_live_conversations%rowtype; rec welmity_admin.whatsapp_live_recipients%rowtype; wide boolean:=coalesce((b->>'all')::boolean,false);
 d welmity_admin.whatsapp_live_dispatch%rowtype; price integer; t jsonb;
BEGIN
 IF k IS NULL OR k NOT IN ('whatsapp-inbox.reply','whatsapp-inbox.initiate','whatsapp-inbox.attach') OR phase IS NULL OR NOT (phase IN ('review','reserve','handoff','settle') OR media AND phase IN ('upload','store','ready','failed')) OR req IS NULL THEN RAISE insufficient_privilege; END IF;
 PERFORM pg_advisory_xact_lock(28410,77);
 IF phase='settle' THEN
  -- Only the originating server has the independent one-use proof. No send or content access.
  DELETE FROM welmity_admin.wa_staff_submission WHERE request_id=req AND settlement_hash=encode(sha256(convert_to(b->>'secret','UTF8')),'hex');
  IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
  SELECT * INTO STRICT d FROM welmity_admin.whatsapp_live_dispatch WHERE request_id=req AND created_by::text=current_setting('welmity.whatsapp_actor',true) AND campaign_job_id IS NULL AND message_type=kind AND purpose IN ('customer_service','approved_template') AND callback_correlation_digest=dig FOR UPDATE;
  IF d.outcome='reserved' THEN
   UPDATE welmity_admin.whatsapp_live_dispatch SET outcome=CASE WHEN b->>'sid' IS NOT NULL THEN 'accepted' WHEN b->>'blocked'='true' THEN 'failed' ELSE 'uncertain' END,provider_message_sid=b->>'sid',provider_status=b->>'status',updated_at=clock_timestamp() WHERE request_id=req;
  END IF;
  IF media THEN
   SELECT * INTO STRICT d FROM welmity_admin.whatsapp_live_dispatch WHERE request_id=req;
   UPDATE welmity_admin.whatsapp_outbound_uploads SET submission=CASE WHEN d.provider_message_sid IS NOT NULL THEN 'linked' WHEN d.outcome='failed' THEN coalesce(b->>'rejection','not_submitted') ELSE 'ambiguous' END WHERE request_id=req AND actor_id=d.created_by;
   INSERT INTO welmity_admin.whatsapp_outbound_media_events(upload_id,event) VALUES(req,CASE d.outcome WHEN 'accepted' THEN 'send_accepted' WHEN 'failed' THEN 'send_failed' ELSE 'send_uncertain' END);
  END IF;
  RETURN (SELECT jsonb_build_object('outcome',outcome) FROM welmity_admin.whatsapp_live_dispatch WHERE request_id=req);
 END IF;
 who:=welmity_admin.wa_daily_staff(k);
 PERFORM welmity_admin.wa_daily_staff(CASE WHEN wide THEN 'whatsapp-inbox.all' ELSE 'whatsapp-inbox.assigned' END);
 SELECT * INTO STRICT v FROM welmity_admin.whatsapp_live_conversations WHERE id=cid AND recycled IS NULL AND (wide OR assigned_to=who) AND status<>'archived' FOR UPDATE;
 SELECT * INTO STRICT rec FROM welmity_admin.whatsapp_live_recipients WHERE id=v.recipient_id AND recycled IS NULL AND NOT archived AND consent_state='granted' FOR UPDATE;
 IF kind='freeform' THEN
  IF welmity_admin.whatsapp_service_window_open(v.last_verified_inbound_at) IS NOT TRUE OR NOT EXISTS(SELECT FROM welmity_admin.whatsapp_live_inbox_control WHERE singleton AND enabled AND freeform_enabled) THEN RAISE insufficient_privilege; END IF;
 ELSE
  SELECT x INTO STRICT t FROM jsonb_array_elements(welmity_admin.wa_daily(k,b)) x WHERE x->>'id'=b->>'template' AND x->>'revision'=b->>'revision' AND x->>'version'=b->>'version';
 END IF;
 price:=welmity_admin.wa_daily_cost(kind,rec.id,CASE WHEN phase='handoff' THEN req END);
 IF media THEN
  PERFORM welmity_admin.wa_daily_staff('whatsapp-inbox.reply');
  IF NOT EXISTS(SELECT FROM welmity_admin.whatsapp_live_release_control WHERE singleton AND outbound_attachments_enabled) THEN RAISE insufficient_privilege; END IF;
  IF phase='upload' THEN
   PERFORM pg_advisory_xact_lock(28410,78);
   IF (SELECT count(*) FROM welmity_admin.whatsapp_outbound_uploads WHERE actor_id=who AND created_at>clock_timestamp()-interval '1 hour')>=40 THEN RAISE insufficient_privilege; END IF;
   INSERT INTO welmity_admin.whatsapp_outbound_uploads(id,conversation_id,actor_id,mime,size_bytes,source_sha,lease,lease_until,staff_staged) VALUES(req,cid,who,b->>'mime',(b->>'size')::int,b->>'sha',(b->>'lease')::uuid,clock_timestamp()+interval '90 seconds',true) RETURNING * INTO upload;
   INSERT INTO welmity_admin.whatsapp_outbound_media_events(upload_id,event) VALUES(req,'upload_started');
   RETURN jsonb_build_object('id',req,'conversation_id',cid,'mime',upload.mime,'occurred_at',upload.created_at,'size_bytes',upload.size_bytes);
  END IF;
  SELECT * INTO STRICT upload FROM welmity_admin.whatsapp_outbound_uploads WHERE id=req AND conversation_id=cid AND actor_id=who AND staff_staged AND created_at>clock_timestamp()-interval '30 minutes' FOR UPDATE;
  IF phase IN ('store','ready','failed') THEN
   IF (upload.state='working' AND upload.lease=(b->>'lease')::uuid AND upload.lease_until>clock_timestamp()) IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
   IF phase='store' AND upload.drive_id IS NULL THEN
    UPDATE welmity_admin.whatsapp_outbound_uploads SET drive_id=b->>'driveId',drive_parent=b->>'parent',cipher_sha=b->>'sha',wrapped_key=b->>'ciphertext',key_fingerprint=b->>'fingerprint' WHERE id=req;
   ELSIF phase='failed' OR (phase='ready' AND upload.drive_id IS NOT NULL AND upload.wrapped_key IS NOT NULL) THEN
    UPDATE welmity_admin.whatsapp_outbound_uploads SET state=phase,lease=NULL,lease_until=NULL WHERE id=req;
    INSERT INTO welmity_admin.whatsapp_outbound_media_events(upload_id,event) VALUES(req,'upload_'||phase);
   ELSE RAISE insufficient_privilege; END IF;
   RETURN 'true'::jsonb;
  END IF;
  IF phase='handoff' THEN
   IF (upload.state='sent' AND upload.request_id=req AND upload.proof_digest=b->>'proof' AND upload.proof_until>clock_timestamp() AND EXISTS(SELECT FROM welmity_admin.whatsapp_live_attachments a JOIN welmity_admin.whatsapp_live_messages m ON m.id=a.message_id WHERE a.id=req AND a.state='ready' AND m.recycled IS NULL AND m.content_removed_at IS NULL AND m.dispatch_request_id=req)) IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
  ELSIF upload.state<>'ready' OR (b->>'proof' ~ '^[0-9a-f]{64}$') IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
 END IF;
 IF phase='reserve' THEN
  INSERT INTO welmity_admin.whatsapp_live_dispatch(request_id,recipient_id,purpose,created_by,message_type,service_window_verified_at,callback_correlation_digest,content_sid,template_revision,approved_template_id,grant_version,template_estimate)
   VALUES(req,rec.id,CASE WHEN kind='freeform' THEN 'customer_service' ELSE 'approved_template' END,who,kind,CASE WHEN kind='freeform' THEN v.last_verified_inbound_at END,dig,t->>'sid',(t->>'revision')::integer,(t->>'id')::uuid,(t->>'version')::integer,CASE WHEN kind='template' THEN price END);
  INSERT INTO welmity_admin.wa_staff_submission(request_id,settlement_hash) VALUES(req,b->>'settlement');
  INSERT INTO welmity_admin.whatsapp_live_messages(conversation_id,dispatch_request_id,direction,body_ciphertext,key_fingerprint,occurred_at) VALUES(cid,req,'outbound',b->>'cipher',b->>'fp',clock_timestamp()) RETURNING id INTO mid;
  IF media THEN
   INSERT INTO welmity_admin.whatsapp_live_attachments(id,message_id,mime,state,drive_id,drive_parent,cipher_sha,wrapped_key,key_fingerprint,size_bytes) VALUES(req,mid,upload.mime,'ready',upload.drive_id,upload.drive_parent,upload.cipher_sha,upload.wrapped_key,upload.key_fingerprint,upload.size_bytes);
   UPDATE welmity_admin.whatsapp_outbound_uploads SET state='sent',request_id=req,proof_digest=b->>'proof',proof_until=clock_timestamp()+interval '5 minutes',wrapped_key=NULL,key_fingerprint=NULL,source_sha=repeat('0',64) WHERE id=req;
   INSERT INTO welmity_admin.whatsapp_outbound_media_events(upload_id,event) VALUES(req,'send_reserved');
  END IF;
 ELSIF phase='handoff' THEN
  SELECT * INTO STRICT d FROM welmity_admin.whatsapp_live_dispatch WHERE request_id=req AND recipient_id=rec.id AND created_by=who AND message_type=kind AND campaign_job_id IS NULL AND outcome='reserved' AND callback_correlation_digest=dig AND dispatch_day=(clock_timestamp() at time zone 'Asia/Kolkata')::date AND approved_template_id IS NOT DISTINCT FROM (t->>'id')::uuid AND grant_version IS NOT DISTINCT FROM (t->>'version')::integer FOR UPDATE;
 END IF;
 RETURN jsonb_build_object('mime',upload.mime,'size',upload.size_bytes,'phone_ciphertext',rec.phone_ciphertext,'phone_digest',rec.phone_digest,'key_fingerprint',rec.key_fingerprint,'phone_suffix',rec.phone_suffix,'inbound',v.last_verified_inbound_at,'recipient',rec.id,'revision',rec.revision,'assignee',v.assigned_to,'price',price,'template',t);
END $$;
REVOKE ALL ON FUNCTION welmity_admin.wa_daily_message(text,text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION welmity_admin.wa_daily_message(text,text,jsonb) TO welmity_admin_runtime;
