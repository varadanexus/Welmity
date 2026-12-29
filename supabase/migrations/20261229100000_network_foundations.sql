-- 183 / M03.2. Private extensions, never a second provider register.
BEGIN;
SET LOCAL search_path=pg_catalog,pg_temp;
SET LOCAL lock_timeout='5s';
DO $$ BEGIN
 PERFORM pg_advisory_xact_lock(784392636);
 IF current_user<>'postgres' OR session_user NOT IN ('postgres','cli_login_postgres') OR current_database()<>'postgres'
 OR inet_server_port() IS DISTINCT FROM 5432 OR pg_is_in_recovery()
 OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7709920285411005668'
 OR (SELECT count(*) FROM supabase_migrations.schema_migrations)<>182
 OR (SELECT max(version) FROM supabase_migrations.schema_migrations) IS DISTINCT FROM '20261229090000'
 OR (SELECT md5(string_agg(version,',' ORDER BY version)) FROM supabase_migrations.schema_migrations) IS DISTINCT FROM 'f4997ec83b6d6d4ef4c36140922d9f67'
 OR to_regnamespace('welmity_network') IS NOT NULL
 OR (SELECT count(*) FROM pg_class WHERE relnamespace='welmity_admin'::regnamespace AND relowner='postgres'::regrole
     AND relkind='r' AND relrowsecurity AND relname IN ('hospital_master','hospital_credentials','hospital_commercial',
     'doctor_master','doctor_credentials','doctor_affiliations','doctor_commercial','doctor_schedules'))<>8
 OR (SELECT count(*) FROM pg_class WHERE relnamespace='public'::regnamespace AND relowner='postgres'::regrole
     AND relkind='r' AND relrowsecurity AND relname IN ('welmity_providers','welmity_hospital_profiles','welmity_doctor_profiles'))<>3
 THEN RAISE EXCEPTION 'Network baseline mismatch'; END IF;
END $$;
LOCK TABLE welmity_admin.hospital_master,welmity_admin.doctor_master,public.welmity_providers IN SHARE ROW EXCLUSIVE MODE;
DO $$ BEGIN
 IF EXISTS(SELECT FROM public.welmity_providers) THEN RAISE EXCEPTION 'Reconcile public providers before cutover'; END IF;
END $$;
CREATE SCHEMA welmity_network AUTHORIZATION postgres;
REVOKE ALL ON SCHEMA welmity_network FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;

-- One operating site per legacy hospital slug. Preserve the existing FK graph and SELECT * contracts.
CREATE TABLE welmity_network.identity_state(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 hospital text UNIQUE REFERENCES welmity_admin.hospital_master(slug),
 doctor text UNIQUE REFERENCES welmity_admin.doctor_master(slug),
 CHECK(num_nonnulls(hospital,doctor)=1),
 provenance text NOT NULL DEFAULT 'unknown' CHECK(provenance IN ('unknown','genuine','synthetic','qa','duplicate_candidate','historical')),
 registration text NOT NULL DEFAULT 'unknown' CHECK(registration IN ('unknown','draft','submitted','registered','suspended','withdrawn','rejected')),
 verification_hold boolean NOT NULL DEFAULT false,
 partnership text NOT NULL DEFAULT 'unknown' CHECK(partnership IN ('unknown','none','pending','active','suspended','ended')),
 portal text NOT NULL DEFAULT 'disabled' CHECK(portal IN ('disabled','enabled','suspended','revoked')),
 listing text NOT NULL DEFAULT 'unreleased' CHECK(listing IN ('unreleased','approved','suspended','withdrawn')),
 consent_version integer CHECK(consent_version>0),
 country text CHECK(country ~ '^[A-Z]{2}$'), jurisdiction text CHECK(length(btrim(jurisdiction)) BETWEEN 1 AND 100),
 zone text, currency text CHECK(currency ~ '^[A-Z]{3}$'),
 address_lines text[] CHECK(cardinality(address_lines)<=5 AND octet_length(address_lines::text)<=2000),postal_code varchar(32),
 revision bigint NOT NULL DEFAULT 1 CHECK(revision>0),
 CHECK(listing<>'approved' OR consent_version IS NOT NULL)
);
CREATE INDEX network_review ON welmity_network.identity_state(provenance,id);
INSERT INTO welmity_network.identity_state(hospital) SELECT slug FROM welmity_admin.hospital_master;
INSERT INTO welmity_network.identity_state(doctor) SELECT slug FROM welmity_admin.doctor_master;
CREATE FUNCTION welmity_network.bind_master() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF TG_TABLE_NAME='hospital_master' THEN INSERT INTO welmity_network.identity_state(hospital) VALUES(NEW.slug);
 ELSE INSERT INTO welmity_network.identity_state(doctor) VALUES(NEW.slug); END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER network_bind AFTER INSERT ON welmity_admin.hospital_master FOR EACH ROW EXECUTE FUNCTION welmity_network.bind_master();
