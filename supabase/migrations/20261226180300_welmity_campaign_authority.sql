-- Review only. 143-version baseline plus L13D.2B.1 WhatsApp and guards, NOT the deferred sequence.
-- Stop/drain API and worker together. No credentials, memberships, scopes or approvals seeded.
DO $$ BEGIN
 IF current_database()<>'postgres' OR current_user<>'postgres' OR pg_is_in_recovery()
 OR (SELECT system_identifier::text FROM pg_catalog.pg_control_system()) IS DISTINCT FROM '7709920285411005668'
 OR NOT EXISTS(SELECT FROM supabase_migrations.schema_migrations WHERE version='20261224130000')
 OR to_regclass('welmity_admin.wa_campaign_authority') IS NOT NULL
 OR to_regprocedure('welmity_admin.wa_daily_message(text,text,jsonb)') IS NULL
 OR to_regprocedure('welmity_admin.wa_daily_staff(text)') IS NULL
 OR to_regprocedure('welmity_admin.wa_daily_cost(text,uuid,uuid)') IS NULL THEN RAISE EXCEPTION 'Unexpected campaign baseline'; END IF;
END $$;
CREATE TABLE welmity_admin.wc_workspace(employee uuid PRIMARY KEY REFERENCES welmity_admin.users,space uuid NOT NULL REFERENCES welmity_admin.users,expires timestamptz NOT NULL,UNIQUE(employee,space),CHECK(employee<>space));
CREATE TABLE welmity_admin.wc_scope(employee uuid NOT NULL,space uuid NOT NULL,kind text NOT NULL CHECK(kind IN ('campaign','recipient','template','group')),resource uuid NOT NULL,generation uuid NOT NULL DEFAULT gen_random_uuid(),expires timestamptz NOT NULL,PRIMARY KEY(employee,kind,resource),FOREIGN KEY(employee,space) REFERENCES welmity_admin.wc_workspace(employee,space) ON DELETE CASCADE);
CREATE INDEX wc_resource ON welmity_admin.wc_scope(kind,resource,space);
ALTER TABLE welmity_admin.wc_workspace ADD COLUMN full_actions text[] NOT NULL DEFAULT '{}',ADD COLUMN full_workspace boolean NOT NULL DEFAULT false,ADD COLUMN generation uuid NOT NULL DEFAULT gen_random_uuid();
CREATE TABLE welmity_admin.wc_scheduler(singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),verifier bytea NOT NULL CHECK(octet_length(verifier)=32),seen timestamptz,owner_turn boolean NOT NULL DEFAULT false);
-- Context is private, transaction-bound, and cannot be forged by changing a session setting.
CREATE TABLE welmity_admin.wc_context(pid int PRIMARY KEY,xid xid8 NOT NULL,who uuid NOT NULL,space uuid NOT NULL,op text NOT NULL,target uuid,grp boolean NOT NULL);
ALTER TABLE welmity_admin.wc_context ADD COLUMN duty text;
CREATE TABLE welmity_admin.wc_origin(campaign uuid PRIMARY KEY REFERENCES welmity_admin.whatsapp_campaigns ON DELETE CASCADE,initiator uuid NOT NULL REFERENCES welmity_admin.users,action text NOT NULL);
CREATE TABLE welmity_admin.wc_approval(review uuid PRIMARY KEY REFERENCES welmity_admin.wa_campaign_reviews,approver uuid NOT NULL REFERENCES welmity_admin.users);
CREATE TABLE welmity_admin.wc_execution(campaign uuid PRIMARY KEY REFERENCES welmity_admin.wa_campaign_runs,review uuid NOT NULL REFERENCES welmity_admin.wa_campaign_reviews,revision integer NOT NULL,launcher uuid NOT NULL REFERENCES welmity_admin.users,resumer uuid REFERENCES welmity_admin.users,delegated boolean NOT NULL,held_at timestamptz);
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['wc_workspace','wc_scope','wc_scheduler','wc_context','wc_origin','wc_approval','wc_execution'] LOOP
  EXECUTE format('ALTER TABLE welmity_admin.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON welmity_admin.%I FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime',t);
 END LOOP;
END $$;
CREATE FUNCTION welmity_admin.wc_right(person uuid,tenant uuid,k text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT FROM welmity_admin.users u JOIN welmity_admin.roles r ON r.id=u.role_id
 CROSS JOIN LATERAL (SELECT ARRAY(SELECT p FROM (SELECT unnest(r.permissions) p UNION SELECT permission FROM welmity_admin.staff_permission_terms WHERE user_id=u.id AND effect='grant' AND starts_at<=statement_timestamp() AND ends_at>statement_timestamp()) q
 WHERE NOT EXISTS(SELECT FROM welmity_admin.staff_permission_terms t WHERE t.user_id=u.id AND t.effect='deny' AND t.permission=p AND t.starts_at<=statement_timestamp() AND t.ends_at>statement_timestamp())) rights) a
 WHERE u.id=person AND u.active AND NOT u.qa_account AND NOT u.must_change_password AND
 ((r.is_owner AND u.id=tenant) OR (NOT r.is_owner AND EXISTS(SELECT FROM welmity_admin.wc_workspace w WHERE w.employee=person AND w.space=tenant AND w.expires>statement_timestamp())
 AND rights @> ARRAY['whatsapp-campaigns.view','whatsapp-campaigns.'||k]
 AND CASE WHEN k IN ('map','override','approve','launch','schedule') THEN 'whatsapp-campaigns.review'=ANY(rights)
 WHEN left(k,6)='group_' OR k IN ('recipients','sources') THEN 'whatsapp-campaigns.audience'=ANY(rights)
 WHEN k IN ('granted','withdrawn','declined','blocked','released') THEN 'whatsapp-campaigns.preferences'=ANY(rights)
 WHEN k IN ('configure','release') THEN 'whatsapp-campaigns.controls'=ANY(rights)
 WHEN k='export' THEN 'whatsapp-campaigns.delivery'=ANY(rights) ELSE true END
 AND (NOT 'pages.explicit'=ANY(rights) OR 'page:whatsapp/whatsapp-campaigns.open'=ANY(rights)))))
$$;
CREATE FUNCTION welmity_admin.wc_has(person uuid,tenant uuid,k text,rid uuid,duty text DEFAULT NULL) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT person=tenant OR EXISTS(SELECT FROM welmity_admin.wc_workspace w WHERE w.employee=person AND w.space=tenant AND w.expires>clock_timestamp() AND (
 w.full_workspace OR coalesce(duty,(SELECT a.duty FROM welmity_admin.wc_context a WHERE a.pid=pg_backend_pid() AND a.xid=pg_current_xact_id_if_assigned() AND a.who=person AND a.space=tenant))=ANY(w.full_actions)
 OR EXISTS(SELECT FROM welmity_admin.wc_scope s WHERE s.employee=person AND s.space=tenant AND s.kind=k AND s.resource=rid AND s.expires>clock_timestamp())))
$$;
CREATE FUNCTION welmity_admin.wc_material(person uuid,tenant uuid,cid uuid,duty text DEFAULT NULL) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT welmity_admin.wc_has(person,tenant,'campaign',cid,duty) AND EXISTS(SELECT FROM welmity_admin.whatsapp_campaigns c WHERE c.id=cid AND c.owner_id=tenant AND (c.template_id IS NULL OR welmity_admin.wc_has(person,tenant,'template',c.template_id,duty)))
 AND NOT EXISTS(SELECT FROM welmity_admin.whatsapp_campaign_recipients WHERE campaign_id=cid AND NOT welmity_admin.wc_has(person,tenant,'recipient',recipient_id,duty))
 AND NOT EXISTS(SELECT FROM welmity_admin.whatsapp_campaign_sources WHERE campaign_id=cid AND NOT welmity_admin.wc_has(person,tenant,'group',group_id,duty))
