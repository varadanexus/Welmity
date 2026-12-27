-- WELMITY gokdkwtgudroxvkmibmn • 159. No grants, contact conversions or consent backfills.
BEGIN;
SET LOCAL search_path=pg_catalog,pg_temp;
SET LOCAL lock_timeout='5s';
DO $$ BEGIN
 IF current_user<>'postgres' OR session_user NOT IN ('postgres','cli_login_postgres') OR NOT pg_has_role(session_user,'postgres','SET')
 OR current_database()<>'postgres' OR pg_is_in_recovery() OR current_setting('server_version_num')::int NOT BETWEEN 170000 AND 179999
 OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7709920285411005668'
 OR (SELECT count(*) FROM supabase_migrations.schema_migrations)<>158
 OR (SELECT max(version) FROM supabase_migrations.schema_migrations) IS DISTINCT FROM '20261227120000'
 OR NOT EXISTS(SELECT FROM pg_roles WHERE rolname='welmity_admin_runtime' AND NOT rolsuper AND NOT rolbypassrls)
 THEN RAISE EXCEPTION 'Expected WELMITY migration 158'; END IF;
 PERFORM pg_advisory_xact_lock(784392613);
 PERFORM pg_advisory_xact_lock(28412,0);
 PERFORM pg_advisory_xact_lock(28410,77);
END $$;

-- Private predicate: caller still authorizes the session, action and exact
-- conversation (Entire Inbox, primary assignee or explicit member).
CREATE FUNCTION welmity_admin.wa_pending_v2(chat uuid,person uuid,history boolean,recovery uuid DEFAULT NULL)
RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
 SELECT (CASE WHEN history THEN 'whatsapp-inbox.unsaved_history' ELSE 'whatsapp-inbox.unsaved' END
  =ANY(welmity_admin.wa_ems_rights_v1(person))) AND EXISTS(
  SELECT FROM welmity_admin.whatsapp_live_unknown_contacts u JOIN welmity_admin.whatsapp_live_conversations c
   ON c.unknown_contact_id=u.id AND c.id=u.conversation_id
  CROSS JOIN welmity_admin.whatsapp_live_inbox_control i CROSS JOIN welmity_admin.whatsapp_live_release_control l
  WHERE c.id=chat AND c.recipient_id IS NULL AND c.recycled IS NOT DISTINCT FROM recovery
   AND u.state='pending' AND u.recipient_id IS NULL AND u.last_inbound_at>clock_timestamp()-make_interval(days=>i.retention_days)
   AND i.singleton AND i.enabled AND i.staff_read_enabled AND i.unknown_capture_enabled
   AND l.singleton AND l.master_enabled AND l.real_contacts_enabled AND l.inbound_enabled
   AND EXISTS(SELECT FROM welmity_admin.whatsapp_live_messages m WHERE m.conversation_id=chat AND m.direction='inbound'
    AND m.recycled IS NOT DISTINCT FROM recovery AND m.content_removed_at IS NULL AND m.created_at>clock_timestamp()-make_interval(days=>i.retention_days))
  FOR SHARE OF u,i,l)
$$;
REVOKE ALL ON FUNCTION welmity_admin.wa_pending_v2(uuid,uuid,boolean,uuid) FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;

-- An unsaved sender is not an enrolled recipient. Never synthesize a contact,
-- service window or opt-in. Only the reviewed customer-service RPC writes this FK.
ALTER TABLE welmity_admin.whatsapp_live_dispatch ALTER COLUMN recipient_id DROP NOT NULL,
 ADD COLUMN unknown_contact_id uuid REFERENCES welmity_admin.whatsapp_live_unknown_contacts(id),
 ADD CONSTRAINT wa_dispatch_identity159 CHECK((recipient_id IS NOT NULL AND unknown_contact_id IS NULL) OR
  (recipient_id IS NULL AND unknown_contact_id IS NOT NULL AND message_type='freeform' AND purpose='customer_service'
   AND campaign_job_id IS NULL AND approved_template_id IS NULL AND service_window_verified_at IS NOT NULL));
