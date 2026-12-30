-- 184. EMS site operations only. No change to catalogue grants or portal realms.
BEGIN;
SET LOCAL search_path=pg_catalog,pg_temp;
SET LOCAL lock_timeout='5s';
DO $$ BEGIN
 PERFORM pg_advisory_xact_lock(784392636);
 IF current_user<>'postgres' OR session_user NOT IN ('postgres','cli_login_postgres') OR current_database()<>'postgres'
 OR inet_server_port() IS DISTINCT FROM 5432 OR pg_is_in_recovery()
 OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7709920285411005668'
 OR (SELECT count(*) FROM supabase_migrations.schema_migrations)<>183
 OR (SELECT max(version) FROM supabase_migrations.schema_migrations) IS DISTINCT FROM '20261229100000'
 OR (SELECT md5(string_agg(version,',' ORDER BY version)) FROM supabase_migrations.schema_migrations) IS DISTINCT FROM 'e2e0f1cfa0a8701e50cd8d731e33d766'
 OR (SELECT count(*) FROM pg_class WHERE relnamespace='welmity_network'::regnamespace AND relkind='r' AND relrowsecurity AND relowner='postgres'::regrole)<>11
 OR EXISTS(SELECT FROM public.welmity_providers WHERE published)
 THEN RAISE EXCEPTION 'Hospital baseline mismatch'; END IF;
END $$;
ALTER TABLE welmity_admin.hospital_credentials ADD COLUMN category varchar(100), ADD COLUMN issued_on date,
 ADD COLUMN reminder_days integer NOT NULL DEFAULT 30 CHECK(reminder_days BETWEEN 1 AND 365),
 ADD CONSTRAINT hospital_issue_dates CHECK(issued_on IS NULL OR expires_on IS NULL OR issued_on<=expires_on);
-- Suspension reuses the archived (ineligible) credential state. Never bypass legacy validity checks.
ALTER TABLE welmity_admin.hospital_credentials ADD COLUMN suspension_reason varchar(400);
CREATE INDEX hospital_due ON welmity_admin.hospital_credentials(expires_on,hospital_slug) WHERE status='confirmed';
CREATE INDEX hospital_register_name ON welmity_admin.hospital_master(lower(name),slug);
CREATE INDEX hospital_register_city ON welmity_admin.hospital_master(lower(city),slug);
CREATE INDEX hospital_register_recent ON welmity_admin.hospital_master(updated_at DESC,slug);
CREATE INDEX hospital_register_specialty ON welmity_admin.hospital_master USING gin(specialty_slugs);
CREATE INDEX hospital_network_country ON welmity_network.identity_state(country,hospital) WHERE hospital IS NOT NULL;
CREATE INDEX hospital_register_activity ON welmity_admin.audit(module,target,created_at DESC) WHERE module IN ('hospitals','hospital-credentials');

CREATE TABLE welmity_network.site_detail(
 id uuid PRIMARY KEY REFERENCES welmity_network.identity_state(id),
 hospital_type varchar(100),source_lead uuid UNIQUE,
 clinical jsonb NOT NULL DEFAULT '[]' CHECK(jsonb_typeof(clinical)='array' AND jsonb_array_length(clinical)<=60),
 capacity jsonb NOT NULL DEFAULT '{}' CHECK(jsonb_typeof(capacity)='object'),
 international jsonb NOT NULL DEFAULT '{}' CHECK(jsonb_typeof(international)='object'),
 requirements text[] NOT NULL DEFAULT '{}' CHECK(cardinality(requirements)<=20),
 required_credentials text[] NOT NULL DEFAULT '{}' CHECK(cardinality(required_credentials)<=20),
 decision varchar(500), evidence varchar(180), revision bigint NOT NULL DEFAULT 1
);
CREATE TABLE welmity_network.site_contact(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),provider uuid NOT NULL REFERENCES welmity_network.identity_state(id),
 contact uuid NOT NULL, designation varchar(120) NOT NULL, category varchar(100) NOT NULL,
 responsibilities varchar(600) NOT NULL,active boolean NOT NULL DEFAULT true,revision bigint NOT NULL DEFAULT 1
);
-- No delete dependency on CRM or Directory retention. Expired/removed contacts disappear on join.
CREATE UNIQUE INDEX site_contact_current ON welmity_network.site_contact(provider,contact) WHERE active;
ALTER TABLE welmity_network.site_detail ENABLE ROW LEVEL SECURITY;
ALTER TABLE welmity_network.site_contact ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON welmity_network.site_detail,welmity_network.site_contact FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;
CREATE TRIGGER site_revision BEFORE INSERT OR UPDATE OR DELETE ON welmity_network.site_detail FOR EACH ROW EXECUTE FUNCTION welmity_network.record_revision();
CREATE TRIGGER contact_revision BEFORE INSERT OR UPDATE OR DELETE ON welmity_network.site_contact FOR EACH ROW EXECUTE FUNCTION welmity_network.record_revision();