CREATE TRIGGER network_bind AFTER INSERT ON welmity_admin.doctor_master FOR EACH ROW EXECUTE FUNCTION welmity_network.bind_master();

CREATE TABLE welmity_network.organization(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), kind text NOT NULL CHECK(kind IN ('group','legal_entity')),
 name varchar(180) NOT NULL CHECK(btrim(name)<>''), jurisdiction varchar(100) NOT NULL CHECK(btrim(jurisdiction)<>''),
 country text NOT NULL CHECK(country ~ '^[A-Z]{2}$'), registry_key varchar(120), retired_at timestamptz,
 revision bigint NOT NULL DEFAULT 1, UNIQUE(jurisdiction,registry_key), UNIQUE(id,kind)
);
CREATE TABLE welmity_network.relationship(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization uuid NOT NULL, kind text NOT NULL,
 FOREIGN KEY(organization,kind) REFERENCES welmity_network.organization(id,kind),
 site text REFERENCES welmity_admin.hospital_master(slug), entity uuid,
 entity_kind text GENERATED ALWAYS AS ('legal_entity'::text) STORED,
 FOREIGN KEY(entity,entity_kind) REFERENCES welmity_network.organization(id,kind),
 role text NOT NULL CHECK(role IN ('group_member','operator','owner')),
 CHECK(num_nonnulls(site,entity)=1 AND organization IS DISTINCT FROM entity),
 CHECK((role='group_member' AND kind='group') OR (role='operator' AND kind='legal_entity' AND site IS NOT NULL) OR role='owner'),
 period daterange NOT NULL CHECK(NOT isempty(period) AND NOT lower_inf(period)),revision bigint NOT NULL DEFAULT 1
);
CREATE INDEX organization_edges ON welmity_network.relationship(organization,site);
CREATE INDEX site_edges ON welmity_network.relationship(site,role);
CREATE INDEX entity_edges ON welmity_network.relationship(entity,role) WHERE entity IS NOT NULL;

-- The authoritative credential retains issuer, number, reviewer and dates. Bind jurisdiction to exactly that revision.
CREATE TABLE welmity_network.registration_key(
 id uuid PRIMARY KEY REFERENCES welmity_admin.doctor_credentials(id), credential_version integer NOT NULL CHECK(credential_version>0),
 jurisdiction varchar(100) NOT NULL CHECK(btrim(jurisdiction)<>''),authority varchar(150) NOT NULL CHECK(btrim(authority)<>''),
 revision bigint NOT NULL DEFAULT 1
);
CREATE INDEX registration_authority ON welmity_network.registration_key(lower(btrim(jurisdiction)),lower(btrim(authority)));
CREATE INDEX network_registration_match ON welmity_admin.doctor_credentials(upper(btrim(reference)),doctor_slug) WHERE kind='Medical registration';
CREATE INDEX network_affiliation_lookup ON welmity_admin.doctor_affiliations(doctor_slug,hospital_slug,id);
CREATE INDEX network_branch_roster ON welmity_admin.doctor_affiliations(hospital_slug,id);

