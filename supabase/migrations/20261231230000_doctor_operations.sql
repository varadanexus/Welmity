begin;
set local search_path=pg_catalog,pg_temp;
set local lock_timeout='5s';
set local statement_timeout='8s';
do $$ declare f text:=pg_get_functiondef('welmity_admin.employee_grants_v1(uuid,text[],text[],boolean)'::regprocedure);
 anchor text:='welmity_admin.explicit_campaign_keys()'; limits text:=pg_get_functiondef('welmity_admin.ems_limits_v1(uuid,jsonb)'::regprocedure);
begin
 perform pg_advisory_xact_lock(784392613);
 if current_user<>'postgres' or session_user not in ('postgres','cli_login_postgres') or current_database()<>'postgres'
 or inet_server_port() is distinct from 5432 or pg_is_in_recovery() or (select system_identifier::text from pg_control_system()) is distinct from '7709920285411005668'
 or (select count(*) from supabase_migrations.schema_migrations)<>199 or (select max(version) from supabase_migrations.schema_migrations)<>'20261231220000'
 or (select md5(string_agg(version,',' order by version)) from supabase_migrations.schema_migrations)<>'01786b8055e1c2bf768a710ef98e7b21'
 or md5(f) is distinct from '86b694c3bc138a70c6bab141fee93929' or cardinality(string_to_array(f,anchor))<>3 then raise exception 'Unexpected operations baseline'; end if;
 execute replace(f,anchor,anchor||$keys$||case when root then array['page:doctors/doctor-expertise.open','doctor-expertise.read','doctor-expertise.write','doctor-expertise.selected','doctor-expertise.edit','doctor-expertise.verify','doctor-expertise.history','doctor-credentials.history','doctor-credentials.identity','doctor-credentials.professional','doctor-credentials.suspend','doctor-affiliations.history','doctor-affiliations.hospital-side','doctor-affiliations.doctor-side','doctor-affiliations.override','doctor-affiliations.suspend','doctor-affiliations.terminate','doctor-schedules.history','doctor-schedules.suspend'] else array[]::text[] end$keys$);
 if md5(limits)<>'15bc5e829f9cc3ebfcccd99455118417' or cardinality(string_to_array(limits,'''doctor-credentials'',''doctor-affiliations'''))<>2 then raise exception 'Unexpected EMS scope';end if;
 execute replace(limits,'''doctor-credentials'',''doctor-affiliations''','''doctor-credentials'',''doctor-expertise'',''doctor-affiliations''');
end $$;

-- Preserve the existing UUID records, their status contracts and the public projection boundary.
alter table welmity_admin.doctor_credentials add column professional jsonb not null default '{}';
alter table welmity_admin.doctor_affiliations add column appointment jsonb not null default '{}';
alter table welmity_admin.doctor_schedules add column calendar jsonb not null default '{}';
create table welmity_admin.doctor_events(
 id uuid primary key default gen_random_uuid(),doctor text not null references welmity_admin.doctor_master(slug),
 area text not null check(area in ('doctor-credentials','doctor-affiliations','doctor-schedules','doctor-expertise')),
 target uuid,version int not null check(version>0),operation text not null,source text not null,reason text not null,
 evidence bigint references welmity_admin.doctor_files(id),snapshot jsonb not null,
 actor uuid not null default welmity_admin.site_actor() references welmity_admin.users,created_at timestamptz not null default now());
create index doctor_event_history on welmity_admin.doctor_events(doctor,area,created_at desc,id desc);
create unique index doctor_side_revision on welmity_admin.doctor_events(target,version,operation) where operation in ('hospital-side','doctor-side');
alter table welmity_admin.doctor_events enable row level security;
revoke all on welmity_admin.doctor_events from public,anon,authenticated,service_role;
grant select,insert on welmity_admin.doctor_events to welmity_admin_runtime;
create policy staff_read on welmity_admin.doctor_events for select to welmity_admin_runtime using ((select welmity_admin.site_actor()) is not null);
create policy staff_insert on welmity_admin.doctor_events for insert to welmity_admin_runtime with check(actor=(select welmity_admin.site_actor()));