-- Session binding in addition to the application's live emsPolicy action and ID checks.
CREATE FUNCTION welmity_admin.site_actor() RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT u.id FROM welmity_admin.sessions s JOIN welmity_admin.users u ON u.id=s.user_id JOIN welmity_admin.roles r ON r.id=u.role_id
 WHERE s.token_hash=current_setting('welmity.register_session',true) AND s.expires_at>statement_timestamp()
 AND u.active AND NOT u.qa_account AND NOT u.must_change_password
$$;
REVOKE ALL ON FUNCTION welmity_admin.site_actor() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION welmity_admin.site_actor() TO welmity_admin_runtime;
CREATE VIEW welmity_admin.site_index WITH (security_barrier=true) AS
 SELECT i.id,i.hospital,i.registration,i.partnership,i.portal,i.listing,i.verification_hold,i.provenance,i.country,i.zone,i.jurisdiction,i.currency,i.postal_code,i.revision,
 d.hospital_type,d.source_lead,d.requirements,d.required_credentials,d.decision,d.evidence,
 array_remove(ARRAY[CASE WHEN i.country IS NULL THEN 'country' END,CASE WHEN i.zone IS NULL THEN 'zone' END,
 CASE WHEN btrim(h.address)='' THEN 'address' END,CASE WHEN btrim(h.description)='' THEN 'description' END,
 CASE WHEN 'specialties'=ANY(d.requirements) AND cardinality(h.specialty_slugs)=0 THEN 'specialties' END,
 CASE WHEN 'beds'=ANY(d.requirements) AND h.beds IS NULL THEN 'beds' END,
 CASE WHEN 'department'=ANY(d.requirements) AND d.clinical='[]' THEN 'department' END,
 CASE WHEN 'website'=ANY(d.requirements) AND h.website IS NULL THEN 'website' END,
 CASE WHEN 'operator'=ANY(d.requirements) AND NOT EXISTS(SELECT FROM welmity_network.relationship r WHERE r.site=h.slug AND r.role='operator' AND r.period @> current_date) THEN 'operator' END],NULL) missing
 FROM welmity_network.identity_state i JOIN welmity_admin.hospital_master h ON h.slug=i.hospital LEFT JOIN welmity_network.site_detail d ON d.id=i.id
 WHERE (SELECT welmity_admin.site_actor()) IS NOT NULL;
CREATE VIEW welmity_admin.site_sections WITH (security_barrier=true) AS SELECT id,clinical,capacity,international FROM welmity_network.site_detail WHERE (SELECT welmity_admin.site_actor()) IS NOT NULL;
CREATE VIEW welmity_admin.site_links WITH (security_barrier=true) AS
 SELECT r.id,r.site,r.role,r.organization,o.name,o.kind,o.country,o.jurisdiction,o.registry_key,lower(r.period) starts,upper(r.period) ends,r.period @> current_date current_link
 FROM welmity_network.relationship r JOIN welmity_network.organization o ON o.id=r.organization WHERE r.site IS NOT NULL AND (SELECT welmity_admin.site_actor()) IS NOT NULL;
CREATE VIEW welmity_admin.site_managers WITH (security_barrier=true) AS
 SELECT m.id,m.provider,m.employee,m.is_primary,lower(m.period) starts,upper(m.period) ends,m.period @> current_date current_link
 FROM welmity_network.manager_assignment m JOIN welmity_network.identity_state i ON i.id=m.provider WHERE i.hospital IS NOT NULL AND (SELECT welmity_admin.site_actor()) IS NOT NULL;
CREATE VIEW welmity_admin.site_contacts WITH (security_barrier=true) AS SELECT id,provider,contact,designation,category,responsibilities FROM welmity_network.site_contact WHERE active AND (SELECT welmity_admin.site_actor()) IS NOT NULL;

