-- Review only. Additional ceilings; never substitutes for current role, page or domain policy.
SET LOCAL search_path=pg_catalog,welmity_admin,pg_temp;
DO $$ BEGIN
 IF current_database()<>'postgres' OR current_user<>'postgres' OR pg_is_in_recovery()
 OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7709920285411005668'
 OR NOT EXISTS(SELECT FROM supabase_migrations.schema_migrations WHERE version='20261224130000')
 OR to_regclass('welmity_admin.staff_permission_terms') IS NULL
 OR to_regprocedure('welmity_admin.create_manual_lead(uuid,uuid,jsonb)') IS NULL
 OR NOT EXISTS(SELECT FROM pg_attribute WHERE attrelid='welmity_admin.audit'::regclass AND attname='access_change' AND atttypid='jsonb'::regtype AND NOT attisdropped)
 OR NOT EXISTS(SELECT FROM pg_roles WHERE rolname='welmity_admin_runtime' AND NOT rolsuper AND NOT rolbypassrls)
 THEN RAISE insufficient_privilege; END IF;
END $$;
CREATE TABLE welmity_admin.ems_limits(
 employee uuid REFERENCES users(id) ON DELETE CASCADE, workspace text NOT NULL,
 mode text NOT NULL CHECK(mode IN ('none','assigned','full')),
 resources text[] NOT NULL CHECK(cardinality(resources)<=500),
 operations text[] NOT NULL CHECK(cardinality(operations)<=32),
 ends timestamptz, generation uuid NOT NULL DEFAULT gen_random_uuid(), PRIMARY KEY(employee,workspace));
ALTER TABLE ems_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ems_limits FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;
CREATE FUNCTION welmity_admin.ems_limits_v1(emp uuid,change jsonb DEFAULT NULL) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,welmity_admin,pg_temp AS $$
DECLARE who uuid; root boolean; fresh boolean; old ems_limits; w text:=change->>'workspace';
 deadline timestamptz:=(change->>'ends')::timestamptz; result jsonb;
