create table if not exists welmity_admin.amity_test_leads (
 request_id uuid primary key,
 reference text not null unique check(reference='AMITY-TEST-'||upper(request_id::text)),
 name text not null check(name in ('Test Patient','Test Family','Test Visitor')),
 country text not null check(country in ('India','United Arab Emirates','Oman','Saudi Arabia','Bangladesh','Nigeria','Kenya','United Kingdom','United States','Other')),
 method text not null check(method in ('email','phone','whatsapp')),
 contact text not null check((method='email' and contact ~ '^test[0-9]{0,6}@example[.]com$') or (method in ('phone','whatsapp') and contact ~ '^[+]120255501[0-9]{2}$')),
 relationship text not null check(relationship in ('self','family','other')),
 language text not null check(language in ('English','Hindi','Telugu','Arabic','French','Other')),
 source text not null check(source in ('sandbox','preview')),
 consent_version text not null check(consent_version='test-v1'),
 created_at timestamptz not null default now()
);
alter table welmity_admin.amity_test_leads enable row level security;
revoke all on welmity_admin.amity_test_leads from public,anon,authenticated,service_role;
grant select,insert on welmity_admin.amity_test_leads to welmity_admin_runtime;
create policy amity_test_leads_read on welmity_admin.amity_test_leads for select to welmity_admin_runtime using (true);
create policy amity_test_leads_insert on welmity_admin.amity_test_leads for insert to welmity_admin_runtime with check (true);