-- Preserve private profile and credential revisions; never expose raw snapshots through history.
CREATE FUNCTION welmity_network.capture_hospital() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE key_id uuid; seq bigint; data jsonb;
BEGIN
 IF TG_TABLE_NAME='hospital_master' THEN
  SELECT id INTO STRICT key_id FROM welmity_network.identity_state WHERE hospital=NEW.slug;
 ELSE key_id:=NEW.id; END IF;
 SELECT coalesce(max(revision),0)+1 INTO seq FROM welmity_network.journal WHERE relation_name=TG_TABLE_NAME AND record_id=key_id;
 IF seq=1 AND TG_OP='UPDATE' THEN
  INSERT INTO welmity_network.journal(relation_name,record_id,revision,snapshot) VALUES(TG_TABLE_NAME,key_id,1,to_jsonb(OLD));seq:=2;
 END IF;
 data:=to_jsonb(NEW);
 INSERT INTO welmity_network.journal(relation_name,record_id,revision,actor,snapshot) VALUES(TG_TABLE_NAME,key_id,seq,welmity_admin.site_actor(),data);
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION welmity_network.capture_hospital() FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;
CREATE TRIGGER site_snapshot AFTER INSERT OR UPDATE ON welmity_admin.hospital_master FOR EACH ROW EXECUTE FUNCTION welmity_network.capture_hospital();
CREATE TRIGGER site_snapshot AFTER INSERT OR UPDATE ON welmity_admin.hospital_credentials FOR EACH ROW EXECUTE FUNCTION welmity_network.capture_hospital();
CREATE VIEW welmity_admin.site_history WITH (security_barrier=true) AS
 SELECT relation_name,record_id,revision,actor,recorded_at,coalesce(snapshot->>'status',snapshot->>'onboarding',snapshot->>'registration',snapshot->>'decision') stage,
 snapshot->>'version' version,snapshot->>'provenance' provenance
 FROM welmity_network.journal WHERE relation_name IN ('hospital_master','hospital_credentials','identity_state','site_detail') AND (SELECT welmity_admin.site_actor()) IS NOT NULL;
REVOKE ALL ON welmity_admin.site_index,welmity_admin.site_sections,welmity_admin.site_links,welmity_admin.site_managers,welmity_admin.site_contacts,welmity_admin.site_history FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;
GRANT SELECT ON welmity_admin.site_index,welmity_admin.site_sections,welmity_admin.site_links,welmity_admin.site_managers,welmity_admin.site_contacts,welmity_admin.site_history TO welmity_admin_runtime;

