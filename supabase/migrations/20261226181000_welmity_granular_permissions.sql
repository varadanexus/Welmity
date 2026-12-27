-- Unapplied proposal only. WELMITY gokdkwtgudroxvkmibmn / welmity_admin.
BEGIN;
SET LOCAL search_path=pg_catalog,pg_temp;
SET LOCAL lock_timeout='5s';
DO $$ BEGIN
 IF current_user<>'postgres' OR session_user<>'postgres' OR current_database()<>'postgres' OR pg_is_in_recovery()
 OR current_setting('server_version_num')::int NOT BETWEEN 170000 AND 179999
 OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7709920285411005668'
 OR (SELECT count(*) FROM supabase_migrations.schema_migrations)<>153
 OR (SELECT max(version) FROM supabase_migrations.schema_migrations) IS DISTINCT FROM '20261226180900'
 OR NOT EXISTS(SELECT FROM pg_roles WHERE rolname='welmity_admin_runtime' AND NOT rolsuper AND NOT rolbypassrls)
 OR to_regprocedure('welmity_admin.workspace_history_v1(uuid,boolean,timestamptz,uuid,timestamptz)') IS NULL
 OR to_regclass('welmity_admin.administrator_appointments') IS NOT NULL THEN RAISE EXCEPTION 'Expected WELMITY migration 153'; END IF;
END $$;
SELECT pg_advisory_xact_lock(784392613);
SELECT pg_advisory_xact_lock(28410,77);
CREATE TABLE welmity_admin.administrator_appointments(
 employee uuid PRIMARY KEY REFERENCES welmity_admin.users(id),appointed boolean NOT NULL,
 resources text[] NOT NULL DEFAULT '{}',
 revision uuid NOT NULL DEFAULT gen_random_uuid(),changed_by uuid NOT NULL REFERENCES welmity_admin.users(id),
 changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),CHECK(employee<>changed_by));
CREATE TABLE welmity_admin.staff_delivery_release(singleton boolean PRIMARY KEY CHECK(singleton),enabled boolean NOT NULL DEFAULT false);
ALTER TABLE welmity_admin.email_workspace ADD COLUMN appointment_revision uuid;
ALTER TABLE welmity_admin.wc_workspace ADD COLUMN appointment_revision uuid;
ALTER TABLE welmity_admin.drive_employee_scope ADD COLUMN appointment_revision uuid;
INSERT INTO welmity_admin.staff_delivery_release(singleton) VALUES(true);
ALTER TABLE welmity_admin.administrator_appointments ENABLE ROW LEVEL SECURITY;
ALTER TABLE welmity_admin.staff_delivery_release ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON welmity_admin.administrator_appointments,welmity_admin.staff_delivery_release FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;

