-- Standalone business contacts only. Existing AMITY and other masters remain authoritative.
create table welmity_admin.directory_business_contacts (
 id uuid primary key,
 category text not null check(category in ('business','referral')),
 name text not null check(char_length(name) between 2 and 150),
 organization text not null default '' check(char_length(organization)<=150),
 location text not null default '' check(char_length(location)<=100),
 email text not null default '' check(char_length(email)<=254 and (email='' or email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$')),
 phone text not null default '' check(phone='' or phone ~ '^[+][1-9][0-9]{6,14}$'),
 method text not null default 'none' check(method in ('none','email','phone','whatsapp')),
 permission text not null default 'unknown' check(permission in ('unknown','coordination','opt_out')),
 permission_source text not null default 'none' check(permission_source in ('none','direct_request','written_confirmation')),
 permission_at timestamptz,
 status text not null default 'active' check(status in ('active','archived')),
 revision integer not null default 0 check(revision>=0),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 expires_at timestamptz not null default (now()+interval '365 days'),
 check(email<>'' or phone<>''),
 check((method<>'email' or email<>'') and (method not in ('phone','whatsapp') or phone<>'')),
 check((permission='coordination' and method<>'none' and permission_source<>'none' and permission_at is not null) or (permission<>'coordination' and method='none' and permission_source='none' and permission_at is null)),
 check(expires_at<=created_at+interval '365 days')
);
create index directory_business_expiry on welmity_admin.directory_business_contacts(expires_at);
create index directory_business_category on welmity_admin.directory_business_contacts(category,status);
alter table welmity_admin.directory_business_contacts enable row level security;
revoke all on welmity_admin.directory_business_contacts from public,anon,authenticated,service_role;
grant select,insert,delete on welmity_admin.directory_business_contacts to welmity_admin_runtime;
grant update(category,name,organization,location,email,phone,method,permission,permission_source,permission_at,status,revision,updated_at,expires_at) on welmity_admin.directory_business_contacts to welmity_admin_runtime;
create policy directory_business_runtime on welmity_admin.directory_business_contacts for all to welmity_admin_runtime using(true) with check(true);
