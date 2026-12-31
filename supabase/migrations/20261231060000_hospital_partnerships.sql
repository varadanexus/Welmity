begin;
set local search_path=pg_catalog,pg_temp;
set local lock_timeout='5s';
set local statement_timeout='8s';
do $$ declare original text:=pg_get_functiondef('welmity_admin.ems_limits_v1(uuid,jsonb)'::regprocedure); amended text;
begin
 perform pg_advisory_xact_lock(784392636);
 if current_user<>'postgres' or session_user not in ('postgres','cli_login_postgres') or current_database()<>'postgres'
 or inet_server_port() is distinct from 5432 or pg_is_in_recovery()
 or (select system_identifier::text from pg_control_system()) is distinct from '7709920285411005668'
 or (select count(*) from supabase_migrations.schema_migrations)<>191
 or (select max(version) from supabase_migrations.schema_migrations) is distinct from '20261231020000'
 or (select md5(string_agg(version,',' order by version)) from supabase_migrations.schema_migrations) is distinct from '2af804dbf85594e00b4ea3d425ed0f27'
 then raise exception 'Partnership baseline mismatch'; end if;
 amended:=replace(original,'''hospital-outreach'',''hospital-commercial''','''hospital-outreach'',''hospital-partnerships'',''hospital-commercial''');
 if md5(original)<>'97397a53ba127d7090c4da81c6c5c8e4' or amended=original then raise exception 'Unexpected EMS policy'; end if;
 execute amended;
end $$;
-- Preserve existing active records. Business contacts are not contractual evidence.
create function welmity_admin.partnership_legacy_guard() returns trigger language plpgsql set search_path=pg_catalog,pg_temp as $$
begin
 if tg_op='UPDATE' and old.kind<>'Business contact' and old.status='active' and new is distinct from old then
  raise exception 'Executed records are immutable';
 end if;
 if new.kind<>'Business contact' and new.status='active' then raise exception 'Execution required';end if;
 return new;
end $$;
revoke all on function welmity_admin.partnership_legacy_guard() from public,anon,authenticated,service_role;
create trigger partnership_legacy_guard before insert or update on welmity_admin.hospital_commercial for each row execute function welmity_admin.partnership_legacy_guard();
create table welmity_admin.hospital_partnerships(
 id bigint generated always as identity primary key,
 hospital_slug text not null references welmity_admin.hospital_master(slug),
 name text not null check(length(trim(name)) between 1 and 160),
 stage text not null default 'Discussion' check(stage in ('Non-partner','Discussion','Negotiation','Agreement preparation','Agreement execution pending','Active','Suspended','Expired','Terminated')),
 details jsonb not null check(jsonb_typeof(details)='object' and octet_length(details::text)<48000),
 managers uuid[] not null default '{}', representatives uuid[] not null default '{}',
 starts date,expires date,follow_up date,renewal date,warning integer not null default 60 check(warning between 0 and 730),
 revision integer not null default 1,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 check(expires>=starts),check(cardinality(managers)<=20 and cardinality(representatives)<=20)
);
create unique index partnership_scope on welmity_admin.hospital_partnerships(hospital_slug,lower(trim(name))) where stage not in ('Terminated','Expired');
create index partnership_due on welmity_admin.hospital_partnerships(stage,follow_up,expires);
create table welmity_admin.partnership_events(
 partnership bigint references welmity_admin.hospital_partnerships(id),revision integer,actor uuid not null,happened timestamptz not null default clock_timestamp(),
 action text not null,detail jsonb not null,snapshot jsonb not null,primary key(partnership,revision)
);
create index partnership_activity on welmity_admin.partnership_events(action,happened);
create table welmity_admin.partnership_terms(
 partnership bigint not null,revision integer not null,arrangement uuid not null,version integer not null,
 commercial uuid references welmity_admin.hospital_commercial(id),state text not null check(state in ('Draft','Proposed','Counteroffer','Revised','Agreed','Awaiting execution','Rejected','Terminated')),
 terms jsonb not null check(jsonb_typeof(terms)='object' and octet_length(terms::text)<48000),
 primary key(partnership,arrangement,version),unique(partnership,revision),
 foreign key(partnership,revision) references welmity_admin.partnership_events(partnership,revision)
);
create index partnership_commercial on welmity_admin.partnership_terms(commercial);
create function welmity_admin.partnership_record() returns trigger language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare employee uuid:=welmity_admin.site_actor(); operation text:=current_setting('welmity.partnership_action',true);
begin
 if employee is null or nullif(operation,'') is null then raise exception 'Employee session required' using errcode='42501';end if;
 if tg_op='INSERT' then
  if new.stage not in ('Non-partner','Discussion','Negotiation') or new.revision<>1 then raise exception 'Invalid initial state';end if;
 elsif new.id<>old.id or new.hospital_slug<>old.hospital_slug or new.created_at<>old.created_at or new.revision<>old.revision+1 or old.stage='Terminated' or new.stage='Active' and old.stage<>'Active' then
  raise exception 'Execution or revision required';
 end if;
 insert into welmity_admin.partnership_events(partnership,revision,actor,action,detail,snapshot)
 values(new.id,new.revision,employee,operation,current_setting('welmity.partnership_event')::jsonb,to_jsonb(new));
 insert into welmity_admin.audit(actor_id,module,action,target) values(employee,'hospital-partnerships',operation,new.id::text);
 return new;
end $$;
revoke all on function welmity_admin.partnership_record() from public,anon,authenticated,service_role;
create trigger partnership_record after insert or update on welmity_admin.hospital_partnerships for each row execute function welmity_admin.partnership_record();
alter table welmity_admin.hospital_partnerships enable row level security;
alter table welmity_admin.partnership_events enable row level security;
alter table welmity_admin.partnership_terms enable row level security;
revoke all on welmity_admin.hospital_partnerships,welmity_admin.partnership_events,welmity_admin.partnership_terms from public,anon,authenticated,service_role,welmity_admin_runtime;
grant select,insert,update on welmity_admin.hospital_partnerships to welmity_admin_runtime;
grant select on welmity_admin.partnership_events to welmity_admin_runtime;
grant select,insert on welmity_admin.partnership_terms to welmity_admin_runtime;
create policy partnership_session on welmity_admin.hospital_partnerships to welmity_admin_runtime using ((select welmity_admin.site_actor()) is not null);
create policy partnership_events_session on welmity_admin.partnership_events for select to welmity_admin_runtime using ((select welmity_admin.site_actor()) is not null);
create policy partnership_terms_session on welmity_admin.partnership_terms to welmity_admin_runtime using ((select welmity_admin.site_actor()) is not null and current_setting('welmity.partnership_financial',true)='allowed');
commit;