-- No fabricated portal principals. The EMS pair consists of two independently recorded,
-- version-bound evidence events. Portal membership and override paths remain separate.
alter table welmity_network.affiliation_decision add column hospital_record uuid references welmity_admin.doctor_events,
 add column doctor_record uuid references welmity_admin.doctor_events,
 drop constraint affiliation_decision_check2,
 add constraint appointment_confirmation_required check(state<>'confirmed' or (hospital_confirmation is not null and doctor_confirmation is not null) or override_by is not null or (hospital_record is not null and doctor_record is not null and hospital_record<>doctor_record));
create function welmity_admin.validate_side_records() returns trigger language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
begin
 if new.hospital_record is not null or new.doctor_record is not null then
  if new.origin<>'ems' or new.override_by is not null or not exists(
   select from welmity_admin.doctor_events h join welmity_admin.doctor_events d on d.target=h.target and d.version=h.version and d.doctor=h.doctor
   join welmity_admin.doctor_affiliations a on a.id=h.target and a.doctor_slug=h.doctor and a.version=h.version
   where h.id=new.hospital_record and d.id=new.doctor_record and h.operation='hospital-side' and d.operation='doctor-side'
   and h.target=new.id and h.version=new.affiliation_version and h.evidence<>d.evidence and h.actor<>d.actor
   and h.snapshot->>'department'=new.department and d.snapshot->>'department'=new.department) then raise exception 'Invalid bilateral evidence';end if;
 end if;
 return new;
end $$;
create trigger check_side_records before insert or update on welmity_network.affiliation_decision for each row execute function welmity_admin.validate_side_records();

create function welmity_admin.doctor_event_bind() returns trigger language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare a welmity_admin.doctor_affiliations%rowtype; c welmity_admin.doctor_credentials%rowtype; s welmity_admin.doctor_schedules%rowtype;
 h uuid; d uuid; v bigint; st text;
begin
 if new.actor is distinct from welmity_admin.site_actor() or new.actor is null then raise insufficient_privilege; end if;
 if new.evidence is not null and not exists(select from welmity_admin.doctor_files where id=new.evidence and verified is not null and doctor=new.doctor and category<>'Profile photo') then raise exception 'Evidence unavailable';end if;
 if new.operation in ('identity','verify','professional','hospital-side','doctor-side','override') and (new.evidence is null or btrim(new.source)='' or length(btrim(new.reason))<10) then raise exception 'Review source and evidence required';end if;
 if new.operation='identity' then
  update welmity_network.identity_state set registration='registered',provenance='genuine',revision=revision+1 where doctor=new.doctor and provenance in ('unknown','genuine') and registration='submitted' and not verification_hold
   and exists(select from welmity_admin.doctor_master where slug=new.doctor and version=new.version and onboarding='submitted');
  if not found then raise exception 'Identity not ready';end if;
 elsif new.area='doctor-credentials' and new.target is not null then
  select * into strict c from welmity_admin.doctor_credentials where id=new.target and doctor_slug=new.doctor and version=new.version;
  if c.kind='Medical registration' then
   update welmity_network.registration_key set credential_version=c.version,jurisdiction=c.professional->>'jurisdiction',authority=c.issuer,revision=revision+1 where id=c.id;
   if not found then insert into welmity_network.registration_key(id,credential_version,jurisdiction,authority) values(c.id,c.version,c.professional->>'jurisdiction',c.issuer);end if;
  end if;
 elsif new.area='doctor-affiliations' then
  select * into strict a from welmity_admin.doctor_affiliations where id=new.target and doctor_slug=new.doctor and version=new.version;
  if new.operation in ('hospital-side','doctor-side') then return new;end if;
  st:=case when a.status='confirmed' then 'confirmed' when a.appointment->>'state' in ('rejected','suspended','ended','disputed') then a.appointment->>'state' else 'pending' end;
  if st='confirmed' then
   if not welmity_network.site_ready(a.hospital_slug) or not exists(select from welmity_network.identity_state where doctor=new.doctor and provenance='genuine' and registration='registered' and not verification_hold) then raise exception 'Network eligibility changed';end if;
   if new.operation='override' then
    select revision into v from welmity_network.affiliation_decision where id=a.id;
    perform welmity_admin.network_override(a.id,a.version,coalesce(v,0),a.appointment->>'department',new.id,new.reason);return new;
   end if;
   select id into strict h from welmity_admin.doctor_events where target=a.id and version=a.version and operation='hospital-side';
   select id into strict d from welmity_admin.doctor_events where target=a.id and version=a.version and operation='doctor-side';
  end if;
  update welmity_network.affiliation_decision set affiliation_version=a.version,revision=revision+1,department=a.appointment->>'department',state=st,origin='ems',
   override_by=null,evidence=null,justification=null,hospital_confirmation=null,doctor_confirmation=null,hospital_record=h,doctor_record=d where id=a.id;
  if not found then insert into welmity_network.affiliation_decision(id,affiliation_version,department,state,origin,hospital_record,doctor_record) values(a.id,a.version,a.appointment->>'department',st,'ems',h,d);end if;
 elsif new.area='doctor-schedules' then
  select * into strict s from welmity_admin.doctor_schedules where id=new.target and doctor_slug=new.doctor and version=new.version;
  if new.operation in ('suspend','archive') then return new;end if;
  update welmity_network.schedule_scope set schedule_version=s.version,affiliation=(s.calendar->>'affiliation')::uuid,affiliation_version=(s.calendar->>'affiliationVersion')::int,revision=revision+1 where id=s.id;
  if not found then insert into welmity_network.schedule_scope(id,schedule_version,affiliation,affiliation_version) values(s.id,s.version,(s.calendar->>'affiliation')::uuid,(s.calendar->>'affiliationVersion')::int);end if;
 end if;
 return new;
