-- Proposed only. No backfill, new retention clock or public intake grant.
ALTER TABLE welmity_admin.amity_live_enquiries
 ADD COLUMN manual_details jsonb,
 DROP CONSTRAINT amity_live_enquiries_source_check,
 DROP CONSTRAINT amity_live_enquiries_consent_version_check,
 ADD CONSTRAINT amity_live_enquiries_source_check CHECK (source IN ('chat','contact','manual')),
 ADD CONSTRAINT amity_live_enquiries_consent_version_check CHECK (
 (source <> 'manual' AND manual_details IS NULL AND
  ((website_details IS NULL AND consent_version='welmity-callback-v1') OR (website_details IS NOT NULL AND consent_version='website-service-v1')))
 OR (source='manual' AND website_details IS NULL AND consent_version='manual-contact-v1' AND manual_details IS NOT NULL
 AND jsonb_typeof(manual_details)='object' AND octet_length(manual_details::text)<=16384
 AND manual_details ?& ARRAY['creator','permission','source','group','service'] AND manual_details->>'permission' IN ('granted','declined','unknown')));
REVOKE INSERT(manual_details),UPDATE(manual_details) ON welmity_admin.amity_live_enquiries FROM welmity_admin_runtime;
GRANT SELECT(manual_details) ON welmity_admin.amity_live_enquiries TO welmity_admin_runtime;
CREATE POLICY manual_owner_only ON welmity_admin.amity_live_enquiries AS RESTRICTIVE FOR INSERT TO welmity_admin_runtime WITH CHECK (source<>'manual');
CREATE FUNCTION welmity_admin.create_manual_lead(actor uuid, token uuid, p jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result uuid; assigned uuid:=nullif(p->>'assigned','')::uuid; due timestamptz:=nullif(p->>'due','')::timestamptz;
BEGIN
 IF actor::text IS DISTINCT FROM current_setting('welmity.lead_owner',true) OR NOT EXISTS(
 SELECT 1 FROM welmity_admin.users u JOIN welmity_admin.roles r ON r.id=u.role_id WHERE u.id=actor AND u.active AND NOT u.qa_account AND NOT u.must_change_password AND r.is_owner)
 THEN RAISE insufficient_privilege; END IF;
 IF due IS NOT NULL AND (due<=now() OR due>=now()+interval '30 days') THEN RAISE invalid_parameter_value; END IF;
 INSERT INTO welmity_admin.amity_live_enquiries(request_id,name,country,method,contact,language,relationship,source,consent_version,manual_details,status,priority,assigned_to,follow_at,followup_on)
 VALUES(token,p->>'name',p->>'country',p->>'method',CASE p->>'method' WHEN 'email' THEN p->>'email' WHEN 'whatsapp' THEN coalesce(nullif(p->>'whatsapp',''),p->>'mobile') ELSE p->>'mobile' END,
 coalesce(nullif(p->>'language',''),'Unspecified'),'other','manual','manual-contact-v1',(p-'note')||jsonb_build_object('creator',actor),p->>'status',p->>'priority',assigned,due,(due AT TIME ZONE 'Asia/Kolkata')::date) RETURNING reference INTO result;
 INSERT INTO welmity_admin.audit(actor_id,module,action,target) VALUES(actor,'leads','lead_created',result::text);
 INSERT INTO welmity_admin.lead_activity(enquiry,actor_id,action,detail) VALUES(result,actor,'status','Created · '||(p->>'source')||' · '||(p->>'status'));
 IF assigned IS NOT NULL THEN INSERT INTO welmity_admin.lead_assignment_history(enquiry,new_assignee,reason,actor_id) VALUES(result,assigned,'Initial assignment',actor); END IF;
 IF due IS NOT NULL THEN INSERT INTO welmity_admin.lead_activity(enquiry,actor_id,action,detail) VALUES(result,actor,'schedule',due::text); END IF;
 IF nullif(p->>'note','') IS NOT NULL THEN INSERT INTO welmity_admin.lead_activity(enquiry,actor_id,action,detail) VALUES(result,actor,'note',p->>'note'); END IF;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION welmity_admin.create_manual_lead(uuid,uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION welmity_admin.create_manual_lead(uuid,uuid,jsonb) TO welmity_admin_runtime;