-- Scope is a reference to an existing appointment; no second appointment or roster.
CREATE TABLE welmity_network.affiliation_decision(
 id uuid PRIMARY KEY REFERENCES welmity_admin.doctor_affiliations(id), affiliation_version integer NOT NULL CHECK(affiliation_version>0),
 origin text NOT NULL CHECK(origin IN ('hospital','doctor','ems')),department varchar(150) NOT NULL CHECK(btrim(department)<>''),
 state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','confirmed','rejected','disputed','suspended','ended')),
 hospital_confirmation uuid,doctor_confirmation uuid,override_by uuid REFERENCES welmity_admin.users(id),
 evidence uuid,justification varchar(600),revision bigint NOT NULL DEFAULT 1,
 CHECK(hospital_confirmation IS DISTINCT FROM doctor_confirmation OR hospital_confirmation IS NULL),
 CHECK(num_nonnulls(override_by,evidence,justification) IN (0,3) AND (justification IS NULL OR length(btrim(justification))>=10)),
 CHECK(state<>'confirmed' OR (hospital_confirmation IS NOT NULL AND doctor_confirmation IS NOT NULL) OR override_by IS NOT NULL)
);
CREATE TABLE welmity_network.schedule_scope(
 id uuid PRIMARY KEY REFERENCES welmity_admin.doctor_schedules(id),affiliation uuid NOT NULL REFERENCES welmity_admin.doctor_affiliations(id),
 schedule_version integer NOT NULL CHECK(schedule_version>0), affiliation_version integer NOT NULL CHECK(affiliation_version>0), revision bigint NOT NULL DEFAULT 1
);
CREATE INDEX network_schedule_lookup ON welmity_network.schedule_scope(affiliation,id);

CREATE TABLE welmity_network.manager_assignment(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), provider uuid REFERENCES welmity_network.identity_state(id),
 organization uuid REFERENCES welmity_network.organization(id), CHECK(num_nonnulls(provider,organization)=1),
 employee uuid NOT NULL REFERENCES welmity_admin.users(id), is_primary boolean NOT NULL,
 period daterange NOT NULL CHECK(NOT isempty(period) AND NOT lower_inf(period)),revision bigint NOT NULL DEFAULT 1
);
CREATE INDEX assigned_network ON welmity_network.manager_assignment(employee,id);
CREATE INDEX provider_managers ON welmity_network.manager_assignment(provider,organization);

-- No passwords, shared session IDs, email matches or links to synthetic accounts.
CREATE TABLE welmity_network.principal(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), realm text NOT NULL CHECK(realm IN ('partner','doctor')),
 kind text NOT NULL CHECK(kind IN ('applicant','representative','professional')),
 provisioned_by uuid REFERENCES welmity_admin.users(id), doctor text REFERENCES welmity_admin.doctor_master(slug),
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','active','suspended','revoked')),
 revision bigint NOT NULL DEFAULT 1, UNIQUE(id,kind), UNIQUE(id,realm,kind),
 CHECK((kind='applicant' AND doctor IS NULL) OR
       (kind='representative' AND realm='partner' AND doctor IS NULL AND provisioned_by IS NOT NULL) OR
       (kind='professional' AND realm='doctor' AND doctor IS NOT NULL AND provisioned_by IS NOT NULL))
);
CREATE UNIQUE INDEX professional_link ON welmity_network.principal(doctor) WHERE doctor IS NOT NULL AND status<>'revoked';
CREATE TABLE welmity_network.membership(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), principal uuid NOT NULL,
 kind text GENERATED ALWAYS AS ('representative'::text) STORED,
 FOREIGN KEY(principal,kind) REFERENCES welmity_network.principal(id,kind),
 organization uuid REFERENCES welmity_network.organization(id), site text REFERENCES welmity_admin.hospital_master(slug),
 CHECK(num_nonnulls(organization,site)=1), provisioned_by uuid NOT NULL REFERENCES welmity_admin.users(id),
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','active','suspended','revoked')),
 expires_at timestamptz NOT NULL CHECK(isfinite(expires_at)),revision bigint NOT NULL DEFAULT 1
);
CREATE UNIQUE INDEX member_site ON welmity_network.membership(principal,site) WHERE site IS NOT NULL AND status<>'revoked';
CREATE UNIQUE INDEX member_org ON welmity_network.membership(principal,organization) WHERE organization IS NOT NULL AND status<>'revoked';
ALTER TABLE welmity_network.affiliation_decision
 ADD FOREIGN KEY(hospital_confirmation) REFERENCES welmity_network.membership(id),
 ADD FOREIGN KEY(doctor_confirmation) REFERENCES welmity_network.principal(id);
