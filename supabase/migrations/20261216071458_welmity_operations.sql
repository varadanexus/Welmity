-- Phase 2.5: private, synthetic operations only. No real patient information.
-- Stop rather than hide or silently migrate existing legacy records.
do $$ begin
 if exists(select 1 from welmity_admin.records where module in ('enquiries','cases','referrals')) then
  raise exception 'Existing legacy operations records require review before migration';
 end if;
end $$;
create table welmity_admin.ops_enquiries (
 id uuid primary key default gen_random_uuid(),
 test_code text not null unique check(test_code ~ '^TEST-[0-9]{4,12}$'),
 status text not null default 'new' check(status in ('new','screening','follow_up','converted','closed','archived')),
 source text not null default 'website' check(source in ('website','referral','direct','partner','other')),
 priority text not null default 'routine' check(priority in ('routine','priority')),
 follow_up_on date check(follow_up_on between date '2000-01-01' and date '2100-12-31'),
 
 version integer not null default 1 check(version>=1),
 updated_at timestamptz not null default now(), updated_by uuid not null references welmity_admin.users(id)
);
create index ops_enquiries_follow_up on welmity_admin.ops_enquiries(status,follow_up_on);
alter table welmity_admin.ops_enquiries enable row level security;
revoke all on welmity_admin.ops_enquiries from public,anon,authenticated;
grant select,insert,update on welmity_admin.ops_enquiries to welmity_admin_runtime;
create policy runtime_read on welmity_admin.ops_enquiries for select to welmity_admin_runtime using(true);
create policy runtime_insert on welmity_admin.ops_enquiries for insert to welmity_admin_runtime with check(true);
create policy runtime_update on welmity_admin.ops_enquiries for update to welmity_admin_runtime using(true) with check(true);
create table welmity_admin.ops_cases (
 id uuid primary key default gen_random_uuid(),
 test_code text not null unique check(test_code ~ '^TEST-[0-9]{4,12}$'),
 status text not null default 'draft' check(status in ('draft','planning','coordination','follow_up','completed','cancelled','archived')),
 source text not null default 'website' check(source in ('website','referral','direct','partner','other')),
 priority text not null default 'routine' check(priority in ('routine','priority')),
 follow_up_on date check(follow_up_on between date '2000-01-01' and date '2100-12-31'),
 enquiry_id uuid references welmity_admin.ops_enquiries(id),
 version integer not null default 1 check(version>=1),
 updated_at timestamptz not null default now(), updated_by uuid not null references welmity_admin.users(id)
);
create index ops_cases_follow_up on welmity_admin.ops_cases(status,follow_up_on);
alter table welmity_admin.ops_cases enable row level security;
revoke all on welmity_admin.ops_cases from public,anon,authenticated;
grant select,insert,update on welmity_admin.ops_cases to welmity_admin_runtime;
create policy runtime_read on welmity_admin.ops_cases for select to welmity_admin_runtime using(true);
create policy runtime_insert on welmity_admin.ops_cases for insert to welmity_admin_runtime with check(true);
create policy runtime_update on welmity_admin.ops_cases for update to welmity_admin_runtime using(true) with check(true);
create index ops_cases_enquiry on welmity_admin.ops_cases(enquiry_id);
create table welmity_admin.ops_referrals (
 id uuid primary key default gen_random_uuid(),
 test_code text not null unique check(test_code ~ '^TEST-[0-9]{4,12}$'),
 status text not null default 'received' check(status in ('received','under_review','accepted','declined','closed','archived')),
 source text not null default 'website' check(source in ('website','referral','direct','partner','other')),
 priority text not null default 'routine' check(priority in ('routine','priority')),
 follow_up_on date check(follow_up_on between date '2000-01-01' and date '2100-12-31'),
 enquiry_id uuid references welmity_admin.ops_enquiries(id),
 version integer not null default 1 check(version>=1),
 updated_at timestamptz not null default now(), updated_by uuid not null references welmity_admin.users(id)
);
create index ops_referrals_follow_up on welmity_admin.ops_referrals(status,follow_up_on);
alter table welmity_admin.ops_referrals enable row level security;
revoke all on welmity_admin.ops_referrals from public,anon,authenticated;
grant select,insert,update on welmity_admin.ops_referrals to welmity_admin_runtime;
create policy runtime_read on welmity_admin.ops_referrals for select to welmity_admin_runtime using(true);
create policy runtime_insert on welmity_admin.ops_referrals for insert to welmity_admin_runtime with check(true);
create policy runtime_update on welmity_admin.ops_referrals for update to welmity_admin_runtime using(true) with check(true);
create index ops_referrals_enquiry on welmity_admin.ops_referrals(enquiry_id);
