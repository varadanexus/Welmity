create table if not exists welmity_admin.amity_form_attempts (
 request_id uuid primary key,
 source text not null check(source in ('sandbox','preview')),
 opened_at timestamptz not null default now(),
 step_two boolean not null default false,
 cancelled boolean not null default false
);
alter table welmity_admin.amity_form_attempts enable row level security;
revoke all on welmity_admin.amity_form_attempts from public,anon,authenticated,service_role;
grant select,insert,delete on welmity_admin.amity_form_attempts to welmity_admin_runtime;
grant update(step_two,cancelled) on welmity_admin.amity_form_attempts to welmity_admin_runtime;
create policy amity_forms_runtime on welmity_admin.amity_form_attempts for all to welmity_admin_runtime using (true) with check (true);