$$;
CREATE FUNCTION welmity_admin.wc_open(h text,action text,cid uuid,is_group boolean) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE who_id uuid;tenant uuid;root boolean;fresh boolean; k text;
BEGIN
 IF action IN ('launch','resume','pause','cancel','assign','unassign','reassign','saveControls','releaseStop','emergency','campaignGrant','preferenceChange') THEN PERFORM pg_advisory_xact_lock(28410,77); END IF;
 SELECT u.id,r.is_owner,s.created_at>=clock_timestamp()-interval '10 minutes' INTO STRICT who_id,root,fresh FROM welmity_admin.sessions s JOIN welmity_admin.users u ON u.id=s.user_id JOIN welmity_admin.roles r ON r.id=u.role_id WHERE s.token_hash=h AND s.expires_at>clock_timestamp() AND u.active AND NOT u.qa_account AND NOT u.must_change_password AND u.id::text=current_setting('welmity.whatsapp_actor',true) FOR SHARE OF s,u,r;
 IF action IS NULL OR action IN ('worker','createSeed','copySeed') THEN RAISE insufficient_privilege; END IF;
 IF root THEN tenant:=who_id; ELSE SELECT space INTO STRICT tenant FROM welmity_admin.wc_workspace WHERE employee=who_id AND expires>clock_timestamp() FOR SHARE; END IF;
  IF NOT (root OR welmity_admin.wc_right(tenant,tenant,'view')) OR NOT welmity_admin.wc_right(who_id,tenant,'view') THEN RAISE insufficient_privilege; END IF;
 IF action IN ('assign','reassign','unassign','launch','resume','saveControls','releaseStop') OR (NOT root AND action IN ('pause','cancel','campaignGrant','preferenceChange','confirmReview','export','delete')) THEN
  IF NOT fresh THEN RAISE insufficient_privilege; END IF;
 END IF;
 IF NOT root THEN
  IF action NOT IN ('list','read','save','audience','contactDirectory','sources','templates','option','campaignPermission','campaignGrant','preferences','preferenceChange','controls','saveControls','emergency','releaseStop','duplicate','archive','restore','rename','delete','assess','map','confirmReview','launch','pause','resume','cancel','report','export','collaborators','assign','reassign','unassign') THEN RAISE insufficient_privilege; END IF;
  IF is_group AND action NOT IN ('list','read','save','audience','contactDirectory','sources','archive','restore','duplicate') THEN RAISE insufficient_privilege; END IF;
  k:=CASE WHEN action IN ('contactDirectory','sources','audience') OR (is_group AND action='list') THEN 'audience' WHEN action='assess' THEN 'review' WHEN action='confirmReview' THEN 'approve' WHEN action='saveControls' THEN 'configure' WHEN action='releaseStop' THEN 'release' WHEN action IN ('archive','restore','duplicate') AND is_group THEN 'group_'||action WHEN action='save' AND is_group THEN CASE WHEN cid IS NULL THEN 'group_create' ELSE 'group_edit' END WHEN action='save' AND cid IS NULL THEN 'create' WHEN action IN ('assign','unassign','reassign','pause','resume','cancel','rename','delete','duplicate','preferences','controls','emergency','export') THEN action ELSE 'view' END;
  IF action='contactDirectory' AND welmity_admin.wc_right(who_id,tenant,'preferences') THEN k:='preferences'; END IF;
  IF NOT welmity_admin.wc_right(who_id,tenant,k) THEN RAISE insufficient_privilege; END IF;
  IF action IN ('map','confirmReview','launch') AND NOT welmity_admin.wc_right(who_id,tenant,'review') THEN RAISE insufficient_privilege; END IF;
  IF action='launch' AND NOT EXISTS(SELECT FROM welmity_admin.whatsapp_campaigns c WHERE c.id=cid AND c.owner_id=tenant AND welmity_admin.wc_right(who_id,tenant,CASE WHEN c.intended_at IS NULL THEN 'launch' ELSE 'schedule' END)) THEN RAISE insufficient_privilege; END IF;
  IF action IN ('preferenceChange','export','saveControls','releaseStop') AND NOT welmity_admin.wc_right(who_id,tenant,CASE action WHEN 'preferenceChange' THEN 'preferences' WHEN 'export' THEN 'delivery' ELSE 'controls' END) THEN RAISE insufficient_privilege; END IF;
  IF action='report' AND NOT EXISTS(SELECT FROM unnest(ARRAY['reports','analytics','delivery']) v WHERE welmity_admin.wc_right(who_id,tenant,v)) THEN RAISE insufficient_privilege; END IF;
  IF action='map' AND NOT (welmity_admin.wc_right(who_id,tenant,'map') OR welmity_admin.wc_right(who_id,tenant,'override')) THEN RAISE insufficient_privilege; END IF;
  IF action IN ('templates','option','campaignPermission','campaignGrant') AND NOT (welmity_admin.wc_right(who_id,tenant,'enable') OR welmity_admin.wc_right(who_id,tenant,'disable') OR (action<>'campaignGrant' AND welmity_admin.wc_right(who_id,tenant,'template')) OR (action='option' AND welmity_admin.wc_right(who_id,tenant,'review'))) THEN RAISE insufficient_privilege; END IF;
  IF action IN ('read','save') AND cid IS NOT NULL AND NOT EXISTS(SELECT FROM unnest(CASE WHEN is_group THEN ARRAY['group_edit'] ELSE ARRAY['edit','recipients','sources','template','timing']||CASE WHEN action='read' THEN ARRAY['review'] ELSE ARRAY[]::text[] END END) v WHERE welmity_admin.wc_right(who_id,tenant,v)) THEN RAISE insufficient_privilege; END IF;
  IF action='launch' THEN k:=CASE WHEN EXISTS(SELECT FROM welmity_admin.whatsapp_campaigns WHERE id=cid AND intended_at IS NOT NULL) THEN 'schedule' ELSE 'launch' END;
  ELSIF action='list' THEN k:=CASE WHEN is_group THEN 'audience' ELSE 'view' END;
  ELSIF action IN ('read','templates','option','campaignPermission','report') THEN
   SELECT p INTO STRICT k FROM unnest(CASE WHEN action='report' THEN ARRAY['reports','delivery','analytics'] WHEN action='read' AND is_group THEN ARRAY['group_edit'] WHEN action='read' THEN ARRAY['edit','recipients','sources','template','timing','review'] WHEN action='option' THEN ARRAY['template','enable','disable','review'] ELSE ARRAY['template','enable','disable'] END) WITH ORDINALITY x(p,n)
   JOIN welmity_admin.wc_workspace w ON w.employee=who_id AND w.space=tenant WHERE welmity_admin.wc_right(who_id,tenant,p) ORDER BY (p=ANY(w.full_actions)) DESC,n LIMIT 1;
  ELSIF action IN ('save','map','preferenceChange','campaignGrant') THEN k:='pending'; END IF;
  INSERT INTO welmity_admin.wc_context VALUES(pg_backend_pid(),pg_current_xact_id(),who_id,tenant,action,cid,is_group,k) ON CONFLICT(pid) DO UPDATE SET xid=excluded.xid,who=excluded.who,space=excluded.space,op=excluded.op,target=excluded.target,grp=excluded.grp,duty=excluded.duty;
  IF k='pending' THEN
   INSERT INTO welmity_admin.audit(actor_id,module,action,target) VALUES(who_id,'whatsapp-campaigns',action,coalesce(cid,tenant)::text);
   RETURN tenant;
  END IF;
  IF cid IS NOT NULL AND NOT welmity_admin.wc_has(who_id,tenant,CASE WHEN is_group THEN 'group' ELSE 'campaign' END,cid) THEN RAISE insufficient_privilege; END IF;
  IF cid IS NOT NULL AND NOT is_group AND action NOT IN ('pause','cancel','collaborators','assign','reassign','unassign') AND NOT welmity_admin.wc_material(who_id,tenant,cid) THEN RAISE insufficient_privilege; END IF;
  IF is_group AND cid IS NOT NULL AND EXISTS(SELECT FROM welmity_admin.whatsapp_audience_group_members WHERE group_id=cid AND NOT welmity_admin.wc_has(who_id,tenant,'recipient',recipient_id)) THEN RAISE insufficient_privilege; END IF;
 END IF;
 IF root THEN INSERT INTO welmity_admin.wc_context VALUES(pg_backend_pid(),pg_current_xact_id(),who_id,tenant,action,cid,is_group,NULL) ON CONFLICT(pid) DO UPDATE SET xid=excluded.xid,who=excluded.who,space=excluded.space,op=excluded.op,target=excluded.target,grp=excluded.grp,duty=NULL; END IF;
 IF action IN ('save','duplicate','rename','delete','archive','restore','map','confirmReview','launch','resume','pause','cancel','export','preferenceChange','campaignGrant') THEN
  INSERT INTO welmity_admin.audit(actor_id,module,action,target) VALUES(who_id,'whatsapp-campaigns',action,coalesce(cid,tenant)::text);
 END IF;
 RETURN tenant;
END $$;

-- Intersect all server-derived operation scopes. Never use a submitted role or scope.
CREATE FUNCTION welmity_admin.wc_duties(actions text[]) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a welmity_admin.wc_context; k text; chosen text;
BEGIN
 SELECT * INTO STRICT a FROM welmity_admin.wc_context WHERE pid=pg_backend_pid() AND xid=pg_current_xact_id() AND who<>space AND op IN ('save','map','preferenceChange','campaignGrant');
 IF coalesce(cardinality(actions),0)=0 THEN RAISE insufficient_privilege; END IF;
 FOREACH k IN ARRAY actions LOOP
  IF NOT welmity_admin.wc_right(a.who,a.space,k) THEN RAISE insufficient_privilege; END IF;
  IF NOT EXISTS(SELECT FROM welmity_admin.wc_workspace WHERE employee=a.who AND (full_workspace OR k=ANY(full_actions))) THEN chosen:='assigned'; END IF;
 END LOOP;
 UPDATE welmity_admin.wc_context SET duty=coalesce(chosen,actions[1]) WHERE pid=a.pid;
 IF a.target IS NOT NULL AND NOT a.grp AND NOT welmity_admin.wc_material(a.who,a.space,a.target) THEN RAISE insufficient_privilege; END IF;
 IF a.target IS NOT NULL AND a.grp AND (NOT welmity_admin.wc_has(a.who,a.space,'group',a.target) OR EXISTS(SELECT FROM welmity_admin.whatsapp_audience_group_members m WHERE group_id=a.target AND NOT welmity_admin.wc_has(a.who,a.space,'recipient',m.recipient_id))) THEN RAISE insufficient_privilege; END IF;
