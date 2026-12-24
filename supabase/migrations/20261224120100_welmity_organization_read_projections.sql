-- Replace only installed read routines; retain their owners, SECURITY DEFINER checks and ACLs.

SELECT pg_catalog.set_config('search_path','pg_catalog,welmity_admin,pg_temp',true);

DO $membership$ DECLARE e oid:='welmity_org_executor'::regrole; BEGIN
 IF current_user <> 'postgres' OR session_user <> 'postgres' OR current_database() <> 'postgres' OR pg_is_in_recovery() OR (SELECT system_identifier::text FROM pg_catalog.pg_control_system()) <> '7709920285411005668' OR (SELECT count(*) FROM pg_auth_members WHERE roleid=e)<>1
 OR NOT EXISTS(SELECT FROM pg_auth_members m JOIN pg_roles g ON g.oid=m.grantor
  WHERE m.roleid=e AND m.member=current_user::regrole AND g.oid=10 AND g.rolsuper
  AND m.admin_option AND NOT m.inherit_option AND NOT m.set_option)
 OR EXISTS(SELECT FROM pg_auth_members WHERE member=e)
 THEN RAISE EXCEPTION 'Unexpected final organization executor membership'; END IF;
END $membership$;

DO $installed$ BEGIN
 IF NOT EXISTS (SELECT FROM supabase_migrations.schema_migrations WHERE version='20261224120000' AND name='welmity_organization_structure') OR
 (SELECT count(*) FROM pg_proc WHERE oid IN ('welmity_admin.org_page(uuid,text,uuid,integer)'::regprocedure,'welmity_admin.org_overview(uuid)'::regprocedure,'welmity_admin.org_chart(uuid,date)'::regprocedure) AND proowner='welmity_org_executor'::regrole AND prosecdef) <> 3 THEN RAISE EXCEPTION 'Unexpected installed organization read routines'; END IF;
END $installed$;

-- postgres has ADMIN only; inherit ownership for replacement, then remove only its own temporary grant.

GRANT welmity_org_executor TO CURRENT_USER WITH INHERIT TRUE GRANTED BY CURRENT_USER;

CREATE OR REPLACE FUNCTION welmity_admin.org_page(o uuid,t text,after_id uuid DEFAULT NULL,page_size integer DEFAULT 50) RETURNS SETOF jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,welmity_admin,pg_temp AS $$
BEGIN
 IF org_actor(org_cap(t,false)) IS NULL THEN RAISE insufficient_privilege; END IF;
 IF o IS NULL OR page_size IS NULL OR page_size NOT BETWEEN 1 AND 100 THEN RAISE invalid_parameter_value; END IF;
 IF t IN ('org_memberships','org_change_events') THEN
  RETURN QUERY EXECUTE format('SELECT to_jsonb(n) || jsonb_build_object(''person_name'',u.display_name) FROM welmity_admin.%I n LEFT JOIN welmity_admin.users u ON u.id=n.%I WHERE n.org_id=$1 AND ($2 IS NULL OR n.id>$2) ORDER BY n.id LIMIT $3',t,CASE WHEN t='org_memberships' THEN 'user_id' ELSE 'actor_id' END) USING o,after_id,page_size;
  RETURN;
 END IF;
 RETURN QUERY EXECUTE format('SELECT to_jsonb(n) FROM welmity_admin.%I n WHERE %I=$1 AND ($2 IS NULL OR id>$2) ORDER BY id LIMIT $3',t,CASE WHEN t='org_profiles' THEN 'id' ELSE 'org_id' END) USING o,after_id,page_size;
END $$;