CREATE TABLE welmity_network.profile_claim(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),applicant uuid NOT NULL,
 realm text GENERATED ALWAYS AS ('doctor'::text) STORED,kind text GENERATED ALWAYS AS ('applicant'::text) STORED,
 FOREIGN KEY(applicant,realm,kind) REFERENCES welmity_network.principal(id,realm,kind),
 doctor text NOT NULL REFERENCES welmity_admin.doctor_master(slug),
 state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','disputed','accepted','rejected','withdrawn')),
 reviewed_by uuid REFERENCES welmity_admin.users(id), evidence uuid,revision bigint NOT NULL DEFAULT 1,
 CHECK(state NOT IN ('accepted','rejected') OR (reviewed_by IS NOT NULL AND evidence IS NOT NULL))
);
CREATE UNIQUE INDEX open_claim ON welmity_network.profile_claim(doctor,applicant) WHERE state IN ('pending','disputed');

-- Private revision journal: only new foundation data, never legacy payloads or files.
CREATE TABLE welmity_network.journal(
 relation_name text NOT NULL,record_id uuid NOT NULL,revision bigint NOT NULL,
 actor uuid REFERENCES welmity_admin.users(id), recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 snapshot jsonb NOT NULL,PRIMARY KEY(relation_name,record_id,revision)
);
CREATE FUNCTION welmity_network.record_revision() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE employee_id uuid;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Retain historical network rows'; END IF;
 IF TG_OP='UPDATE' AND (NEW.id<>OLD.id OR NEW.revision<>OLD.revision+1) OR TG_OP='INSERT' AND NEW.revision<>1 THEN
  RAISE EXCEPTION 'Network revision conflict' USING ERRCODE='40001'; END IF;
 SELECT u.id INTO employee_id FROM welmity_admin.sessions s JOIN welmity_admin.users u ON u.id=s.user_id
 WHERE s.token_hash=current_setting('welmity.register_session',true) AND s.expires_at>clock_timestamp()
 AND u.active AND NOT u.qa_account AND NOT u.must_change_password;
 IF TG_TABLE_NAME='identity_state' THEN
  IF TG_OP='UPDATE' AND (NEW.hospital IS DISTINCT FROM OLD.hospital OR NEW.doctor IS DISTINCT FROM OLD.doctor) THEN RAISE EXCEPTION 'Immutable provider identity'; END IF;
  IF NEW.zone IS NOT NULL AND NOT EXISTS(SELECT FROM pg_timezone_names WHERE name=NEW.zone) THEN RAISE EXCEPTION 'Invalid timezone'; END IF;
 ELSIF TG_TABLE_NAME='principal' THEN
  IF TG_OP='UPDATE' AND (OLD.status='revoked' OR (NEW.realm,NEW.kind,NEW.doctor,NEW.provisioned_by) IS DISTINCT FROM (OLD.realm,OLD.kind,OLD.doctor,OLD.provisioned_by)) THEN RAISE EXCEPTION 'Cannot repurpose account'; END IF;
  IF NEW.kind<>'applicant' AND (employee_id IS NULL OR (TG_OP='INSERT' AND NEW.provisioned_by<>employee_id)) THEN RAISE EXCEPTION 'EMS provisioning required'; END IF;
 ELSIF TG_TABLE_NAME='membership' THEN
  IF employee_id IS NULL OR (TG_OP='INSERT' AND NEW.provisioned_by<>employee_id) OR
    (TG_OP='UPDATE' AND (OLD.status='revoked' OR (NEW.principal,NEW.organization,NEW.site,NEW.provisioned_by) IS DISTINCT FROM (OLD.principal,OLD.organization,OLD.site,OLD.provisioned_by))) THEN RAISE EXCEPTION 'Invalid membership change'; END IF;
 ELSIF TG_TABLE_NAME='profile_claim' THEN
  IF TG_OP='UPDATE' AND (OLD.state IN ('accepted','rejected','withdrawn') OR (OLD.doctor,OLD.applicant) IS DISTINCT FROM (NEW.doctor,NEW.applicant)) THEN RAISE EXCEPTION 'Claim closed or target changed'; END IF;
  IF NEW.state IN ('accepted','rejected') AND NEW.reviewed_by IS DISTINCT FROM employee_id THEN RAISE EXCEPTION 'EMS review required'; END IF;
 ELSIF TG_TABLE_NAME='registration_key' THEN
  PERFORM FROM welmity_admin.doctor_credentials WHERE id=NEW.id AND version=NEW.credential_version AND kind='Medical registration' FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Invalid credential revision'; END IF;
 ELSIF TG_TABLE_NAME='schedule_scope' THEN
  PERFORM FROM welmity_admin.doctor_schedules s JOIN welmity_admin.doctor_affiliations a USING(doctor_slug)
   WHERE s.id=NEW.id AND a.id=NEW.affiliation AND s.version=NEW.schedule_version AND a.version=NEW.affiliation_version FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Schedule affiliation mismatch'; END IF;
 ELSIF TG_TABLE_NAME='affiliation_decision' THEN
  PERFORM FROM welmity_admin.doctor_affiliations a WHERE a.id=NEW.id AND a.version=NEW.affiliation_version
    AND (NEW.state<>'confirmed' OR a.status='confirmed') FOR SHARE;
  IF NOT FOUND OR (TG_OP='UPDATE' AND OLD.state='ended') THEN RAISE EXCEPTION 'Affiliation unavailable'; END IF;
  IF TG_OP='UPDATE' AND (NEW.affiliation_version,NEW.department) IS DISTINCT FROM (OLD.affiliation_version,OLD.department)
    AND (NEW.hospital_confirmation IS NOT NULL OR NEW.doctor_confirmation IS NOT NULL OR NEW.evidence=OLD.evidence)
    THEN RAISE EXCEPTION 'Reset confirmations before changing appointment'; END IF;
  IF NEW.state IN ('pending','confirmed') THEN
   IF NEW.hospital_confirmation IS NOT NULL THEN
    PERFORM FROM welmity_admin.doctor_affiliations a JOIN welmity_network.membership m ON m.site=a.hospital_slug
     JOIN welmity_network.principal p ON p.id=m.principal
     WHERE a.id=NEW.id AND m.id=NEW.hospital_confirmation AND m.status='active' AND m.expires_at>clock_timestamp()
      AND p.kind='representative' AND p.status='active' FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Branch confirmation unavailable'; END IF;
   END IF;
   IF NEW.doctor_confirmation IS NOT NULL THEN
    PERFORM FROM welmity_admin.doctor_affiliations a JOIN welmity_network.principal p ON p.doctor=a.doctor_slug
     WHERE a.id=NEW.id AND p.id=NEW.doctor_confirmation AND p.kind='professional' AND p.status='active' FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Doctor confirmation unavailable'; END IF;
   END IF;
  END IF;
  IF NEW.override_by IS NOT NULL AND NEW.override_by IS DISTINCT FROM employee_id THEN RAISE EXCEPTION 'Override requires EMS actor'; END IF;
 ELSIF TG_TABLE_NAME='relationship' THEN
  PERFORM pg_advisory_xact_lock(hashtextextended(coalesce(NEW.site,NEW.entity::text),183));
  IF EXISTS(SELECT FROM welmity_network.relationship r WHERE r.id<>NEW.id AND r.site IS NOT DISTINCT FROM NEW.site
    AND r.entity IS NOT DISTINCT FROM NEW.entity AND r.role=NEW.role AND (r.organization=NEW.organization OR NEW.role='operator')
    AND r.period && NEW.period) THEN RAISE EXCEPTION 'Overlapping operator or duplicate relationship'; END IF;
 ELSIF TG_TABLE_NAME='manager_assignment' THEN
  PERFORM pg_advisory_xact_lock(hashtextextended(coalesce(NEW.provider,NEW.organization)::text,184));
  IF NOT EXISTS(SELECT FROM welmity_admin.users WHERE id=NEW.employee AND active AND NOT qa_account) OR EXISTS(
    SELECT FROM welmity_network.manager_assignment m WHERE m.id<>NEW.id AND m.provider IS NOT DISTINCT FROM NEW.provider
     AND m.organization IS NOT DISTINCT FROM NEW.organization AND (m.employee=NEW.employee OR (m.is_primary AND NEW.is_primary)) AND m.period && NEW.period)
   THEN RAISE EXCEPTION 'Invalid or overlapping assignment'; END IF;
 END IF;
 INSERT INTO welmity_network.journal(relation_name,record_id,revision,actor,snapshot) VALUES(TG_TABLE_NAME,NEW.id,NEW.revision,employee_id,to_jsonb(NEW));
 RETURN NEW;