CREATE FUNCTION welmity_admin.site_change(site_key text,expected bigint,op text,p jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE emp uuid:=welmity_admin.site_actor(); k uuid; org uuid; kind_key text; owner_role boolean; rights text[]; lim jsonb; verb text; span daterange;
BEGIN
 SELECT r.is_owner,CASE WHEN r.is_owner THEN r.permissions ELSE welmity_admin.employee_rights_v1(u.id,r.permissions) END INTO STRICT owner_role,rights
 FROM welmity_admin.users u JOIN welmity_admin.roles r ON r.id=u.role_id WHERE u.id=emp FOR SHARE OF u,r;
 verb:=CASE WHEN op='create' THEN 'create' WHEN op IN ('classify','verify','suspend','restore','correct','rules','hold','release') THEN 'verify' ELSE 'edit' END;
 IF NOT owner_role THEN
  lim:=welmity_admin.ems_limits_v1(emp,NULL)->'hospitals';
  IF (rights @> ARRAY['hospitals.read','hospitals.write'] AND (NOT 'pages.explicit'=ANY(rights) OR 'page:hospitals/hospitals.open'=ANY(rights))
   AND (('hospitals.'||verb)=ANY(rights) OR (NOT 'hospitals.selected'=ANY(rights) AND verb<>'verify' AND (lim->'operations') ? verb))
   AND (lim IS NULL OR (lim->>'active'='true' AND (lim->>'mode'='full' OR (verb<>'create' AND lim->>'mode'='assigned' AND (lim->'resources') ? site_key))))) IS NOT TRUE
   THEN RAISE EXCEPTION 'Site access denied' USING ERRCODE='42501'; END IF;
 END IF;
 SELECT id INTO STRICT k FROM welmity_network.identity_state WHERE hospital=site_key AND revision=expected FOR UPDATE;
 IF op='create' AND (expected<>1 OR EXISTS(SELECT FROM welmity_network.site_detail WHERE id=k) OR NOT EXISTS(SELECT FROM welmity_admin.hospital_master WHERE slug=site_key AND updated_by=emp AND version=1 AND xmin=pg_current_xact_id()::xid)) THEN RAISE EXCEPTION 'Invalid creation'; END IF;
 INSERT INTO welmity_network.site_detail(id,source_lead) SELECT k,CASE WHEN op='create' THEN (p->>'lead')::uuid END WHERE NOT EXISTS(SELECT FROM welmity_network.site_detail WHERE id=k);
 IF op IN ('create','general') THEN
  UPDATE welmity_network.site_detail SET hospital_type=nullif(p->>'hospital_type',''),revision=revision+1 WHERE id=k;
 ELSIF op IN ('clinical','capacity','international') THEN
  UPDATE welmity_network.site_detail SET clinical=CASE WHEN op='clinical' THEN p->'value' ELSE clinical END,
   capacity=CASE WHEN op='capacity' THEN p->'value' ELSE capacity END,international=CASE WHEN op='international' THEN p->'value' ELSE international END,revision=revision+1 WHERE id=k;
 ELSIF op='rules' THEN
  UPDATE welmity_network.site_detail SET requirements=ARRAY(SELECT jsonb_array_elements_text(p->'requirements')),required_credentials=ARRAY(SELECT jsonb_array_elements_text(p->'credentials')),revision=revision+1 WHERE id=k;
 ELSIF op IN ('classify','correct','suspend','restore','verify','submit','hold','release') THEN
  IF op='classify' AND nullif(btrim(p->>'evidence'),'') IS NULL THEN RAISE EXCEPTION 'Evidence required'; END IF;
  UPDATE welmity_network.site_detail SET decision=op||': '||coalesce(p->>'reason',''),evidence=CASE WHEN op='classify' THEN p->>'evidence' ELSE evidence END,revision=revision+1 WHERE id=k;
 ELSIF op IN ('relationship','manager') THEN
  span:=daterange((p->>'starts')::date,nullif(p->>'ends','')::date,'[)');
  IF op='manager' THEN
   INSERT INTO welmity_network.manager_assignment(provider,employee,is_primary,period) VALUES(k,(p->>'employee')::uuid,(p->>'primary')::boolean,span);
  ELSE
   kind_key:=p->>'kind';org:=nullif(p->>'organization','')::uuid;
   IF org IS NULL THEN
    INSERT INTO welmity_network.organization(kind,name,jurisdiction,country,registry_key) VALUES(kind_key,p->>'name',p->>'jurisdiction',p->>'country',nullif(p->>'registry_key','')) RETURNING id INTO org;
   ELSE
    PERFORM FROM welmity_network.organization o WHERE o.id=org AND o.kind=kind_key AND retired_at IS NULL AND (owner_role OR lim IS NULL OR lim->>'mode'='full' OR EXISTS(SELECT FROM welmity_network.relationship r WHERE r.organization=o.id AND (lim->'resources') ? r.site));
    IF NOT FOUND THEN RAISE EXCEPTION 'Organization unavailable'; END IF;
   END IF;
   INSERT INTO welmity_network.relationship(organization,kind,site,role,period) VALUES(org,kind_key,site_key,p->>'role',span);
  END IF;
 ELSIF op='endLink' THEN
  UPDATE welmity_network.relationship SET period=daterange(lower(period),(p->>'ends')::date),revision=revision+1 WHERE site=site_key AND id=(p->>'id')::uuid AND period @> ((p->>'ends')::date-1);
  IF NOT FOUND THEN RAISE EXCEPTION 'Invalid relationship end'; END IF;
 ELSIF op='endManager' THEN
  UPDATE welmity_network.manager_assignment SET period=daterange(lower(period),(p->>'ends')::date),revision=revision+1 WHERE provider=k AND id=(p->>'id')::uuid AND period @> ((p->>'ends')::date-1);
  IF NOT FOUND THEN RAISE EXCEPTION 'Invalid assignment end'; END IF;
 ELSIF op='contact' THEN
  INSERT INTO welmity_network.site_contact(provider,contact,designation,category,responsibilities) VALUES(k,(p->>'contact')::uuid,p->>'designation',p->>'category',p->>'responsibilities');
 ELSIF op='unlink' THEN
  UPDATE welmity_network.site_contact SET active=false,revision=revision+1 WHERE provider=k AND contact=(p->>'contact')::uuid AND active;
  IF NOT FOUND THEN RAISE EXCEPTION 'Missing link'; END IF;
 ELSE RAISE EXCEPTION 'Invalid operation'; END IF;
 UPDATE welmity_network.identity_state SET revision=revision+1,
  country=CASE WHEN op IN ('create','general') THEN nullif(p->>'country','') ELSE country END,
  jurisdiction=CASE WHEN op IN ('create','general') THEN nullif(p->>'jurisdiction','') ELSE jurisdiction END,
  postal_code=CASE WHEN op IN ('create','general') THEN nullif(p->>'postal_code','') ELSE postal_code END,
  zone=CASE WHEN op IN ('create','general') THEN nullif(p->>'zone','') ELSE zone END,
  currency=CASE WHEN op IN ('create','general') THEN nullif(p->>'currency','') ELSE currency END,
  provenance=CASE WHEN op='classify' THEN p->>'provenance' ELSE provenance END,
  verification_hold=CASE WHEN op='hold' THEN true WHEN op='release' THEN false ELSE verification_hold END,
  registration=CASE WHEN op IN ('create','correct') THEN 'draft' WHEN op='suspend' THEN 'suspended' WHEN op IN ('restore','submit') THEN 'submitted' WHEN op='verify' THEN 'registered' ELSE registration END
 WHERE id=k;
END $$;
REVOKE ALL ON FUNCTION welmity_admin.site_change(text,bigint,text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION welmity_admin.site_change(text,bigint,text,jsonb) TO welmity_admin_runtime;
COMMIT;