CREATE OR REPLACE FUNCTION welmity_admin.org_overview(o uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,welmity_admin,pg_temp AS $$
DECLARE d date; result jsonb;
BEGIN
 IF org_actor('org.structure.read') IS NULL OR org_actor('org.memberships.read') IS NULL THEN RAISE insufficient_privilege; END IF;
 SELECT (now() AT TIME ZONE timezone)::date INTO STRICT d FROM org_profiles WHERE id=o;
 WITH seats AS (SELECT id FROM org_positions WHERE org_id=o AND period @> d),
 members AS (SELECT m.user_id,m.position_id FROM org_memberships m JOIN users u ON m.user_id=u.id WHERE m.org_id=o AND m.period @> d AND u.active AND NOT u.qa_account),
 counts AS (SELECT (SELECT count(*) FROM seats) AS seats,(SELECT count(DISTINCT position_id) FROM members WHERE position_id IN (SELECT id FROM seats)) AS occupied,(SELECT count(DISTINCT user_id) FROM members) AS staff)
 SELECT jsonb_build_object('day',d,'observed',now(),'metrics',jsonb_build_object('Branches',(SELECT count(*) FROM org_branches WHERE org_id=o AND period @> d),'Departments',(SELECT count(*) FROM org_departments WHERE org_id=o AND period @> d),'Teams',(SELECT count(*) FROM org_teams WHERE org_id=o AND period @> d),'Designations',(SELECT count(*) FROM org_designations WHERE org_id=o AND period @> d),'Positions',seats,'Occupied',occupied,'Vacant',seats-occupied,'Assigned staff',staff,'Unassigned staff',(SELECT count(*) FROM users WHERE active AND NOT qa_account)-staff)) INTO result FROM counts;
 RETURN result || jsonb_build_object('distribution',(SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.branch,x.department),'[]') FROM (SELECT coalesce(b.name,'Organization-wide') AS branch,coalesce(dp.name,'No department') AS department,count(DISTINCT m.user_id) AS staff FROM org_memberships m JOIN users u ON u.id=m.user_id AND u.active AND NOT u.qa_account LEFT JOIN org_departments dp ON dp.id=m.department_id LEFT JOIN org_branches b ON b.id=coalesce(m.branch_id,dp.branch_id) WHERE m.org_id=o AND m.period @> d GROUP BY b.id,b.name,dp.id,dp.name) x),'recent',(SELECT coalesce(jsonb_agg(to_jsonb(e) ORDER BY e.recorded_at DESC,e.id DESC),'[]') FROM (SELECT id,entity,operation,recorded_at FROM org_change_events WHERE org_id=o AND org_actor('org.history.read') IS NOT NULL ORDER BY recorded_at DESC,id DESC LIMIT 8) e));
END $$;

CREATE OR REPLACE FUNCTION welmity_admin.org_chart(o uuid,d date) RETURNS SETOF jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,welmity_admin,pg_temp AS $$
BEGIN
 IF org_actor('org.structure.read') IS NULL OR org_actor('org.chart.people.read') IS NULL THEN RAISE insufficient_privilege; END IF;
 RETURN QUERY SELECT jsonb_build_object('id',p.id,'label',des.title,'code',p.code,'department',dp.name,'branch',b.name,'person',u.display_name,'head',EXISTS(SELECT FROM org_leadership_terms h WHERE h.org_id=o AND h.membership_id=m.id AND h.period @> d),'direct',dr.manager_id,'functional',fr.manager_id,'directPerson',coalesce(du.display_name,sd.display_name),'functionalPerson',coalesce(fu.display_name,sf.display_name))
 FROM org_positions p JOIN org_designations des ON des.id=p.designation_id JOIN org_departments dp ON dp.id=p.department_id LEFT JOIN org_branches b ON b.id=coalesce(p.branch_id,dp.branch_id)
 LEFT JOIN org_memberships m ON m.org_id=o AND m.position_id=p.id AND m.period @> d LEFT JOIN users u ON u.id=m.user_id AND u.active AND NOT u.qa_account
 LEFT JOIN org_reporting_edges dr ON dr.org_id=o AND dr.position_id=p.id AND dr.kind='direct' AND dr.period @> d LEFT JOIN org_reporting_edges fr ON fr.org_id=o AND fr.position_id=p.id AND fr.kind='functional' AND fr.period @> d
 LEFT JOIN org_manager_terms mt ON mt.org_id=o AND mt.membership_id=m.id AND mt.kind='direct' AND mt.period @> d LEFT JOIN org_memberships dm ON dm.id=mt.manager_id LEFT JOIN users du ON du.id=dm.user_id
 LEFT JOIN org_manager_terms ft ON ft.org_id=o AND ft.membership_id=m.id AND ft.kind='functional' AND ft.period @> d LEFT JOIN org_memberships fm ON fm.id=ft.manager_id LEFT JOIN users fu ON fu.id=fm.user_id
 LEFT JOIN org_memberships ds ON ds.org_id=o AND ds.position_id=dr.manager_id AND ds.period @> d LEFT JOIN users sd ON sd.id=ds.user_id LEFT JOIN org_memberships fs ON fs.org_id=o AND fs.position_id=fr.manager_id AND fs.period @> d LEFT JOIN users sf ON sf.id=fs.user_id
 WHERE p.org_id=o AND p.period @> d ORDER BY p.code,p.id;
END $$;

REVOKE welmity_org_executor FROM CURRENT_USER GRANTED BY CURRENT_USER;

DO $membership$ DECLARE e oid:='welmity_org_executor'::regrole; BEGIN
 IF (SELECT count(*) FROM pg_auth_members WHERE roleid=e)<>1
 OR NOT EXISTS(SELECT FROM pg_auth_members m JOIN pg_roles g ON g.oid=m.grantor
  WHERE m.roleid=e AND m.member=current_user::regrole AND g.oid=10 AND g.rolsuper
  AND m.admin_option AND NOT m.inherit_option AND NOT m.set_option)
 OR EXISTS(SELECT FROM pg_auth_members WHERE member=e)
 THEN RAISE EXCEPTION 'Unexpected final organization executor membership'; END IF;
END $membership$;