CREATE INDEX wa_pending_dispatch159 ON welmity_admin.whatsapp_live_dispatch(unknown_contact_id,dispatch_day) WHERE unknown_contact_id IS NOT NULL;
CREATE UNIQUE INDEX wa_pending_unresolved159 ON welmity_admin.whatsapp_live_dispatch(unknown_contact_id)
 WHERE unknown_contact_id IS NOT NULL AND outcome IN ('reserved','uncertain');
CREATE FUNCTION welmity_admin.wa_pending_window_v2(chat uuid) RETURNS timestamptz LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
 SELECT max(m.verified_inbound_at) FROM welmity_admin.whatsapp_live_messages m CROSS JOIN welmity_admin.whatsapp_live_inbox_control i
 WHERE i.singleton AND m.conversation_id=chat AND m.direction='inbound' AND m.recycled IS NULL AND m.content_removed_at IS NULL
 AND m.created_at>clock_timestamp()-make_interval(days=>i.retention_days) AND m.verified_inbound_at<=m.occurred_at
 AND welmity_admin.whatsapp_service_window_open(m.verified_inbound_at)
$$;
REVOKE ALL ON FUNCTION welmity_admin.wa_pending_window_v2(uuid) FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;

-- Reuse the installed routines, including their ACLs and assignment checks.
-- Abort atomically on unexpected definitions rather than silently skipping a guard.
CREATE FUNCTION pg_temp.edit159(fn regprocedure,needle text,replacement text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE body text;
BEGIN
 SELECT replace(pg_get_functiondef(oid),E'\r\n',E'\n') INTO STRICT body FROM pg_proc WHERE oid=fn AND proowner=current_user::regrole
  AND pronamespace='welmity_admin'::regnamespace AND prosecdef;
 needle:=replace(needle,E'\r\n',E'\n');
 IF cardinality(string_to_array(body,needle)) IS DISTINCT FROM 2 THEN RAISE EXCEPTION 'Unexpected definition: % (%)',fn,needle; END IF;
 EXECUTE replace(body,needle,replacement);
END $$;

DO $$
DECLARE page_fn regprocedure:='welmity_admin.wa_activity_page_v1(boolean,timestamptz,uuid)';
 history_fn regprocedure:='welmity_admin.wa_pending_history_v1(uuid,boolean,timestamptz,uuid,timestamptz)';
 personal regprocedure:='welmity_admin.inbox_personal_v1(boolean,uuid[],text,uuid,boolean)';
 life regprocedure:='welmity_admin.inbox_lifecycle_v1(boolean,text,uuid,integer,text,uuid,text,integer)';
BEGIN
 PERFORM pg_temp.edit159(page_fn,'m ON r.id IS NOT NULL',$a$m ON (r.id IS NOT NULL OR (u.id IS NOT NULL AND current_setting('welmity.inbox_projection',true)='159' AND 'whatsapp-inbox.unsaved_history'=ANY(rights)))$a$);
 PERFORM pg_temp.edit159(page_fn,'WHEN r.id IS NOT NULL AND m.content_removed_at','WHEN m.content_removed_at');
 PERFORM pg_temp.edit159(page_fn,$a$direction='inbound' AND content_removed_at IS NULL$a$,
  $a$(direction='inbound' OR (direction='outbound' AND 'whatsapp-inbox.unsaved_history'=ANY(rights))) AND content_removed_at IS NULL$a$);
 PERFORM pg_temp.edit159(history_fn,$a$'pending_sender',true$a$,$a$'pending_sender',true,'revision',c.revision,'assigned',c.assigned_to IS NOT NULL$a$);
 PERFORM pg_temp.edit159(history_fn,'m.provider_message_sid,m.occurred_at',
  $a$m.provider_message_sid,m.dispatch_request_id,d.provider_status AS "providerStatus",d.outcome,m.occurred_at$a$);
 PERFORM pg_temp.edit159(history_fn,$a$FROM welmity_admin.whatsapp_live_messages m WHERE m.conversation_id=c.id AND m.direction='inbound'
   AND m.dispatch_request_id IS NULL$a$,
  $a$FROM welmity_admin.whatsapp_live_messages m LEFT JOIN welmity_admin.whatsapp_live_dispatch d ON d.request_id=m.dispatch_request_id
   WHERE m.conversation_id=c.id AND ((m.direction='inbound' AND m.dispatch_request_id IS NULL) OR (m.direction='outbound' AND d.unknown_contact_id=u.id))$a$);
 PERFORM pg_temp.edit159(history_fn,'AND h.latest IS NOT NULL','AND h.latest IS NOT NULL AND welmity_admin.wa_pending_v2(c.id,who,true)');
 PERFORM pg_temp.edit159(life,'SELECT u.phone_suffix suffix',
  $a$SELECT CASE WHEN current_setting('welmity.inbox_projection',true)='159' AND 'whatsapp-inbox.phone'=ANY(rights) THEN jsonb_build_object('phone_ciphertext',u.phone_ciphertext,'phone_digest',u.phone_digest,'phone_suffix',u.phone_suffix,'key_fingerprint',u.key_fingerprint) END AS number,u.phone_suffix suffix$a$);
 PERFORM pg_temp.edit159(personal,'IF op IS NOT NULL THEN',
  $a$visible:=visible||ARRAY(SELECT c.id FROM welmity_admin.whatsapp_live_conversations c WHERE c.id=ANY(ids) AND c.recipient_id IS NULL
   AND (wide OR c.assigned_to=who OR welmity_admin.wa_member(c.id,who)) AND c.status<>'archived'
   AND welmity_admin.wa_pending_v2(c.id,who,op IS NOT NULL) FOR SHARE OF c);
 IF op IS NOT NULL THEN$a$);
 PERFORM pg_temp.edit159(personal,'FROM welmity_admin.whatsapp_live_conversations c JOIN welmity_admin.whatsapp_live_recipients r ON r.id=c.recipient_id LEFT JOIN welmity_admin.inbox_seen_v1',
  $a$FROM welmity_admin.whatsapp_live_conversations c JOIN LATERAL (
   SELECT phone_ciphertext,phone_digest,phone_suffix,key_fingerprint,c.last_verified_inbound_at AS verified FROM welmity_admin.whatsapp_live_recipients WHERE id=c.recipient_id
   UNION ALL SELECT phone_ciphertext,phone_digest,phone_suffix,key_fingerprint,welmity_admin.wa_pending_window_v2(c.id)
   FROM welmity_admin.whatsapp_live_unknown_contacts WHERE id=c.unknown_contact_id AND conversation_id=c.id AND state='pending'
  ) r ON true LEFT JOIN welmity_admin.inbox_seen_v1$a$);
 PERFORM pg_temp.edit159(personal,$a$'windowOpen',welmity_admin.whatsapp_service_window_open(c.last_verified_inbound_at)$a$,$a$'windowOpen',welmity_admin.whatsapp_service_window_open(r.verified)$a$);
 PERFORM pg_temp.edit159(personal,$a$'verifiedInbound',CASE WHEN welmity_admin.whatsapp_service_window_open(c.last_verified_inbound_at) THEN c.last_verified_inbound_at END$a$,
  $a$'verifiedInbound',CASE WHEN welmity_admin.whatsapp_service_window_open(r.verified) THEN r.verified END$a$);
END $$;

DO $$
DECLARE life regprocedure:='welmity_admin.inbox_lifecycle_v1(boolean,text,uuid,integer,text,uuid,text,integer)';
 daily regprocedure:='welmity_admin.wa_daily(text,jsonb)';
 forward_fn regprocedure:='welmity_admin.forward_source_v1(boolean,uuid,uuid,uuid)';
BEGIN
 PERFORM pg_temp.edit159(life,'JOIN welmity_admin.whatsapp_live_recipients r ON r.id=c.recipient_id LEFT JOIN welmity_admin.wa_recovery',
 'LEFT JOIN welmity_admin.whatsapp_live_recipients r ON r.id=c.recipient_id LEFT JOIN welmity_admin.wa_recovery');
 PERFORM pg_temp.edit159(life,$a$AND NOT r.archived AND r.recycled IS NULL AND r.consent_state='granted'
   AND ((op='bin'$a$,
 $a$AND ((NOT r.archived AND r.recycled IS NULL AND r.consent_state='granted') OR
   (c.recipient_id IS NULL AND welmity_admin.wa_pending_v2(c.id,who,true,c.recycled)))
   AND ((op='bin'$a$);
 PERFORM pg_temp.edit159(life,'SELECT c.* INTO STRICT prior FROM welmity_admin.whatsapp_live_conversations c JOIN welmity_admin.whatsapp_live_recipients r ON r.id=c.recipient_id',
 'SELECT c.* INTO STRICT prior FROM welmity_admin.whatsapp_live_conversations c');
 PERFORM pg_temp.edit159(life,$a$AND NOT r.archived AND r.recycled IS NULL AND r.consent_state='granted'
 AND (CASE WHEN op='restore'$a$,
 $a$AND (EXISTS(SELECT FROM welmity_admin.whatsapp_live_recipients r WHERE r.id=c.recipient_id AND NOT r.archived AND r.recycled IS NULL AND r.consent_state='granted' FOR SHARE)
 OR (c.recipient_id IS NULL AND welmity_admin.wa_pending_v2(c.id,who,true,c.recycled)))
 AND (CASE WHEN op='restore'$a$);
 PERFORM pg_temp.edit159(life,'FOR UPDATE OF c FOR SHARE OF r;', 'FOR UPDATE OF c;');
 PERFORM pg_temp.edit159(life,'WHERE recipient_id=prior.recipient_id AND outcome','WHERE (recipient_id=prior.recipient_id OR unknown_contact_id=prior.unknown_contact_id) AND outcome');
 PERFORM pg_temp.edit159(forward_fn,'JOIN welmity_admin.whatsapp_live_recipients r ON r.id=c.recipient_id CROSS JOIN','CROSS JOIN');
 PERFORM pg_temp.edit159(forward_fn,$a$AND r.recycled IS NULL AND NOT r.archived AND r.consent_state='granted' FOR SHARE OF c,m,r;$a$,
 $a$AND (EXISTS(SELECT FROM welmity_admin.whatsapp_live_recipients r WHERE r.id=c.recipient_id AND r.recycled IS NULL AND NOT r.archived AND r.consent_state='granted' FOR SHARE)
 OR (c.recipient_id IS NULL AND current_setting('welmity.inbox_projection',true)='159' AND welmity_admin.wa_pending_v2(c.id,who,true))) FOR SHARE OF c,m;$a$);
 -- Keep the legacy all-history path saved-only. Only the four existing scoped
 -- assignment and attachment operations may use this pending branch.
 PERFORM pg_temp.edit159(daily,$a$SELECT c.* INTO STRICT thread FROM welmity_admin.whatsapp_live_conversations c JOIN welmity_admin.whatsapp_live_recipients r ON r.id=c.recipient_id WHERE c.id=cid AND c.recycled IS NULL AND r.recycled IS NULL AND (wide OR c.assigned_to=who OR welmity_admin.wa_member(c.id,who)) AND c.status<>'archived' AND NOT r.archived AND r.consent_state='granted' FOR UPDATE OF c,r;$a$,
 $a$IF k IN ('whatsapp-inbox.assign','whatsapp-inbox.reassign','whatsapp-inbox.media','whatsapp-inbox.download') AND welmity_admin.wa_pending_v2(cid,who,true) THEN
   SELECT c.* INTO STRICT thread FROM welmity_admin.whatsapp_live_conversations c WHERE c.id=cid AND c.recipient_id IS NULL
    AND c.recycled IS NULL AND c.status<>'archived' AND (wide OR c.assigned_to=who OR welmity_admin.wa_member(c.id,who)) FOR UPDATE;
  ELSE
   SELECT c.* INTO STRICT thread FROM welmity_admin.whatsapp_live_conversations c JOIN welmity_admin.whatsapp_live_recipients r ON r.id=c.recipient_id WHERE c.id=cid AND c.recycled IS NULL AND r.recycled IS NULL AND (wide OR c.assigned_to=who OR welmity_admin.wa_member(c.id,who)) AND c.status<>'archived' AND NOT r.archived AND r.consent_state='granted' FOR UPDATE OF c,r;
  END IF;$a$);
END $$;

-- The signed callback uses the same provider timestamp check for either identity.
-- Store evidence only on the inbound message; the conversation's saved-only
-- verification fields must remain null during pending review and conversion.
DO $$ BEGIN
 PERFORM pg_temp.edit159('welmity_admin.whatsapp_live_verify_inbound(text,text,text,timestamptz)',
 $a$if mid is null then
  return 'not_eligible';$a$,
 $a$if mid is null then
  select m.id,m.occurred_at,m.verified_inbound_at into mid,received,previous_verified
   from welmity_admin.whatsapp_live_messages m join welmity_admin.whatsapp_live_conversations c on c.id=m.conversation_id
   join welmity_admin.whatsapp_live_unknown_contacts u on u.id=c.unknown_contact_id and u.conversation_id=c.id
   where m.provider_message_sid=p_sid and m.direction='inbound' and m.content_removed_at is null and m.recycled is null
    and c.recycled is null and c.recipient_id is null and u.recipient_id is null and u.state='pending'
    and u.phone_digest=p_phone_digest and u.key_fingerprint=p_recipient_key for update of m;
  if mid is null then return 'not_eligible'; end if;
  if p_verified_at>received then return 'timestamp_after_receipt'; end if;
  if previous_verified is not null then return case when previous_verified=p_verified_at then 'unchanged' else 'timestamp_conflict' end; end if;
  update welmity_admin.whatsapp_live_messages set verified_inbound_at=p_verified_at where id=mid;
  return 'verified';$a$);
END $$;

-- A pending dispatch is always a response within the provider-verified window.
-- Keep all existing release, destination block, budget, settlement and handoff checks.
DO $$
DECLARE send_fn regprocedure:='welmity_admin.wa_daily_message(text,text,jsonb)';
 cost_fn regprocedure:='welmity_admin.wa_daily_cost(text,uuid,uuid)';
BEGIN
 PERFORM pg_temp.edit159(send_fn,$a$SELECT * INTO STRICT rec FROM welmity_admin.whatsapp_live_recipients WHERE id=v.recipient_id AND recycled IS NULL AND NOT archived AND consent_state='granted' FOR UPDATE;$a$,
 $a$IF v.recipient_id IS NULL THEN
  IF kind<>'freeform' OR welmity_admin.wa_pending_v2(cid,who,true) IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
  SELECT u.id,u.revision,u.phone_ciphertext,u.phone_digest,u.phone_suffix,u.key_fingerprint
   INTO STRICT rec.id,rec.revision,rec.phone_ciphertext,rec.phone_digest,rec.phone_suffix,rec.key_fingerprint
   FROM welmity_admin.whatsapp_live_unknown_contacts u WHERE u.id=v.unknown_contact_id AND u.conversation_id=cid AND u.state='pending'
   AND u.recipient_id IS NULL AND NOT EXISTS(SELECT FROM welmity_admin.whatsapp_live_recipients r WHERE r.phone_digest=u.phone_digest) FOR SHARE OF u;
  v.last_verified_inbound_at:=welmity_admin.wa_pending_window_v2(cid);
 ELSE
  SELECT * INTO STRICT rec FROM welmity_admin.whatsapp_live_recipients WHERE id=v.recipient_id AND recycled IS NULL AND NOT archived AND consent_state='granted' FOR UPDATE;
 END IF;$a$);
 PERFORM pg_temp.edit159(send_fn,$a$OR (SELECT state='granted' AND evidence_ciphertext IS NOT NULL AND obtained_on<=current_date AND source<>'partner_business_contact' FROM welmity_admin.whatsapp_live_recipient_consent_events WHERE recipient_id=rec.id ORDER BY revision DESC LIMIT 1) IS NOT TRUE$a$,
 $a$OR (v.recipient_id IS NOT NULL AND (SELECT state='granted' AND evidence_ciphertext IS NOT NULL AND obtained_on<=current_date AND source<>'partner_business_contact' FROM welmity_admin.whatsapp_live_recipient_consent_events WHERE recipient_id=rec.id ORDER BY revision DESC LIMIT 1) IS NOT TRUE)$a$);
 PERFORM pg_temp.edit159(send_fn,'whatsapp_live_dispatch(request_id,recipient_id,purpose,created_by,message_type,',
 'whatsapp_live_dispatch(request_id,recipient_id,unknown_contact_id,purpose,created_by,message_type,');
 PERFORM pg_temp.edit159(send_fn,'VALUES(req,rec.id,CASE WHEN kind=', 'VALUES(req,v.recipient_id,v.unknown_contact_id,CASE WHEN kind=');
 PERFORM pg_temp.edit159(send_fn,'request_id=req AND recipient_id=rec.id AND created_by=who',
 'request_id=req AND recipient_id IS NOT DISTINCT FROM v.recipient_id AND unknown_contact_id IS NOT DISTINCT FROM v.unknown_contact_id AND created_by=who');
 -- Count prior pending reservations even after explicit contact conversion.
 PERFORM pg_temp.edit159(cost_fn,'dispatch_day=today AND recipient_id=recipient)',
 'dispatch_day=today AND (recipient_id=recipient OR unknown_contact_id=recipient OR unknown_contact_id IN (SELECT u.id FROM welmity_admin.whatsapp_live_unknown_contacts u WHERE u.recipient_id=recipient)))');
 PERFORM pg_temp.edit159(cost_fn,'WHERE recipient_id=recipient AND request_id IS DISTINCT FROM held',
 'WHERE (recipient_id=recipient OR unknown_contact_id=recipient OR unknown_contact_id IN (SELECT u.id FROM welmity_admin.whatsapp_live_unknown_contacts u WHERE u.recipient_id=recipient)) AND request_id IS DISTINCT FROM held');
 PERFORM pg_temp.edit159('welmity_admin.whatsapp_live_budget_guard()', 'wa_daily_cost(new.message_type,new.recipient_id,NULL)',
 'wa_daily_cost(new.message_type,coalesce(new.recipient_id,new.unknown_contact_id),NULL)');
 PERFORM pg_temp.edit159('welmity_admin.whatsapp_live_dispatch_policy_guard()', 'and recipient_id=new.recipient_id)',
 'and (recipient_id=new.recipient_id or unknown_contact_id=new.unknown_contact_id or unknown_contact_id in (select u.id from welmity_admin.whatsapp_live_unknown_contacts u where u.recipient_id=new.recipient_id)))');
 PERFORM pg_temp.edit159('welmity_admin.whatsapp_live_freeform_guard()',
 $a$if not exists (
  select 1
  from welmity_admin.whatsapp_live_conversations c$a$,
 $a$if new.unknown_contact_id is not null then
  if not exists(select from welmity_admin.whatsapp_live_conversations c
   where c.unknown_contact_id=new.unknown_contact_id and c.status<>'archived'
   and welmity_admin.wa_pending_v2(c.id,new.created_by,true)
   and new.service_window_verified_at=welmity_admin.wa_pending_window_v2(c.id)
   and welmity_admin.whatsapp_service_window_open(new.service_window_verified_at)) then raise insufficient_privilege; end if;
 elsif not exists (
  select 1
  from welmity_admin.whatsapp_live_conversations c$a$);
END $$;
DROP FUNCTION pg_temp.edit159(regprocedure,text,text);
COMMIT;