END $$;
INSERT INTO welmity_network.journal(relation_name,record_id,revision,snapshot)
 SELECT 'identity_state',id,revision,to_jsonb(s) FROM welmity_network.identity_state s;
DO $$ DECLARE rel text; BEGIN
 FOR rel IN SELECT relname FROM pg_class WHERE relnamespace='welmity_network'::regnamespace AND relkind='r' LOOP
  EXECUTE format('ALTER TABLE welmity_network.%I ENABLE ROW LEVEL SECURITY',rel);
  IF rel<>'journal' THEN
   EXECUTE format('CREATE TRIGGER network_revision BEFORE INSERT OR UPDATE OR DELETE ON welmity_network.%I FOR EACH ROW EXECUTE FUNCTION welmity_network.record_revision()',rel);
  END IF;
 END LOOP;
END $$;

-- Never match by name. Same registration on two masters blocks clearance, not intake.
CREATE FUNCTION welmity_network.registration_collision(credential uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
 SELECT EXISTS(SELECT FROM welmity_admin.doctor_credentials c
 JOIN welmity_network.registration_key k ON k.id=c.id AND k.credential_version=c.version
 JOIN welmity_admin.doctor_credentials other ON upper(btrim(other.reference))=upper(btrim(c.reference)) AND other.doctor_slug<>c.doctor_slug
 JOIN welmity_network.registration_key o ON o.id=other.id AND o.credential_version=other.version
 WHERE c.id=credential AND c.kind='Medical registration' AND other.kind='Medical registration'
 AND lower(btrim(o.jurisdiction))=lower(btrim(k.jurisdiction)) AND lower(btrim(o.authority))=lower(btrim(k.authority))
 AND other.status NOT IN ('rejected','archived'))
$$;
CREATE FUNCTION welmity_network.site_ready(site_slug text) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
 SELECT EXISTS(SELECT FROM welmity_network.identity_state s JOIN welmity_admin.hospital_master h ON h.slug=s.hospital
 WHERE h.slug=site_slug AND s.provenance='genuine' AND s.registration='registered' AND NOT s.verification_hold
 AND h.verified_version=h.version AND h.verified_at IS NOT NULL AND h.onboarding='approved'
 AND EXISTS(SELECT FROM welmity_admin.hospital_credentials c WHERE c.hospital_slug=h.slug AND c.status='confirmed'
 AND daterange(c.valid_from,c.expires_on,'[]') @> current_date))
$$;
CREATE FUNCTION welmity_network.doctor_ready(doctor_slug_key text) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
 SELECT EXISTS(SELECT FROM welmity_network.identity_state s JOIN welmity_admin.doctor_master d ON d.slug=s.doctor
 WHERE d.slug=doctor_slug_key AND s.provenance='genuine' AND s.registration='registered' AND NOT s.verification_hold
 AND d.verified_version=d.version AND d.verified_at IS NOT NULL AND d.onboarding='approved'
 AND EXISTS(SELECT FROM welmity_admin.doctor_credentials c JOIN welmity_network.registration_key k ON k.id=c.id AND k.credential_version=c.version
  WHERE c.doctor_slug=d.slug AND c.kind='Medical registration' AND c.status='confirmed' AND daterange(c.valid_from,c.expires_on,'[]') @> current_date
  AND NOT welmity_network.registration_collision(c.id))
 AND EXISTS(SELECT FROM welmity_admin.doctor_affiliations a JOIN welmity_network.affiliation_decision f ON f.id=a.id AND f.affiliation_version=a.version
  WHERE a.doctor_slug=d.slug AND a.status='confirmed' AND f.state='confirmed' AND daterange(a.starts_on,a.expires_on,'[]') @> current_date
  AND welmity_network.site_ready(a.hospital_slug)))
$$;
CREATE FUNCTION welmity_network.listable(family text,provider_key text) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
 SELECT CASE family WHEN 'doctor' THEN welmity_network.doctor_ready(provider_key) AND EXISTS(
  SELECT FROM welmity_admin.doctor_master d JOIN welmity_network.identity_state s ON s.doctor=d.slug
   WHERE d.slug=provider_key AND s.listing='approved' AND s.consent_version=d.version)
 WHEN 'hospital' THEN welmity_network.site_ready(provider_key) AND EXISTS(
  SELECT FROM welmity_admin.hospital_master h JOIN welmity_network.identity_state s ON s.hospital=h.slug
   WHERE h.slug=provider_key AND s.listing='approved' AND s.consent_version=h.version)
 ELSE false END
$$;
CREATE FUNCTION welmity_network.check_release() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF NEW.published AND NOT welmity_network.listable(NEW.kind,NEW.slug) THEN RAISE EXCEPTION 'Provider not cleared for release' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER network_release BEFORE INSERT OR UPDATE ON public.welmity_providers FOR EACH ROW EXECUTE FUNCTION welmity_network.check_release();
-- Stored policy calls this boolean only for the published public row. No private schema usage for clients.
CREATE FUNCTION welmity_network.released(family text,provider_key text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 SELECT EXISTS(SELECT FROM public.welmity_providers p WHERE p.kind=family AND p.slug=provider_key AND p.published AND p.verified_at IS NOT NULL
  AND welmity_network.listable(p.kind,p.slug)
  AND (p.kind<>'doctor' OR EXISTS(SELECT FROM public.welmity_doctor_profiles d WHERE d.slug=p.slug
   AND NOT EXISTS(SELECT FROM unnest(d.affiliation_slugs) AS link(site) WHERE NOT EXISTS(
    SELECT FROM welmity_admin.doctor_affiliations a JOIN welmity_network.affiliation_decision f ON f.id=a.id AND f.affiliation_version=a.version
    JOIN public.welmity_providers h ON h.slug=a.hospital_slug AND h.kind='hospital' AND h.published
    WHERE a.doctor_slug=p.slug AND a.hospital_slug=link.site AND a.status='confirmed' AND f.state='confirmed'
    AND daterange(a.starts_on,a.expires_on,'[]') @> current_date AND welmity_network.listable('hospital',link.site))))))
$$;
CREATE POLICY network_current ON public.welmity_providers AS RESTRICTIVE FOR SELECT TO anon,authenticated
 USING(welmity_network.released(kind,slug));

-- Only trusted EMS traffic. Legacy review remains necessary, never sufficient for a bilateral confirmation.
CREATE FUNCTION welmity_admin.network_override(target uuid,expected_version integer,expected_revision bigint,
 department_name text,evidence_ref uuid,reason text) RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE emp uuid; root boolean; rights text[]; lim jsonb; v bigint; a welmity_admin.doctor_affiliations%ROWTYPE;
BEGIN
 SELECT u.id,r.is_owner,CASE WHEN r.is_owner THEN r.permissions ELSE welmity_admin.employee_rights_v1(u.id,r.permissions) END
 INTO STRICT emp,root,rights FROM welmity_admin.sessions s JOIN welmity_admin.users u ON u.id=s.user_id JOIN welmity_admin.roles r ON r.id=u.role_id
 WHERE s.token_hash=current_setting('welmity.register_session',true) AND s.expires_at>clock_timestamp()
 AND u.active AND NOT u.must_change_password AND NOT u.qa_account FOR SHARE OF s,u,r;
 IF NOT root THEN
  lim:=welmity_admin.ems_limits_v1(emp,NULL)->'doctor-affiliations';
  IF (rights @> ARRAY['doctor-affiliations.read','doctor-affiliations.write','doctor-affiliations.verify','doctor-affiliations.selected']
      AND (NOT 'pages.explicit'=ANY(rights) OR 'page:doctors/doctor-affiliations.open'=ANY(rights))
      AND (lim IS NULL OR (lim->>'active'='true' AND (lim->>'mode'='full' OR (lim->>'mode'='assigned' AND (lim->'resources') ? target::text))))) IS NOT TRUE
  THEN RAISE EXCEPTION 'Affiliation review denied' USING ERRCODE='42501'; END IF;
 END IF;
 SELECT * INTO STRICT a FROM welmity_admin.doctor_affiliations WHERE id=target AND version=expected_version AND status='confirmed'
  AND daterange(starts_on,expires_on,'[]') @> current_date FOR UPDATE;
 IF evidence_ref IS NULL OR reason IS NULL OR expected_revision IS NULL OR expected_revision<0 THEN RAISE EXCEPTION 'Evidence and revision required'; END IF;
 IF expected_revision=0 THEN
  INSERT INTO welmity_network.affiliation_decision(id,affiliation_version,origin,department,state,override_by,evidence,justification)
   VALUES(target,a.version,'ems',department_name,'confirmed',emp,evidence_ref,btrim(reason)) RETURNING revision INTO v;
 ELSE
  UPDATE welmity_network.affiliation_decision SET revision=revision+1,affiliation_version=a.version,department=department_name,
   state='confirmed',override_by=emp,evidence=evidence_ref,justification=btrim(reason),hospital_confirmation=NULL,doctor_confirmation=NULL
   WHERE id=target AND revision=expected_revision AND state<>'ended' RETURNING revision INTO STRICT v;
 END IF;
 INSERT INTO welmity_admin.audit(actor_id,module,action,target) VALUES(emp,'doctor-affiliations','network_override',a.id::text);
 RETURN v;
END $$;
REVOKE ALL ON ALL TABLES IN SCHEMA welmity_network FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA welmity_network FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime;
GRANT EXECUTE ON FUNCTION welmity_network.released(text,text) TO anon,authenticated;
REVOKE ALL ON FUNCTION welmity_admin.network_override(uuid,integer,bigint,text,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION welmity_admin.network_override(uuid,integer,bigint,text,uuid,text) TO welmity_admin_runtime;
COMMIT;