-- M03.5.5. WELMITY gokdkwtgudroxvkmibmn only.
begin;
set local search_path=pg_catalog,pg_temp;
set local lock_timeout='5s';
do $$ begin
 perform pg_advisory_xact_lock(784392636);
 if current_user<>'postgres' or session_user not in ('postgres','cli_login_postgres') or current_database()<>'postgres'
 or inet_server_port() is distinct from 5432 or pg_is_in_recovery()
 or (select system_identifier::text from pg_control_system()) is distinct from '7709920285411005668'
 or (select count(*) from supabase_migrations.schema_migrations)<>187
 or (select max(version) from supabase_migrations.schema_migrations) is distinct from '20261230100000'
 or (select md5(string_agg(version,',' order by version)) from supabase_migrations.schema_migrations) is distinct from '6243018d58ff60ae4224c54627d4b29b'
 then raise exception 'Provider baseline mismatch'; end if;
end $$;


-- Existing records keep unknown values. Preserve the guarded write path and existing ACLs.
alter table welmity_network.site_detail add column registration_source varchar(60);
alter table welmity_network.organization add column registration_type varchar(100);
alter table welmity_network.site_contact add column department varchar(100);
CREATE OR REPLACE VIEW welmity_admin.site_index WITH (security_barrier=true) AS
 SELECT i.id,i.hospital,i.registration,i.partnership,i.portal,i.listing,i.verification_hold,i.provenance,i.country,i.zone,i.jurisdiction,i.currency,i.postal_code,i.revision,
 d.hospital_type,d.source_lead,d.requirements,d.required_credentials,d.decision,d.evidence,
 array_remove(ARRAY[CASE WHEN i.country IS NULL THEN 'country' END,CASE WHEN i.zone IS NULL THEN 'zone' END,
 CASE WHEN btrim(h.address)='' THEN 'address' END,CASE WHEN btrim(h.description)='' THEN 'description' END,
 CASE WHEN 'specialties'=ANY(d.requirements) AND cardinality(h.specialty_slugs)=0 THEN 'specialties' END,
 CASE WHEN 'beds'=ANY(d.requirements) AND h.beds IS NULL THEN 'beds' END,
 CASE WHEN 'department'=ANY(d.requirements) AND d.clinical='[]' THEN 'department' END,
 CASE WHEN 'website'=ANY(d.requirements) AND h.website IS NULL THEN 'website' END,
 CASE WHEN 'operator'=ANY(d.requirements) AND NOT EXISTS(SELECT FROM welmity_network.relationship r WHERE r.site=h.slug AND r.role='operator' AND r.period @> current_date) THEN 'operator' END],NULL) missing,d.registration_source
 FROM welmity_network.identity_state i JOIN welmity_admin.hospital_master h ON h.slug=i.hospital LEFT JOIN welmity_network.site_detail d ON d.id=i.id
 WHERE (SELECT welmity_admin.site_actor()) IS NOT NULL;
CREATE OR REPLACE VIEW welmity_admin.site_links WITH (security_barrier=true) AS
 SELECT r.id,r.site,r.role,r.organization,o.name,o.kind,o.country,o.jurisdiction,o.registry_key,lower(r.period) starts,upper(r.period) ends,r.period @> current_date current_link,o.registration_type
 FROM welmity_network.relationship r JOIN welmity_network.organization o ON o.id=r.organization WHERE r.site IS NOT NULL AND (SELECT welmity_admin.site_actor()) IS NOT NULL;
CREATE OR REPLACE VIEW welmity_admin.site_contacts WITH (security_barrier=true) AS SELECT id,provider,contact,designation,category,responsibilities,department FROM welmity_network.site_contact WHERE active AND (SELECT welmity_admin.site_actor()) IS NOT NULL;
-- Return changed field names only. Never expose private snapshots or evidence.
CREATE OR REPLACE VIEW welmity_admin.site_history WITH (security_barrier=true) AS
 SELECT relation_name,record_id,revision,actor,recorded_at,coalesce(snapshot->>'status',snapshot->>'onboarding',snapshot->>'registration',snapshot->>'decision') stage,
 snapshot->>'version' version,snapshot->>'provenance' provenance,
 ARRAY(SELECT k FROM jsonb_object_keys(snapshot) k WHERE k IN ('name','address','city','state','website','branch_name','description','beds','icu_beds','facilities','specialty_slugs','registration','provenance','country','postal_code','zone','currency','jurisdiction','verification_hold','verified_version','hospital_type','clinical','capacity','international','requirements','required_credentials','decision','registration_source','category','issued_on','expires_on','status') AND (snapshot->k) IS DISTINCT FROM (SELECT prev.snapshot->k FROM welmity_network.journal prev WHERE prev.relation_name=journal.relation_name AND prev.record_id=journal.record_id AND prev.revision=journal.revision-1) ORDER BY k) changed_fields
 FROM welmity_network.journal WHERE relation_name IN ('hospital_master','hospital_credentials','identity_state','site_detail') AND (SELECT welmity_admin.site_actor()) IS NOT NULL;
CREATE OR REPLACE FUNCTION welmity_admin.site_change(site_key text,expected bigint,op text,p jsonb) RETURNS void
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
 INSERT INTO welmity_network.site_detail(id,registration_source,source_lead) SELECT k,CASE WHEN op='create' THEN CASE WHEN p->>'lead' IS NOT NULL THEN 'Qualified hospital enquiry' WHEN p->>'intake'='import' THEN 'CSV import' ELSE 'EMS registration' END END,CASE WHEN op='create' THEN (p->>'lead')::uuid END WHERE NOT EXISTS(SELECT FROM welmity_network.site_detail WHERE id=k);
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
    INSERT INTO welmity_network.organization(kind,name,jurisdiction,country,registration_type,registry_key) VALUES(kind_key,p->>'name',p->>'jurisdiction',p->>'country',nullif(p->>'registration_type',''),nullif(p->>'registry_key','')) RETURNING id INTO org;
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
  INSERT INTO welmity_network.site_contact(provider,contact,designation,category,department,responsibilities) VALUES(k,(p->>'contact')::uuid,p->>'designation',p->>'category',nullif(p->>'department',''),p->>'responsibilities');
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

commit;
