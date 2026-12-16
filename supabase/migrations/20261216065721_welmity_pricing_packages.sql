-- Proposed Phase 2.4. Internal registers only. Apply after approval.
create table welmity_admin.treatment_pricing (
 id uuid primary key default gen_random_uuid(), title text not null check(length(title) between 1 and 150),
 treatment_slug text not null references public.welmity_care_guides(slug),
 hospital_slug text not null references welmity_admin.hospital_master(slug),
 currency text not null check(currency in ('INR','USD','EUR','GBP','AED','OMR')),
 cost_min numeric(12,2) not null check(cost_min>=0), cost_max numeric(12,2) not null check(cost_max>=cost_min),
 estimate_min numeric(12,2) not null check(estimate_min>=0), estimate_max numeric(12,2) not null check(estimate_max>=estimate_min),
 starts_on date, expires_on date, inclusions text not null default '', exclusions text not null default '',
 source_ref text not null default '', notes text not null default '',
 status text not null default 'draft' check(status in ('draft','active','archived')),
 version integer not null default 1 check(version>=1), updated_at timestamptz not null default now(), updated_by uuid references welmity_admin.users(id),
 check(starts_on is null or expires_on is null or starts_on<=expires_on),
 check(status<>'active' or (starts_on is not null and expires_on is not null and length(trim(source_ref))>0))
);
create table welmity_admin.service_packages (
 id uuid primary key default gen_random_uuid(), title text not null check(length(title) between 1 and 150),
 treatment_slug text references public.welmity_care_guides(slug), currency text not null default 'INR' check(currency in ('INR','USD','EUR','GBP','AED','OMR')),
 estimate_min numeric(12,2), estimate_max numeric(12,2),
 description text not null default '', inclusions text not null default '', exclusions text not null default '', terms text not null default '',
 starts_on date, expires_on date, status text not null default 'draft' check(status in ('draft','active','archived')),
 version integer not null default 1 check(version>=1), updated_at timestamptz not null default now(), updated_by uuid references welmity_admin.users(id),
 check((estimate_min is null and estimate_max is null) or (estimate_min is not null and estimate_max is not null and estimate_min>=0 and estimate_max>=estimate_min)),
 check(starts_on is null or expires_on is null or starts_on<=expires_on)
);
create index treatment_pricing_lookup on welmity_admin.treatment_pricing(treatment_slug,hospital_slug,expires_on);
create index service_packages_lookup on welmity_admin.service_packages(treatment_slug,status);
-- Preserve any older draft register records. No deletion and no public publishing.
insert into welmity_admin.service_packages(id,title,description,status,updated_at,updated_by)
select id,title,detail,case when status='archived' then 'archived' else 'draft' end,updated_at,updated_by from welmity_admin.records where module='packages';
alter table welmity_admin.treatment_pricing enable row level security;
alter table welmity_admin.service_packages enable row level security;
revoke all on welmity_admin.treatment_pricing,welmity_admin.service_packages from public,anon,authenticated;
grant select,insert,update on welmity_admin.treatment_pricing,welmity_admin.service_packages to welmity_admin_runtime;
create policy runtime_read on welmity_admin.treatment_pricing for select to welmity_admin_runtime using(true);
create policy runtime_insert on welmity_admin.treatment_pricing for insert to welmity_admin_runtime with check(true);
create policy runtime_update on welmity_admin.treatment_pricing for update to welmity_admin_runtime using(true) with check(true);
create policy runtime_read on welmity_admin.service_packages for select to welmity_admin_runtime using(true);
create policy runtime_insert on welmity_admin.service_packages for insert to welmity_admin_runtime with check(true);
create policy runtime_update on welmity_admin.service_packages for update to welmity_admin_runtime using(true) with check(true);