-- Explicit scope replacements become independent grants. Choosing a mailbox
-- or rotating a generation alone must never convert a temporary grant.
CREATE FUNCTION welmity_admin.independent_scope_v1() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 NEW.appointment_revision:=NULL;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION welmity_admin.independent_scope_v1() FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;
CREATE TRIGGER independent_mail BEFORE UPDATE OF can_read,can_send,expires_at ON welmity_admin.email_workspace FOR EACH ROW EXECUTE FUNCTION welmity_admin.independent_scope_v1();
CREATE TRIGGER independent_drive BEFORE UPDATE OF mode,operations,ends ON welmity_admin.drive_employee_scope FOR EACH ROW EXECUTE FUNCTION welmity_admin.independent_scope_v1();
CREATE TRIGGER independent_campaign BEFORE UPDATE OF space,expires,full_workspace,full_actions ON welmity_admin.wc_workspace FOR EACH ROW EXECUTE FUNCTION welmity_admin.independent_scope_v1();
CREATE FUNCTION welmity_admin.delegation_v1(target uuid,reviewed text,expected uuid,enable_access boolean,confirmed boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE principal uuid; previous welmity_admin.administrator_appointments; stamp uuid:=gen_random_uuid();
BEGIN
 IF confirmed IS NOT TRUE OR enable_access IS NULL OR current_setting('transaction_isolation')<>'read committed' THEN RAISE insufficient_privilege; END IF;
 PERFORM pg_advisory_xact_lock(784392613); PERFORM pg_advisory_xact_lock(28410,77);
 PERFORM pg_advisory_xact_lock(784392635); PERFORM pg_advisory_xact_lock(61702842);
 SELECT u.id INTO STRICT principal FROM welmity_admin.sessions s JOIN welmity_admin.users u ON u.id=s.user_id JOIN welmity_admin.roles r ON r.id=u.role_id
 WHERE s.token_hash=current_setting('welmity.register_session',true) AND s.expires_at>clock_timestamp() AND s.created_at>=clock_timestamp()-interval '10 minutes'
 AND u.active AND NOT u.qa_account AND NOT u.must_change_password AND r.is_owner AND u.id<>target FOR SHARE OF s,u,r;
 PERFORM 1 FROM welmity_admin.users u JOIN welmity_admin.roles r ON r.id=u.role_id WHERE u.id=target AND u.xmin::text=reviewed AND NOT u.qa_account AND NOT r.is_owner
 AND (NOT enable_access OR (u.active AND NOT u.must_change_password AND EXISTS(SELECT FROM welmity_admin.business_role_scope b WHERE b.role_id=u.role_id AND b.approved AND NOT b.archived FOR SHARE))) FOR UPDATE OF u;
 IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
 SELECT * INTO previous FROM welmity_admin.administrator_appointments WHERE employee=target FOR UPDATE;
 IF previous.revision IS DISTINCT FROM expected OR coalesce(previous.appointed,false)=enable_access THEN RAISE serialization_failure; END IF;
 INSERT INTO welmity_admin.administrator_appointments(employee,appointed,revision,changed_by,resources)
 VALUES(target,enable_access,stamp,principal,CASE WHEN enable_access THEN ARRAY['cms','media','seo','settings','treatments','hospitals','hospital-commercial','hospital-credentials','doctors','doctor-commercial','doctor-credentials','doctor-affiliations','doctor-schedules','packages','treatment-pricing','enquiries','cases','referrals','directory-business','documents','leads','patient-cases','whatsapp','campaigns','email','organization'] ELSE '{}'::text[] END)
 ON CONFLICT(employee) DO UPDATE SET appointed=excluded.appointed,resources=excluded.resources,revision=excluded.revision,changed_by=excluded.changed_by,changed_at=clock_timestamp();
 -- Never overwrite a personal limit, expired grant or explicit denial. The
 -- marker survives mailbox selection and generation rotations, not withdrawal.
 IF enable_access THEN
  INSERT INTO welmity_admin.email_workspace(employee,can_read,can_send,appointment_revision)
   SELECT target,true,true,stamp WHERE NOT EXISTS(SELECT FROM welmity_admin.email_employee_access WHERE employee=target)
   ON CONFLICT(employee) DO NOTHING;
  INSERT INTO welmity_admin.drive_employee_scope(employee,mode,operations,appointment_revision)
   VALUES(target,'full',ARRAY['list','download','star','rename','copy','move','email-scope','email-send','incoming-scope','incoming-messages','incoming-list','incoming-download','incoming-save','version-scope','version-list','version-download','version-activate','transfer-scope','write-scope','subfolder-transfer-list','subfolder-copy','subfolder-move','subfolder-write-list','subfolder-create','lifecycle-list','upload','version-upload','subfolder-upload','archive','recycle','restore'],stamp) ON CONFLICT(employee) DO NOTHING;
  INSERT INTO welmity_admin.wc_workspace(employee,space,expires,full_workspace,appointment_revision)
   VALUES(target,principal,'infinity',true,stamp) ON CONFLICT(employee) DO NOTHING;
 ELSE
  DELETE FROM welmity_admin.email_workspace WHERE employee=target AND appointment_revision=previous.revision;
  DELETE FROM welmity_admin.drive_employee_resource a USING welmity_admin.drive_employee_scope w WHERE a.employee=w.employee AND w.employee=target AND w.appointment_revision=previous.revision;
  DELETE FROM welmity_admin.drive_employee_scope WHERE employee=target AND appointment_revision=previous.revision;
  DELETE FROM welmity_admin.wc_workspace WHERE employee=target AND appointment_revision=previous.revision;
  UPDATE welmity_admin.staff_invitations SET cancelled_at=clock_timestamp() WHERE issued_by=target AND cancelled_at IS NULL AND consumed_at IS NULL AND expires_at>clock_timestamp();
 END IF;
 -- Neither an existing login nor a stale elevated session crosses this boundary.
 DELETE FROM welmity_admin.sessions WHERE user_id=target;
 INSERT INTO welmity_admin.audit(actor_id,module,action,target,access_change) VALUES(principal,'users',CASE WHEN enable_access THEN 'administrator_appointed' ELSE 'administrator_revoked' END,target::text,
 jsonb_build_object('before',previous.revision,'after',stamp,'employee_revision',reviewed,'appointed',enable_access));
END $$;

CREATE FUNCTION welmity_admin.delegation_directory_v1() RETURNS TABLE(employee uuid,appointed boolean,revision uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT d.employee,d.appointed,CASE WHEN r.is_owner THEN d.revision END FROM welmity_admin.administrator_appointments d
 CROSS JOIN welmity_admin.sessions s JOIN welmity_admin.users u ON u.id=s.user_id JOIN welmity_admin.roles r ON r.id=u.role_id
 WHERE s.token_hash=current_setting('welmity.register_session',true) AND s.expires_at>clock_timestamp() AND u.active AND NOT u.qa_account AND NOT u.must_change_password
 AND (r.is_owner OR d.appointed AND (EXISTS(SELECT FROM welmity_admin.administrator_appointments me WHERE me.employee=u.id AND me.appointed)
 OR 'users.read'=ANY(r.permissions) AND (NOT 'pages.explicit'=ANY(r.permissions) OR 'page:administration/users.open'=ANY(r.permissions))))
$$;
REVOKE ALL ON FUNCTION welmity_admin.delegation_directory_v1(),welmity_admin.delegation_v1(uuid,text,uuid,boolean,boolean) FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;
GRANT EXECUTE ON FUNCTION welmity_admin.delegation_directory_v1(),welmity_admin.delegation_v1(uuid,text,uuid,boolean,boolean) TO welmity_admin_runtime;

-- Resolve only the row just inserted by the guarded writer, under its transaction locks.
CREATE FUNCTION welmity_admin.contact_start_v1(rid uuid,rev integer) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE cid uuid; who uuid;
BEGIN
 PERFORM pg_catalog.pg_advisory_xact_lock(28410,77);
 who:=welmity_admin.wa_daily_staff('whatsapp-inbox.all');
 -- Start checks Send and staff_delivery_v1 in the daily policy below.
 IF who IS NULL OR welmity_admin.wa_daily_staff('whatsapp-live-contacts.start') IS DISTINCT FROM who THEN RAISE insufficient_privilege; END IF;
 PERFORM welmity_admin.wa_staff_start(rid,rev);
 SELECT c.id INTO STRICT cid FROM welmity_admin.whatsapp_live_conversations c
 WHERE c.recipient_id=rid AND c.recycled IS NULL AND c.status<>'archived' FOR SHARE;
 RETURN cid;
END $$;
REVOKE ALL ON FUNCTION welmity_admin.contact_start_v1(uuid,integer) FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;
GRANT EXECUTE ON FUNCTION welmity_admin.contact_start_v1(uuid,integer) TO welmity_admin_runtime;
-- An appointment cannot be transferred, suspended then revived, or inherited by a QA account.
CREATE FUNCTION welmity_admin.protect_appointment_v1() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF (OLD.role_id,OLD.active,OLD.qa_account) IS DISTINCT FROM (NEW.role_id,NEW.active,NEW.qa_account)
 AND EXISTS(SELECT FROM welmity_admin.administrator_appointments WHERE employee=OLD.id AND appointed FOR SHARE)
 THEN RAISE EXCEPTION 'Withdraw Administrator first' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION welmity_admin.protect_appointment_v1() FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;
CREATE TRIGGER protect_appointment_v1 BEFORE UPDATE OF role_id,active,qa_account ON welmity_admin.users
 FOR EACH ROW EXECUTE FUNCTION welmity_admin.protect_appointment_v1();

CREATE FUNCTION welmity_admin.protect_appointment_scope_v1() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF (NOT NEW.approved OR NEW.archived) AND EXISTS(SELECT FROM welmity_admin.administrator_appointments d JOIN welmity_admin.users u ON u.id=d.employee WHERE d.appointed AND u.role_id=OLD.role_id FOR SHARE OF d) THEN RAISE EXCEPTION 'Withdraw Administrator first' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION welmity_admin.protect_appointment_scope_v1() FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;
CREATE TRIGGER protect_appointment_scope_v1 BEFORE UPDATE OF approved,archived ON welmity_admin.business_role_scope FOR EACH ROW EXECUTE FUNCTION welmity_admin.protect_appointment_scope_v1();
-- Split newly supported keys from the migration-152 validator. Its original
-- page checks remain authoritative for the base read/write and record scopes.
CREATE FUNCTION welmity_admin.register_keys_v1() RETURNS TABLE(k text,needs text[]) LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 WITH areas(m,area) AS (VALUES ('cms','website'),('media','website'),('seo','website'),('settings','governance'),('treatments','treatments'),('hospitals','hospitals'),('hospital-commercial','hospitals'),('hospital-credentials','hospitals'),('doctors','doctors'),('doctor-commercial','doctors'),('doctor-credentials','doctors'),('doctor-affiliations','doctors'),('doctor-schedules','doctors'),('packages','pricing'),('treatment-pricing','pricing'),('enquiries','patients'),('cases','patients'),('referrals','referrals'),('directory-business','contact-directory')),
 ops AS (SELECT m,area,v FROM areas CROSS JOIN LATERAL unnest(ARRAY['read','write','selected','edit']
 || CASE WHEN m<>'cms' THEN ARRAY['create'] ELSE '{}'::text[] END
 || CASE WHEN m IN ('cms','directory-business') THEN ARRAY['history'] ELSE '{}'::text[] END
 || CASE WHEN m IN ('media','seo','settings') THEN ARRAY['detail','activate','archive','restore'] WHEN m='directory-business' THEN ARRAY['archive','erase','purge'] WHEN area='pricing' OR m LIKE '%-commercial' OR m='doctor-schedules' THEN ARRAY['activate','archive','restore'] WHEN m IN ('cases','enquiries','referrals') THEN ARRAY['archive','restore'] ELSE '{}'::text[] END
 || CASE WHEN m IN ('doctors','hospitals') THEN ARRAY['verify','publish','unpublish'] WHEN m='cms' THEN ARRAY['publish'] WHEN m='treatments' THEN ARRAY['publish','unpublish'] WHEN m IN ('doctor-credentials','doctor-affiliations','hospital-credentials') THEN ARRAY['verify','reject','archive','restore'] ELSE '{}'::text[] END
 || CASE WHEN m IN ('cases','referrals') THEN ARRAY['link','follow-up'] WHEN m='enquiries' THEN ARRAY['follow-up'] WHEN area='pricing' OR m LIKE '%-commercial' THEN ARRAY['financial'] ELSE '{}'::text[] END) v)
 SELECT m||'.'||v,ARRAY[m||'.read']
 ||CASE WHEN v NOT IN ('read','write','selected','verify','publish','erase','purge') OR (m='treatments' AND v='publish') THEN ARRAY[m||'.selected'] ELSE '{}'::text[] END
 ||CASE WHEN v NOT IN ('read','selected','history','detail','financial','purge') THEN ARRAY[m||'.write'] ELSE '{}'::text[] END
 ||CASE WHEN v IN ('create','edit','activate','archive','restore') AND (area='pricing' OR m LIKE '%-commercial') THEN ARRAY[m||'.financial'] ELSE '{}'::text[] END FROM ops
 UNION SELECT DISTINCT 'page:'||area||'/'||m||'.open','{}'::text[] FROM areas
$$;
REVOKE ALL ON FUNCTION welmity_admin.register_keys_v1() FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;
DO $ordinary$
DECLARE body text; needle text:='IF k=''pages.explicit'' THEN CONTINUE;END IF;';
BEGIN
 SELECT pg_get_functiondef(p.oid) INTO STRICT body FROM pg_proc p WHERE p.oid='welmity_admin.rbac_ordinary_v1(text[],text[])'::regprocedure AND p.proowner=current_user::regrole;
 IF array_length(string_to_array(body,needle),1) IS DISTINCT FROM 2 OR position('grants<@rights' in body)=0 THEN RAISE EXCEPTION 'Unknown ordinary validator'; END IF;
END $ordinary$;

-- Only server-defined operation keys supplement the stored role. Never accept a
-- proposed target role as the actor's ceiling. Keep ordinary-target validation.
CREATE FUNCTION welmity_admin.business_keys_v1(blocked text[]) RETURNS text[]
LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE rights text[];
BEGIN
 -- Appointments use a closed vocabulary. Never import arbitrary stored privileges.
 rights:=ARRAY(SELECT DISTINCT k FROM unnest(ARRAY(SELECT x.k FROM welmity_admin.register_keys_v1() x)||ARRAY[
  'leads.create','leads.contact','leads.call','leads.archive','leads.bulk_assign','leads.export','page:leads/leads-patients.open','page:leads/leads-hospitals.open','page:leads/leads-referrals.open','page:leads/leads-concierge.open','page:leads/leads-others.open','page:leads/leads-new.open','page:leads/leads-pipeline.open','page:leads/leads-closed.open',
  'account.view_own_access','page:account.open','retention.publish','document_ops.explicit','page:document-management/documents-registry.open',
  'page:contact-directory/directory-all.open','page:contact-directory/directory-referrals.open','page:contact-directory/directory-duplicates.open','page:contact-directory/directory-preferences.open','page:contact-directory/directory-archived.open','page:contact-directory/directory-settings.open',
  'leads.restore',
  'directory_projection.business_labels','email_preparation.draft','email_preparation.template','amity_enterprise.pause',
  'page:email/summary.open','page:amity-ai/summary.open','page:email-verification.open','page:mobile-verification.open','page:security.open','page:security/activity.open','page:security/alerts.open','page:security/alert-policy.open','page:security/auto-alerts.open','page:security/authenticator.open','page:security/devices.open','page:security/mfa.open','page:security/mfa/recovery-codes.open','page:security/sessions.open',
  'email-accounts.assignments','email-accounts.assign','email-accounts.assign_shared','email-accounts.view','email-accounts.label','email-accounts.signature',
  'email-inbox.view','email-inbox.reply','email-inbox.attachments','email-inbox.download','email-sent.view','email-sent.attachments','email-sent.download',
  'email-compose.send','email-compose.forward','email-compose.attach','email-delivery.reports','email-archive.view','email-archive.restore','email-trash.view','email-trash.restore',
  'email-drafts.view','email-drafts.create','email-drafts.edit','email-drafts.search','email-drafts.archive','email-drafts.trash',
  'email-templates.view','email-templates.create','email-templates.edit','email-templates.archive','email-templates.erase',
  'page:email/email-accounts.open','page:email/email-inbox.open','page:email/email-sent.open','page:email/email-compose.open','page:email/email-delivery.open','page:email/email-archive.open','page:email/email-trash.open','page:email/email-drafts.open','page:email/email-templates.open',
  'whatsapp-operations.increase_budget','whatsapp-operations.resume',
  'amity-knowledge.lookup','amity-personality.configure','amity-engagement.configure','workspace_summary.mail_counts','workspace_summary.ai_config',
  'amity-analytics.read','amity-conversion.read','amity-engagement.read','amity-personality.read','amity-knowledge.read','amity-languages.read','amity-performance.read',
  'page:amity-ai/amity-analytics.open','page:amity-ai/amity-conversion.open','page:amity-ai/amity-engagement.open','page:amity-ai/amity-personality.open','page:amity-ai/amity-knowledge.open','page:amity-ai/amity-languages.open','page:amity-ai/amity-performance.open',
  'cases.view_all','cases.view_assigned','cases.stage','cases.review','cases.close','cases.history_assignments','cases.assign','page:patients/patient-cases.open',
  'leads.view_all','leads.view_assigned','leads.update','leads.assign','leads.reassign','leads.notes','leads.convert','leads.followups','leads.phone','leads.email','leads.audit','leads.settings','leads.reports',
  'dashboard.read','audit.read','page:governance/audit.open','users.read','users.invite','users.rename','users.activate','users.suspend','users.deactivate','users.assign','users.rotate','users.revoke','page:administration/users.open',
  'page:leads/leads-all.open','page:leads/leads-mine.open','page:leads/leads-overview.open','page:leads/leads-followups.open','page:leads/leads-assignments.open','page:leads/leads-activity.open','page:leads/leads-reports.open','page:leads/leads-settings.open',
  'pages.explicit','page:administration/roles.open','roles.read','roles.create','roles.edit','roles.duplicate','roles.archive',
  'page:whatsapp/whatsapp-inbox.open','page:whatsapp-assigned.open','page:whatsapp/whatsapp-live-contacts.open',
  'whatsapp-inbox.assigned','whatsapp-inbox.all','whatsapp-inbox.media','whatsapp-inbox.download',
  'whatsapp-inbox.send','whatsapp-inbox.reply','whatsapp-inbox.initiate','whatsapp-inbox.attach',
  'whatsapp-live-contacts.view','whatsapp-live-contacts.profile','whatsapp-live-contacts.start','whatsapp-live-contacts.edit','whatsapp-live-contacts.convert','whatsapp-live-contacts.enroll','whatsapp-live-contacts.withdraw','whatsapp-live-contacts.grant','whatsapp-live-contacts.decline','whatsapp-live-contacts.reinstate','whatsapp-live-contacts.restore',
  'whatsapp-inbox.search','whatsapp-live-contacts.archive','whatsapp-live-contacts.phone',
  'whatsapp-inbox.unsaved','whatsapp-inbox.status','whatsapp-inbox.archive','whatsapp-inbox.reopen','whatsapp-inbox.recycle','whatsapp-inbox.bin','whatsapp-inbox.restore',
  'page:administration/org-profile.open','page:administration/org-branches.open','page:administration/org-departments.open','page:administration/org-teams.open','page:administration/org-designations.open','page:administration/org-positions.open','page:administration/org-reporting.open','page:administration/org-memberships.open','page:administration/org-chart.open','page:administration/org-history.open',
  'org_overview.read','org_chart.read','org_change_events.read','org_profiles.read','org_profiles.create','org_profiles.revise',
  'org_positions.read','org_positions.create','org_positions.close','org_memberships.read','org_memberships.create','org_memberships.close',
  'org_reporting_edges.read','org_reporting_edges.create','org_reporting_edges.close','org_manager_terms.read','org_manager_terms.create','org_manager_terms.close','org_leadership_terms.read','org_leadership_terms.create','org_leadership_terms.close',
  'org_identifiers.read','org_identifiers.create','org_identifiers.revise','org_identifiers.close','org_branches.read','org_branches.create','org_branches.revise','org_branches.close',
  'org_departments.read','org_departments.create','org_departments.revise','org_departments.close','org_teams.read','org_teams.create','org_teams.revise','org_teams.close','org_designations.read','org_designations.create','org_designations.revise','org_designations.close',
  'whatsapp-inbox.assign','whatsapp-inbox.reassign','whatsapp-inbox.phone','whatsapp-inbox.star','whatsapp-inbox.pin','whatsapp-inbox.notifications','whatsapp-inbox.read_status','whatsapp-inbox.forward',
  'page:whatsapp/whatsapp-live-templates.open','whatsapp-live-templates.view','whatsapp-live-templates.enable','whatsapp-live-templates.disable','whatsapp-live-templates.author','whatsapp-live-templates.submit',
  'page:whatsapp/whatsapp-operations.open','whatsapp-operations.controls','whatsapp-operations.analytics','whatsapp-operations.budget','whatsapp-operations.reduce_budget','whatsapp-operations.stop','whatsapp-operations.limits',
  'page:whatsapp/whatsapp-campaigns.open']
  ||ARRAY(SELECT 'document_ops.'||v FROM unnest(string_to_array('list download star rename copy move email-scope email-send incoming-scope incoming-messages incoming-list incoming-download incoming-save version-scope version-list version-download version-activate transfer-scope write-scope subfolder-transfer-list subfolder-copy subfolder-move subfolder-write-list subfolder-create lifecycle-list upload version-upload subfolder-upload archive recycle restore',' ')) v)
  ||ARRAY(SELECT 'whatsapp-campaigns.'||v FROM unnest(string_to_array('view create edit rename delete duplicate audience recipients sources group_create group_edit group_duplicate group_archive group_restore template map override timing assign reassign unassign review approve analytics delivery export preferences granted withdrawn declined blocked released enable disable controls emergency reports pause cancel',' ')) v)) k
  WHERE k IN ('pages.explicit','document_ops.explicit') OR k LIKE '%.selected' OR (k IS NOT NULL AND k NOT IN ('cases.update','users.write','roles.write','portal-accounts.read','portal-accounts.write','whatsapp-campaigns.launch','whatsapp-campaigns.schedule','whatsapp-campaigns.resume','whatsapp-campaigns.release','whatsapp-campaigns.configure') AND NOT k=ANY(blocked)
   AND NOT ('cases.update'=ANY(blocked) AND k IN ('cases.review','cases.close','cases.stage'))
   AND NOT (k IN ('leads.contact','leads.call') AND blocked && ARRAY['leads.phone','leads.email','leads.contact'])
   AND NOT (k='whatsapp-inbox.notifications' AND 'whatsapp-inbox.read_status'=ANY(blocked))
   AND NOT (k='whatsapp-inbox.restore' AND 'whatsapp-inbox.bin'=ANY(blocked))
   AND NOT (k IN ('leads.phone','leads.email') AND 'leads.contact'=ANY(blocked))
   AND NOT (k='leads.create' AND blocked && ARRAY['leads.phone','leads.email','leads.contact','leads.view_all','page:leads/leads-all.open'])
   AND NOT (k LIKE '%.write' AND replace(k,'.write','.read')=ANY(blocked))));
 RETURN rights;
END $$;
CREATE FUNCTION welmity_admin.business_prune_v1(rights text[]) RETURNS text[]
LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE previous_count integer;
BEGIN
 -- Only remove capabilities. Never remove a narrowing marker when a read is denied.
 LOOP
  previous_count:=cardinality(rights);
  rights:=ARRAY(
   WITH edges(child,parent) AS (VALUES
    ('whatsapp-inbox.restore','whatsapp-inbox.bin'),('whatsapp-inbox.notifications','whatsapp-inbox.read_status'),
    ('whatsapp-inbox.download','whatsapp-inbox.media'),('whatsapp-inbox.reply','whatsapp-inbox.send'),
    ('whatsapp-inbox.initiate','whatsapp-inbox.send'),('whatsapp-inbox.attach','whatsapp-inbox.reply'),('whatsapp-inbox.forward','whatsapp-inbox.reply'),
    ('whatsapp-inbox.assign','whatsapp-inbox.all'),('whatsapp-inbox.reassign','whatsapp-inbox.all'),
    ('whatsapp-inbox.phone','whatsapp-live-contacts.view'),('whatsapp-inbox.search','whatsapp-live-contacts.view'),('whatsapp-inbox.unsaved','whatsapp-live-contacts.view'),
    ('whatsapp-live-contacts.start','whatsapp-inbox.all'),('whatsapp-live-contacts.start','whatsapp-inbox.initiate'),('whatsapp-live-contacts.edit','whatsapp-live-contacts.profile'),('whatsapp-live-contacts.convert','whatsapp-live-contacts.view'),('whatsapp-live-contacts.convert','whatsapp-inbox.unsaved'),
    ('whatsapp-live-templates.submit','whatsapp-live-templates.author'),('whatsapp-operations.increase_budget','whatsapp-operations.budget'),
    ('whatsapp-operations.reduce_budget','whatsapp-operations.budget'),('whatsapp-operations.resume','whatsapp-operations.budget'),
    ('whatsapp-operations.resume','whatsapp-operations.controls'),('whatsapp-operations.limits','whatsapp-operations.controls'),('whatsapp-operations.stop','whatsapp-operations.controls'),
    ('email-accounts.assign_shared','email-accounts.assign'),('email-accounts.assign','email-accounts.assignments'),
    ('email-accounts.label','email-accounts.view'),('email-accounts.signature','email-accounts.view'),
    ('email-inbox.reply','email-inbox.view'),('email-inbox.reply','email-compose.send'),('email-compose.attach','email-compose.send'),('email-compose.forward','email-compose.send'),
    ('email-inbox.download','email-inbox.attachments'),('email-inbox.attachments','email-inbox.view'),
    ('email-sent.download','email-sent.attachments'),('email-sent.attachments','email-sent.view'),
    ('email-archive.restore','email-archive.view'),('email-trash.restore','email-trash.view'),('email-archive.restore','email-drafts.view'),('email-trash.restore','email-drafts.view'),
    ('document_ops.email-send','document_ops.email-scope'),('document_ops.email-send','document_ops.download'),
    ('document_ops.incoming-messages','document_ops.incoming-scope'),('document_ops.incoming-list','document_ops.incoming-messages'),
    ('document_ops.incoming-download','document_ops.incoming-list'),('document_ops.incoming-save','document_ops.incoming-list'),('document_ops.incoming-save','document_ops.write-scope'),
    ('document_ops.version-list','document_ops.version-scope'),('document_ops.version-download','document_ops.version-list'),('document_ops.version-download','document_ops.download'),
    ('document_ops.version-activate','document_ops.version-list'),('document_ops.version-upload','document_ops.version-list'),
    ('document_ops.move','document_ops.transfer-scope'),('document_ops.copy','document_ops.transfer-scope'),
    ('document_ops.upload','document_ops.write-scope'),('document_ops.rename','document_ops.write-scope'),
    ('document_ops.subfolder-copy','document_ops.subfolder-transfer-list'),('document_ops.subfolder-move','document_ops.subfolder-transfer-list'),
    ('document_ops.subfolder-create','document_ops.subfolder-write-list'),('document_ops.subfolder-upload','document_ops.subfolder-write-list'),('document_ops.restore','document_ops.lifecycle-list'),
    ('directory_projection.business_labels','page:contact-directory/directory-business.open'),
    ('org_profiles.read','page:administration/org-profile.open'),('org_identifiers.read','page:administration/org-profile.open'),
    ('org_branches.read','page:administration/org-branches.open'),('org_departments.read','page:administration/org-departments.open'),
    ('org_teams.read','page:administration/org-teams.open'),('org_designations.read','page:administration/org-designations.open'),
    ('org_positions.read','page:administration/org-positions.open'),('org_leadership_terms.read','page:administration/org-positions.open'),
    ('org_reporting_edges.read','page:administration/org-reporting.open'),('org_manager_terms.read','page:administration/org-reporting.open'),
    ('org_memberships.read','page:administration/org-memberships.open'),('org_chart.read','page:administration/org-chart.open'),('org_change_events.read','page:administration/org-history.open'),
    ('leads.assign','page:leads/leads-assignments.open'),('leads.audit','page:leads/leads-activity.open'),('leads.settings','page:leads/leads-settings.open'),
    ('leads.reports','page:leads/leads-reports.open'),('leads.followups','page:leads/leads-followups.open'),
    ('cases.assign','cases.view_all'),('leads.create','leads.view_all'),('leads.create','leads.contact'),('leads.call','leads.contact'),
    ('leads.reassign','page:leads/leads-assignments.open'),
    ('workspace_summary.mail_counts','page:email/summary.open'),('workspace_summary.ai_config','page:amity-ai/summary.open'),('account.view_own_access','page:account.open'),
    ('whatsapp-inbox.assigned','page:whatsapp-assigned.open'),('users.read','page:administration/users.open'),('roles.read','page:administration/roles.open'),
    ('amity-knowledge.lookup','amity-knowledge.read'),('amity-engagement.configure','amity-engagement.read'),('amity-personality.configure','amity-personality.read')
   ), candidates AS (SELECT k,split_part(k,'.',1) m,split_part(k,'.',2) op FROM unnest(rights) AS a(k))
   SELECT k FROM candidates WHERE k LIKE '%.selected' OR k LIKE '%.explicit' OR (
    NOT EXISTS(SELECT FROM edges WHERE child=k AND (parent NOT LIKE 'page:%' OR 'pages.explicit'=ANY(rights)) AND NOT parent=ANY(rights))
    AND NOT EXISTS(SELECT FROM welmity_admin.register_keys_v1() x WHERE x.k=candidates.k AND NOT x.needs<@rights)
    AND CASE
     WHEN m LIKE 'whatsapp-%' OR m LIKE 'email-%' THEN NOT 'pages.explicit'=ANY(rights) OR ('page:'||split_part(m,'-',1)||'/'||m||'.open')=ANY(rights)
     WHEN m='document_ops' THEN rights @> ARRAY['document_ops.explicit','document_ops.list'] AND (NOT 'pages.explicit'=ANY(rights) OR 'page:document-management/documents-registry.open'=ANY(rights))
     WHEN m LIKE 'amity-%' THEN NOT 'pages.explicit'=ANY(rights) OR ('page:amity-ai/'||m||'.open')=ANY(rights)
     WHEN m='audit' THEN NOT 'pages.explicit'=ANY(rights) OR 'page:governance/audit.open'=ANY(rights)
     WHEN m='org_overview' THEN NOT EXISTS(SELECT FROM unnest(ARRAY['profiles','positions','memberships','reporting_edges','manager_terms','leadership_terms','identifiers','branches','departments','teams','designations']) s WHERE NOT ('org_'||s||'.read')=ANY(rights))
     WHEN left(m,4)='org_' OR m IN ('users','roles') THEN (m||'.read')=ANY(rights)
     WHEN m='cases' AND op IN ('view_all','view_assigned','stage','review','close','history_assignments','assign') THEN (NOT 'pages.explicit'=ANY(rights) OR 'page:patients/patient-cases.open'=ANY(rights)) AND rights && ARRAY['cases.view_all','cases.view_assigned']
     WHEN m='leads' THEN rights && ARRAY['leads.view_all','leads.view_assigned'] AND (NOT 'pages.explicit'=ANY(rights) OR CASE WHEN op='call' THEN 'page:leads/leads-mine.open'=ANY(rights) OR rights @> ARRAY['leads.view_all','page:leads/leads-all.open'] WHEN op='create' THEN 'page:leads/leads-all.open'=ANY(rights) WHEN op IN ('view_all','view_assigned') THEN EXISTS(SELECT FROM unnest(rights) g WHERE g ~ '^page:leads/leads-(mine|overview|followups|pipeline|closed)[.]open$' OR op='view_all' AND g ~ '^page:leads/leads-(all|patients|hospitals|referrals|concierge|others|new)[.]open$') ELSE true END)
     WHEN 'pages.explicit'=ANY(rights) AND m NOT LIKE 'page:%' AND EXISTS(SELECT FROM welmity_admin.register_keys_v1() x WHERE x.k=candidates.k) THEN
      EXISTS(SELECT FROM welmity_admin.register_keys_v1() p WHERE p.k LIKE 'page:%/'||m||'.open' AND p.k=ANY(rights))
     ELSE true END
    AND (m<>'whatsapp-inbox' OR rights && ARRAY['whatsapp-inbox.all','whatsapp-inbox.assigned'])
    AND (k<>'leads.bulk_assign' OR rights && ARRAY['leads.assign','leads.reassign'])
    AND (m<>'whatsapp-campaigns' OR CASE
     WHEN op IN ('map','override','approve') THEN 'whatsapp-campaigns.review'=ANY(rights)
     WHEN left(op,6)='group_' OR op IN ('recipients','sources') THEN 'whatsapp-campaigns.audience'=ANY(rights)
     WHEN op IN ('granted','withdrawn','declined','blocked','released') THEN 'whatsapp-campaigns.preferences'=ANY(rights)
     WHEN op='export' THEN 'whatsapp-campaigns.delivery'=ANY(rights)
     ELSE true END)
    AND (m NOT IN ('whatsapp-live-contacts','whatsapp-live-templates','whatsapp-campaigns','email-drafts','email-templates') OR (m||'.view')=ANY(rights))
   ) ORDER BY k);
  EXIT WHEN cardinality(rights)=previous_count;
 END LOOP;
 RETURN rights;
END $$;
REVOKE ALL ON FUNCTION welmity_admin.business_keys_v1(text[]),welmity_admin.business_prune_v1(text[]) FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;
CREATE FUNCTION welmity_admin.delegated_rights_v1(uid uuid,base text[]) RETURNS text[]
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE blocked text[];
BEGIN
 SELECT ARRAY(SELECT t.permission FROM welmity_admin.staff_permission_terms t WHERE t.user_id=uid AND t.effect='deny' AND t.starts_at<=statement_timestamp() AND (t.ends_at IS NULL OR t.ends_at>statement_timestamp())) INTO blocked
 FROM welmity_admin.administrator_appointments d JOIN welmity_admin.users u ON u.id=d.employee JOIN welmity_admin.roles r ON r.id=u.role_id
 JOIN welmity_admin.business_role_scope b ON b.role_id=r.id AND b.approved AND NOT b.archived
 WHERE d.employee=uid AND d.appointed AND u.active AND NOT u.qa_account AND NOT u.must_change_password AND NOT r.is_owner FOR SHARE OF d,b;
 IF NOT FOUND THEN RETURN base; END IF;
 RETURN welmity_admin.business_prune_v1(welmity_admin.business_keys_v1(blocked));
END $$;
REVOKE ALL ON FUNCTION welmity_admin.delegated_rights_v1(uuid,text[]) FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;
CREATE FUNCTION welmity_admin.delegated_access_v1() RETURNS TABLE(employee uuid,revision uuid,denied text[],resources text[],effective text[])
LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 SELECT u.id,d.revision,ARRAY(SELECT t.permission FROM welmity_admin.staff_permission_terms t WHERE t.user_id=u.id AND t.effect='deny' AND t.starts_at<=statement_timestamp() AND (t.ends_at IS NULL OR t.ends_at>statement_timestamp())),d.resources,welmity_admin.delegated_rights_v1(u.id,r.permissions)
 FROM welmity_admin.sessions s JOIN welmity_admin.users u ON u.id=s.user_id JOIN welmity_admin.roles r ON r.id=u.role_id
 JOIN welmity_admin.administrator_appointments d ON d.employee=u.id AND d.appointed
 JOIN welmity_admin.business_role_scope b ON b.role_id=r.id AND b.approved AND NOT b.archived
 WHERE s.token_hash=current_setting('welmity.register_session',true) AND s.expires_at>clock_timestamp() AND u.active AND NOT u.qa_account AND NOT u.must_change_password AND NOT r.is_owner
 FOR SHARE OF d,b
$$;
REVOKE ALL ON FUNCTION welmity_admin.delegated_access_v1() FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;
GRANT EXECUTE ON FUNCTION welmity_admin.delegated_access_v1() TO welmity_admin_runtime;

-- Delegated unknown-contact conversion is a separate database contract. The
-- existing owner function remains owner-only; this copy keeps its identity,
-- revision, review, duplicate, permit, audit and conversation-binding guards
-- while replacing only the actor authorization with the effective grant.
CREATE FUNCTION welmity_admin.whatsapp_live_convert_unknown_staff(
 p_id uuid,p_revision integer,p_category text,p_key text,p_digest text,p_chat uuid,p_wide boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE u welmity_admin.whatsapp_live_unknown_contacts%rowtype;
 v_actor uuid; required_key text; rights text[];
 rid uuid:=gen_random_uuid(); rev integer; reviewed_revision integer;
BEGIN
 IF p_chat IS NULL OR p_wide IS NULL THEN RAISE invalid_parameter_value; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(28412,0);
 PERFORM pg_catalog.pg_advisory_xact_lock(28410,77);
 required_key:=CASE WHEN p_wide THEN 'whatsapp-inbox.all' ELSE 'whatsapp-inbox.assigned' END;
 IF welmity_admin.rbac_staff_scope_v1(required_key) IS NULL OR
    welmity_admin.rbac_staff_scope_v1('whatsapp-live-contacts.view') IS NULL THEN RAISE insufficient_privilege; END IF;
 v_actor:=welmity_admin.wa_daily_staff(required_key);
 SELECT ARRAY(SELECT k FROM unnest(welmity_admin.delegated_rights_v1(x.id,r.permissions)) k
   WHERE NOT EXISTS(SELECT FROM welmity_admin.staff_permission_terms t
    WHERE t.user_id=x.id AND t.permission=k AND t.effect='deny' AND t.starts_at<=statement_timestamp()
     AND (t.ends_at IS NULL OR t.ends_at>statement_timestamp()))) INTO STRICT rights
 FROM welmity_admin.sessions s JOIN welmity_admin.users x ON x.id=s.user_id
 JOIN welmity_admin.roles r ON r.id=x.role_id
 JOIN welmity_admin.business_role_scope b ON b.role_id=r.id
 WHERE s.token_hash=current_setting('welmity.register_session',true) AND s.expires_at>clock_timestamp()
 AND x.id=v_actor AND x.id::text=current_setting('welmity.whatsapp_actor',true)
 AND x.active AND NOT x.qa_account AND NOT x.must_change_password AND NOT r.is_owner
 AND b.approved AND NOT b.archived FOR SHARE OF s,x,r,b;
 IF (rights @> ARRAY[required_key,'whatsapp-inbox.unsaved','whatsapp-live-contacts.view','whatsapp-live-contacts.convert']) IS NOT TRUE
 THEN RAISE insufficient_privilege; END IF;
 IF p_id IS NULL OR p_revision IS NULL OR p_revision<0 OR p_category IS NULL
    OR p_category NOT IN ('patient','partner','general')
    OR p_key IS NULL OR p_key !~ '^[0-9a-f]{64}$' OR p_digest IS NULL OR p_digest !~ '^[0-9a-f]{64}$'
 THEN RAISE invalid_parameter_value; END IF;
 SELECT t.* INTO u FROM welmity_admin.whatsapp_live_unknown_contacts t
 JOIN welmity_admin.whatsapp_live_conversations c ON c.unknown_contact_id=t.id AND t.conversation_id=c.id
 CROSS JOIN welmity_admin.whatsapp_live_inbox_control i CROSS JOIN welmity_admin.whatsapp_live_release_control g
 WHERE t.id=p_id AND c.id=p_chat AND t.revision=p_revision AND t.state='pending'
 AND t.recipient_id IS NULL AND c.recipient_id IS NULL AND c.recycled IS NULL AND c.status<>'archived'
 AND (p_wide OR c.assigned_to=v_actor)
 AND i.singleton AND i.enabled AND i.unknown_capture_enabled AND g.singleton AND g.inbound_enabled AND g.master_enabled AND g.real_contacts_enabled
 AND t.last_inbound_at>clock_timestamp()-make_interval(days=>i.retention_days)
 AND EXISTS(SELECT FROM welmity_admin.whatsapp_live_messages m WHERE m.conversation_id=c.id AND m.direction='inbound'
    AND m.recycled IS NULL AND m.content_removed_at IS NULL AND m.created_at>clock_timestamp()-make_interval(days=>i.retention_days))
 FOR UPDATE OF t,c FOR SHARE OF i,g;
 IF NOT FOUND OR u.key_fingerprint IS DISTINCT FROM p_key OR u.phone_digest IS DISTINCT FROM p_digest THEN RAISE insufficient_privilege; END IF;
 SELECT e.revision INTO reviewed_revision
  FROM welmity_admin.whatsapp_live_unknown_contact_events e
  WHERE e.unknown_contact_id=u.id AND e.event_type='reviewed' AND e.revision=u.revision AND e.actor_id=u.reviewed_by
  ORDER BY e.created_at DESC LIMIT 1;
 IF reviewed_revision IS NULL THEN
  UPDATE welmity_admin.whatsapp_live_unknown_contacts
   SET reviewed_by=v_actor,reviewed_at=clock_timestamp(),updated_at=now(),revision=revision+1
   WHERE id=u.id AND revision=p_revision RETURNING * INTO u;
  IF NOT FOUND THEN RAISE serialization_failure; END IF;
  INSERT INTO welmity_admin.whatsapp_live_unknown_contact_events
   (unknown_contact_id,event_type,actor_id,conversation_id,revision)
  VALUES(u.id,'reviewed',v_actor,u.conversation_id,u.revision);
 ELSE
  IF reviewed_revision<>u.revision THEN RAISE serialization_failure; END IF;
 END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(28412,pg_catalog.hashtext(u.phone_digest));
 PERFORM 1 FROM welmity_admin.whatsapp_live_conversations
  WHERE id=u.conversation_id AND unknown_contact_id=u.id AND recipient_id IS NULL
    AND last_verified_inbound_at IS NULL AND last_verified_inbound_sid IS NULL FOR UPDATE;
 IF NOT FOUND THEN RAISE invalid_parameter_value; END IF;
 IF EXISTS(SELECT 1 FROM welmity_admin.whatsapp_live_recipients WHERE phone_digest=u.phone_digest)
 THEN RAISE unique_violation; END IF;
 INSERT INTO welmity_admin.whatsapp_live_unknown_conversion_permits(transaction_id,unknown_contact_id,recipient_id,actor_id)
 VALUES(pg_catalog.txid_current(),u.id,rid,v_actor);
 INSERT INTO welmity_admin.whatsapp_live_recipients
  (id,reference,category,phone_ciphertext,phone_digest,phone_suffix,key_fingerprint,consent_state,consent_source,created_by,updated_by)
 VALUES(rid,'WA-LIVE-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,12)),
        p_category,u.phone_ciphertext,u.phone_digest,u.phone_suffix,u.key_fingerprint,'not_recorded',null,v_actor,v_actor);
 DELETE FROM welmity_admin.whatsapp_live_unknown_conversion_permits
  WHERE transaction_id=pg_catalog.txid_current() AND unknown_contact_id=u.id;
 UPDATE welmity_admin.whatsapp_live_conversations
  SET recipient_id=rid,unknown_contact_id=null,revision=revision+1,updated_at=now() WHERE id=u.conversation_id;
 UPDATE welmity_admin.whatsapp_live_unknown_contacts
  SET state='converted',recipient_id=rid,converted_at=clock_timestamp(),updated_at=now(),revision=revision+1
  WHERE id=u.id RETURNING revision INTO rev;
 INSERT INTO welmity_admin.whatsapp_live_unknown_contact_events
  (unknown_contact_id,event_type,actor_id,conversation_id,recipient_id,revision)
 VALUES(u.id,'converted',v_actor,u.conversation_id,rid,rev);
 -- Only the API receives the verification material, within its open transaction.
 RETURN jsonb_build_object('recipient_id',rid,'phone_ciphertext',u.phone_ciphertext,
  'phone_suffix',u.phone_suffix,'phone_digest',u.phone_digest,'key_fingerprint',u.key_fingerprint);
END;
$fn$;
REVOKE ALL ON FUNCTION welmity_admin.whatsapp_live_convert_unknown_staff(uuid,integer,text,text,text,uuid,boolean)
 FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;
GRANT EXECUTE ON FUNCTION welmity_admin.whatsapp_live_convert_unknown_staff(uuid,integer,text,text,text,uuid,boolean) TO welmity_admin_runtime;

-- Same closed set and dependency closure for role writes and invitation issue/redemption.
CREATE OR REPLACE FUNCTION welmity_admin.rbac_ordinary_v1(grants text[],rights text[]) RETURNS boolean
LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE k text; m text;
BEGIN
 IF (grants<@rights) IS NOT TRUE OR array_position(grants,NULL) IS NOT NULL OR array_position(rights,NULL) IS NOT NULL THEN RETURN false; END IF;
 IF cardinality(grants)=0 THEN RETURN true; END IF;
 IF NOT grants<@welmity_admin.business_keys_v1('{}') OR NOT grants<@welmity_admin.business_prune_v1(grants)
 OR 'pages.explicit'=ANY(rights) AND NOT 'pages.explicit'=ANY(grants) THEN RETURN false; END IF;
 FOREACH k IN ARRAY grants LOOP
  m:=split_part(k,'.',1);
  IF m IN ('users','roles','amity_enterprise') OR k IN ('page:administration/users.open','page:administration/roles.open') OR k LIKE 'page:security%'
   OR k IN ('email-accounts.assign','email-accounts.assign_shared','email-accounts.assignments','whatsapp-operations.resume','whatsapp-operations.increase_budget')
   OR k LIKE 'page:%' AND NOT 'pages.explicit'=ANY(grants)
   OR k LIKE '%.selected' AND NOT (m||'.read')=ANY(grants)
   OR k=m||'.read' AND (m||'.selected')=ANY(rights) AND NOT (m||'.selected')=ANY(grants)
   OR k='page:document-management/documents-registry.open' AND NOT 'document_ops.explicit'=ANY(grants)
   THEN RETURN false; END IF;
 END LOOP;
 RETURN true;
END $$;

-- A later, explicit mailbox assignment (including a denial) replaces only
-- appointment-derived workspace access. Preserve independent Owner workspaces.
CREATE FUNCTION welmity_admin.personal_mail_v1() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 DELETE FROM welmity_admin.email_workspace WHERE employee=NEW.employee AND appointment_revision IS NOT NULL;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION welmity_admin.personal_mail_v1() FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;
CREATE TRIGGER personal_mail_v1 AFTER INSERT OR UPDATE ON welmity_admin.email_employee_access FOR EACH ROW EXECUTE FUNCTION welmity_admin.personal_mail_v1();
DO $mail$
DECLARE body text; needle text:='IF who<>p_employee THEN';
BEGIN
 SELECT pg_get_functiondef(p.oid) INTO STRICT body FROM pg_proc p WHERE p.oid='welmity_admin.email_assignment(uuid,integer,uuid,boolean,boolean,timestamptz)'::regprocedure AND p.prosecdef AND p.proowner=current_user::regrole;
 IF array_length(string_to_array(body,needle),1) IS DISTINCT FROM 2 OR array_length(string_to_array(body,'unnest(r.permissions) g'),1) IS DISTINCT FROM 2
 OR position('WHERE u.id=who;' in body)=0 OR position('email_shared_scope' in body)=0 THEN RAISE EXCEPTION 'Unexpected mailbox assignment policy'; END IF;
 body:=replace(body,needle,needle||$check$
  IF NOT owner_access AND EXISTS(SELECT FROM welmity_admin.administrator_appointments d WHERE d.employee=p_employee AND d.appointed FOR SHARE) THEN
   IF p_revision IS NOT NULL THEN RAISE insufficient_privilege; END IF;
   RETURN '{"restricted":true}'::jsonb;
  END IF;$check$);
 needle:='permission=g AND effect=''deny'' AND starts_at<=statement_timestamp() AND ends_at>statement_timestamp()';
 IF array_length(string_to_array(body,needle),1) IS DISTINCT FROM 2 OR array_length(string_to_array(body,'WHERE email=m.address'),1) IS DISTINCT FROM 3 THEN RAISE EXCEPTION 'Unknown mailbox denial or shared policy'; END IF;
 body:=replace(body,needle,'permission=g AND effect=''deny'' AND starts_at<=statement_timestamp() AND (ends_at IS NULL OR ends_at>statement_timestamp()) AND g<>''pages.explicit''');
 body:=replace(body,'WHERE email=m.address','WHERE lower(email)=lower(m.address)');
 EXECUTE replace(body,'unnest(r.permissions) g','unnest(welmity_admin.delegated_rights_v1(u.id,r.permissions)) g');
END $mail$;
-- Drive resources never substitute for mailbox assignments. Check shared ceilings
-- at grant time, on every snapshot, and in the Owner's resource picker.
CREATE FUNCTION welmity_admin.drive_mail_pair_v1(emp uuid,box uuid,incoming boolean) RETURNS boolean
LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT FROM welmity_admin.email_employee_access a
 JOIN welmity_admin.users u ON u.id=a.employee JOIN welmity_admin.email_mailboxes m ON m.id=a.mailbox
  WHERE incoming IS NOT NULL AND a.employee=emp AND a.mailbox=box AND m.active AND u.active AND NOT u.qa_account AND NOT u.must_change_password
 AND (a.expires_at IS NULL OR a.expires_at>clock_timestamp()) AND CASE WHEN incoming THEN a.can_read ELSE a.can_send END
 AND (u.email=m.address OR (NOT EXISTS(SELECT FROM welmity_admin.users z WHERE lower(z.email)=lower(m.address)) AND EXISTS(
 SELECT FROM welmity_admin.email_shared_scope x WHERE x.employee=emp AND x.mailbox=box AND (x.expires_at IS NULL OR x.expires_at>clock_timestamp())
 AND CASE WHEN incoming THEN x.can_read ELSE x.can_send END FOR SHARE OF x))) FOR SHARE OF a,u,m)
$$;
REVOKE ALL ON FUNCTION welmity_admin.drive_mail_pair_v1(uuid,uuid,boolean) FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;
DO $drive$
DECLARE body text; pair text[];
BEGIN
 SELECT pg_get_functiondef(p.oid) INTO STRICT body FROM pg_proc p WHERE p.oid='welmity_admin.drive_access(uuid,jsonb)'::regprocedure AND p.prosecdef AND p.proowner=current_user::regrole;
 IF array_length(string_to_array(body,'JOIN users u ON u.email=x.address JOIN email_employee_access'),1) IS DISTINCT FROM 3 THEN RAISE EXCEPTION 'Unknown Drive mailbox joins'; END IF;
 body:=replace(body,'JOIN users u ON u.email=x.address JOIN email_employee_access','JOIN users u ON u.id=emp JOIN email_employee_access');
 FOREACH pair SLICE 1 IN ARRAY ARRAY[
  ARRAY[$x$CASE WHEN k='incoming' THEN t.can_read ELSE t.can_send END$x$,$x$welmity_admin.drive_mail_pair_v1(emp,x.id,k='incoming')$x$],
  ARRAY[$x$CASE WHEN a.kind='incoming' THEN t.can_read ELSE t.can_send END$x$,$x$welmity_admin.drive_mail_pair_v1(emp,x.id,a.kind='incoming')$x$],
  ARRAY[$x$'incoming',t.can_read,'outgoing',t.can_send$x$,$x$'incoming',welmity_admin.drive_mail_pair_v1(emp,x.id,true),'outgoing',welmity_admin.drive_mail_pair_v1(emp,x.id,false)$x$],
  ARRAY['u.id=t.employee AND u.email=x.address WHERE t.employee=emp','u.id=t.employee WHERE t.employee=emp AND (welmity_admin.drive_mail_pair_v1(emp,x.id,true) OR welmity_admin.drive_mail_pair_v1(emp,x.id,false))']
 ] LOOP
  IF array_length(string_to_array(body,pair[1]),1) IS DISTINCT FROM 2 THEN RAISE EXCEPTION 'Unknown Drive mail policy'; END IF;
  body:=replace(body,pair[1],pair[2]);
 END LOOP;
 IF array_length(string_to_array(body,'welmity_admin.drive_mail_pair_v1(emp,x.id,'),1) IS DISTINCT FROM 7
 OR position('u.email=x.address' in body)>0 OR position('t.mailbox=x.id' in body)=0
 OR position('x.id::text=a.resource' in body)=0 OR position('IF NOT root OR fresh IS NOT TRUE' in body)=0
 THEN RAISE EXCEPTION 'Incomplete Drive mailbox policy'; END IF;
 EXECUTE body;
END $drive$;
CREATE FUNCTION welmity_admin.role_ceiling_v1(uid uuid,base text[]) RETURNS text[]
LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 SELECT ARRAY(SELECT k FROM unnest(welmity_admin.delegated_rights_v1(uid,base)) k
 WHERE k LIKE '%.selected' OR k LIKE '%.explicit' OR NOT EXISTS(
 SELECT FROM welmity_admin.staff_permission_terms t WHERE t.user_id=uid AND t.effect='deny'
 AND t.starts_at<=statement_timestamp() AND (t.ends_at IS NULL OR t.ends_at>statement_timestamp())
 AND (t.permission=k OR replace(t.permission,'.read','.write')=k OR t.permission='cases.update' AND k IN ('cases.stage','cases.review','cases.close'))))
$$;
REVOKE ALL ON FUNCTION welmity_admin.role_ceiling_v1(uuid,text[]) FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;
DO $roles$
DECLARE fn regprocedure; body text; needle text; fragment text;
BEGIN
 SELECT pg_get_functiondef(p.oid) INTO STRICT body FROM pg_proc p WHERE p.oid='welmity_admin.wc_right(uuid,uuid,text)'::regprocedure AND p.prosecdef AND p.proowner=current_user::regrole;
 needle:='unnest(r.permissions) p';
 IF array_length(string_to_array(body,needle),1) IS DISTINCT FROM 2 OR position('wc_workspace' in body)=0 THEN RAISE EXCEPTION 'Unknown campaign policy'; END IF;
 IF array_length(string_to_array(body,'AND rights @> ARRAY[''whatsapp-campaigns.view'''),1) IS DISTINCT FROM 2 THEN RAISE EXCEPTION 'Unknown campaign grant test'; END IF;
 body:=replace(body,'AND rights @> ARRAY[''whatsapp-campaigns.view''','AND k NOT IN (''launch'',''schedule'',''resume'',''release'',''configure'') AND rights @> ARRAY[''whatsapp-campaigns.view''');
 EXECUTE replace(body,needle,'unnest(welmity_admin.delegated_rights_v1(u.id,r.permissions)) p');
 FOREACH fn IN ARRAY ARRAY['welmity_admin.rbac_save_v1(uuid,uuid,text,text[],text)'::regprocedure,
 'welmity_admin.business_role_change(uuid,uuid,text)'::regprocedure] LOOP
  SELECT pg_get_functiondef(p.oid) INTO STRICT body FROM pg_proc p WHERE p.oid=fn AND p.prosecdef AND p.proowner=current_user::regrole;
  IF position('staff_permission_terms' in body)=0 OR position('10 minutes' in body)=0 THEN RAISE EXCEPTION 'Unknown role policy'; END IF;
  IF position('INTO STRICT actor,own,rights' in body)>0 THEN
   needle:='  FOR SHARE OF s,u,r;';
   IF array_length(string_to_array(body,needle),1) IS DISTINCT FROM 2 THEN RAISE EXCEPTION 'Unknown role lock'; END IF;
   fragment:=split_part(body,needle,1);
   IF array_length(string_to_array(fragment,'r.permissions'),1) IS DISTINCT FROM 5
    OR array_length(string_to_array(split_part(body,needle,2),'r.permissions'),1) IS DISTINCT FROM 2
    OR position('SELECT r.permissions INTO STRICT previous' in split_part(body,needle,2))=0
    OR position('rbac_ordinary_v1(previous,rights)' in body)=0 OR position('rbac_ordinary_v1(requested,rights)' in body)=0
    THEN RAISE EXCEPTION 'Unknown role save'; END IF;
   body:=replace(fragment,'r.permissions','welmity_admin.role_ceiling_v1(u.id,r.permissions)')||needle||split_part(body,needle,2);
   IF position('AND NOT b.catalog_defaults AND NOT b.role_reads' in body)=0 OR position('q.qa_account OR operation=''edit''' in body)=0 OR position('WHERE id=target AND NOT is_owner RETURNING id INTO STRICT result;' in body)=0 OR position('IF operation=''duplicate'' AND requested' in body)=0 THEN RAISE EXCEPTION 'Unexpected target protections'; END IF;
   body:=replace(body,'AND NOT b.catalog_defaults AND NOT b.role_reads','AND ((NOT b.catalog_defaults AND NOT b.role_reads) OR EXISTS(SELECT FROM welmity_admin.administrator_appointments d WHERE d.employee=actor AND d.appointed))');
   body:=replace(body,'q.qa_account OR operation=''edit''','q.qa_account OR operation=''edit'' AND NOT EXISTS(SELECT FROM welmity_admin.administrator_appointments d WHERE d.employee=actor AND d.appointed)');
   body:=replace(body,'WHERE id=target AND NOT is_owner RETURNING id INTO STRICT result;', $edit$WHERE id=target AND NOT is_owner RETURNING id INTO STRICT result;
   DELETE FROM welmity_admin.sessions s USING welmity_admin.users u WHERE s.user_id=u.id AND u.role_id=result;$edit$);
   body:=replace(body,'IF operation=''duplicate'' AND requested', $safe$IF operation='edit' AND (('document_ops.explicit'=ANY(previous) AND NOT 'document_ops.explicit'=ANY(requested)) OR EXISTS(SELECT FROM unnest(previous) k WHERE k LIKE '%.selected' AND (split_part(k,'.',1)||'.read')=ANY(requested) AND NOT k=ANY(requested))) THEN RAISE insufficient_privilege; END IF;
  IF operation='duplicate' AND requested$safe$);
   body:=replace(body,'welmity_admin.rbac_ordinary_v1(previous,rights)', $prior$(welmity_admin.rbac_ordinary_v1(previous,rights) OR (
    operation='edit' AND EXISTS(SELECT FROM welmity_admin.administrator_appointments d WHERE d.employee=actor AND d.appointed)
    AND rights @> welmity_admin.business_prune_v1(welmity_admin.business_keys_v1('{}'))
    AND welmity_admin.rbac_ordinary_v1(previous,previous)))$prior$);
   body:=replace(body,needle,needle||$guard$
 IF EXISTS(SELECT FROM welmity_admin.users t JOIN welmity_admin.administrator_appointments d ON d.employee=t.id WHERE t.role_id=target AND d.appointed) THEN RAISE insufficient_privilege; END IF;$guard$);
  ELSE
   needle:='r.permissions,r.id INTO STRICT who,root,rights,own_role';
   IF array_length(string_to_array(body,needle),1) IS DISTINCT FROM 2 OR position('permissions<@rights' in body)=0 THEN RAISE EXCEPTION 'Unknown archive policy'; END IF;
   body:=replace(body,needle,'welmity_admin.role_ceiling_v1(u.id,r.permissions),r.id INTO STRICT who,root,rights,own_role');
   body:=replace(body,'permissions<@rights','welmity_admin.rbac_ordinary_v1(permissions,rights)');
  END IF;
  needle:='welmity_admin.staff_permission_terms WHERE user_id='||CASE WHEN fn='welmity_admin.rbac_save_v1(uuid,uuid,text,text[],text)'::regprocedure THEN 'u.id' ELSE 'who' END||')';
  IF array_length(string_to_array(body,needle),1) IS DISTINCT FROM 2 THEN RAISE EXCEPTION 'Unknown role actor term check'; END IF;
  body:=replace(body,needle,left(needle,-1)||' AND (ends_at IS NULL OR ends_at>statement_timestamp()) AND NOT (effect=''deny'' AND starts_at<=statement_timestamp()))');
  EXECUTE body;
 END LOOP;
END $roles$;
DO $invitations$
DECLARE body text; head text; boundary text:='FOR SHARE OF s,u,r;';
BEGIN
 SELECT pg_get_functiondef(p.oid) INTO STRICT body FROM pg_proc p WHERE p.oid='welmity_admin.staff_invitation_manage(text,uuid,uuid,text,timestamptz)'::regprocedure AND p.prosecdef AND p.proowner=current_user::regrole;
 head:=split_part(body,boundary,1);
 IF array_length(string_to_array(body,boundary),1) IS DISTINCT FROM 2 OR array_length(string_to_array(head,'r.permissions'),1) IS DISTINCT FROM 5 OR position('rbac_ordinary_v1(r.permissions,rights)' in body)=0 THEN RAISE EXCEPTION 'Unknown invitation management policy'; END IF;
 body:=replace(head,'r.permissions','welmity_admin.delegated_rights_v1(u.id,r.permissions)')||substr(body,length(head)+1);
 IF array_length(string_to_array(body,'staff_permission_terms WHERE user_id=u.id)'),1) IS DISTINCT FROM 2 OR array_length(string_to_array(body,'staff_permission_terms WHERE user_id=emp)'),1) IS DISTINCT FROM 2 THEN RAISE EXCEPTION 'Unexpected invitation terms'; END IF;
 body:=replace(body,'staff_permission_terms WHERE user_id=u.id)','staff_permission_terms WHERE user_id=u.id AND (ends_at IS NULL OR ends_at>statement_timestamp()))');
 EXECUTE replace(body,'staff_permission_terms WHERE user_id=emp)','staff_permission_terms WHERE user_id=emp AND (ends_at IS NULL OR ends_at>statement_timestamp()))');
 SELECT pg_get_functiondef(p.oid) INTO STRICT body FROM pg_proc p WHERE p.oid='welmity_admin.staff_invitation_valid(text,text)'::regprocedure AND p.prosecdef AND p.proowner=current_user::regrole;
 IF array_length(string_to_array(body,'authority.permissions'),1) IS DISTINCT FROM 6 OR position('rbac_ordinary_v1(r.permissions,authority.permissions)' in body)=0 THEN RAISE EXCEPTION 'Unknown invitation redemption policy'; END IF;
 IF array_length(string_to_array(body,'staff_permission_terms WHERE user_id=issuer.id)'),1) IS DISTINCT FROM 2 OR array_length(string_to_array(body,'staff_permission_terms WHERE user_id=u.id)'),1) IS DISTINCT FROM 2 THEN RAISE EXCEPTION 'Unexpected redemption terms'; END IF;
 body:=replace(body,'staff_permission_terms WHERE user_id=issuer.id)','staff_permission_terms WHERE user_id=issuer.id AND (ends_at IS NULL OR ends_at>statement_timestamp()))');
 body:=replace(body,'staff_permission_terms WHERE user_id=u.id)','staff_permission_terms WHERE user_id=u.id AND (ends_at IS NULL OR ends_at>statement_timestamp()))');
 EXECUTE replace(body,'authority.permissions','welmity_admin.delegated_rights_v1(issuer.id,authority.permissions)');
END $invitations$;
DO $organization$
DECLARE body text; head text; boundary text:='FOR SHARE OF s,u,r;';
BEGIN
 SELECT pg_get_functiondef(p.oid) INTO STRICT body FROM pg_proc p WHERE p.oid='welmity_admin.org_assignment_guard()'::regprocedure AND p.prosecdef AND p.proowner=current_user::regrole;
 head:=split_part(body,boundary,1);
 IF array_length(string_to_array(body,boundary),1) IS DISTINCT FROM 2 OR array_length(string_to_array(head,'r.permissions'),1) IS DISTINCT FROM 3
 OR array_length(string_to_array(body,'r.id<>own_role AND r.permissions<@rights'),1) IS DISTINCT FROM 2 OR position('welmity.org_session' in body)=0 THEN RAISE EXCEPTION 'Unknown assignment guard'; END IF;
 IF array_length(string_to_array(head,'staff_permission_terms WHERE user_id=u.id)'),1) IS DISTINCT FROM 2 OR
    array_length(string_to_array(body,'staff_permission_terms WHERE user_id=emp)'),1) IS DISTINCT FROM 2 THEN RAISE EXCEPTION 'Unknown organization term checks'; END IF;
 head:=replace(head,'staff_permission_terms WHERE user_id=u.id)','staff_permission_terms WHERE user_id=u.id AND (ends_at IS NULL OR ends_at>statement_timestamp()))');
 body:=replace(head,'r.permissions','welmity_admin.delegated_rights_v1(u.id,r.permissions)')||boundary||split_part(body,boundary,2);
 body:=replace(body,'staff_permission_terms WHERE user_id=emp)','staff_permission_terms WHERE user_id=emp AND (ends_at IS NULL OR ends_at>statement_timestamp()))');
 EXECUTE replace(body,'r.id<>own_role AND r.permissions<@rights','r.id<>own_role AND NOT EXISTS(SELECT FROM welmity_admin.administrator_appointments d WHERE d.employee=u.id AND d.appointed FOR SHARE) AND r.permissions<@rights');
END $organization$;
DO $creation$
DECLARE body text;
BEGIN
 SELECT pg_get_functiondef(p.oid) INTO STRICT body FROM pg_proc p WHERE p.oid='welmity_admin.ems_create_lead(uuid,uuid,jsonb)'::regprocedure AND p.prosecdef AND p.proowner=current_user::regrole;
 IF array_length(string_to_array(body,'r.permissions'),1) IS DISTINCT FROM 3 OR position('leads.contact' in body)=0 OR position('welmity.lead_owner' in body)=0 THEN RAISE EXCEPTION 'Unknown lead creation policy'; END IF;
 EXECUTE replace(body,'r.permissions','welmity_admin.delegated_rights_v1(u.id,r.permissions)');
END $creation$;
CREATE FUNCTION welmity_admin.assignment_reader_v1(person uuid,patient boolean) RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT FROM welmity_admin.users u JOIN welmity_admin.roles r ON r.id=u.role_id
 CROSS JOIN LATERAL (SELECT ARRAY(SELECT k FROM unnest(welmity_admin.delegated_rights_v1(u.id,r.permissions)) k
  WHERE k='pages.explicit' OR NOT EXISTS(SELECT FROM welmity_admin.staff_permission_terms t WHERE t.user_id=u.id AND t.permission=k AND t.effect='deny'
   AND t.starts_at<=statement_timestamp() AND (t.ends_at IS NULL OR t.ends_at>statement_timestamp()))) rights) a
 WHERE u.id=person AND u.active AND NOT u.qa_account AND NOT u.must_change_password AND welmity_admin.lead_scope_matches(false)
 AND (r.is_owner OR (rights && ARRAY['leads.view_all','leads.view_assigned'] AND (NOT patient OR (rights && ARRAY['cases.view_all','cases.view_assigned'] AND (NOT 'pages.explicit'=ANY(rights) OR 'page:patients/patient-cases.open'=ANY(rights)))))))
$$;
REVOKE ALL ON FUNCTION welmity_admin.assignment_reader_v1(uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION welmity_admin.assignment_reader_v1(uuid,boolean) TO welmity_admin_runtime;

-- Evaluate the session and the lead actor together. Keep the restrictive QA
-- partition and case_assignment_scope policies in force for every new path.
CREATE FUNCTION welmity_admin.patient_right_v1(k text) RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT FROM welmity_admin.sessions s JOIN welmity_admin.users u ON u.id=s.user_id JOIN welmity_admin.roles r ON r.id=u.role_id
 CROSS JOIN LATERAL (SELECT welmity_admin.delegated_rights_v1(u.id,r.permissions) rights) d
 WHERE s.token_hash=current_setting('welmity.register_session',true) AND s.expires_at>clock_timestamp()
 AND u.id::text=current_setting('welmity.lead_owner',true) AND u.active AND NOT u.must_change_password AND NOT u.qa_account
 AND (r.is_owner OR (NOT EXISTS(SELECT FROM welmity_admin.staff_permission_terms t WHERE t.user_id=u.id AND t.effect='deny'
 AND t.starts_at<=statement_timestamp() AND (t.ends_at IS NULL OR t.ends_at>statement_timestamp()) AND (t.permission=k OR (k IN ('cases.stage','cases.close','cases.review') AND t.permission='cases.update') OR (k LIKE 'cases.%' AND t.permission='page:patients/patient-cases.open')))
 AND (k=ANY(d.rights) OR (k IN ('cases.stage','cases.close','cases.review') AND 'cases.update'=ANY(d.rights)))
 AND (k NOT LIKE 'cases.%' OR NOT 'pages.explicit'=ANY(d.rights) OR 'page:patients/patient-cases.open'=ANY(d.rights)))))
$$;
REVOKE ALL ON FUNCTION welmity_admin.patient_right_v1(text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION welmity_admin.patient_right_v1(text) TO welmity_admin_runtime;
CREATE POLICY lead_assignment_audit_v1 ON welmity_admin.lead_assignment_history FOR SELECT TO welmity_admin_runtime
 USING(welmity_admin.patient_right_v1('leads.audit') AND EXISTS(SELECT FROM welmity_admin.amity_live_enquiries e WHERE e.reference=enquiry AND NOT e.qa_record));
CREATE POLICY lead_activity_audit_v1 ON welmity_admin.lead_activity FOR SELECT TO welmity_admin_runtime
 USING(welmity_admin.patient_right_v1('leads.audit') AND EXISTS(SELECT FROM welmity_admin.amity_live_enquiries e WHERE e.reference=enquiry AND NOT e.qa_record));
CREATE POLICY appointment_lead_read ON welmity_admin.amity_live_enquiries FOR SELECT TO welmity_admin_runtime
 USING (NOT qa_record AND welmity_admin.patient_right_v1('leads.view_all'));
CREATE POLICY appointment_lead_write ON welmity_admin.amity_live_enquiries FOR UPDATE TO welmity_admin_runtime
 USING (NOT qa_record AND welmity_admin.patient_right_v1('leads.view_all') AND welmity_admin.patient_right_v1('leads.update'));
-- Existing permissive policies must not widen the authenticated live partition.
CREATE POLICY case_retained_reader_v1 ON welmity_admin.patient_coordination_cases AS RESTRICTIVE FOR SELECT TO welmity_admin_runtime
 USING(qa_record OR ((remove_at IS NULL OR remove_at>statement_timestamp()) AND
 (welmity_admin.patient_right_v1('cases.view_all') OR (coordinator::text=current_setting('welmity.lead_owner',true) AND welmity_admin.patient_right_v1('cases.view_assigned')))));
CREATE POLICY case_retained_writer_v1 ON welmity_admin.patient_coordination_cases AS RESTRICTIVE FOR UPDATE TO welmity_admin_runtime
 USING(qa_record OR (closed_at IS NULL AND (remove_at IS NULL OR remove_at>statement_timestamp()) AND
 (welmity_admin.patient_right_v1('cases.assign') OR welmity_admin.patient_right_v1('cases.close') OR welmity_admin.patient_right_v1('cases.review') OR welmity_admin.patient_right_v1('cases.stage'))))
 WITH CHECK(qa_record OR welmity_admin.patient_right_v1('cases.view_all') OR (coordinator::text=current_setting('welmity.lead_owner',true) AND welmity_admin.patient_right_v1('cases.view_assigned')));
CREATE POLICY case_convert_v1 ON welmity_admin.patient_coordination_cases AS RESTRICTIVE FOR INSERT TO welmity_admin_runtime
  WITH CHECK(qa_record OR (created_by::text=current_setting('welmity.lead_owner',true) AND welmity_admin.patient_right_v1('leads.convert') AND welmity_admin.assignment_reader_v1(coordinator,true) AND
 (welmity_admin.patient_right_v1('cases.view_all') OR (coordinator=created_by AND welmity_admin.patient_right_v1('cases.view_assigned'))) AND (coordinator=created_by OR welmity_admin.patient_right_v1('cases.assign'))));
CREATE POLICY case_history_append_v1 ON welmity_admin.case_assignment_history AS RESTRICTIVE FOR INSERT TO welmity_admin_runtime
 WITH CHECK(actor_id::text=current_setting('welmity.lead_owner',true) AND EXISTS(SELECT FROM welmity_admin.patient_coordination_cases c WHERE c.id=case_id AND (c.qa_record OR
 (c.coordinator=new_coordinator AND (
   (previous_coordinator IS NULL AND c.created_by=actor_id AND c.consent_at=transaction_timestamp() AND welmity_admin.patient_right_v1('leads.convert') AND (new_coordinator=actor_id OR welmity_admin.patient_right_v1('cases.assign')))
   OR (previous_coordinator IS NOT NULL AND previous_coordinator<>new_coordinator AND (c.closed_at IS NULL OR c.closed_at=transaction_timestamp()) AND welmity_admin.patient_right_v1('cases.assign') AND welmity_admin.patient_right_v1('cases.view_all'))
 )))));
CREATE POLICY appointment_case_read ON welmity_admin.patient_coordination_cases FOR SELECT TO welmity_admin_runtime
 USING (NOT qa_record AND welmity_admin.patient_right_v1('cases.view_all'));
CREATE POLICY appointment_case_create ON welmity_admin.patient_coordination_cases FOR INSERT TO welmity_admin_runtime
  WITH CHECK (NOT qa_record AND created_by::text=current_setting('welmity.lead_owner',true) AND welmity_admin.patient_right_v1('leads.convert') AND welmity_admin.assignment_reader_v1(coordinator,true) AND
   ((coordinator=created_by AND welmity_admin.patient_right_v1('cases.view_assigned')) OR (welmity_admin.patient_right_v1('cases.view_all') AND (coordinator=created_by OR welmity_admin.patient_right_v1('cases.assign')))));
CREATE POLICY granular_case_update ON welmity_admin.patient_coordination_cases FOR UPDATE TO welmity_admin_runtime
 USING (NOT qa_record AND closed_at IS NULL AND (remove_at IS NULL OR remove_at>statement_timestamp()) AND
 (welmity_admin.patient_right_v1('cases.view_all') OR coordinator::text=current_setting('welmity.lead_owner',true) AND welmity_admin.patient_right_v1('cases.view_assigned'))
 AND (welmity_admin.patient_right_v1('cases.review') OR welmity_admin.patient_right_v1('cases.stage') OR welmity_admin.patient_right_v1('cases.close') OR welmity_admin.patient_right_v1('cases.assign')))
 WITH CHECK (NOT qa_record AND (welmity_admin.patient_right_v1('cases.view_all') OR coordinator::text=current_setting('welmity.lead_owner',true) AND welmity_admin.patient_right_v1('cases.view_assigned')));
CREATE FUNCTION welmity_admin.case_change_v1() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF OLD.qa_record OR current_user<>'welmity_admin_runtime' THEN RETURN NEW; END IF;
 IF (NEW.coordinator IS DISTINCT FROM OLD.coordinator AND (NOT welmity_admin.patient_right_v1('cases.assign') OR NOT welmity_admin.patient_right_v1('cases.view_all') OR NOT welmity_admin.assignment_reader_v1(NEW.coordinator,true)))
 OR ((NEW.stage,NEW.next_action,NEW.due_at,NEW.closed_at) IS DISTINCT FROM (OLD.stage,OLD.next_action,OLD.due_at,OLD.closed_at)
 AND NOT welmity_admin.patient_right_v1(CASE WHEN NEW.closed_at IS NOT NULL OR NEW.stage IN ('completed','cancelled') THEN 'cases.close' ELSE 'cases.stage' END))
 OR ((NEW.review_at,NEW.policy_version) IS DISTINCT FROM (OLD.review_at,OLD.policy_version) AND NOT welmity_admin.patient_right_v1('cases.review'))
 THEN RAISE insufficient_privilege; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION welmity_admin.case_change_v1() FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;
CREATE TRIGGER a_case_change_v1 BEFORE UPDATE ON welmity_admin.patient_coordination_cases FOR EACH ROW EXECUTE FUNCTION welmity_admin.case_change_v1();
-- Preserve the existing INSERT check; a history reader receives SELECT only.
CREATE POLICY granular_history_read ON welmity_admin.case_assignment_history FOR SELECT TO welmity_admin_runtime
 USING (welmity_admin.patient_right_v1('cases.history_assignments') AND EXISTS(SELECT FROM welmity_admin.patient_coordination_cases c WHERE c.id=case_id AND NOT c.qa_record AND (c.remove_at IS NULL OR c.remove_at>statement_timestamp()) AND
 (welmity_admin.patient_right_v1('cases.view_all') OR c.coordinator::text=current_setting('welmity.lead_owner',true) AND welmity_admin.patient_right_v1('cases.view_assigned'))));
CREATE POLICY granular_history_boundary ON welmity_admin.case_assignment_history AS RESTRICTIVE FOR SELECT TO welmity_admin_runtime
 USING (EXISTS(SELECT FROM welmity_admin.patient_coordination_cases c WHERE c.id=case_id AND (c.qa_record OR ((c.remove_at IS NULL OR c.remove_at>statement_timestamp()) AND welmity_admin.patient_right_v1('cases.history_assignments') AND
 (welmity_admin.patient_right_v1('cases.view_all') OR c.coordinator::text=current_setting('welmity.lead_owner',true) AND welmity_admin.patient_right_v1('cases.view_assigned'))))));

-- Read adoption must not waive a send, attachment or assignment plan.
CREATE FUNCTION welmity_admin.staff_delivery_v1() RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce((SELECT enabled FROM welmity_admin.staff_delivery_release WHERE singleton FOR SHARE),false)
$$;
REVOKE ALL ON FUNCTION welmity_admin.staff_delivery_v1() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION welmity_admin.staff_delivery_v1() TO welmity_admin_runtime;
DO $upgrade$
DECLARE body text; needle text; replacement text;
BEGIN
 SELECT pg_get_functiondef(p.oid) INTO STRICT body FROM pg_proc p WHERE p.oid='welmity_admin.rbac_staff_scope_v1(text)'::regprocedure AND p.prosecdef AND p.proowner=current_user::regrole;
 needle:='unnest(r.permissions) k';
 IF array_length(string_to_array(body,needle),1) IS DISTINCT FROM 2 OR position('staff_read_revision' in body)=0 THEN RAISE EXCEPTION 'Unknown scope policy'; END IF;
 body:=replace(body,needle,'unnest(welmity_admin.delegated_rights_v1(u.id,r.permissions)) k');
 IF array_length(string_to_array(body,'b.role_reads'),1) IS DISTINCT FROM 5 THEN RAISE EXCEPTION 'Unknown read adoption policy'; END IF;
 body:=replace(body,'b.role_reads','(b.role_reads OR EXISTS(SELECT FROM welmity_admin.administrator_appointments d WHERE d.employee=u.id AND d.appointed AND ''whatsapp''=ANY(d.resources)))');
 needle:='AND d.appointed AND ''whatsapp''=ANY(d.resources))),ARRAY';
 IF array_length(string_to_array(body,needle),1) IS DISTINCT FROM 2 THEN RAISE EXCEPTION 'Unknown principal projection'; END IF;
 EXECUTE replace(body,needle,'AND d.appointed AND ''whatsapp''=ANY(d.resources))) AS role_reads,ARRAY');
 SELECT pg_get_functiondef(p.oid) INTO STRICT body FROM pg_proc p WHERE p.oid='welmity_admin.wa_daily_staff(text)'::regprocedure AND p.prosecdef AND p.proowner=current_user::regrole;
 needle:='unnest(r.permissions) g';
 IF array_length(string_to_array(body,needle),1) IS DISTINCT FROM 2 THEN RAISE EXCEPTION 'Unknown daily rights'; END IF;
 body:=replace(body,needle,'unnest(welmity_admin.delegated_rights_v1(u.id,r.permissions)) g');
 needle:=$old$IF k IN ('whatsapp-inbox.all','whatsapp-inbox.assigned','whatsapp-inbox.media','whatsapp-inbox.download','whatsapp-live-contacts.view','whatsapp-live-contacts.profile') AND welmity_admin.rbac_read_v1() IS NOT NULL THEN$old$;
 IF array_length(string_to_array(body,needle),1) IS DISTINCT FROM 2 OR position('p.plan_send_freeform' in body)=0 THEN RAISE EXCEPTION 'Unknown daily policy'; END IF;
 replacement:=$new$IF k IN ('whatsapp-inbox.reply','whatsapp-inbox.initiate','whatsapp-inbox.attach') THEN
   IF ('whatsapp-inbox.send'=ANY(rights)) IS NOT TRUE OR (k='whatsapp-inbox.attach' AND ('whatsapp-inbox.reply'=ANY(rights)) IS NOT TRUE)
    OR welmity_admin.staff_delivery_v1() IS NOT TRUE THEN RAISE insufficient_privilege;END IF;
  END IF;
  IF k='whatsapp-live-contacts.start' AND (('whatsapp-inbox.send'=ANY(rights)) IS NOT TRUE OR welmity_admin.staff_delivery_v1() IS NOT TRUE) THEN RAISE insufficient_privilege; END IF;
  $new$||replace(needle,'''whatsapp-live-contacts.profile''','''whatsapp-live-contacts.profile'',''whatsapp-live-contacts.phone''');
 body:=replace(body,needle,replacement);
 needle:=$old$k<>'whatsapp-inbox.reply' OR p.plan_send_freeform$old$;
 IF array_length(string_to_array(body,needle),1) IS DISTINCT FROM 2 THEN RAISE EXCEPTION 'Unknown attachment plan'; END IF;
 EXECUTE replace(body,needle,$new$k NOT IN ('whatsapp-inbox.reply','whatsapp-inbox.attach') OR p.plan_send_freeform$new$);
 SELECT pg_get_functiondef(p.oid) INTO STRICT body FROM pg_proc p WHERE p.oid='welmity_admin.wa_daily_message(text,text,jsonb)'::regprocedure AND p.prosecdef AND p.proowner=current_user::regrole;
 needle:=$old$IF kind='freeform' THEN$old$;
 IF array_length(string_to_array(body,needle),1) IS DISTINCT FROM 2 OR position('wa_daily_cost' in body)=0 OR position('wa_daily_staff(k)' in body)=0 OR position('settlement_hash' in body)=0 THEN RAISE EXCEPTION 'Unknown message policy';END IF;
 replacement:=$new$IF (SELECT state FROM welmity_admin.wa_preference_events WHERE destination=rec.phone_digest AND purpose='all_block' ORDER BY recorded_at DESC,id DESC LIMIT 1)='blocked'
   OR (SELECT state='granted' AND evidence_ciphertext IS NOT NULL AND obtained_on<=current_date AND source<>'partner_business_contact' FROM welmity_admin.whatsapp_live_recipient_consent_events WHERE recipient_id=rec.id ORDER BY revision DESC LIMIT 1) IS NOT TRUE
   OR welmity_admin.rbac_staff_scope_v1(CASE WHEN wide THEN 'whatsapp-inbox.all' ELSE 'whatsapp-inbox.assigned' END) IS NULL THEN RAISE insufficient_privilege;END IF;
  IF kind='freeform' THEN$new$;
 EXECUTE replace(body,needle,replacement);
END $upgrade$;
CREATE FUNCTION welmity_admin.forward_source_v1(wide boolean,source_chat uuid,msg uuid,destination uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE who uuid; result jsonb;
BEGIN
 PERFORM pg_advisory_xact_lock(28410,77);
 IF wide IS NULL OR source_chat=destination OR NOT welmity_admin.staff_delivery_v1() THEN RAISE insufficient_privilege; END IF;
 who:=welmity_admin.wa_daily_staff('whatsapp-inbox.forward');
 IF who IS NULL OR who IS DISTINCT FROM welmity_admin.wa_daily_staff('whatsapp-inbox.reply') OR welmity_admin.rbac_staff_scope_v1(CASE WHEN wide THEN 'whatsapp-inbox.all' ELSE 'whatsapp-inbox.assigned' END) IS NULL THEN RAISE insufficient_privilege; END IF;
 SELECT jsonb_build_object('direction',m.direction,'body_ciphertext',m.body_ciphertext,'key_fingerprint',m.key_fingerprint,'provider_message_sid',m.provider_message_sid,'dispatch_request_id',m.dispatch_request_id) INTO STRICT result
 FROM welmity_admin.whatsapp_live_messages m JOIN welmity_admin.whatsapp_live_conversations c ON c.id=m.conversation_id JOIN welmity_admin.whatsapp_live_recipients r ON r.id=c.recipient_id CROSS JOIN welmity_admin.whatsapp_live_inbox_control i
 WHERE i.singleton AND i.enabled AND c.id=source_chat AND m.id=msg AND m.content_removed_at IS NULL AND m.created_at>clock_timestamp()-make_interval(days=>i.retention_days)
 AND m.recycled IS NULL AND (wide OR c.assigned_to=who) AND c.recycled IS NULL AND c.status<>'archived' AND r.recycled IS NULL AND NOT r.archived AND r.consent_state='granted' FOR SHARE OF c,m,r;
 INSERT INTO welmity_admin.audit(actor_id,module,action,target) VALUES(who,'whatsapp','forward_review',jsonb_build_array(msg,destination)::text);
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION welmity_admin.forward_source_v1(boolean,uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION welmity_admin.forward_source_v1(boolean,uuid,uuid,uuid) TO welmity_admin_runtime;
CREATE TABLE welmity_admin.inbox_seen_v1(employee uuid REFERENCES welmity_admin.users ON DELETE CASCADE,
 chat uuid REFERENCES welmity_admin.whatsapp_live_conversations ON DELETE CASCADE,seen timestamptz NOT NULL,PRIMARY KEY(employee,chat));
ALTER TABLE welmity_admin.inbox_seen_v1 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON welmity_admin.inbox_seen_v1 FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;
CREATE FUNCTION welmity_admin.inbox_lifecycle_v1(wide boolean,op text,cid uuid,expected integer,desired text,bucket uuid,confirmation text,skip_rows integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE who uuid; rights text[]; prior welmity_admin.whatsapp_live_conversations; result jsonb; deadline timestamptz; n integer;
 required_key text:=CASE WHEN wide THEN 'whatsapp-inbox.all' ELSE 'whatsapp-inbox.assigned' END;
BEGIN
 PERFORM pg_advisory_xact_lock(28412,0); PERFORM pg_advisory_xact_lock(28410,77);
 IF wide IS NULL OR op IS NULL OR op NOT IN ('unsaved','status','archive','reopen','recycle','bin','restore') OR welmity_admin.rbac_staff_scope_v1(required_key) IS NULL THEN RAISE insufficient_privilege; END IF;
 who:=welmity_admin.wa_daily_staff(required_key);
 SELECT ARRAY(SELECT p FROM unnest(welmity_admin.delegated_rights_v1(u.id,r.permissions)) p WHERE NOT EXISTS(
  SELECT FROM welmity_admin.staff_permission_terms t WHERE t.user_id=u.id AND t.permission=p AND t.effect='deny' AND t.starts_at<=statement_timestamp() AND (t.ends_at IS NULL OR t.ends_at>statement_timestamp()))) INTO STRICT rights
 FROM welmity_admin.users u JOIN welmity_admin.roles r ON r.id=u.role_id WHERE u.id=who FOR SHARE OF u,r;
 IF NOT rights @> ARRAY[required_key,'whatsapp-inbox.'||op] OR (op='restore' AND NOT 'whatsapp-inbox.bin'=ANY(rights)) THEN RAISE insufficient_privilege; END IF;
 IF op='unsaved' THEN
  IF cid IS NOT NULL OR skip_rows IS NULL OR skip_rows NOT BETWEEN 0 AND 1000000 OR welmity_admin.rbac_staff_scope_v1('whatsapp-live-contacts.view') IS NULL THEN RAISE insufficient_privilege; END IF;
  SELECT coalesce(jsonb_agg(x),'[]'::jsonb) INTO result FROM (
   SELECT u.phone_suffix suffix,u.last_inbound_at updated_at,
    CASE WHEN 'whatsapp-live-contacts.convert'=ANY(rights) THEN u.id END unknown_id,
    CASE WHEN 'whatsapp-live-contacts.convert'=ANY(rights) THEN u.revision END unknown_revision,
    CASE WHEN 'whatsapp-live-contacts.convert'=ANY(rights) THEN c.id END conversation_id FROM welmity_admin.whatsapp_live_unknown_contacts u
   JOIN welmity_admin.whatsapp_live_conversations c ON c.unknown_contact_id=u.id AND u.conversation_id=c.id
   CROSS JOIN welmity_admin.whatsapp_live_inbox_control i CROSS JOIN welmity_admin.whatsapp_live_release_control g
   WHERE i.singleton AND i.enabled AND i.unknown_capture_enabled AND g.singleton AND g.inbound_enabled AND g.master_enabled AND g.real_contacts_enabled
    AND u.state='pending' AND u.recipient_id IS NULL AND c.recipient_id IS NULL AND c.recycled IS NULL AND c.status<>'archived' AND (wide OR c.assigned_to=who)
    AND u.last_inbound_at>clock_timestamp()-make_interval(days=>i.retention_days)
    AND EXISTS(SELECT FROM welmity_admin.whatsapp_live_messages m WHERE m.conversation_id=c.id AND m.direction='inbound' AND m.recycled IS NULL AND m.content_removed_at IS NULL AND m.created_at>clock_timestamp()-make_interval(days=>i.retention_days))
   ORDER BY u.last_inbound_at DESC,u.id LIMIT 51 OFFSET skip_rows) x;
  INSERT INTO welmity_admin.audit(actor_id,module,action,target) VALUES(who,'whatsapp','list_unsaved',jsonb_array_length(result)::text);
  RETURN jsonb_build_object('ok',true,'items',result);
 END IF;
 IF cid IS NULL THEN
  IF op NOT IN ('bin','reopen') OR skip_rows IS NULL OR skip_rows NOT BETWEEN 0 AND 1000000 THEN RAISE insufficient_privilege; END IF;
  SELECT coalesce(jsonb_agg(x),'[]'::jsonb) INTO result FROM (
   SELECT c.id,c.revision,c.updated_at,b.id bucket,b.expires FROM welmity_admin.whatsapp_live_conversations c
   JOIN welmity_admin.whatsapp_live_recipients r ON r.id=c.recipient_id LEFT JOIN welmity_admin.wa_recovery b ON b.id=c.recycled AND b.thread=c.id
   WHERE (wide OR c.assigned_to=who) AND NOT r.archived AND r.recycled IS NULL AND r.consent_state='granted'
   AND ((op='bin' AND b.kind='conversation' AND b.state='recoverable' AND b.expires>clock_timestamp()) OR (op='reopen' AND c.status='archived' AND c.recycled IS NULL))
   ORDER BY c.updated_at DESC,c.id LIMIT 51 OFFSET skip_rows) x;
  INSERT INTO welmity_admin.audit(actor_id,module,action,target) VALUES(who,'whatsapp','list_'||op,jsonb_array_length(result)::text);
  RETURN jsonb_build_object('ok',true,'items',result);
 END IF;
 SELECT c.* INTO STRICT prior FROM welmity_admin.whatsapp_live_conversations c JOIN welmity_admin.whatsapp_live_recipients r ON r.id=c.recipient_id
 WHERE c.id=cid AND c.revision=expected AND (wide OR c.assigned_to=who) AND NOT r.archived AND r.recycled IS NULL AND r.consent_state='granted'
 AND (CASE WHEN op='restore' THEN c.recycled=bucket ELSE c.recycled IS NULL END) AND (c.status='archived')=(op='reopen') FOR UPDATE OF c FOR SHARE OF r;
 IF op IN ('status','archive','reopen') THEN
  IF op='archive' THEN desired:='archived'; ELSIF op='reopen' THEN desired:='open';
  ELSIF desired IS NULL OR desired NOT IN ('open','awaiting_response','resolved') THEN RAISE invalid_parameter_value; END IF;
  IF desired=prior.status THEN RAISE invalid_parameter_value; END IF;
  UPDATE welmity_admin.whatsapp_live_conversations SET status=desired,revision=expected+1,updated_at=clock_timestamp() WHERE id=cid;
  INSERT INTO welmity_admin.whatsapp_live_conversation_events(conversation_id,event_type,previous_status,new_status,previous_assignee,new_assignee,revision,recorded_by)
   VALUES(cid,'status_changed',prior.status,desired,prior.assigned_to,prior.assigned_to,expected+1,who);
 ELSIF op='recycle' THEN
  IF confirmation IS DISTINCT FROM 'DELETE 1' OR EXISTS(SELECT FROM welmity_admin.whatsapp_live_dispatch WHERE recipient_id=prior.recipient_id AND outcome IN ('reserved','uncertain')) THEN RAISE insufficient_privilege; END IF;
  SELECT now()+make_interval(days=>days) INTO STRICT deadline FROM welmity_admin.wa_lifecycle_settings WHERE singleton FOR SHARE;
  INSERT INTO welmity_admin.wa_recovery(kind,thread,actor,expires) VALUES('conversation',cid,who,deadline) RETURNING id INTO bucket;
  UPDATE welmity_admin.whatsapp_live_messages SET recycled=bucket WHERE conversation_id=cid AND recycled IS NULL AND content_removed_at IS NULL;
  GET DIAGNOSTICS n=ROW_COUNT;
  UPDATE welmity_admin.wa_recovery SET amount=n WHERE id=bucket;
  UPDATE welmity_admin.whatsapp_live_conversations SET recycled=bucket,revision=expected+1,updated_at=clock_timestamp() WHERE id=cid;
 ELSIF op='restore' THEN
  UPDATE welmity_admin.wa_recovery SET state='restored' WHERE id=bucket AND kind='conversation' AND thread=cid AND state='recoverable' AND expires>clock_timestamp();
  IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
  UPDATE welmity_admin.whatsapp_live_messages SET recycled=NULL WHERE conversation_id=cid AND recycled=bucket AND content_removed_at IS NULL;
  UPDATE welmity_admin.whatsapp_live_conversations SET recycled=NULL,revision=expected+1,updated_at=clock_timestamp() WHERE id=cid;
 ELSE RAISE insufficient_privilege; END IF;
 INSERT INTO welmity_admin.wa_lifecycle_audit(actor,operation,scope,amount,outcome,reason) VALUES(who,op,'conversation',1,'applied','housekeeping');
 INSERT INTO welmity_admin.audit(actor_id,module,action,target) VALUES(who,'whatsapp','conversation_'||op,cid::text);
 RETURN '{"ok":true}'::jsonb;
END $$;
REVOKE ALL ON FUNCTION welmity_admin.inbox_lifecycle_v1(boolean,text,uuid,integer,text,uuid,text,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION welmity_admin.inbox_lifecycle_v1(boolean,text,uuid,integer,text,uuid,text,integer) TO welmity_admin_runtime;
CREATE FUNCTION welmity_admin.contact_numbers_v1(requested jsonb,inactive boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid; result jsonb;
BEGIN
 PERFORM pg_advisory_xact_lock(28410,77);
 IF inactive IS NULL OR jsonb_typeof(requested) IS DISTINCT FROM 'array' OR jsonb_array_length(requested) NOT BETWEEN 1 AND 100
 OR welmity_admin.rbac_staff_scope_v1('whatsapp-live-contacts.view') IS NULL THEN RAISE insufficient_privilege; END IF;
 actor:=welmity_admin.wa_daily_staff('whatsapp-live-contacts.view');
 IF actor IS NULL OR welmity_admin.wa_daily_staff('whatsapp-live-contacts.phone') IS DISTINCT FROM actor
 OR (inactive AND welmity_admin.wa_daily_staff('whatsapp-live-contacts.restore') IS DISTINCT FROM actor)
 OR EXISTS(SELECT FROM welmity_admin.staff_permission_terms t WHERE t.user_id=actor AND t.effect='deny' AND t.starts_at<=statement_timestamp()
 AND (t.ends_at IS NULL OR t.ends_at>statement_timestamp()) AND (t.permission IN ('whatsapp-live-contacts.view','whatsapp-live-contacts.phone','page:whatsapp/whatsapp-live-contacts.open') OR (inactive AND t.permission='whatsapp-live-contacts.restore')))
 THEN RAISE insufficient_privilege; END IF;
 SELECT coalesce(jsonb_agg(x),'[]'::jsonb) INTO result FROM (
  SELECT r.id,r.phone_ciphertext,r.phone_digest,r.phone_suffix,r.key_fingerprint
  FROM jsonb_to_recordset(requested) AS q(id uuid,revision integer)
  JOIN welmity_admin.whatsapp_live_recipients r ON r.id=q.id AND r.revision=q.revision
  WHERE r.recycled IS NULL AND r.archived=inactive ORDER BY r.id FOR SHARE OF r) x;
 IF jsonb_array_length(result)<>jsonb_array_length(requested) THEN RAISE serialization_failure; END IF;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION welmity_admin.contact_numbers_v1(jsonb,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION welmity_admin.contact_numbers_v1(jsonb,boolean) TO welmity_admin_runtime;
CREATE FUNCTION welmity_admin.inbox_personal_v1(wide boolean,ids uuid[],op text,item uuid,enabled boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE who uuid; rights text[]; visible uuid[]; cutoff timestamptz; reveal boolean; prefs jsonb; chats jsonb;
 required_key text:=CASE WHEN wide THEN 'whatsapp-inbox.all' ELSE 'whatsapp-inbox.assigned' END;
BEGIN
 PERFORM pg_advisory_xact_lock(28410,77);
 IF wide IS NULL OR ids IS NULL OR cardinality(ids)>101 OR welmity_admin.rbac_staff_scope_v1(required_key) IS NULL THEN RAISE insufficient_privilege; END IF;
 who:=welmity_admin.wa_daily_staff(required_key);
 SELECT ARRAY(SELECT p FROM unnest(welmity_admin.delegated_rights_v1(u.id,r.permissions)) p WHERE NOT EXISTS(
  SELECT FROM welmity_admin.staff_permission_terms t WHERE t.user_id=u.id AND t.permission=p AND t.effect='deny' AND t.starts_at<=statement_timestamp() AND (t.ends_at IS NULL OR t.ends_at>statement_timestamp()))),
  statement_timestamp()-make_interval(days=>i.retention_days) INTO STRICT rights,cutoff
 FROM welmity_admin.users u JOIN welmity_admin.roles r ON r.id=u.role_id CROSS JOIN welmity_admin.whatsapp_live_inbox_control i
 WHERE u.id=who AND i.singleton AND i.enabled FOR SHARE OF u,r,i;
 SELECT ARRAY(SELECT c.id FROM welmity_admin.whatsapp_live_conversations c JOIN welmity_admin.whatsapp_live_recipients r ON r.id=c.recipient_id
  WHERE c.id=ANY(ids) AND (wide OR c.assigned_to=who) AND c.recycled IS NULL AND c.status<>'archived'
  AND r.recycled IS NULL AND NOT r.archived AND r.consent_state='granted' FOR SHARE OF c,r) INTO visible;
 IF op IS NOT NULL THEN
   IF cardinality(ids)<>1 OR cardinality(visible)<>1 OR enabled IS NULL OR (op='read_status' AND NOT enabled) OR item IS NULL OR op NOT IN ('read_status','pin','star','mute','browser','sound')
   OR (op IN ('mute','browser','sound') AND NOT 'whatsapp-inbox.read_status'=ANY(rights))
   OR (('whatsapp-inbox.'||CASE WHEN op IN ('mute','browser','sound') THEN 'notifications' ELSE op END)=ANY(rights)) IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
  IF op='star' THEN
   IF NOT EXISTS(SELECT FROM welmity_admin.whatsapp_live_messages m WHERE m.id=item AND m.conversation_id=visible[1] AND m.recycled IS NULL AND m.content_removed_at IS NULL AND m.created_at>cutoff FOR SHARE) THEN RAISE insufficient_privilege; END IF;
  ELSIF op IN ('browser','sound') THEN item:=who;
  ELSE item:=visible[1]; END IF;
  IF op='read_status' THEN
   INSERT INTO welmity_admin.inbox_seen_v1 VALUES(who,item,statement_timestamp()) ON CONFLICT(employee,chat) DO UPDATE SET seen=greatest(inbox_seen_v1.seen,excluded.seen);
  ELSIF enabled THEN INSERT INTO welmity_admin.wa_preferences(actor,kind,target) VALUES(who,op,item) ON CONFLICT DO NOTHING;
  ELSE DELETE FROM welmity_admin.wa_preferences WHERE actor=who AND kind=op AND target=item; END IF;
  INSERT INTO welmity_admin.audit(actor_id,module,action,target) VALUES(who,'whatsapp','personal_'||op,item::text);
  RETURN '{"ok":true}';
 END IF;
 reveal:='whatsapp-inbox.phone'=ANY(rights) AND welmity_admin.rbac_staff_scope_v1('whatsapp-live-contacts.view') IS NOT NULL;
 SELECT coalesce(jsonb_agg(jsonb_build_object('kind',p.kind,'target',p.target)),'[]') INTO prefs FROM welmity_admin.wa_preferences p WHERE p.actor=who AND (
  (p.kind='pin' AND p.target=ANY(visible) AND 'whatsapp-inbox.pin'=ANY(rights)) OR
   (rights @> ARRAY['whatsapp-inbox.notifications','whatsapp-inbox.read_status'] AND ((p.kind='mute' AND p.target=ANY(visible)) OR (p.kind IN ('browser','sound') AND p.target=who))) OR
  (p.kind='star' AND 'whatsapp-inbox.star'=ANY(rights) AND EXISTS(SELECT FROM welmity_admin.whatsapp_live_messages m WHERE m.id=p.target AND m.conversation_id=ANY(visible) AND m.recycled IS NULL AND m.content_removed_at IS NULL AND m.created_at>cutoff)));
 SELECT coalesce(jsonb_object_agg(c.id,jsonb_build_object('number',CASE WHEN reveal THEN jsonb_build_object('phone_ciphertext',r.phone_ciphertext,'phone_digest',r.phone_digest,'phone_suffix',r.phone_suffix,'key_fingerprint',r.key_fingerprint) END,
  'assigned',c.assigned_to IS NOT NULL,'windowOpen',welmity_admin.whatsapp_service_window_open(c.last_verified_inbound_at),
  'verifiedInbound',CASE WHEN welmity_admin.whatsapp_service_window_open(c.last_verified_inbound_at) THEN c.last_verified_inbound_at END,
  'unread',CASE WHEN 'whatsapp-inbox.read_status'=ANY(rights) THEN (SELECT count(*) FROM welmity_admin.whatsapp_live_messages m WHERE m.conversation_id=c.id AND m.recycled IS NULL AND m.direction='inbound' AND m.created_at>greatest(cutoff,s.seen)) END)),'{}') INTO chats
 FROM welmity_admin.whatsapp_live_conversations c JOIN welmity_admin.whatsapp_live_recipients r ON r.id=c.recipient_id LEFT JOIN welmity_admin.inbox_seen_v1 s ON s.employee=who AND s.chat=c.id WHERE c.id=ANY(visible);
 IF reveal AND cardinality(visible)>0 THEN INSERT INTO welmity_admin.audit(actor_id,module,action,target) VALUES(who,'whatsapp','phone_view',cardinality(visible)::text); END IF;
 RETURN jsonb_build_object('preferences',prefs,'chats',chats);
END $$;
REVOKE ALL ON FUNCTION welmity_admin.inbox_personal_v1(boolean,uuid[],text,uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION welmity_admin.inbox_personal_v1(boolean,uuid[],text,uuid,boolean) TO welmity_admin_runtime;
-- Bounded organization delegation. No deferred policy, identity or request roles.
SELECT pg_advisory_xact_lock(131303,1);
SET LOCAL search_path=pg_catalog,welmity_admin,pg_temp;
SET LOCAL createrole_self_grant='';
DO $$ BEGIN
 IF org_assignment_ready() IS NOT TRUE OR to_regclass('welmity_admin.employee_projection_policy') IS NOT NULL
 OR NOT EXISTS(SELECT FROM pg_trigger WHERE tgrelid='org_change_events'::regclass AND tgname='org_commit_authority' AND tgfoid='org_finish()'::regprocedure AND tgdeferrable AND tginitdeferred AND tgenabled IN ('A','O'))
 THEN RAISE EXCEPTION 'Unexpected organization boundary'; END IF;
END $$;
CREATE ROLE welmity_org_ops NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION;
GRANT welmity_org_ops TO CURRENT_USER WITH SET TRUE GRANTED BY CURRENT_USER;
GRANT welmity_org_ops TO CURRENT_USER WITH INHERIT TRUE GRANTED BY CURRENT_USER;
GRANT USAGE,CREATE ON SCHEMA welmity_admin TO welmity_org_ops;
GRANT welmity_org_executor TO CURRENT_USER WITH INHERIT TRUE GRANTED BY CURRENT_USER;
GRANT EXECUTE ON FUNCTION org_validate(uuid,date,boolean) TO welmity_org_ops;
GRANT SELECT(token_hash,user_id,expires_at),UPDATE(token_hash) ON sessions TO welmity_org_ops;
GRANT SELECT(id,display_name,active,qa_account,must_change_password,role_id),UPDATE(id) ON users TO welmity_org_ops;
GRANT SELECT(id,is_owner),UPDATE(id) ON roles TO welmity_org_ops;
CREATE POLICY ops_session ON sessions FOR SELECT TO welmity_org_ops USING(token_hash=current_setting('welmity.org_session',true));
CREATE POLICY ops_user ON users FOR SELECT TO welmity_org_ops USING(true);
CREATE POLICY ops_role ON roles FOR SELECT TO welmity_org_ops USING(true);
-- Only the executor may ask about its bound session. Never return an arbitrary user's grants.
CREATE FUNCTION welmity_admin.ops_actor(cap text) RETURNS uuid LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,welmity_admin,pg_temp AS $$
 SELECT u.id FROM sessions s JOIN users u ON u.id=s.user_id JOIN roles r ON r.id=u.role_id
 WHERE s.token_hash=current_setting('welmity.org_session',true) AND s.token_hash=current_setting('welmity.register_session',true)
 AND s.expires_at>clock_timestamp() AND u.active AND NOT u.must_change_password AND NOT u.qa_account
 AND cap ~ '^org_[a-z_]+[.](read|create|revise|close)$' AND (r.is_owner OR
 (cap=ANY(delegated_rights_v1(u.id,r.permissions)) AND NOT EXISTS(SELECT FROM staff_permission_terms t WHERE t.user_id=u.id AND t.effect='deny' AND t.permission=cap AND t.starts_at<=statement_timestamp() AND (t.ends_at IS NULL OR t.ends_at>statement_timestamp()))))
 FOR SHARE OF s,u,r
$$;
REVOKE ALL ON FUNCTION ops_actor(text) FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;
GRANT EXECUTE ON FUNCTION ops_actor(text) TO welmity_org_ops;
CREATE FUNCTION welmity_admin.ops_tables() RETURNS text[] LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT ARRAY['org_profiles','org_identifiers','org_branches','org_departments','org_teams','org_designations','org_positions','org_memberships','org_leadership_terms','org_reporting_edges','org_manager_terms']
$$;
ALTER TABLE org_change_events ADD COLUMN delegated boolean NOT NULL DEFAULT false;
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['sessions','users','roles'] LOOP
  EXECUTE format('CREATE POLICY ops_lock ON %I FOR UPDATE TO welmity_org_ops USING(true) WITH CHECK(false)',t);
  EXECUTE format('CREATE POLICY ops_no_identity_write ON %I AS RESTRICTIVE FOR UPDATE TO welmity_org_ops USING(true) WITH CHECK(false)',t);
 END LOOP;
 FOREACH t IN ARRAY array_append(ops_tables(),'org_change_events') LOOP
  EXECUTE format('GRANT SELECT,INSERT ON %I TO welmity_org_ops',t);
  EXECUTE format('CREATE POLICY ops_internal ON %I FOR SELECT TO welmity_org_ops USING(true)',t);
  IF t='org_change_events' THEN CONTINUE; END IF;
  EXECUTE format('GRANT UPDATE ON %I TO welmity_org_ops',t);
  EXECUTE format('CREATE POLICY ops_create ON %I FOR INSERT TO welmity_org_ops WITH CHECK(ops_actor(%L) IS NOT NULL AND ops_actor(%L) IS NOT NULL)',t,t||'.read',t||'.create');
  EXECUTE format('CREATE POLICY ops_update ON %I FOR UPDATE TO welmity_org_ops USING(ops_actor(%L) IS NOT NULL AND (ops_actor(%L) IS NOT NULL OR ops_actor(%L) IS NOT NULL))',t,t||'.read',t||'.revise',t||'.close');
 END LOOP;
END $$;
GRANT INSERT(id,actor_id,action,module,target) ON audit TO welmity_org_ops;
CREATE POLICY ops_audit ON audit FOR INSERT TO welmity_org_ops WITH CHECK(module='organization' AND action IN ('org_create','org_revise','org_close') AND EXISTS(SELECT FROM sessions s WHERE s.user_id=actor_id AND s.expires_at>clock_timestamp() AND s.token_hash=current_setting('welmity.org_session',true)));
CREATE POLICY ops_append ON org_change_events FOR INSERT TO welmity_org_ops WITH CHECK(delegated AND actor_id=ops_actor(entity||'.read') AND actor_id=ops_actor(entity||'.'||operation));
CREATE FUNCTION welmity_admin.ops_finish() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,welmity_admin,pg_temp AS $$
BEGIN
 IF NEW.actor_id IS DISTINCT FROM ops_actor(NEW.entity||'.read') OR NEW.actor_id IS DISTINCT FROM ops_actor(NEW.entity||'.'||NEW.operation)
 OR (NEW.operation='close' AND NEW.changed_fields<>ARRAY['period']::text[] AND NEW.actor_id IS DISTINCT FROM ops_actor(NEW.entity||'.revise')) THEN RAISE insufficient_privilege; END IF;
 RETURN NULL;
END $$;
DROP TRIGGER org_commit_authority ON org_change_events;
CREATE CONSTRAINT TRIGGER org_commit_authority AFTER INSERT ON org_change_events DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NOT NEW.delegated) EXECUTE FUNCTION org_finish();
CREATE CONSTRAINT TRIGGER ops_commit_authority AFTER INSERT ON org_change_events DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.delegated) EXECUTE FUNCTION ops_finish();
CREATE FUNCTION welmity_admin.ops_batch(changes jsonb,actor uuid) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,welmity_admin,pg_temp AS $$
DECLARE x jsonb; t text; f jsonb; v integer; verb text;
BEGIN
 IF actor IS NULL OR org_assignment_ready() IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
 FOR x IN SELECT value FROM jsonb_array_elements(changes) LOOP
  t:=x->>'entity'; f:=x->'fields'; v:=(x->>'expected_revision')::integer;
  IF (t=ANY(ops_tables())) IS NOT TRUE OR v IS NULL OR v<0 OR jsonb_typeof(f) IS DISTINCT FROM 'object' OR f='{}'::jsonb THEN RAISE invalid_parameter_value; END IF;
  verb:=CASE WHEN v=0 THEN 'create' WHEN f?'period' THEN 'close' ELSE 'revise' END;
  IF ops_actor(t||'.read') IS DISTINCT FROM actor OR ops_actor(t||'.'||verb) IS DISTINCT FROM actor
   OR (verb='close' AND t='org_profiles') OR (v>0 AND f-'period'<>'{}'::jsonb AND
    (t IN ('org_positions','org_memberships','org_manager_terms','org_reporting_edges','org_leadership_terms') OR ops_actor(t||'.revise') IS DISTINCT FROM actor)) THEN RAISE insufficient_privilege; END IF;
 END LOOP;
END $$;
GRANT EXECUTE ON FUNCTION org_assignment_ready() TO welmity_org_ops;
-- Clone only trusted installed bodies. No ALTER of Owner RPCs or org_validate.
DO $derive$
DECLARE body text; src text; dst text; pair text[];
BEGIN
 SELECT prosrc INTO STRICT body FROM pg_proc WHERE oid='org_apply(uuid,jsonb,text,uuid)'::regprocedure AND proowner='welmity_org_executor'::regrole AND prosecdef;
 FOREACH pair SLICE 1 IN ARRAY ARRAY[
  ARRAY[$q$IF org_actor('org.structure.read') IS NULL THEN RAISE insufficient_privilege; END IF;$q$,$q$IF current_setting('welmity.org_session',true) IS DISTINCT FROM current_setting('welmity.register_session',true) THEN RAISE insufficient_privilege; END IF;$q$],
  ARRAY['AND r.is_owner AND s.expires_at','AND NOT r.is_owner AND s.expires_at'],
  ARRAY[$q$IF locked_actor IS NULL OR org_actor('org.structure.read') IS DISTINCT FROM locked_actor THEN RAISE insufficient_privilege; END IF;$q$,'PERFORM ops_batch(changes,locked_actor);'],
  ARRAY['a:=org_actor(org_cap(t,true));','a:=ops_actor(t||''.read'');'],
  ARRAY['IF a IS NULL OR org_actor(org_cap(t,false)) IS NULL THEN','IF a IS DISTINCT FROM locked_actor THEN'],
  ARRAY['INSERT INTO org_change_events(org_id,actor_id','INSERT INTO org_change_events(delegated,org_id,actor_id'],
  ARRAY['VALUES(o,a,t,key_id,op,ver+1','VALUES(true,o,a,t,key_id,op,ver+1'],
  ARRAY[$q$IF org_actor('org.structure.read') IS DISTINCT FROM locked_actor THEN RAISE insufficient_privilege; END IF;$q$,'PERFORM ops_batch(changes,locked_actor);']
 ] LOOP
  src:=pair[1]; dst:=pair[2];
  IF array_length(string_to_array(body,src),1) IS DISTINCT FROM 2 THEN RAISE EXCEPTION 'Unexpected organization writer: %',src; END IF;
  body:=replace(body,src,dst);
 END LOOP;
 IF position('org_actor(' in body)>0 OR position('pg_advisory_xact_lock(131303,1)' in body)=0 OR position('org_validate(o,business_day,topology_changed)' in body)=0 OR position('INSERT INTO audit(' in body)=0
 OR position('AND NOT r.is_owner AND s.expires_at>clock_timestamp() FOR SHARE OF s,u,r;' in body)=0
 OR array_length(string_to_array(body,'PERFORM ops_batch(changes,locked_actor);'),1) IS DISTINCT FROM 3 THEN RAISE EXCEPTION 'Incomplete writer'; END IF;
 EXECUTE format('CREATE FUNCTION welmity_admin.ops_apply(o uuid,changes jsonb,reason_code text,correlation uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,welmity_admin,pg_temp AS %L',body);
 SELECT prosrc INTO STRICT body FROM pg_proc WHERE oid='org_chart(uuid,date)'::regprocedure AND proowner='welmity_org_executor'::regrole AND prosecdef;
 src:=$q$org_actor('org.structure.read') IS NULL OR org_actor('org.chart.people.read') IS NULL$q$;
 IF array_length(string_to_array(body,src),1) IS DISTINCT FROM 2 OR position('p.period @> d' in body)=0 THEN RAISE EXCEPTION 'Unexpected chart'; END IF;
 EXECUTE format('CREATE FUNCTION welmity_admin.ops_chart(o uuid,d date) RETURNS SETOF jsonb LANGUAGE plpgsql SET search_path=pg_catalog,welmity_admin,pg_temp AS %L',replace(body,src,$q$ops_actor('org_chart.read') IS NULL$q$));
 SELECT prosrc INTO STRICT body FROM pg_proc WHERE oid='org_overview(uuid)'::regprocedure AND proowner='welmity_org_executor'::regrole AND prosecdef;
 src:=$q$org_actor('org.structure.read') IS NULL OR org_actor('org.memberships.read') IS NULL$q$;
 IF array_length(string_to_array(body,src),1) IS DISTINCT FROM 2 OR position('org_actor(''org.history.read'')' in body)=0 THEN RAISE EXCEPTION 'Unexpected overview'; END IF;
 body:=replace(body,src,$q$ops_actor('org_overview.read') IS NULL OR EXISTS(SELECT FROM unnest(ops_tables()) t WHERE ops_actor(t||'.read') IS NULL)$q$);
 EXECUTE format('CREATE FUNCTION welmity_admin.ops_overview(o uuid) RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,welmity_admin,pg_temp AS %L',replace(body,'org_actor(''org.history.read'')','ops_actor(''org_change_events.read'')'));
END $derive$;
CREATE FUNCTION welmity_admin.ops_snapshot(t text,requested date) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,welmity_admin,pg_temp AS $$
DECLARE o uuid; d date;
BEGIN
 IF t IS NULL OR t NOT IN ('org_chart','org_overview') OR ops_actor(t||'.read') IS NULL THEN RAISE insufficient_privilege; END IF;
 SELECT id,(now() AT TIME ZONE timezone)::date INTO o,d FROM org_profiles WHERE scope_key='WELMITY';
 IF o IS NULL THEN RETURN jsonb_build_object('org',NULL); END IF;
 IF t='org_overview' THEN RETURN jsonb_build_object('org',o)||ops_overview(o); END IF;
 RETURN jsonb_build_object('org',o,'day',coalesce(requested,d),'rows',(SELECT coalesce(jsonb_agg(v),'[]') FROM ops_chart(o,coalesce(requested,d)) v));
END $$;
CREATE FUNCTION welmity_admin.ops_list(t text,cursor_id uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,welmity_admin,pg_temp AS $$
DECLARE o uuid; d date; items jsonb; q text;
BEGIN
 IF (t=ANY(array_append(ops_tables(),'org_change_events'))) IS NOT TRUE OR ops_actor(t||'.read') IS NULL THEN RAISE insufficient_privilege; END IF;
 SELECT id,(now() AT TIME ZONE timezone)::date INTO o,d FROM org_profiles WHERE scope_key='WELMITY';
 q:=format('SELECT n.id,to_jsonb(n)%s v FROM welmity_admin.%I n %s WHERE n.%I=$1 AND ($2 IS NULL OR n.id>$2) %s ORDER BY n.id LIMIT 51',
  CASE WHEN t IN ('org_memberships','org_change_events') THEN '||jsonb_build_object(''person_name'',u.display_name)' ELSE '' END,t,
  CASE t WHEN 'org_memberships' THEN 'LEFT JOIN users u ON u.id=n.user_id AND NOT u.qa_account' WHEN 'org_change_events' THEN 'LEFT JOIN users u ON u.id=n.actor_id AND NOT u.qa_account' ELSE '' END,
  CASE WHEN t='org_profiles' THEN 'id' ELSE 'org_id' END,CASE WHEN t='org_change_events' THEN 'AND ops_actor(n.entity||''.read'') IS NOT NULL' ELSE '' END);
 EXECUTE 'SELECT coalesce(jsonb_agg(x.v ORDER BY x.id),''[]''::jsonb) FROM ('||q||') x' INTO items USING o,cursor_id;
 RETURN jsonb_build_object('org',o,'day',d,'rows',items-50,'next',CASE WHEN jsonb_array_length(items)=51 THEN items->49->>'id' END);
END $$;
CREATE FUNCTION welmity_admin.ops_labels(src text,t text,after_id uuid) RETURNS SETOF jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,welmity_admin,pg_temp AS $$
DECLARE col text; o uuid;
BEGIN
 IF (t=ANY(ops_tables())) IS NOT TRUE OR ops_actor(src||'.read') IS NULL OR ops_actor(t||'.read') IS NULL OR
 (CASE WHEN src='org_change_events' THEN true WHEN src IN ('org_departments','org_teams') THEN t IN ('org_departments','org_branches')
 WHEN src='org_positions' THEN t IN ('org_designations','org_departments','org_branches','org_teams')
 WHEN src IN ('org_memberships','org_leadership_terms') THEN t IN ('org_memberships','org_departments','org_branches','org_teams') OR (src='org_memberships' AND t='org_positions')
 WHEN src='org_reporting_edges' THEN t='org_positions' WHEN src='org_manager_terms' THEN t='org_memberships' ELSE false END) IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
 SELECT id INTO o FROM org_profiles WHERE scope_key='WELMITY';
 col:=CASE t WHEN 'org_profiles' THEN 'legal_name' WHEN 'org_identifiers' THEN 'identifier' WHEN 'org_designations' THEN 'title' WHEN 'org_positions' THEN 'code' WHEN 'org_branches' THEN 'name' WHEN 'org_departments' THEN 'name' WHEN 'org_teams' THEN 'name' END;
 IF t='org_memberships' THEN RETURN QUERY SELECT jsonb_build_object('id',m.id,'label',concat(u.display_name,' · ',lower(m.period))) FROM org_memberships m JOIN users u ON u.id=m.user_id WHERE m.org_id=o AND NOT u.qa_account AND (after_id IS NULL OR m.id>after_id) ORDER BY m.id LIMIT 51;
 ELSIF col IS NOT NULL THEN RETURN QUERY EXECUTE format('SELECT jsonb_build_object(''id'',id,''label'',%I) FROM welmity_admin.%I WHERE %I=$1 AND ($2 IS NULL OR id>$2) ORDER BY id LIMIT 51',col,t,CASE WHEN t='org_profiles' THEN 'id' ELSE 'org_id' END) USING o,after_id; END IF;
END $$;
CREATE FUNCTION welmity_admin.ops_people(q text) RETURNS TABLE(id uuid,label text) LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,welmity_admin,pg_temp AS $$
BEGIN
 IF ops_actor('org_memberships.create') IS NULL OR ops_actor('org_memberships.read') IS NULL THEN RAISE insufficient_privilege; END IF;
 RETURN QUERY SELECT u.id,u.display_name::text FROM users u JOIN roles r ON r.id=u.role_id WHERE u.active AND NOT u.qa_account AND NOT u.must_change_password AND NOT r.is_owner AND u.id<>ops_actor('org_memberships.create') AND length(trim(q)) BETWEEN 2 AND 160 AND strpos(lower(u.display_name),lower(trim(q)))>0 ORDER BY u.display_name,u.id LIMIT 30;
END $$;
DO $$ DECLARE sig text; BEGIN
 FOREACH sig IN ARRAY ARRAY['ops_tables()','ops_batch(jsonb,uuid)','ops_finish()','ops_chart(uuid,date)','ops_overview(uuid)','ops_apply(uuid,jsonb,text,uuid)','ops_snapshot(text,date)','ops_labels(text,text,uuid)','ops_list(text,uuid)','ops_people(text)'] LOOP
  EXECUTE 'ALTER FUNCTION welmity_admin.'||sig||' OWNER TO welmity_org_ops';
  EXECUTE 'REVOKE ALL ON FUNCTION welmity_admin.'||sig||' FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime';
 END LOOP;
END $$;
GRANT EXECUTE ON FUNCTION ops_apply(uuid,jsonb,text,uuid),ops_snapshot(text,date),ops_labels(text,text,uuid),ops_list(text,uuid),ops_people(text) TO welmity_admin_runtime;
REVOKE CREATE ON SCHEMA welmity_admin FROM welmity_org_ops;
REVOKE welmity_org_executor FROM CURRENT_USER GRANTED BY CURRENT_USER;
REVOKE welmity_org_ops FROM CURRENT_USER GRANTED BY CURRENT_USER;
DO $$ BEGIN
 IF EXISTS(SELECT FROM pg_auth_members WHERE roleid IN ('welmity_org_ops'::regrole,'welmity_org_executor'::regrole) AND (member<>current_user::regrole OR inherit_option OR set_option)) OR EXISTS(SELECT FROM pg_auth_members WHERE member='welmity_org_ops'::regrole) THEN RAISE EXCEPTION 'Unexpected organization executor membership'; END IF;
END $$;
DO $check$
DECLARE sig text; f oid;
BEGIN
 IF org_assignment_ready() IS NOT TRUE OR staff_delivery_v1() IS NOT FALSE THEN RAISE EXCEPTION 'Unsafe release state'; END IF;
 FOREACH sig IN ARRAY ARRAY['ops_apply(uuid,jsonb,text,uuid)','ops_snapshot(text,date)','ops_labels(text,text,uuid)','ops_list(text,uuid)','ops_people(text)'] LOOP
  f:=to_regprocedure('welmity_admin.'||sig);
  IF NOT EXISTS(SELECT FROM pg_proc WHERE oid=f AND prosecdef AND proowner='welmity_org_ops'::regrole)
   OR has_function_privilege('welmity_admin_runtime',f,'EXECUTE') IS NOT TRUE
   OR EXISTS(SELECT FROM unnest(ARRAY['anon','authenticated','service_role']) r WHERE has_function_privilege(r::name,f,'EXECUTE'))
  THEN RAISE EXCEPTION 'Unexpected organization RPC privileges: %',sig; END IF;
 END LOOP;
END $check$;
SET LOCAL search_path=pg_catalog,pg_temp;
COMMIT;