end $$;
create trigger bind_operation after insert on welmity_admin.doctor_events for each row execute function welmity_admin.doctor_event_bind();
revoke all on function welmity_admin.validate_side_records(),welmity_admin.doctor_event_bind() from public,anon,authenticated,service_role,welmity_admin_runtime;

create function welmity_admin.clinician_checks_v1() returns table(doctor text,eligible boolean,licensed boolean) language sql stable security definer set search_path=pg_catalog,pg_temp as $$ select n.doctor,welmity_network.doctor_ready(n.doctor) eligible,
 exists(select from welmity_admin.doctor_credentials c join welmity_network.registration_key k on k.id=c.id and k.credential_version=c.version where c.doctor_slug=n.doctor and c.kind='Medical registration' and c.status='confirmed' and daterange(c.valid_from,c.expires_on,'[]') @> current_date and not welmity_network.registration_collision(c.id)) licensed
 from welmity_network.identity_state n where n.doctor is not null and (select welmity_admin.site_actor()) is not null $$;
create function welmity_admin.clinical_sites_v1() returns table(hospital text,ready boolean) language sql stable security definer set search_path=pg_catalog,pg_temp as $$ select n.hospital,welmity_network.site_ready(n.hospital) from welmity_network.identity_state n where n.hospital is not null and (select welmity_admin.site_actor()) is not null $$;
revoke all on function welmity_admin.clinician_checks_v1(),welmity_admin.clinical_sites_v1() from public,anon,authenticated,service_role;
grant execute on function welmity_admin.clinician_checks_v1(),welmity_admin.clinical_sites_v1() to welmity_admin_runtime;
create view welmity_admin.clinician_checks as select * from welmity_admin.clinician_checks_v1();
create view welmity_admin.clinical_sites as select * from welmity_admin.clinical_sites_v1();
revoke all on welmity_admin.clinician_checks,welmity_admin.clinical_sites from public,anon,authenticated,service_role;
grant select on welmity_admin.clinician_checks,welmity_admin.clinical_sites to welmity_admin_runtime;
create or replace function welmity_admin.doctor_submission() returns trigger language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
begin
 if new.actor is distinct from welmity_admin.site_actor() or not exists(select from welmity_admin.doctor_master where slug=new.doctor and version=new.version and updated_by=new.actor) then raise insufficient_privilege;end if;
 if new.event<>'Clinical claims' then
  update welmity_network.identity_state set registration=case when new.event='Submitted' then 'submitted' else 'draft' end,revision=revision+1 where doctor=new.doctor and registration in ('unknown','draft','submitted');
 end if;
 return new;
end $$;
commit;