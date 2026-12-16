-- WELMITY doctor management; review before applying. No live patient data.
create table welmity_admin.doctor_master (
 slug text primary key check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug)<=100),
 name text not null check(length(name) between 1 and 150), city text not null, state text not null default '',
 designation text not null default '', qualifications text not null default '', experience_years integer check(experience_years between 0 and 100),
 description text not null, specialty_slugs text[] not null default '{}', clinical_expertise text not null default '', languages text not null default '', website text,
 onboarding text not null default 'draft' check(onboarding in ('draft','submitted','under_review','approved')),
 version integer not null default 1 check(version>=1), verified_version integer, verified_at timestamptz, verified_by uuid references welmity_admin.users(id), verification_note text not null default '', published_version integer,
 updated_at timestamptz not null default now(), updated_by uuid references welmity_admin.users(id),
 check(verified_version is null or verified_version=version), check(published_version is null or published_version<=version),
 check((verified_version is null and verified_at is null and verified_by is null) or (verified_version is not null and verified_at is not null and verified_by is not null))
);
create table welmity_admin.doctor_credentials (id uuid primary key default gen_random_uuid(), doctor_slug text not null references welmity_admin.doctor_master(slug), version integer not null default 1 check(version>=1), updated_at timestamptz not null default now(), updated_by uuid not null references welmity_admin.users(id),
 kind text not null check(kind in ('Medical registration','Degree','Fellowship','Certification','Other credential')), issuer text not null, reference text not null, evidence_ref text not null,
 valid_from date, expires_on date, check(valid_from is null or expires_on is null or expires_on>=valid_from), status text not null default 'pending' check(status in ('pending','confirmed','rejected','archived')), reviewed_by uuid references welmity_admin.users(id), reviewed_at timestamptz, check(status <> 'confirmed' or (reviewed_by is not null and reviewed_at is not null)));
create table welmity_admin.doctor_affiliations (id uuid primary key default gen_random_uuid(), doctor_slug text not null references welmity_admin.doctor_master(slug), version integer not null default 1 check(version>=1), updated_at timestamptz not null default now(), updated_by uuid not null references welmity_admin.users(id),
 hospital_slug text not null references welmity_admin.hospital_master(slug), designation text not null, evidence_ref text not null,
 starts_on date, expires_on date, check(starts_on is null or expires_on is null or expires_on>=starts_on), status text not null default 'pending' check(status in ('pending','confirmed','rejected','archived')), reviewed_by uuid references welmity_admin.users(id), reviewed_at timestamptz, check(status <> 'confirmed' or (reviewed_by is not null and reviewed_at is not null)));
create table welmity_admin.doctor_schedules (id uuid primary key default gen_random_uuid(), doctor_slug text not null references welmity_admin.doctor_master(slug), version integer not null default 1 check(version>=1), updated_at timestamptz not null default now(), updated_by uuid not null references welmity_admin.users(id),
 mode text not null check(mode in ('In person','Online')), day text not null check(day in ('Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday')),
 start_time time not null, end_time time not null, duration_minutes integer not null check(duration_minutes between 5 and 240), notes text not null default '',
 status text not null check(status in ('draft','active','archived')), check(end_time>start_time and extract(epoch from end_time-start_time)>=duration_minutes*60));
create table welmity_admin.doctor_commercial (id uuid primary key default gen_random_uuid(), doctor_slug text not null references welmity_admin.doctor_master(slug), version integer not null default 1 check(version>=1), updated_at timestamptz not null default now(), updated_by uuid not null references welmity_admin.users(id),
 title text not null, currency text not null check(currency in ('INR','USD','EUR','GBP','AED','OMR')), consultation_fee numeric(12,2) check(consultation_fee between 0 and 100000000),
 commission_percent numeric(7,4) check(commission_percent between 0 and 100), agreement_ref text not null default '', starts_on date, expires_on date, payment_terms text not null default '',
 status text not null check(status in ('draft','active','expired','archived')), check(starts_on is null or expires_on is null or expires_on>=starts_on));
