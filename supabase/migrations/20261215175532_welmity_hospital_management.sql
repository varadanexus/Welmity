-- PROPOSAL: Welmity only. Apply after explicit approval; no patient data or file uploads.
-- Private master records and credentials never flow into public provider listings except
-- the explicitly selected public fields at the time an authorized publisher publishes.
create table welmity_admin.hospital_master (
 slug text primary key check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug)<=100),
 name text not null check(length(name) between 1 and 150),
 group_name text not null default '', branch_name text not null default '',
 city text not null, state text not null default '', address text not null default '',
 description text not null, website text, specialty_slugs text[] not null default '{}',
 beds integer check(beds between 0 and 100000), icu_beds integer check(icu_beds between 0 and 100000),
 facilities text not null default '', logo_ref text not null default '', photo_refs text not null default '',
 onboarding text not null default 'draft' check(onboarding in ('draft','submitted','under_review','approved','suspended')),
 version integer not null default 1 check(version>=1),
 verified_version integer, verified_at timestamptz, verified_by uuid references welmity_admin.users(id),
 verification_note text not null default '', published_version integer,
 updated_at timestamptz not null default now(), updated_by uuid references welmity_admin.users(id),
 check(icu_beds is null or beds is null or icu_beds<=beds),
 check(verified_version is null or verified_version=version),
 check((verified_version is null and verified_at is null and verified_by is null) or (verified_version is not null and verified_at is not null and verified_by is not null)),
 check(published_version is null or published_version<=version)
);
create table welmity_admin.hospital_credentials (
 id uuid primary key default gen_random_uuid(), hospital_slug text not null references welmity_admin.hospital_master(slug),
 kind text not null check(kind in ('Registration','NABH','JCI','Other accreditation','Other credential')),
 issuer text not null, reference text not null, evidence_ref text not null,
 valid_from date, expires_on date, status text not null default 'pending' check(status in ('pending','confirmed','rejected','archived')),
 reviewed_by uuid references welmity_admin.users(id), reviewed_at timestamptz,
 version integer not null default 1 check(version>=1), updated_at timestamptz not null default now(),
 check(valid_from is null or expires_on is null or expires_on>=valid_from),
 check(status <> 'confirmed' or (reviewed_by is not null and reviewed_at is not null))
);
create table welmity_admin.hospital_commercial (
 id uuid primary key default gen_random_uuid(), hospital_slug text not null references welmity_admin.hospital_master(slug),
 kind text not null check(kind in ('Business contact','Agreement','Rate schedule','Commission terms')),
 title text not null, contact_name text not null default '', contact_email text not null default '', contact_phone text not null default '',
 agreement_ref text not null default '', starts_on date, expires_on date,
 currency text not null default 'INR' check(currency in ('INR','USD','EUR','GBP','AED','OMR')),
 commission_percent numeric(7,4) check(commission_percent between 0 and 100),
 payment_terms text not null default '', negotiated_terms text not null default '',
 status text not null default 'draft' check(status in ('draft','active','expired','archived')),
 version integer not null default 1 check(version>=1), updated_at timestamptz not null default now(),
 updated_by uuid not null references welmity_admin.users(id),
 check(starts_on is null or expires_on is null or expires_on>=starts_on)
);
create index hospital_credentials_hospital on welmity_admin.hospital_credentials(hospital_slug,expires_on);
create index hospital_commercial_hospital on welmity_admin.hospital_commercial(hospital_slug,expires_on);
-- Import any pre-existing listings without changing them; require new credential review for future updates.
insert into welmity_admin.hospital_master(slug,name,city,description,website,specialty_slugs,onboarding,published_version)
select slug,name,city,description,website,specialty_slugs,'draft',case when published then 1 else null end
from public.welmity_providers where kind='hospital';
-- Existing public read policy remains unchanged. The runtime write policy is tightened below.
-- Private tables have no grants or policies for anonymous or Supabase Auth clients.
alter table welmity_admin.hospital_master enable row level security;
alter table welmity_admin.hospital_credentials enable row level security;
alter table welmity_admin.hospital_commercial enable row level security;
revoke all on welmity_admin.hospital_master,welmity_admin.hospital_credentials,welmity_admin.hospital_commercial from public,anon,authenticated;
grant select,insert,update on welmity_admin.hospital_master,welmity_admin.hospital_credentials,welmity_admin.hospital_commercial to welmity_admin_runtime;
create policy runtime_read on welmity_admin.hospital_master for select to welmity_admin_runtime using(true);
create policy runtime_insert on welmity_admin.hospital_master for insert to welmity_admin_runtime with check(true);
create policy runtime_update on welmity_admin.hospital_master for update to welmity_admin_runtime using(true) with check(true);
create policy runtime_read on welmity_admin.hospital_credentials for select to welmity_admin_runtime using(true);
create policy runtime_insert on welmity_admin.hospital_credentials for insert to welmity_admin_runtime with check(true);
create policy runtime_update on welmity_admin.hospital_credentials for update to welmity_admin_runtime using(true) with check(true);
create policy runtime_read on welmity_admin.hospital_commercial for select to welmity_admin_runtime using(true);
create policy runtime_insert on welmity_admin.hospital_commercial for insert to welmity_admin_runtime with check(true);
create policy runtime_update on welmity_admin.hospital_commercial for update to welmity_admin_runtime using(true) with check(true);
-- Staff-level authorization remains in the authenticated server API. New privileges default to owner only.
-- Only reviewed public profile fields in this snapshot. No commercial/contact/evidence references.
create table public.welmity_hospital_profiles (
 slug text primary key references public.welmity_providers(slug),
 group_name text not null default '', branch_name text not null default '',
 state text not null default '', address text not null default '',
 beds integer, icu_beds integer, facilities text not null default ''
);
alter table public.welmity_hospital_profiles enable row level security;
revoke all on public.welmity_hospital_profiles from public,anon,authenticated;
grant select on public.welmity_hospital_profiles to anon,authenticated;
grant select,insert,update on public.welmity_hospital_profiles to welmity_admin_runtime;
create policy published_profile_read on public.welmity_hospital_profiles for select to anon,authenticated using(exists(select 1 from public.welmity_providers p where p.slug=welmity_hospital_profiles.slug and p.kind='hospital' and p.published and p.verified_at is not null));
create policy runtime_read on public.welmity_hospital_profiles for select to welmity_admin_runtime using(true);
create policy runtime_insert on public.welmity_hospital_profiles for insert to welmity_admin_runtime with check(current_setting('welmity.hospital_publish_gate',true)='on');
create policy runtime_update on public.welmity_hospital_profiles for update to welmity_admin_runtime using(current_setting('welmity.hospital_publish_gate',true)='on') with check(current_setting('welmity.hospital_publish_gate',true)='on');

-- Stop prior deployment versions from bypassing the new hospital publishing workflow.
-- The trusted server sets this transaction-local flag only after current RBAC checks.
-- This is not isolation against a compromised database runtime credential.
drop policy "Welmity private runtime providers" on public.welmity_providers;
create policy runtime_provider_read on public.welmity_providers for select to welmity_admin_runtime using(true);
create policy runtime_provider_insert on public.welmity_providers for insert to welmity_admin_runtime with check(kind='doctor' or (kind='hospital' and current_setting('welmity.hospital_publish_gate',true)='on'));
create policy runtime_provider_update on public.welmity_providers for update to welmity_admin_runtime using(kind='doctor' or (kind='hospital' and current_setting('welmity.hospital_publish_gate',true)='on')) with check(kind='doctor' or (kind='hospital' and current_setting('welmity.hospital_publish_gate',true)='on'));