BEGIN
 IF change IS NOT NULL THEN PERFORM pg_advisory_xact_lock(61702842); END IF;
 SELECT u.id,r.is_owner,s.created_at>=clock_timestamp()-interval '10 minutes' INTO STRICT who,root,fresh
 FROM sessions s JOIN users u ON u.id=s.user_id JOIN roles r ON r.id=u.role_id
 WHERE s.token_hash=current_setting('welmity.register_session',true) AND s.expires_at>clock_timestamp()
 AND u.active AND NOT u.qa_account AND NOT u.must_change_password FOR SHARE OF s,u,r;
 IF NOT root AND (emp IS DISTINCT FROM who OR change IS NOT NULL) THEN RAISE insufficient_privilege; END IF;
 IF NOT EXISTS(SELECT FROM users u JOIN roles r ON r.id=u.role_id WHERE u.id=emp AND NOT u.qa_account AND NOT r.is_owner)
 THEN RAISE insufficient_privilege; END IF;
 IF change IS NOT NULL THEN
  IF NOT root OR fresh IS NOT TRUE OR change->'confirm' IS DISTINCT FROM 'true'::jsonb OR current_setting('transaction_isolation')<>'read committed'
  OR w NOT IN ('cms','media','seo','settings','treatments','hospitals','hospital-commercial','hospital-credentials','doctors','doctor-commercial','doctor-credentials','doctor-affiliations','doctor-schedules','packages','treatment-pricing','enquiries','cases','referrals','directory-business')
   OR w IS NULL OR jsonb_typeof(change->'operations') IS DISTINCT FROM 'array' OR jsonb_typeof(change->'resources') IS DISTINCT FROM 'array'
   OR (change->>'mode'<>'none' AND NOT (change->'operations' ? 'read'))
   OR (change->>'mode'<>'assigned' AND change->'resources'<>'[]'::jsonb)
   OR (change->>'mode'<>'full' AND change->'operations' ?| ARRAY['create','purge'])
   OR deadline IS NOT NULL AND (NOT isfinite(deadline) OR deadline<=clock_timestamp()) THEN RAISE insufficient_privilege; END IF;
  PERFORM 1 FROM users u JOIN roles r ON r.id=u.role_id WHERE u.id=emp AND NOT r.is_owner AND NOT u.qa_account AND (change->>'mode'='none' OR u.active AND NOT u.must_change_password) FOR SHARE OF u,r;
  IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
  SELECT * INTO old FROM ems_limits WHERE employee=emp AND workspace=w FOR UPDATE;
  IF old.generation IS DISTINCT FROM (change->>'generation')::uuid THEN RAISE serialization_failure; END IF;
  INSERT INTO ems_limits(employee,workspace,mode,resources,operations,ends)
  VALUES(emp,w,change->>'mode',ARRAY(SELECT jsonb_array_elements_text(change->'resources')),ARRAY(SELECT jsonb_array_elements_text(change->'operations')),deadline)
  ON CONFLICT(employee,workspace) DO UPDATE SET mode=excluded.mode,resources=excluded.resources,operations=excluded.operations,ends=excluded.ends,generation=gen_random_uuid();
  INSERT INTO audit(actor_id,module,action,target,access_change) SELECT who,'users','ems_scope_changed',emp::text,
   jsonb_build_object('workspace',w,'before',to_jsonb(old),'after',to_jsonb(l)) FROM ems_limits l WHERE employee=emp AND workspace=w;
 END IF;
 SELECT coalesce(jsonb_object_agg(workspace,to_jsonb(l)||jsonb_build_object('active',mode<>'none' AND (ends IS NULL OR ends>clock_timestamp()))),'{}'::jsonb)
 INTO result FROM (SELECT * FROM ems_limits WHERE employee=emp ORDER BY workspace FOR SHARE) l;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION ems_limits_v1(uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION ems_limits_v1(uuid,jsonb) TO welmity_admin_runtime;
-- Distinct from the protected owner creator. Only an active full-scope reader can create.
CREATE FUNCTION welmity_admin.ems_create_lead(actor uuid, token uuid, p jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,welmity_admin,pg_temp AS $$
DECLARE result uuid; assigned uuid:=nullif(p->>'assigned','')::uuid; due timestamptz:=nullif(p->>'due','')::timestamptz; grants text[];
BEGIN
 SELECT ARRAY(SELECT g FROM (SELECT unnest(r.permissions) g UNION SELECT t.permission FROM staff_permission_terms t WHERE t.user_id=u.id AND t.effect='grant' AND t.starts_at<=statement_timestamp() AND t.ends_at>statement_timestamp()) x
 WHERE NOT EXISTS(SELECT FROM staff_permission_terms t WHERE t.user_id=u.id AND t.effect='deny' AND t.starts_at<=statement_timestamp() AND t.ends_at>statement_timestamp() AND (g=t.permission OR g=replace(t.permission,'.read','.write'))))
 INTO STRICT grants FROM sessions s JOIN users u ON u.id=s.user_id JOIN roles r ON r.id=u.role_id
 WHERE s.token_hash=current_setting('welmity.register_session',true) AND s.expires_at>clock_timestamp() AND u.id=actor
 AND u.id::text=current_setting('welmity.lead_owner',true) AND u.active AND NOT u.qa_account AND NOT u.must_change_password AND NOT r.is_owner FOR SHARE OF u,r,s;
 IF token IS NULL OR NOT grants @> ARRAY['leads.create','leads.view_all','leads.contact']::text[]
 OR ('pages.explicit'=ANY(grants) AND NOT 'page:leads/leads-all.open'=ANY(grants))
 OR assigned IS NOT NULL AND (NOT 'leads.assign'=ANY(grants) OR NOT EXISTS(SELECT FROM users u JOIN roles r ON r.id=u.role_id WHERE u.id=assigned AND u.active AND NOT u.qa_account AND NOT u.must_change_password AND (r.is_owner OR r.permissions && ARRAY['leads.view_all','leads.view_assigned']::text[])))
 OR due IS NOT NULL AND (NOT 'leads.followups'=ANY(grants) OR due<=now() OR due>=now()+interval '30 days')
 OR nullif(p->>'note','') IS NOT NULL AND NOT 'leads.notes'=ANY(grants) THEN RAISE insufficient_privilege; END IF;
 INSERT INTO amity_live_enquiries(request_id,name,country,method,contact,language,relationship,source,consent_version,manual_details,status,priority,assigned_to,follow_at,followup_on)
 VALUES(token,p->>'name',p->>'country',p->>'method',CASE p->>'method' WHEN 'email' THEN p->>'email' WHEN 'whatsapp' THEN coalesce(nullif(p->>'whatsapp',''),p->>'mobile') ELSE p->>'mobile' END,
 coalesce(nullif(p->>'language',''),'Unspecified'),'other','manual','manual-contact-v1',(p-'note')||jsonb_build_object('creator',actor),p->>'status',p->>'priority',assigned,due,(due AT TIME ZONE 'Asia/Kolkata')::date) RETURNING reference INTO result;
 INSERT INTO audit(actor_id,module,action,target) VALUES(actor,'leads','lead_created',result::text);
 INSERT INTO lead_activity(enquiry,actor_id,action,detail) VALUES(result,actor,'status','Created · '||(p->>'source')||' · '||(p->>'status'));
 IF assigned IS NOT NULL THEN INSERT INTO lead_assignment_history(enquiry,new_assignee,reason,actor_id) VALUES(result,assigned,'Initial assignment',actor); END IF;
 IF due IS NOT NULL THEN INSERT INTO lead_activity(enquiry,actor_id,action,detail) VALUES(result,actor,'schedule',due::text); END IF;
 IF nullif(p->>'note','') IS NOT NULL THEN INSERT INTO lead_activity(enquiry,actor_id,action,detail) VALUES(result,actor,'note',p->>'note'); END IF;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION ems_create_lead(uuid,uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION ems_create_lead(uuid,uuid,jsonb) TO welmity_admin_runtime;