insert into welmity_admin.doctor_master(slug,name,city,description,website,specialty_slugs,published_version) select slug,name,city,description,website,specialty_slugs,case when published then 1 else null end from public.welmity_providers where kind='doctor';
alter table welmity_admin.doctor_master enable row level security;
revoke all on welmity_admin.doctor_master from public,anon,authenticated;
grant select,insert,update on welmity_admin.doctor_master to welmity_admin_runtime;
create policy runtime_read on welmity_admin.doctor_master for select to welmity_admin_runtime using(true);
create policy runtime_insert on welmity_admin.doctor_master for insert to welmity_admin_runtime with check(true);
create policy runtime_update on welmity_admin.doctor_master for update to welmity_admin_runtime using(true) with check(true);
alter table welmity_admin.doctor_credentials enable row level security;
revoke all on welmity_admin.doctor_credentials from public,anon,authenticated;
grant select,insert,update on welmity_admin.doctor_credentials to welmity_admin_runtime;
create policy runtime_read on welmity_admin.doctor_credentials for select to welmity_admin_runtime using(true);
create policy runtime_insert on welmity_admin.doctor_credentials for insert to welmity_admin_runtime with check(true);
create policy runtime_update on welmity_admin.doctor_credentials for update to welmity_admin_runtime using(true) with check(true);
create index doctor_credentials_doctor on welmity_admin.doctor_credentials(doctor_slug);
alter table welmity_admin.doctor_affiliations enable row level security;
revoke all on welmity_admin.doctor_affiliations from public,anon,authenticated;
grant select,insert,update on welmity_admin.doctor_affiliations to welmity_admin_runtime;
create policy runtime_read on welmity_admin.doctor_affiliations for select to welmity_admin_runtime using(true);
create policy runtime_insert on welmity_admin.doctor_affiliations for insert to welmity_admin_runtime with check(true);
create policy runtime_update on welmity_admin.doctor_affiliations for update to welmity_admin_runtime using(true) with check(true);
create index doctor_affiliations_doctor on welmity_admin.doctor_affiliations(doctor_slug);
alter table welmity_admin.doctor_schedules enable row level security;
revoke all on welmity_admin.doctor_schedules from public,anon,authenticated;
grant select,insert,update on welmity_admin.doctor_schedules to welmity_admin_runtime;
create policy runtime_read on welmity_admin.doctor_schedules for select to welmity_admin_runtime using(true);
create policy runtime_insert on welmity_admin.doctor_schedules for insert to welmity_admin_runtime with check(true);
create policy runtime_update on welmity_admin.doctor_schedules for update to welmity_admin_runtime using(true) with check(true);
create index doctor_schedules_doctor on welmity_admin.doctor_schedules(doctor_slug);
alter table welmity_admin.doctor_commercial enable row level security;
revoke all on welmity_admin.doctor_commercial from public,anon,authenticated;
grant select,insert,update on welmity_admin.doctor_commercial to welmity_admin_runtime;
create policy runtime_read on welmity_admin.doctor_commercial for select to welmity_admin_runtime using(true);
create policy runtime_insert on welmity_admin.doctor_commercial for insert to welmity_admin_runtime with check(true);
create policy runtime_update on welmity_admin.doctor_commercial for update to welmity_admin_runtime using(true) with check(true);
create index doctor_commercial_doctor on welmity_admin.doctor_commercial(doctor_slug);
create table public.welmity_doctor_profiles (slug text primary key references public.welmity_providers(slug), state text not null default '', designation text not null default '', qualifications text not null default '', experience_years integer, clinical_expertise text not null default '', languages text not null default '', affiliation_slugs text[] not null default '{}');
alter table public.welmity_doctor_profiles enable row level security;
revoke all on public.welmity_doctor_profiles from public,anon,authenticated;
grant select on public.welmity_doctor_profiles to anon,authenticated;
grant select,insert,update on public.welmity_doctor_profiles to welmity_admin_runtime;
create policy public_read on public.welmity_doctor_profiles for select to anon,authenticated using(exists(select 1 from public.welmity_providers p where p.slug=welmity_doctor_profiles.slug and p.kind='doctor' and p.published and p.verified_at is not null));
create policy runtime_read on public.welmity_doctor_profiles for select to welmity_admin_runtime using(true);
create policy runtime_insert on public.welmity_doctor_profiles for insert to welmity_admin_runtime with check(current_setting('welmity.doctor_publish_gate',true)='on');
create policy runtime_update on public.welmity_doctor_profiles for update to welmity_admin_runtime using(current_setting('welmity.doctor_publish_gate',true)='on') with check(current_setting('welmity.doctor_publish_gate',true)='on');
-- Block the previous generic doctor editor from writing live listings. Trusted API sets the transaction-local gate after RBAC checks.
drop policy runtime_provider_insert on public.welmity_providers;
drop policy runtime_provider_update on public.welmity_providers;
create policy runtime_provider_insert on public.welmity_providers for insert to welmity_admin_runtime with check((kind='doctor' and current_setting('welmity.doctor_publish_gate',true)='on') or (kind='hospital' and current_setting('welmity.hospital_publish_gate',true)='on'));
create policy runtime_provider_update on public.welmity_providers for update to welmity_admin_runtime using((kind='doctor' and current_setting('welmity.doctor_publish_gate',true)='on') or (kind='hospital' and current_setting('welmity.hospital_publish_gate',true)='on')) with check((kind='doctor' and current_setting('welmity.doctor_publish_gate',true)='on') or (kind='hospital' and current_setting('welmity.hospital_publish_gate',true)='on'));
