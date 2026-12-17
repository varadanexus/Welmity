-- Independent, default-off live features. Test data remains separate.
alter table welmity_admin.amity_policy
 add column live_activity_enabled boolean not null default false,
 add column live_enquiries_enabled boolean not null default false,
 add column live_sandbox_enabled boolean not null default false,
 add column live_enterprise_edit_enabled boolean not null default false,
 add column live_feature_revision integer not null default 0 check(live_feature_revision>=0);
create table welmity_admin.amity_live_events (
 day date not null, source text not null check(source in ('chat','contact')),
 event text not null check(event in ('first_turn','next_turn','local_reply','medical_reply','safety_reply','model_reply','cached_reply','form_opened','step_two','form_cancelled','enquiry_saved')),
 count integer not null check(count between 1 and 1000), primary key(day,source,event)
);
create table welmity_admin.amity_live_enquiries (
 request_id uuid primary key, reference uuid not null unique default gen_random_uuid(),
 name text not null check(char_length(name) between 2 and 100),
 country text not null check(char_length(country) between 2 and 80),
 method text not null check(method in ('email','phone','whatsapp')),
 contact text not null check(char_length(contact) between 3 and 254),
 language text not null check(char_length(language) between 2 and 50),
 relationship text not null check(relationship in ('self','family','other')),
 source text not null check(source in ('chat','contact')),
 consent_version text not null check(consent_version='welmity-callback-v1'),
 created_at timestamptz not null default now(),
 expires_at timestamptz not null default (now()+interval '30 days'),
 status text not null default 'new' check(status in ('new','contacted','qualified','closed')),
 followup_on date, revision integer not null default 0 check(revision>=0),
 updated_at timestamptz not null default now()
);
create index amity_live_enquiry_created on welmity_admin.amity_live_enquiries(created_at);
create index amity_live_enquiry_expiry on welmity_admin.amity_live_enquiries(expires_at);
create index amity_live_enquiry_contact on welmity_admin.amity_live_enquiries(contact,created_at);
-- Independent hard daily intake cap, even after deletion of enquiries.
create table welmity_admin.amity_live_intake_budget(day date primary key,count integer not null check(count between 1 and 50));
alter table welmity_admin.amity_live_events enable row level security;
alter table welmity_admin.amity_live_enquiries enable row level security;
alter table welmity_admin.amity_live_intake_budget enable row level security;
revoke all on welmity_admin.amity_live_events,welmity_admin.amity_live_enquiries,welmity_admin.amity_live_intake_budget from public,anon,authenticated,service_role;
grant select,insert,delete on welmity_admin.amity_live_events,welmity_admin.amity_live_intake_budget to welmity_admin_runtime;
grant update(count) on welmity_admin.amity_live_events,welmity_admin.amity_live_intake_budget to welmity_admin_runtime;
grant select,insert,delete on welmity_admin.amity_live_enquiries to welmity_admin_runtime;
grant update(status,followup_on,revision,updated_at) on welmity_admin.amity_live_enquiries to welmity_admin_runtime;
create policy amity_live_events_runtime on welmity_admin.amity_live_events for all to welmity_admin_runtime using(true) with check(true);
create policy amity_live_enquiries_runtime on welmity_admin.amity_live_enquiries for all to welmity_admin_runtime using(true) with check(true);
create policy amity_live_budget_runtime on welmity_admin.amity_live_intake_budget for all to welmity_admin_runtime using(true) with check(true);
alter table welmity_admin.amity_performance_daily drop constraint amity_performance_daily_source_check;
alter table welmity_admin.amity_performance_daily add constraint amity_performance_daily_source_check check(source in ('sandbox','preview','production','live_sandbox'));