END $$;
REVOKE ALL ON FUNCTION welmity_admin.wc_duties(text[]) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION welmity_admin.wc_duties(text[]) TO welmity_admin_runtime;
CREATE FUNCTION welmity_admin.wc_share(b jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a welmity_admin.wc_context; people jsonb; dest uuid:=(b->>'employee')::uuid; prior uuid:=(b->>'previous')::uuid;
BEGIN
 SELECT * INTO STRICT a FROM welmity_admin.wc_context WHERE pid=pg_backend_pid() AND xid=pg_current_xact_id() AND NOT grp AND target=(b#>>'{target,id}')::uuid AND op=b->>'op';
 PERFORM 1 FROM welmity_admin.whatsapp_campaigns WHERE id=a.target AND owner_id=a.space AND revision=(b#>>'{target,revision}')::int FOR UPDATE;
 IF NOT FOUND OR NOT welmity_admin.wc_has(a.who,a.space,'campaign',a.target) THEN RAISE insufficient_privilege; END IF;
 IF a.op='collaborators' THEN
  IF NOT EXISTS(SELECT FROM unnest(ARRAY['assign','reassign','unassign']) k WHERE welmity_admin.wc_right(a.who,a.space,k)) THEN RAISE insufficient_privilege; END IF;
  SELECT jsonb_agg(jsonb_build_object('id',u.id,'name',u.display_name,'generation',s.generation,'eligible',welmity_admin.wc_right(u.id,a.space,'view')) ORDER BY u.display_name,u.id) INTO people
  FROM welmity_admin.wc_workspace w JOIN welmity_admin.users u ON u.id=w.employee LEFT JOIN welmity_admin.wc_scope s ON s.employee=u.id AND s.kind='campaign' AND s.resource=a.target
  WHERE w.space=a.space AND u.id<>a.who AND (s.generation IS NOT NULL OR welmity_admin.wc_right(u.id,a.space,'view'));
  RETURN jsonb_build_object('people',coalesce(people,'[]'::jsonb));
 END IF;
 IF a.op NOT IN ('assign','reassign','unassign') OR b->'confirm' IS DISTINCT FROM 'true'::jsonb OR NOT welmity_admin.wc_right(a.who,a.space,a.op) THEN RAISE insufficient_privilege; END IF;
 IF a.op<>'assign' THEN
  DELETE FROM welmity_admin.wc_scope WHERE employee=prior AND employee<>a.who AND space=a.space AND kind='campaign' AND resource=a.target AND generation=(b->>'generation')::uuid;
  IF NOT FOUND THEN RAISE serialization_failure; END IF;
 END IF;
 IF a.op<>'unassign' THEN
  INSERT INTO welmity_admin.wc_scope(employee,space,kind,resource,expires)
  SELECT dest,a.space,'campaign',a.target,least(w.expires,(SELECT expires FROM welmity_admin.wc_workspace WHERE employee=a.who), (SELECT expires FROM welmity_admin.wc_scope WHERE employee=a.who AND kind='campaign' AND resource=a.target AND expires>clock_timestamp())) FROM welmity_admin.wc_workspace w
  WHERE w.employee=dest AND w.space=a.space AND dest<>a.who AND dest IS DISTINCT FROM prior AND welmity_admin.wc_right(dest,a.space,'view');
  IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
 END IF;
 INSERT INTO welmity_admin.audit(actor_id,module,action,target,access_change) VALUES(a.who,'whatsapp-campaigns',a.op,a.target::text,jsonb_build_object('previous',prior,'employee',dest));
 RETURN '{"ok":true}'::jsonb;
END $$;

-- Owner-only campaign workspace/resource administration. UI submits identifiers and reviewed generations;
-- this function derives the target employee, resource owner and effective permission ceiling server-side.
-- A run can mix owner and staff participants. Never infer the current user from owner_id.
CREATE FUNCTION welmity_admin.wc_valid(cid uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE p record; n integer:=0;
BEGIN
 IF EXISTS(SELECT FROM welmity_admin.whatsapp_campaign_sources s LEFT JOIN welmity_admin.whatsapp_audience_groups g ON g.id=s.group_id AND g.owner_id=s.owner_id AND g.revision=s.group_revision AND NOT g.archived WHERE s.campaign_id=cid AND g.id IS NULL) THEN RETURN false; END IF;
 IF EXISTS(SELECT FROM welmity_admin.wa_campaign_jobs j LEFT JOIN welmity_admin.whatsapp_campaign_recipients m ON m.campaign_id=j.campaign_id AND m.recipient_id=j.recipient_id AND NOT m.excluded
  LEFT JOIN welmity_admin.whatsapp_live_recipients r ON r.id=m.recipient_id AND NOT r.archived AND r.recycled IS NULL AND r.consent_state='granted'
  WHERE j.campaign_id=cid AND j.state IN ('leased','queued','reserved') AND (r.id IS NULL OR NOT EXISTS(SELECT FROM welmity_admin.wa_campaign_review_rows v JOIN welmity_admin.wc_execution e ON e.review=v.review_id AND e.campaign=cid WHERE v.review_id=j.review_id AND v.recipient_id=j.recipient_id AND v.payload IS NOT NULL))) THEN RETURN false; END IF;
 FOR p IN SELECT c.owner_id tenant,v.person,v.action FROM welmity_admin.wc_execution e
 JOIN welmity_admin.wa_campaign_runs x ON (x.campaign_id,x.review_id,x.revision)=(e.campaign,e.review,e.revision)
 JOIN welmity_admin.whatsapp_campaigns c ON c.id=x.campaign_id AND c.revision=x.revision
 JOIN welmity_admin.wa_campaign_reviews rv ON rv.id=e.review AND rv.campaign_id=c.id AND rv.revision=c.revision AND rv.template_id=c.template_id AND rv.template_revision=c.template_revision
 JOIN welmity_admin.wc_origin o ON o.campaign=c.id JOIN welmity_admin.wc_approval a ON a.review=rv.id
 CROSS JOIN LATERAL (VALUES(c.owner_id,'view'),(o.initiator,o.action),(a.approver,'approve'),(e.launcher,CASE WHEN c.intended_at IS NULL THEN 'launch' ELSE 'schedule' END),(coalesce(e.resumer,c.owner_id),'resume')) v(person,action)
 JOIN welmity_admin.wa_campaign_grants g ON g.owner_id=c.owner_id AND g.template_id=c.template_id AND g.version=rv.grant_version AND g.revision=c.template_revision AND g.enabled
 JOIN welmity_admin.whatsapp_live_templates t ON t.id=g.template_id AND t.binding=g.binding AND t.revision=g.revision
 JOIN welmity_admin.whatsapp_live_monthly_budgets b ON b.month_start=date_trunc('month',clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::date AND b.month_start=(rv.evidence#>>'{summary,month}')::date AND b.revision=(rv.evidence#>>'{summary,priceRevision}')::int AND b.template_units=(rv.evidence#>>'{summary,unit}')::int
 WHERE c.id=cid AND rv.recorded_at>clock_timestamp()-interval '365 days' AND NOT EXISTS(SELECT FROM welmity_admin.wa_campaign_grants newer WHERE newer.owner_id=g.owner_id AND newer.template_id=g.template_id AND newer.version>g.version) ORDER BY v.person LOOP
  n:=n+1;
  PERFORM 1 FROM welmity_admin.users u JOIN welmity_admin.roles r ON r.id=u.role_id WHERE u.id=p.person FOR SHARE OF u,r;
  PERFORM 1 FROM welmity_admin.staff_permission_terms WHERE user_id=p.person FOR SHARE;
  PERFORM 1 FROM welmity_admin.wc_workspace WHERE employee=p.person FOR SHARE;
  PERFORM 1 FROM welmity_admin.wc_scope WHERE employee=p.person AND (resource=cid OR resource IN (SELECT recipient_id FROM welmity_admin.whatsapp_campaign_recipients WHERE campaign_id=cid UNION SELECT group_id FROM welmity_admin.whatsapp_campaign_sources WHERE campaign_id=cid UNION SELECT template_id FROM welmity_admin.whatsapp_campaigns WHERE id=cid)) FOR SHARE;
  IF NOT welmity_admin.wc_right(p.person,p.tenant,p.action) OR (p.action IN ('launch','schedule','approve') AND (NOT welmity_admin.wc_right(p.person,p.tenant,'review') OR NOT welmity_admin.wc_material(p.person,p.tenant,cid,'review'))) OR NOT welmity_admin.wc_material(p.person,p.tenant,cid,p.action) THEN RETURN false; END IF;
 END LOOP;
 RETURN n=5;
END $$;
-- Historical rows were owner-only. Do not synthesize staff evidence or convert live owner jobs.
INSERT INTO welmity_admin.wc_origin SELECT id,owner_id,'create' FROM welmity_admin.whatsapp_campaigns;
INSERT INTO welmity_admin.wc_approval SELECT id,owner_id FROM welmity_admin.wa_campaign_reviews;
INSERT INTO welmity_admin.wc_execution(campaign,review,revision,launcher,delegated) SELECT campaign_id,review_id,revision,owner_id,false FROM welmity_admin.wa_campaign_runs;
CREATE FUNCTION welmity_admin.wc_record() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a welmity_admin.wc_context; k text; delegated_run boolean;
BEGIN
 IF tg_table_name='wa_campaign_runs' AND tg_op='UPDATE' THEN
  IF old.state<>'paused' OR new.state NOT IN ('scheduled','queued') THEN RETURN new; END IF;
 END IF;
 SELECT * INTO STRICT a FROM welmity_admin.wc_context WHERE pid=pg_backend_pid() AND xid=pg_current_xact_id() AND space=new.owner_id AND who::text=current_setting('welmity.whatsapp_actor',true);
 IF tg_table_name IN ('whatsapp_campaigns','whatsapp_audience_groups') THEN
  IF a.grp IS DISTINCT FROM (tg_table_name='whatsapp_audience_groups') OR (a.who=a.space AND a.op NOT IN ('save','duplicate')) OR (a.who<>a.space AND (a.op NOT IN ('copySeed','createSeed') OR a.target IS DISTINCT FROM new.id)) THEN RAISE insufficient_privilege; END IF;
  k:=CASE WHEN a.grp THEN 'group_' ELSE '' END||CASE WHEN a.op IN ('duplicate','copySeed') THEN 'duplicate' ELSE 'create' END;
  IF NOT welmity_admin.wc_right(a.who,a.space,k) THEN RAISE insufficient_privilege; END IF;
  IF NOT a.grp THEN INSERT INTO welmity_admin.wc_origin VALUES(new.id,a.who,k); END IF;
  UPDATE welmity_admin.wc_context SET target=new.id WHERE pid=a.pid;
  INSERT INTO welmity_admin.audit(actor_id,module,action,target) VALUES(a.who,'whatsapp-campaigns',k,new.id::text);
 ELSIF tg_table_name='wa_campaign_reviews' THEN
  IF a.op<>'confirmReview' OR a.target IS DISTINCT FROM new.campaign_id OR NOT welmity_admin.wc_right(a.who,a.space,'approve') OR NOT welmity_admin.wc_right(a.who,a.space,'review') OR NOT welmity_admin.wc_material(a.who,a.space,a.target) THEN RAISE insufficient_privilege; END IF;
  INSERT INTO welmity_admin.wc_approval VALUES(new.id,a.who);
 ELSE
  IF a.target IS DISTINCT FROM new.campaign_id THEN RAISE insufficient_privilege; END IF;
  IF tg_op='INSERT' AND a.op='launch' THEN
   INSERT INTO welmity_admin.wc_execution(campaign,review,revision,launcher,delegated) SELECT new.campaign_id,new.review_id,new.revision,a.who,a.who<>a.space OR o.initiator<>a.space OR v.approver<>a.space FROM welmity_admin.wc_origin o CROSS JOIN welmity_admin.wc_approval v WHERE o.campaign=a.target AND v.review=new.review_id RETURNING delegated INTO STRICT delegated_run;
  ELSIF tg_op='UPDATE' AND a.op='resume' THEN
   UPDATE welmity_admin.wc_execution SET resumer=a.who,delegated=delegated OR a.who<>a.space WHERE campaign=a.target AND held_at IS NULL RETURNING delegated INTO STRICT delegated_run;
  ELSE RAISE insufficient_privilege; END IF;
  IF delegated_run AND NOT welmity_admin.wc_valid(a.target) THEN RAISE insufficient_privilege; END IF;
 END IF;
 RETURN new;
END $$;
CREATE TRIGGER wc_creator AFTER INSERT ON welmity_admin.whatsapp_campaigns FOR EACH ROW EXECUTE FUNCTION welmity_admin.wc_record();
CREATE TRIGGER wc_group AFTER INSERT ON welmity_admin.whatsapp_audience_groups FOR EACH ROW EXECUTE FUNCTION welmity_admin.wc_record();
CREATE TRIGGER wc_review AFTER INSERT ON welmity_admin.wa_campaign_reviews FOR EACH ROW EXECUTE FUNCTION welmity_admin.wc_record();
CREATE TRIGGER wc_launch AFTER INSERT OR UPDATE OF state ON welmity_admin.wa_campaign_runs FOR EACH ROW EXECUTE FUNCTION welmity_admin.wc_record();

-- Policy helpers: only the transaction opened by wc_open or wc_bind has a context.
CREATE FUNCTION welmity_admin.wc_row(k text,rid uuid,tenant uuid,ops text) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE a welmity_admin.wc_context;
BEGIN
 SELECT * INTO a FROM welmity_admin.wc_context WHERE pid=pg_backend_pid() AND xid=pg_current_xact_id_if_assigned();
 IF NOT FOUND OR (tenant IS NOT NULL AND tenant<>a.space) OR NOT a.op=ANY(string_to_array(ops,',')) THEN RETURN false; END IF;
 IF a.op<>'worker' AND (a.who=a.space OR NOT welmity_admin.wc_right(a.who,a.space,'view')) THEN RETURN false; END IF;
 IF k='control' THEN RETURN true; END IF;
 IF k IN ('enable','disable','granted','withdrawn','declined','blocked','released') THEN RETURN a.op<>'worker' AND welmity_admin.wc_right(a.who,a.space,k); END IF;
 IF k='review' THEN SELECT campaign_id INTO rid FROM welmity_admin.wa_campaign_reviews WHERE id=rid AND owner_id=a.space; k:='campaign'; END IF;
 IF k='job' THEN SELECT campaign_id INTO rid FROM welmity_admin.wa_campaign_jobs WHERE id=rid AND owner_id=a.space; k:='campaign'; END IF;
 IF k='campaign' THEN
  IF a.op='worker' THEN RETURN rid=a.target; END IF;
  RETURN (a.op='list' OR rid=a.target) AND welmity_admin.wc_has(a.who,a.space,k,rid);
 END IF;
 IF a.op='worker' THEN RETURN CASE k WHEN 'recipient' THEN EXISTS(SELECT FROM welmity_admin.whatsapp_campaign_recipients WHERE campaign_id=a.target AND recipient_id=rid AND NOT excluded) WHEN 'template' THEN EXISTS(SELECT FROM welmity_admin.whatsapp_campaigns WHERE id=a.target AND template_id=rid) ELSE false END; END IF;
 IF k='group' AND EXISTS(SELECT FROM welmity_admin.whatsapp_audience_group_members m WHERE group_id=rid AND NOT welmity_admin.wc_has(a.who,a.space,'recipient',m.recipient_id)) THEN RETURN false; END IF;
 RETURN welmity_admin.wc_has(a.who,a.space,k,rid);
END $$;
CREATE FUNCTION welmity_admin.wc_write(k text,rid uuid,tenant uuid,ops text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT FROM welmity_admin.wc_context a WHERE pid=pg_backend_pid() AND xid=pg_current_xact_id_if_assigned() AND a.space=tenant AND a.who<>tenant AND a.op=ANY(string_to_array(ops,',')) AND a.op<>'worker' AND
 CASE WHEN k IN ('new','newgroup') THEN a.grp=(k='newgroup') AND (a.op='duplicate' OR a.target IS NULL)
 WHEN k='event' THEN a.target=rid
 WHEN k='review' THEN EXISTS(SELECT FROM welmity_admin.wa_campaign_reviews WHERE id=rid AND campaign_id=a.target AND owner_id=tenant)
 ELSE a.target=rid AND a.grp=(k='group') AND welmity_admin.wc_has(a.who,tenant,k,rid) END)
$$;
-- Allocate a server UUID before INSERT so RETURNING can see just that new record.
CREATE FUNCTION welmity_admin.wc_seed() RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a welmity_admin.wc_context; rid uuid:=gen_random_uuid();
BEGIN
 SELECT * INTO STRICT a FROM welmity_admin.wc_context WHERE pid=pg_backend_pid() AND xid=pg_current_xact_id() AND who<>space AND (op='duplicate' OR (op='save' AND target IS NULL));
 IF NOT welmity_admin.wc_right(a.who,a.space,CASE WHEN a.grp THEN 'group_' ELSE '' END||CASE WHEN a.op='duplicate' THEN 'duplicate' ELSE 'create' END) THEN RAISE insufficient_privilege; END IF;
 INSERT INTO welmity_admin.wc_scope(employee,space,kind,resource,expires) SELECT a.who,a.space,CASE WHEN a.grp THEN 'group' ELSE 'campaign' END,rid,expires FROM welmity_admin.wc_workspace WHERE employee=a.who AND NOT full_workspace;
 UPDATE welmity_admin.wc_context SET target=rid,op=CASE WHEN a.op='duplicate' THEN 'copySeed' ELSE 'createSeed' END WHERE pid=a.pid;
 RETURN rid;
END $$;
CREATE POLICY wc_read ON welmity_admin.whatsapp_campaigns FOR SELECT TO welmity_admin_runtime USING(welmity_admin.wc_row('campaign',id,owner_id,'list,read,save,duplicate,createSeed,copySeed,rename,delete,audience,map,assess,confirmReview,launch,resume,pause,cancel,worker'));
CREATE POLICY wc_read ON welmity_admin.whatsapp_audience_groups FOR SELECT TO welmity_admin_runtime USING(welmity_admin.wc_row('group',id,owner_id,'list,read,save,duplicate,createSeed,copySeed,archive,restore,sources,audience'));
CREATE POLICY wc_insert ON welmity_admin.whatsapp_campaigns FOR INSERT TO welmity_admin_runtime WITH CHECK(welmity_admin.wc_write('campaign',id,owner_id,'createSeed,copySeed') AND (template_id IS NULL OR welmity_admin.wc_row('template',template_id,NULL,'createSeed,copySeed')));
CREATE POLICY wc_insert ON welmity_admin.whatsapp_audience_groups FOR INSERT TO welmity_admin_runtime WITH CHECK(welmity_admin.wc_write('group',id,owner_id,'createSeed,copySeed'));
-- SELECT FOR UPDATE also consults UPDATE USING. WITH CHECK never authorizes a write for a lock-only operation.
CREATE POLICY wc_update ON welmity_admin.whatsapp_campaigns FOR UPDATE TO welmity_admin_runtime USING(welmity_admin.wc_write('campaign',id,owner_id,'save,duplicate,rename,delete,map,confirmReview,launch,resume,pause,cancel')) WITH CHECK(welmity_admin.wc_write('campaign',id,owner_id,'save,rename,map') AND (template_id IS NULL OR welmity_admin.wc_row('template',template_id,NULL,'save,rename,map')));
CREATE POLICY wc_delete ON welmity_admin.whatsapp_campaigns FOR DELETE TO welmity_admin_runtime USING(welmity_admin.wc_write('campaign',id,owner_id,'delete') AND NOT EXISTS(SELECT FROM welmity_admin.wa_campaign_runs WHERE campaign_id=id));
CREATE POLICY wc_update ON welmity_admin.whatsapp_audience_groups FOR UPDATE TO welmity_admin_runtime USING(welmity_admin.wc_write('group',id,owner_id,'save,duplicate,archive,restore')) WITH CHECK(welmity_admin.wc_write('group',id,owner_id,'save,archive,restore'));
CREATE POLICY wc_event ON welmity_admin.whatsapp_campaign_events FOR INSERT TO welmity_admin_runtime WITH CHECK(welmity_admin.wc_write('event',target,owner_id,'save,copySeed,createSeed,rename,delete,archive,restore,map'));
DO $$ DECLARE t text; k text; col text; extra text; BEGIN
 FOR t,k,col,extra IN SELECT * FROM (VALUES
 ('whatsapp_campaign_recipients','campaign','campaign_id','recipient_id'),('whatsapp_campaign_sources','campaign','campaign_id','group_id'),('whatsapp_audience_group_members','group','group_id','recipient_id')) AS x(t,k,col,extra) LOOP
  EXECUTE format('CREATE POLICY wc_read ON welmity_admin.%I FOR SELECT TO welmity_admin_runtime USING(welmity_admin.wc_row(%L,%I,owner_id,%L))',t,k,col,'list,read,save,duplicate,createSeed,copySeed,rename,delete,archive,restore,audience,map,assess,confirmReview,launch,resume,worker');
  EXECUTE format('CREATE POLICY wc_insert ON welmity_admin.%I FOR INSERT TO welmity_admin_runtime WITH CHECK(welmity_admin.wc_write(%L,%I,owner_id,%L) AND welmity_admin.wc_row(%L,%I,NULL,%L))',t,k,col,'save,copySeed,createSeed',CASE WHEN extra='group_id' THEN 'group' ELSE 'recipient' END,extra,'save,copySeed,createSeed');
  EXECUTE format('CREATE POLICY wc_delete ON welmity_admin.%I FOR DELETE TO welmity_admin_runtime USING(welmity_admin.wc_write(%L,%I,owner_id,''save''))',t,k,col);
 END LOOP;
 FOR t,k,col,extra IN SELECT * FROM (VALUES ('wa_campaign_values','campaign','campaign_id','map'),('wa_campaign_reviews','campaign','campaign_id','confirmReview'),('wa_campaign_review_rows','review','review_id','confirmReview'),('wa_campaign_runs','campaign','campaign_id','launch'),('wa_campaign_jobs','campaign','campaign_id','launch'),('wa_campaign_exports','campaign','campaign_id','export'),('wa_campaign_history','campaign','campaign_id','launch,resume,pause,cancel')) AS x(t,k,col,extra) LOOP
  EXECUTE format('CREATE POLICY wc_read ON welmity_admin.%I FOR SELECT TO welmity_admin_runtime USING(welmity_admin.wc_row(%L,%I,owner_id,%L))',t,k,col,CASE WHEN t IN ('wa_campaign_jobs','wa_campaign_runs') THEN 'list,save,rename,delete,report,export,assess,map,confirmReview,launch,resume,pause,cancel,worker' ELSE 'report,export,assess,map,confirmReview,launch,resume,worker' END);
  EXECUTE format('CREATE POLICY wc_insert ON welmity_admin.%I FOR INSERT TO welmity_admin_runtime WITH CHECK(welmity_admin.wc_write(%L,%I,owner_id,%L))',t,k,col,extra);
 END LOOP;
END $$;
CREATE POLICY wc_delete ON welmity_admin.wa_campaign_values FOR DELETE TO welmity_admin_runtime USING(welmity_admin.wc_write('campaign',campaign_id,owner_id,'map'));
CREATE POLICY wc_update ON welmity_admin.wa_campaign_runs FOR UPDATE TO welmity_admin_runtime USING(welmity_admin.wc_write('campaign',campaign_id,owner_id,'launch,resume,pause,cancel')) WITH CHECK(welmity_admin.wc_write('campaign',campaign_id,owner_id,CASE state WHEN 'paused' THEN 'pause' WHEN 'cancelled' THEN 'cancel' WHEN 'queued' THEN 'resume' WHEN 'scheduled' THEN 'resume' END));
CREATE POLICY wc_update ON welmity_admin.wa_campaign_jobs FOR UPDATE TO welmity_admin_runtime USING(request_id IS NULL AND state IN ('queued','leased') AND welmity_admin.wc_write('campaign',campaign_id,owner_id,'pause,cancel')) WITH CHECK(request_id IS NULL AND lease IS NULL AND welmity_admin.wc_write('campaign',campaign_id,owner_id,CASE state WHEN 'queued' THEN 'pause' WHEN 'cancelled' THEN 'cancel' END));

DO $$ DECLARE t text; col text; BEGIN
 FOREACH t IN ARRAY ARRAY['wa_campaign_controls','whatsapp_live_release_control','whatsapp_live_callback_control','whatsapp_live_inbox_control'] LOOP
  EXECUTE format('CREATE POLICY wc_read ON welmity_admin.%I FOR SELECT TO welmity_admin_runtime USING(welmity_admin.wc_row(''control'',NULL,NULL,''controls,saveControls,releaseStop,emergency,map,assess,confirmReview,launch,resume,pause,cancel,worker''))',t);
 END LOOP;
 FOREACH t IN ARRAY ARRAY['whatsapp_live_recipients','whatsapp_live_customer_profiles','whatsapp_live_conversations','whatsapp_live_recipient_consent_events'] LOOP
  col:=CASE WHEN t='whatsapp_live_recipients' THEN 'id' ELSE 'recipient_id' END;
  EXECUTE format('CREATE POLICY wc_read ON welmity_admin.%I FOR SELECT TO welmity_admin_runtime USING(welmity_admin.wc_row(''recipient'',%I,NULL,''save,duplicate,audience,contactDirectory,preferences,preferenceChange,assess,map,confirmReview,launch,resume,report,export,worker''))',t,col);
 END LOOP;
END $$;
CREATE POLICY wc_read ON welmity_admin.whatsapp_live_configuration_events FOR SELECT TO welmity_admin_runtime USING(setting LIKE 'campaign.%' AND welmity_admin.wc_row('control',NULL,NULL,'controls'));
CREATE POLICY wc_read ON welmity_admin.whatsapp_live_dispatch FOR SELECT TO welmity_admin_runtime USING(welmity_admin.wc_row('recipient',recipient_id,NULL,'contactDirectory,audience,assess,map,confirmReview,launch,resume,worker') OR (campaign_job_id IS NOT NULL AND welmity_admin.wc_row('job',campaign_job_id,NULL,'list,report,export')));
CREATE POLICY wc_read ON welmity_admin.whatsapp_live_templates FOR SELECT TO welmity_admin_runtime USING(welmity_admin.wc_row('template',id,NULL,'templates,option,save,duplicate,campaignPermission,campaignGrant,assess,map,confirmReview,launch,resume,worker'));
CREATE POLICY wc_read ON welmity_admin.whatsapp_live_template_versions FOR SELECT TO welmity_admin_runtime USING(welmity_admin.wc_row('template',template_id,NULL,'list,templates,option,save,duplicate,campaignPermission,campaignGrant,assess,map,confirmReview,launch,resume,worker'));
CREATE POLICY wc_read ON welmity_admin.whatsapp_live_template_sync_events FOR SELECT TO welmity_admin_runtime USING(outcome='success' AND EXISTS(SELECT FROM welmity_admin.whatsapp_live_templates t WHERE t.binding=whatsapp_live_template_sync_events.binding));
CREATE POLICY wc_read ON welmity_admin.wa_campaign_grants FOR SELECT TO welmity_admin_runtime USING(welmity_admin.wc_row('template',template_id,owner_id,'campaignPermission,campaignGrant,assess,map,confirmReview,launch,resume,worker'));
CREATE POLICY wc_grant ON welmity_admin.wa_campaign_grants FOR INSERT TO welmity_admin_runtime WITH CHECK(welmity_admin.wc_row('template',template_id,owner_id,'campaignGrant') AND welmity_admin.wc_row(CASE WHEN enabled THEN 'enable' ELSE 'disable' END,NULL,owner_id,'campaignGrant'));
CREATE POLICY wc_read ON welmity_admin.wa_preference_events FOR SELECT TO welmity_admin_runtime USING(welmity_admin.wc_row('control',NULL,NULL,'preferences,preferenceChange,assess,map,confirmReview,launch,resume,worker') AND EXISTS(SELECT FROM welmity_admin.whatsapp_live_recipients WHERE phone_digest=destination));
CREATE POLICY wc_preference ON welmity_admin.wa_preference_events FOR INSERT TO welmity_admin_runtime WITH CHECK(actor::text=current_setting('welmity.whatsapp_actor',true) AND welmity_admin.wc_row(state,NULL,NULL,'preferenceChange') AND EXISTS(SELECT FROM welmity_admin.whatsapp_live_recipients WHERE phone_digest=destination));
CREATE FUNCTION welmity_admin.wc_totals(held uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE today date:=(now() AT TIME ZONE 'Asia/Kolkata')::date; m date:=date_trunc('month',today)::date; b welmity_admin.whatsapp_live_monthly_budgets; result jsonb;
BEGIN
 IF NOT welmity_admin.wc_row('control',NULL,NULL,'assess,map,confirmReview,launch,resume,worker') THEN RAISE insufficient_privilege; END IF;
 SELECT * INTO b FROM welmity_admin.whatsapp_live_monthly_budgets WHERE month_start=m;
 SELECT jsonb_build_object('month',m,'revision',coalesce(b.revision,0),'template',b.template_units,'freeform',b.freeform_units,'cap',b.cap_units,'templates',count(*) FILTER(WHERE message_type='template'),'freeforms',count(*) FILTER(WHERE message_type='freeform'),
 'used',count(*) FILTER(WHERE message_type='template')*b.template_units+count(*) FILTER(WHERE message_type='freeform')*b.freeform_units,'daily',count(*) FILTER(WHERE dispatch_day=today AND request_id IS DISTINCT FROM held),
 'held_t',count(*) FILTER(WHERE outcome IN ('reserved','uncertain') AND message_type='template' AND request_id IS DISTINCT FROM held),'held_f',count(*) FILTER(WHERE outcome IN ('reserved','uncertain') AND message_type='freeform' AND request_id IS DISTINCT FROM held)) INTO result FROM welmity_admin.whatsapp_live_dispatch WHERE dispatch_day>=m AND dispatch_day<m+interval '1 month';
 RETURN result;
END $$;
CREATE FUNCTION welmity_admin.wc_preference_lock(rid uuid,decision text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a welmity_admin.wc_context;
BEGIN
 SELECT * INTO STRICT a FROM welmity_admin.wc_context WHERE pid=pg_backend_pid() AND xid=pg_current_xact_id() AND op='preferenceChange';
 IF NOT welmity_admin.wc_has(a.who,a.space,'recipient',rid) OR NOT welmity_admin.wc_right(a.who,a.space,'preferences') OR NOT welmity_admin.wc_right(a.who,a.space,decision) THEN RAISE insufficient_privilege; END IF;
 PERFORM 1 FROM welmity_admin.whatsapp_live_recipients WHERE id=rid AND recycled IS NULL FOR UPDATE;
 IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
END $$;
CREATE FUNCTION welmity_admin.wc_owner_job(cid uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT FROM welmity_admin.wc_execution WHERE campaign=cid AND NOT delegated)
$$;
CREATE FUNCTION welmity_admin.wc_proof(secret text) RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT FROM welmity_admin.wc_scheduler WHERE singleton AND secret ~ '^[0-9a-f]{64}$' AND verifier=sha256(convert_to(secret,'UTF8')) FOR SHARE)
$$;
CREATE FUNCTION welmity_admin.wc_hold(cid uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 UPDATE welmity_admin.wc_execution SET held_at=clock_timestamp() WHERE delegated AND campaign=cid AND held_at IS NULL;
 IF NOT FOUND THEN RETURN; END IF;
 PERFORM set_config('welmity.campaign_reason','authorization_hold',true);
 UPDATE welmity_admin.wa_campaign_runs SET state='paused' WHERE campaign_id=cid AND state IN ('queued','scheduled','running');
 UPDATE welmity_admin.wa_campaign_jobs SET state='queued',lease=NULL,expires=NULL,updated_at=clock_timestamp() WHERE campaign_id=cid AND state='leased' AND request_id IS NULL;
END $$;
-- Latch participant revocations even if access is restored before the next tick.
CREATE FUNCTION welmity_admin.wc_revoke() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE person uuid; role_key uuid; cid uuid; kind_key text; resource_key uuid;
BEGIN
 IF tg_table_name='roles' THEN role_key:=old.id;
 ELSIF tg_table_name='users' THEN person:=old.id;
 ELSIF tg_table_name='staff_permission_terms' THEN person:=coalesce(new.user_id,old.user_id);
 ELSE person:=old.employee;
  IF tg_table_name='wc_scope' THEN kind_key:=old.kind;resource_key:=old.resource; END IF;
 END IF;
 FOR cid IN SELECT e.campaign FROM welmity_admin.wc_execution e JOIN welmity_admin.wc_origin o USING(campaign) JOIN welmity_admin.wc_approval v USING(review) JOIN welmity_admin.wa_campaign_runs x ON x.campaign_id=e.campaign
 WHERE e.delegated AND e.held_at IS NULL AND x.state IN ('scheduled','queued','running','paused') AND EXISTS(SELECT FROM welmity_admin.users u WHERE u.id IN (o.initiator,v.approver,e.launcher,e.resumer,x.owner_id) AND (u.id=person OR u.role_id=role_key))
 AND (kind_key IS NULL OR (kind_key='campaign' AND resource_key=e.campaign) OR (kind_key='recipient' AND EXISTS(SELECT FROM welmity_admin.whatsapp_campaign_recipients WHERE campaign_id=e.campaign AND recipient_id=resource_key)) OR (kind_key='template' AND EXISTS(SELECT FROM welmity_admin.whatsapp_campaigns WHERE id=e.campaign AND template_id=resource_key)) OR (kind_key='group' AND EXISTS(SELECT FROM welmity_admin.whatsapp_campaign_sources WHERE campaign_id=e.campaign AND group_id=resource_key))) ORDER BY e.campaign LOOP
  -- AFTER triggers already hold the changed row; never wait behind a worker holding the dispatch lock.
  IF NOT pg_try_advisory_xact_lock(28410,77) THEN RAISE serialization_failure; END IF;
  IF NOT welmity_admin.wc_valid(cid) THEN PERFORM welmity_admin.wc_hold(cid); END IF;
 END LOOP;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION welmity_admin.wc_revoke() FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;
CREATE TRIGGER wc_scope_revoked AFTER DELETE OR UPDATE ON welmity_admin.wc_scope FOR EACH ROW EXECUTE FUNCTION welmity_admin.wc_revoke();
CREATE TRIGGER wc_workspace_revoked AFTER DELETE OR UPDATE ON welmity_admin.wc_workspace FOR EACH ROW EXECUTE FUNCTION welmity_admin.wc_revoke();
CREATE TRIGGER wc_user_revoked AFTER UPDATE OF role_id,active,must_change_password,qa_account ON welmity_admin.users FOR EACH ROW EXECUTE FUNCTION welmity_admin.wc_revoke();
CREATE TRIGGER wc_role_revoked AFTER UPDATE OF permissions,is_owner ON welmity_admin.roles FOR EACH ROW EXECUTE FUNCTION welmity_admin.wc_revoke();
CREATE TRIGGER wc_term_revoked AFTER INSERT OR UPDATE OR DELETE ON welmity_admin.staff_permission_terms FOR EACH ROW EXECUTE FUNCTION welmity_admin.wc_revoke();
CREATE FUNCTION welmity_admin.wc_preflight(rid uuid) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a welmity_admin.wc_context; mixed boolean;
BEGIN
 SELECT * INTO STRICT a FROM welmity_admin.wc_context WHERE pid=pg_backend_pid() AND xid=pg_current_xact_id() AND op IN ('launch','resume');
 SELECT a.who<>a.space OR o.initiator<>a.space OR v.approver<>a.space OR coalesce(e.delegated,false) INTO STRICT mixed
 FROM welmity_admin.wc_origin o JOIN welmity_admin.wa_campaign_reviews r ON r.campaign_id=o.campaign JOIN welmity_admin.wc_approval v ON v.review=r.id LEFT JOIN welmity_admin.wc_execution e ON e.campaign=o.campaign
 WHERE r.id=rid AND r.owner_id=a.space AND o.campaign=a.target;
 IF NOT mixed THEN RETURN 'owner'; END IF;
 IF EXISTS(SELECT FROM welmity_admin.wc_scheduler s CROSS JOIN welmity_admin.wa_campaign_controls k CROSS JOIN welmity_admin.whatsapp_live_release_control l WHERE s.seen>clock_timestamp()-interval '5 minutes' AND k.hour_enabled AND k.maximum_enabled AND l.budget_enabled AND l.daily_limit_enabled AND l.recipient_limit_enabled) THEN RETURN 'ready'; END IF;
 RETURN 'blocked';
END $$;
REVOKE ALL ON FUNCTION welmity_admin.wc_preflight(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION welmity_admin.wc_preflight(uuid) TO welmity_admin_runtime;
CREATE FUNCTION welmity_admin.wc_recheck(expected text DEFAULT NULL) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a welmity_admin.wc_context; stamp text;
BEGIN
 SELECT * INTO STRICT a FROM welmity_admin.wc_context WHERE pid=pg_backend_pid() AND xid=pg_current_xact_id() AND op='resume';
 SELECT e.held_at::text INTO STRICT stamp FROM welmity_admin.wc_execution e JOIN welmity_admin.wa_campaign_runs r ON (r.campaign_id,r.review_id,r.revision)=(e.campaign,e.review,e.revision) WHERE e.campaign=a.target AND r.owner_id=a.space AND r.state='paused' FOR UPDATE OF e,r;
 IF stamp IS NULL THEN RETURN NULL; END IF;
 IF NOT welmity_admin.wc_valid(a.target) OR NOT welmity_admin.wc_right(a.who,a.space,'approve') OR NOT welmity_admin.wc_right(a.who,a.space,'review') OR NOT welmity_admin.wc_material(a.who,a.space,a.target,'approve') OR NOT welmity_admin.wc_material(a.who,a.space,a.target,'review') THEN RETURN 'blocked'; END IF;
 IF expected IS NOT NULL THEN
  IF expected<>stamp THEN RAISE serialization_failure; END IF;
  IF EXISTS(SELECT FROM welmity_admin.wa_campaign_jobs j WHERE j.campaign_id=a.target AND (j.state IN ('leased','reserved') OR (j.state='queued' AND (j.request_id IS NOT NULL OR EXISTS(SELECT FROM welmity_admin.whatsapp_live_dispatch d WHERE d.campaign_job_id=j.id AND (d.outcome<>'failed' OR d.provider_message_sid IS NOT NULL)))))) THEN RAISE serialization_failure; END IF;
  UPDATE welmity_admin.wc_execution SET held_at=NULL WHERE campaign=a.target;
  INSERT INTO welmity_admin.audit(actor_id,module,action,target) VALUES(a.who,'whatsapp-campaigns','reviewed_reauthorization',a.target::text);
 END IF;
 RETURN stamp;
END $$;
REVOKE ALL ON FUNCTION welmity_admin.wc_recheck(text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION welmity_admin.wc_recheck(text) TO welmity_admin_runtime;
ALTER TABLE welmity_admin.wc_scheduler ADD COLUMN sweep_after uuid;
CREATE FUNCTION welmity_admin.wc_claim(secret text,enabled_staff boolean) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE j welmity_admin.wa_campaign_jobs; rev integer; tid uuid; is_staff boolean; expired uuid;
BEGIN
 PERFORM pg_advisory_xact_lock(28410,77);
 IF NOT welmity_admin.wc_proof(secret) THEN RETURN NULL; END IF;
 UPDATE welmity_admin.wc_scheduler SET seen=CASE WHEN enabled_staff THEN clock_timestamp() END;
 -- An abandoned reservation can be reconciled even after a pause, revocation or cancel. Never replay it.
 SELECT d.request_id INTO expired FROM welmity_admin.whatsapp_live_dispatch d JOIN welmity_admin.wa_campaign_jobs q ON (q.id,q.request_id)=(d.campaign_job_id,d.request_id) JOIN welmity_admin.wc_execution e ON e.campaign=q.campaign_id
 WHERE e.delegated AND q.state='reserved' AND q.expires<=clock_timestamp() AND d.outcome='reserved' AND d.provider_message_sid IS NULL ORDER BY q.expires LIMIT 1 FOR UPDATE OF d,q SKIP LOCKED;
 IF FOUND THEN UPDATE welmity_admin.whatsapp_live_dispatch SET outcome='uncertain',updated_at=clock_timestamp() WHERE request_id=expired; END IF;
 -- Sweep expired authority even when the staff release is closed. Never touch receipts.
 SELECT e.campaign INTO expired FROM welmity_admin.wc_execution e JOIN welmity_admin.wa_campaign_runs x ON x.campaign_id=e.campaign CROSS JOIN welmity_admin.wc_scheduler s WHERE e.delegated AND e.held_at IS NULL AND x.state IN ('scheduled','queued','running','paused') AND (s.sweep_after IS NULL OR e.campaign>s.sweep_after) ORDER BY e.campaign LIMIT 1;
 UPDATE welmity_admin.wc_scheduler SET sweep_after=expired;
 IF expired IS NOT NULL AND NOT welmity_admin.wc_valid(expired) THEN PERFORM welmity_admin.wc_hold(expired); END IF;
 IF enabled_staff IS NOT TRUE THEN RETURN NULL; END IF;
 SELECT q.* INTO j FROM welmity_admin.wa_campaign_jobs q JOIN welmity_admin.wa_campaign_runs x USING(campaign_id) JOIN welmity_admin.whatsapp_campaigns c ON c.id=x.campaign_id JOIN welmity_admin.wc_execution e ON e.campaign=c.id CROSS JOIN welmity_admin.wa_campaign_controls k
 WHERE e.delegated AND e.held_at IS NULL AND x.state IN ('scheduled','queued','running') AND x.due<=clock_timestamp() AND q.available<=clock_timestamp() AND q.request_id IS NULL AND (q.state='queued' OR (q.state='leased' AND q.expires<=clock_timestamp()))
 AND k.enabled AND NOT k.stopped AND (c.category='UTILITY' OR k.marketing) AND (c.intended_at IS NULL OR k.scheduled)
 AND k.maximum_enabled AND (SELECT count(*) FROM welmity_admin.wa_campaign_jobs z WHERE z.campaign_id=q.campaign_id)<=k.maximum
 ORDER BY q.available,q.id LIMIT 1 FOR UPDATE OF q,x SKIP LOCKED;
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT e.revision,c.template_id,e.delegated INTO STRICT rev,tid,is_staff FROM welmity_admin.wc_execution e JOIN welmity_admin.whatsapp_campaigns c ON c.id=e.campaign WHERE e.campaign=j.campaign_id;
 IF NOT is_staff THEN RETURN NULL; END IF;
 IF (SELECT owner_turn FROM welmity_admin.wc_scheduler) AND welmity_admin.wa_campaign_next_owner() IS NOT NULL THEN
  UPDATE welmity_admin.wc_scheduler SET owner_turn=false; RETURN NULL;
 END IF;
 IF NOT welmity_admin.wc_valid(j.campaign_id) THEN PERFORM welmity_admin.wc_hold(j.campaign_id); RETURN '{}'::jsonb; END IF;
 IF j.request_id IS NOT NULL OR NOT EXISTS(SELECT FROM welmity_admin.whatsapp_live_release_control WHERE singleton AND master_enabled AND real_contacts_enabled AND outbound_enabled AND template_enabled AND budget_enabled AND daily_limit_enabled AND recipient_limit_enabled) OR NOT EXISTS(SELECT FROM welmity_admin.whatsapp_live_callback_control WHERE singleton AND status_enabled) OR NOT EXISTS(SELECT FROM welmity_admin.whatsapp_live_inbox_control WHERE singleton AND enabled) OR NOT EXISTS(SELECT FROM welmity_admin.wa_campaign_controls WHERE maximum_enabled AND hour_enabled AND (SELECT count(*) FROM welmity_admin.wa_campaign_jobs WHERE campaign_id=j.campaign_id)<=maximum AND (SELECT count(*) FROM welmity_admin.whatsapp_live_dispatch WHERE campaign_job_id IS NOT NULL AND created_at>clock_timestamp()-interval '1 hour')<per_hour) THEN RETURN NULL; END IF;
 UPDATE welmity_admin.wa_campaign_runs SET state='running' WHERE campaign_id=j.campaign_id AND state IN ('queued','scheduled');
 IF j.attempts>=3 THEN
  UPDATE welmity_admin.wa_campaign_jobs SET state='failed',error='lease_expired',updated_at=clock_timestamp() WHERE id=j.id;
  UPDATE welmity_admin.wa_campaign_runs SET state='completed_with_failures' WHERE campaign_id=j.campaign_id AND NOT EXISTS(SELECT FROM welmity_admin.wa_campaign_jobs WHERE campaign_id=j.campaign_id AND state IN ('queued','leased','reserved'));
  RETURN '{}'::jsonb;
 END IF;
 UPDATE welmity_admin.wa_campaign_jobs SET state='leased',lease=gen_random_uuid(),expires=clock_timestamp()+interval '90 seconds',attempts=attempts+1,updated_at=clock_timestamp() WHERE id=j.id RETURNING * INTO j;
 UPDATE welmity_admin.wc_scheduler SET owner_turn=true;
 RETURN to_jsonb(j)||jsonb_build_object('revision',rev,'template_id',tid,'delegated',true);
END $$;
CREATE FUNCTION welmity_admin.wc_bind(secret text,jid uuid,lid uuid,req uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE j welmity_admin.wa_campaign_jobs; person uuid;
BEGIN
 PERFORM pg_advisory_xact_lock(28410,77);
 IF NOT welmity_admin.wc_proof(secret) THEN RETURN false; END IF;
 SELECT q.* INTO j FROM welmity_admin.wa_campaign_jobs q JOIN welmity_admin.wa_campaign_runs x USING(campaign_id) WHERE q.id=jid AND q.lease=lid AND q.expires>clock_timestamp() AND q.state=CASE WHEN req IS NULL THEN 'leased' ELSE 'reserved' END AND q.request_id IS NOT DISTINCT FROM req AND x.state='running' AND x.due<=clock_timestamp() FOR UPDATE OF q,x;
 IF NOT FOUND OR NOT welmity_admin.wc_valid(j.campaign_id) OR EXISTS(SELECT FROM welmity_admin.whatsapp_live_dispatch d WHERE d.campaign_job_id=jid AND d.request_id IS DISTINCT FROM req AND (d.outcome<>'failed' OR d.provider_message_sid IS NOT NULL)) THEN RETURN false; END IF;
 SELECT launcher INTO person FROM welmity_admin.wc_execution WHERE campaign=j.campaign_id AND delegated AND held_at IS NULL AND review=j.review_id FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM 1 FROM welmity_admin.whatsapp_live_recipients WHERE id=j.recipient_id AND NOT archived AND recycled IS NULL FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM 1 FROM welmity_admin.whatsapp_live_templates t JOIN welmity_admin.whatsapp_campaigns c ON c.template_id=t.id AND t.revision=c.template_revision WHERE c.id=j.campaign_id FOR SHARE OF t;
 IF NOT FOUND THEN RETURN false; END IF;
 -- No human actor GUC in a delegated worker transaction, even on mixed runs.
 INSERT INTO welmity_admin.wc_context VALUES(pg_backend_pid(),pg_current_xact_id(),person,j.owner_id,'worker',j.campaign_id,false,NULL) ON CONFLICT(pid) DO UPDATE SET xid=excluded.xid,who=excluded.who,space=excluded.space,op='worker',target=excluded.target,grp=false,duty=NULL;
 RETURN true;
END $$;
CREATE FUNCTION welmity_admin.wc_handoff(secret text,jid uuid,lid uuid,req uuid,proof text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF req IS NULL OR NOT welmity_admin.wc_bind(secret,jid,lid,req) THEN RETURN false; END IF;
 PERFORM 1 FROM welmity_admin.whatsapp_live_dispatch d JOIN welmity_admin.wa_campaign_jobs j ON j.id=d.campaign_job_id JOIN welmity_admin.wc_execution e ON e.campaign=j.campaign_id CROSS JOIN welmity_admin.wa_campaign_controls k
 WHERE d.request_id=req AND d.campaign_job_id=jid AND d.created_by=e.launcher AND d.recipient_id=j.recipient_id AND d.outcome='reserved' AND d.provider_message_sid IS NULL AND d.callback_correlation_digest=proof AND d.dispatch_day=(clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::date
 AND k.enabled AND NOT k.stopped AND k.maximum_enabled AND k.hour_enabled AND (SELECT count(*) FROM welmity_admin.whatsapp_live_dispatch WHERE campaign_job_id IS NOT NULL AND created_at>clock_timestamp()-interval '1 hour')<=k.per_hour
 AND EXISTS(SELECT FROM welmity_admin.whatsapp_live_inbox_control WHERE singleton AND enabled) AND d.template_estimate=welmity_admin.wa_daily_cost('template',j.recipient_id,req) FOR UPDATE OF d;
 RETURN FOUND;
END $$;

CREATE FUNCTION welmity_admin.wc_finish(secret text,jid uuid,lid uuid,req uuid,sid text,receipt text,reason text,started boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE j welmity_admin.wa_campaign_jobs; d welmity_admin.whatsapp_live_dispatch; phase text; retry boolean; terminal text;
BEGIN
 PERFORM pg_advisory_xact_lock(28410,77);
 IF NOT welmity_admin.wc_proof(secret) OR started IS NULL OR (sid IS NULL)<>(receipt IS NULL) OR (sid IS NOT NULL AND (sid !~ '^(SM|MM)[0-9a-fA-F]{32}$' OR receipt NOT IN ('accepted','queued','sending','sent','delivered','read'))) THEN RAISE insufficient_privilege; END IF;
 SELECT q.* INTO j FROM welmity_admin.wa_campaign_jobs q JOIN welmity_admin.wc_execution e ON e.campaign=q.campaign_id WHERE e.delegated AND q.id=jid AND q.lease=lid AND q.state=CASE WHEN req IS NULL THEN 'leased' ELSE 'reserved' END AND q.request_id IS NOT DISTINCT FROM req FOR UPDATE OF q;
 IF NOT FOUND THEN RETURN; END IF;
 IF req IS NOT NULL THEN
  SELECT * INTO STRICT d FROM welmity_admin.whatsapp_live_dispatch WHERE request_id=req AND campaign_job_id=jid FOR UPDATE;
  IF sid IS NOT NULL AND d.provider_message_sid IS NOT NULL AND sid<>d.provider_message_sid THEN RAISE serialization_failure; END IF;
  IF d.outcome<>'reserved' OR d.provider_message_sid IS NOT NULL THEN RETURN; END IF;
  terminal:=CASE WHEN sid IS NOT NULL THEN 'accepted' WHEN NOT started OR reason IN ('rate_limited','rejected') THEN 'failed' ELSE 'uncertain' END;
  UPDATE welmity_admin.whatsapp_live_dispatch SET outcome=terminal,provider_message_sid=sid,provider_status=receipt,updated_at=clock_timestamp() WHERE request_id=req;
  IF terminal<>'failed' THEN RETURN; END IF;
 ELSIF started OR j.state<>'leased' THEN RETURN; END IF;
 IF reason='authorization' THEN PERFORM welmity_admin.wc_hold(j.campaign_id); END IF;
 SELECT state INTO STRICT phase FROM welmity_admin.wa_campaign_runs WHERE campaign_id=j.campaign_id FOR UPDATE;
 retry:=phase IN ('running','paused','queued') AND j.attempts<3 AND ((started AND req IS NOT NULL AND reason='rate_limited') OR (req IS NULL AND reason IN ('transient','authorization')));
 UPDATE welmity_admin.wa_campaign_jobs SET state=CASE WHEN phase='cancelled' THEN 'cancelled' WHEN retry THEN 'queued' WHEN reason IN ('consent','suppression','eligibility','personalization') THEN 'excluded' ELSE 'failed' END,error=left(reason,48),lease=NULL,expires=NULL,request_id=CASE WHEN NOT retry THEN request_id END,available=clock_timestamp()+make_interval(mins=>attempts*2),updated_at=clock_timestamp() WHERE id=jid;
 UPDATE welmity_admin.wa_campaign_runs SET state='completed_with_failures' WHERE campaign_id=j.campaign_id AND state='running' AND NOT EXISTS(SELECT FROM welmity_admin.wa_campaign_jobs WHERE campaign_id=j.campaign_id AND state IN ('queued','leased','reserved'));
END $$;

-- Preserve the installed reservation body including the 20261221150000 quota predicates.
-- Change only actor admission/attribution; reject drift instead of installing an unguarded branch.
CREATE FUNCTION welmity_admin.wc_reserver(jid uuid,lid uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE j welmity_admin.wa_campaign_jobs; e welmity_admin.wc_execution;
BEGIN
 SELECT * INTO STRICT j FROM welmity_admin.wa_campaign_jobs WHERE id=jid AND lease=lid AND state='leased' AND expires>clock_timestamp() AND request_id IS NULL FOR UPDATE;
 SELECT * INTO STRICT e FROM welmity_admin.wc_execution WHERE campaign=j.campaign_id AND review=j.review_id AND held_at IS NULL FOR SHARE;
 IF e.delegated THEN
  IF NOT EXISTS(SELECT FROM welmity_admin.wc_context WHERE pid=pg_backend_pid() AND xid=pg_current_xact_id() AND op='worker' AND target=j.campaign_id AND who=e.launcher AND space=j.owner_id) OR NOT welmity_admin.wc_valid(j.campaign_id) OR NOT EXISTS(SELECT FROM welmity_admin.wa_campaign_controls WHERE maximum_enabled AND hour_enabled) THEN RAISE insufficient_privilege; END IF;
 ELSIF welmity_admin.whatsapp_live_owner() IS NOT TRUE OR current_setting('welmity.whatsapp_actor',true) IS DISTINCT FROM j.owner_id::text THEN RAISE insufficient_privilege; END IF;
 RETURN e.launcher;
END $$;
CREATE FUNCTION welmity_admin.wc_config(action text,me boolean,he boolean) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT FROM welmity_admin.wc_context a WHERE a.pid=pg_backend_pid() AND a.xid=pg_current_xact_id_if_assigned() AND a.op=action AND a.who::text=current_setting('welmity.whatsapp_actor',true) AND a.who<>a.space AND welmity_admin.wc_right(a.who,a.space,CASE action WHEN 'emergency' THEN 'emergency' WHEN 'releaseStop' THEN 'release' WHEN 'saveControls' THEN 'configure' END) AND (action<>'saveControls' OR (me AND he)))
$$;
DO $patch$
DECLARE def text; needle text:='if welmity_admin.whatsapp_live_owner() is not true then raise insufficient_privilege;end if;';
 actor_clause text:='and owner_id::text=current_setting(''welmity.whatsapp_actor'',true)';
BEGIN
 def:=pg_get_functiondef('welmity_admin.wa_campaign_reserve(uuid,uuid,uuid,text,text,text)'::regprocedure);
 IF strpos(def,needle)=0 OR strpos(def,actor_clause)=0 OR strpos(def,'t.revision,j.owner_id,')=0 OR strpos(def,'ctl.maximum_enabled')=0 OR strpos(def,'ctl.hour_enabled')=0 THEN RAISE EXCEPTION 'Unexpected campaign reservation'; END IF;
 def:=replace(def,needle,'perform welmity_admin.wc_reserver(jid,lid);');
 def:=replace(def,actor_clause,'');
 EXECUTE replace(def,'t.revision,j.owner_id,','t.revision,welmity_admin.wc_reserver(jid,lid),');
 def:=pg_get_functiondef('welmity_admin.wa_campaign_next_owner()'::regprocedure);
 IF strpos(def,'and u.active and not u.must_change_password and z.is_owner')=0 THEN RAISE EXCEPTION 'Unexpected owner selector'; END IF;
 EXECUTE replace(def,'and u.active and not u.must_change_password and z.is_owner','and u.active and not u.qa_account and not u.must_change_password and z.is_owner and welmity_admin.wc_owner_job(j.campaign_id) and (j.request_id is not null or not k.maximum_enabled or (select count(*) from welmity_admin.wa_campaign_jobs z where z.campaign_id=j.campaign_id)<=k.maximum)');
 def:=pg_get_functiondef('welmity_admin.wa_campaign_configure(integer,text,boolean,boolean,boolean,integer,integer,boolean,boolean)'::regprocedure);
 IF strpos(def,needle)=0 THEN RAISE EXCEPTION 'Unexpected campaign controls'; END IF;
 EXECUTE replace(def,needle,'if welmity_admin.whatsapp_live_owner() is not true and not welmity_admin.wc_config(action,me,he) then raise insufficient_privilege;end if;');
END $patch$;
CREATE OR REPLACE FUNCTION welmity_admin.whatsapp_live_budget_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF new.dispatch_day IS DISTINCT FROM (now() AT TIME ZONE 'Asia/Kolkata')::date THEN RAISE EXCEPTION 'Invalid reservation date' USING errcode='PWB01'; END IF;
 IF welmity_admin.whatsapp_live_owner() IS TRUE THEN PERFORM welmity_admin.whatsapp_live_budget_check(new.message_type);
 ELSIF new.campaign_job_id IS NOT NULL THEN
  IF new.purpose IS DISTINCT FROM 'campaign_template' OR new.callback_correlation_digest IS NULL OR NOT EXISTS(SELECT FROM welmity_admin.wa_campaign_jobs j JOIN welmity_admin.wc_execution e ON e.campaign=j.campaign_id JOIN welmity_admin.wc_context a ON a.target=e.campaign WHERE a.pid=pg_backend_pid() AND a.xid=pg_current_xact_id() AND a.op='worker' AND a.who=e.launcher AND e.delegated AND e.launcher=new.created_by AND j.id=new.campaign_job_id AND j.recipient_id=new.recipient_id AND j.state='leased') OR new.template_estimate IS DISTINCT FROM welmity_admin.wa_daily_cost('template',new.recipient_id,NULL) THEN RAISE insufficient_privilege; END IF;
 ELSE
  IF new.purpose NOT IN ('customer_service','approved_template') OR new.callback_correlation_digest IS NULL OR new.created_by IS DISTINCT FROM welmity_admin.wa_daily_staff(CASE WHEN new.message_type='freeform' THEN 'whatsapp-inbox.reply' ELSE 'whatsapp-inbox.initiate' END) THEN RAISE insufficient_privilege; END IF;
  PERFORM welmity_admin.wa_daily_cost(new.message_type,new.recipient_id,NULL);
 END IF;
 RETURN new;
END $$;
DO $$ DECLARE fn regprocedure; BEGIN
 FOR fn IN SELECT p.oid::regprocedure FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='welmity_admin' AND p.proname=ANY(ARRAY['wc_right','wc_has','wc_material','wc_open','wc_share','wc_valid','wc_record','wc_row','wc_write','wc_seed','wc_totals','wc_preference_lock','wc_owner_job','wc_proof','wc_hold','wc_claim','wc_bind','wc_handoff','wc_finish','wc_reserver','wc_config']) LOOP
  EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime',fn);
 END LOOP;
END $$;
GRANT EXECUTE ON FUNCTION welmity_admin.wc_open(text,text,uuid,boolean),welmity_admin.wc_share(jsonb),welmity_admin.wc_row(text,uuid,uuid,text),welmity_admin.wc_write(text,uuid,uuid,text),welmity_admin.wc_seed(),welmity_admin.wc_totals(uuid),welmity_admin.wc_preference_lock(uuid,text),welmity_admin.wc_owner_job(uuid),welmity_admin.wc_claim(text,boolean),welmity_admin.wc_bind(text,uuid,uuid,uuid),welmity_admin.wc_handoff(text,uuid,uuid,uuid,text),welmity_admin.wc_finish(text,uuid,uuid,uuid,text,text,text,boolean) TO welmity_admin_runtime;
CREATE FUNCTION welmity_admin.wc_admin(h text,b jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE root uuid; fresh boolean; emp uuid:=(b->>'employee')::uuid; rid uuid:=(b->>'resource')::uuid; k text:=b->>'kind'; mode text:=b->>'mode';
 w welmity_admin.wc_workspace; until_at timestamptz:=(b->>'expires')::timestamptz; actions text[]; options jsonb; rights text[]; eligible boolean;
BEGIN
 PERFORM pg_advisory_xact_lock(28410,77);
 SELECT u.id,s.created_at>clock_timestamp()-interval '10 minutes' INTO STRICT root,fresh FROM welmity_admin.sessions s JOIN welmity_admin.users u ON u.id=s.user_id JOIN welmity_admin.roles r ON r.id=u.role_id WHERE s.token_hash=h AND s.expires_at>clock_timestamp() AND u.active AND NOT u.qa_account AND NOT u.must_change_password AND r.is_owner AND u.id::text=current_setting('welmity.whatsapp_actor',true) FOR SHARE OF s,u,r;
 IF b->>'op' IS DISTINCT FROM 'authority' OR length(coalesce(b->>'query',''))>160 OR coalesce((b->>'offset')::int,0) NOT BETWEEN 0 AND 1000000 THEN RAISE invalid_parameter_value; END IF;
 IF mode='people' THEN
  SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.name,x.id),'[]') INTO options FROM (
   SELECT u.id,u.display_name||' · '||u.email AS name FROM welmity_admin.users u JOIN welmity_admin.roles r ON r.id=u.role_id
   WHERE NOT r.is_owner AND NOT u.qa_account AND NOT EXISTS(SELECT FROM welmity_admin.wc_workspace WHERE employee=u.id AND space<>root)
   AND strpos(lower(u.display_name||' '||u.email),lower(coalesce(b->>'query','')))>0 ORDER BY name,u.id LIMIT 100 OFFSET coalesce((b->>'offset')::int,0)) x;
  RETURN jsonb_build_object('items',options);
 END IF;
 IF emp IS NULL OR mode IS NULL OR (mode IN ('grant','revoke','inspect') AND (k IS NULL OR k NOT IN ('group','campaign','template','recipient'))) THEN RAISE invalid_parameter_value;END IF;
 SELECT u.active AND NOT u.must_change_password,ARRAY(SELECT DISTINCT split_part(p,'.',2) FROM (SELECT unnest(r.permissions) p UNION SELECT permission FROM welmity_admin.staff_permission_terms WHERE user_id=u.id AND effect='grant' AND starts_at<=clock_timestamp() AND ends_at>clock_timestamp()) z WHERE p LIKE 'whatsapp-campaigns.%' AND NOT EXISTS(SELECT FROM welmity_admin.staff_permission_terms WHERE user_id=u.id AND permission=p AND effect='deny' AND starts_at<=clock_timestamp() AND ends_at>clock_timestamp()) ORDER BY 1) INTO STRICT eligible,rights FROM welmity_admin.users u JOIN welmity_admin.roles r ON r.id=u.role_id WHERE u.id=emp AND NOT u.qa_account AND NOT r.is_owner FOR SHARE OF u,r;
 SELECT * INTO w FROM welmity_admin.wc_workspace WHERE employee=emp FOR UPDATE;
 IF w.space<>root THEN RAISE insufficient_privilege; END IF;
 IF mode='inspect' OR mode='grant' THEN
  WITH resources AS (
   SELECT id,name FROM welmity_admin.whatsapp_campaigns WHERE k='campaign' AND owner_id=root
   UNION ALL SELECT id,name FROM welmity_admin.whatsapp_audience_groups WHERE k='group' AND owner_id=root AND NOT archived
   UNION ALL SELECT id,concat_ws(' · ',reference,category) FROM welmity_admin.whatsapp_live_recipients WHERE k='recipient' AND NOT archived AND recycled IS NULL
   UNION ALL SELECT t.id,concat_ws(' · ',v.snapshot->>'whatsappName',v.snapshot->>'language',v.snapshot->>'category',t.content_sid) FROM welmity_admin.whatsapp_live_templates t JOIN welmity_admin.whatsapp_live_template_versions v ON v.template_id=t.id AND v.revision=t.revision WHERE k='template' AND v.snapshot @> '{"isolated":false,"status":"approved"}' AND lower(v.snapshot->>'category') IN ('utility','marketing')
  ), inventory AS (
   SELECT coalesce(r.id,s.resource) id,coalesce(r.name,'Unavailable · '||s.resource::text) name,r.id IS NOT NULL available,s.generation,s.expires,
    coalesce(s.expires>clock_timestamp() AND w.expires>clock_timestamp(),false) assigned
   FROM resources r FULL JOIN (SELECT * FROM welmity_admin.wc_scope WHERE employee=emp AND space=root AND kind=k) s ON s.resource=r.id
  ) SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.name,x.id),'[]') INTO options FROM (SELECT * FROM inventory r WHERE CASE WHEN mode='grant' THEN r.id=rid AND r.available ELSE strpos(lower(r.name),lower(coalesce(b->>'query','')))>0 END ORDER BY r.name,r.id LIMIT 100 OFFSET CASE WHEN mode='grant' THEN 0 ELSE coalesce((b->>'offset')::int,0) END) x;
  IF mode='inspect' THEN RETURN jsonb_build_object('items',options,'workspace',to_jsonb(w),'rights',rights,'effective',ARRAY(SELECT p FROM unnest(rights) p WHERE welmity_admin.wc_right(emp,root,p))); END IF;
 END IF;
 IF NOT fresh OR b->'confirm' IS DISTINCT FROM 'true'::jsonb OR w.generation IS DISTINCT FROM (b->>'version')::uuid THEN RAISE serialization_failure; END IF;
 IF mode IN ('workspace','grant') AND (eligible AND isfinite(until_at) AND until_at>clock_timestamp()) IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
 IF mode='workspace' THEN
  actions:=ARRAY(SELECT DISTINCT jsonb_array_elements_text(b->'full'));
  IF jsonb_typeof(b->'full') IS DISTINCT FROM 'array' OR array_position(actions,NULL) IS NOT NULL OR NOT actions<@rights OR NOT 'view'=ANY(rights) THEN RAISE insufficient_privilege; END IF;
  IF jsonb_typeof(b->'workspaceWide') IS DISTINCT FROM 'boolean' THEN RAISE invalid_parameter_value; END IF;
  INSERT INTO welmity_admin.wc_workspace(employee,space,expires,full_actions,full_workspace) VALUES(emp,root,until_at,actions,(b->>'workspaceWide')::boolean) ON CONFLICT(employee) DO UPDATE SET expires=until_at,full_actions=actions,full_workspace=excluded.full_workspace,generation=gen_random_uuid();
  UPDATE welmity_admin.wc_scope SET expires=until_at,generation=gen_random_uuid() WHERE employee=emp AND expires>until_at;
 ELSIF mode='remove' THEN DELETE FROM welmity_admin.wc_workspace WHERE employee=emp AND space=root;
 ELSIF mode IN ('grant','revoke') THEN
  IF w.employee IS NULL OR (b->>'generation')::uuid IS DISTINCT FROM (SELECT generation FROM welmity_admin.wc_scope WHERE employee=emp AND kind=k AND resource=rid) THEN RAISE serialization_failure; END IF;
  IF rid IS NULL OR (mode='revoke' AND b->>'generation' IS NULL) THEN RAISE serialization_failure; END IF;
  DELETE FROM welmity_admin.wc_scope WHERE employee=emp AND kind=k AND resource=rid AND space=root;
  IF mode='grant' THEN
   IF jsonb_array_length(options)<>1 OR until_at>w.expires OR NOT welmity_admin.wc_right(emp,root,'view') THEN RAISE insufficient_privilege; END IF;
   INSERT INTO welmity_admin.wc_scope(employee,space,kind,resource,expires) VALUES(emp,root,k,rid,until_at);
  END IF;
 ELSE RAISE insufficient_privilege; END IF;
 INSERT INTO welmity_admin.audit(actor_id,module,action,target) VALUES(root,'whatsapp-campaigns','scope_'||mode,jsonb_build_array(emp,k,rid,until_at,actions,b->'workspaceWide')::text);
 RETURN '{"ok":true}';
END $$;
REVOKE ALL ON FUNCTION welmity_admin.wc_admin(text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION welmity_admin.wc_admin(text,jsonb) TO welmity_admin_runtime;
CREATE FUNCTION welmity_admin.wc_authority_ready() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT NOT EXISTS(SELECT FROM unnest(ARRAY['wc_workspace','wc_scope','wc_context','wc_execution','wc_origin','wc_approval','wc_scheduler']) n WHERE NOT EXISTS(SELECT FROM pg_catalog.pg_class c WHERE c.oid=to_regclass('welmity_admin.'||n) AND c.relrowsecurity AND NOT has_table_privilege('welmity_admin_runtime',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')))
 AND NOT EXISTS(SELECT FROM (VALUES ('wc_launch','wa_campaign_runs'),('wc_review','wa_campaign_reviews'),('wc_creator','whatsapp_campaigns'),('wc_group','whatsapp_audience_groups'),('wc_scope_revoked','wc_scope'),('wc_workspace_revoked','wc_workspace'),('wc_user_revoked','users'),('wc_role_revoked','roles'),('wc_term_revoked','staff_permission_terms')) t(n,r) WHERE NOT EXISTS(SELECT FROM pg_catalog.pg_trigger WHERE tgname=t.n AND tgrelid=to_regclass('welmity_admin.'||t.r) AND tgenabled IN ('O','A') AND tgfoid=to_regprocedure('welmity_admin.'||CASE WHEN t.n LIKE '%_revoked' THEN 'wc_revoke()' ELSE 'wc_record()' END)))
 AND to_regprocedure('welmity_admin.wc_handoff(text,uuid,uuid,uuid,text)') IS NOT NULL AND to_regprocedure('welmity_admin.wc_finish(text,uuid,uuid,uuid,text,text,text,boolean)') IS NOT NULL
$$;
REVOKE ALL ON FUNCTION welmity_admin.wc_authority_ready() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION welmity_admin.wc_authority_ready() TO welmity_admin_runtime;
