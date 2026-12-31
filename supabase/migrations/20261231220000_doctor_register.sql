begin;
set local search_path=pg_catalog,pg_temp;
set local lock_timeout='5s';
set local statement_timeout='8s';
do $$ declare f text:=pg_get_functiondef('welmity_admin.employee_grants_v1(uuid,text[],text[],boolean)'::regprocedure);
 anchor text:='welmity_admin.explicit_campaign_keys()';
begin
 perform pg_advisory_xact_lock(784392613);
 if current_user<>'postgres' or session_user not in ('postgres','cli_login_postgres') or current_database()<>'postgres'
 or inet_server_port() is distinct from 5432 or pg_is_in_recovery() or (select system_identifier::text from pg_control_system()) is distinct from '7709920285411005668'
 or (select count(*) from supabase_migrations.schema_migrations)<>198 or (select max(version) from supabase_migrations.schema_migrations)<>'20261231210000'
 or (select md5(string_agg(version,',' order by version)) from supabase_migrations.schema_migrations)<>'5d9144b9bcca412755f00d08499dd17c'
 or md5(f) is distinct from 'da284dcac61e49d7773bf37ab6c8bcf6' or cardinality(string_to_array(f,anchor))<>3 then raise exception 'Unexpected doctor baseline'; end if;
 execute replace(f,anchor,anchor||$keys$||case when root then array['doctors.history','doctors.assign','doctors.import','doctors.export','doctors.submit','doctors.bulk','doctors.affiliation-proposal','doctors.file-view','doctors.file-upload','doctors.file-replace','doctors.file-download','doctors.file-highly-restricted','doctors.file-manage'] else array[]::text[] end$keys$);
end $$;
alter table welmity_admin.doctor_master add column doctor_number bigint generated always as identity unique;
create function welmity_admin.keep_doctor_number() returns trigger language plpgsql set search_path=pg_catalog as $$
begin if new.doctor_number<>old.doctor_number or new.slug<>old.slug then raise exception 'Immutable doctor identity'; end if; return new; end $$;
create trigger doctor_number_fixed before update on welmity_admin.doctor_master for each row execute function welmity_admin.keep_doctor_number();
create table welmity_admin.doctor_intake(
 doctor text references welmity_admin.doctor_master(slug),version int not null, profile jsonb not null, proposals jsonb not null, managers uuid[] not null,
 event text not null,actor uuid not null default welmity_admin.site_actor() references welmity_admin.users,created_at timestamptz not null default now(),primary key(doctor,version));
create index doctor_activity on welmity_admin.doctor_intake(created_at desc);
create table welmity_admin.doctor_files(
 id bigint generated always as identity primary key,doctor text not null references welmity_admin.doctor_master(slug),document bigint,version int not null check(version>0),
 actor uuid not null default welmity_admin.site_actor() references welmity_admin.users,created_at timestamptz not null default now(),
 category text not null,classification text not null check(classification in ('Confidential','Highly restricted','Restricted')),filename text not null,mime text not null,bytes bigint not null check(bytes>0),sha256 text not null check(sha256~'^[0-9a-f]{64}$'),
 drive_object text not null unique,folder_object text not null,request_hash text not null,retain_until date,legal_hold boolean not null,verified timestamptz,unique(actor,request_hash));
create unique index doctor_bound_version on welmity_admin.doctor_files(doctor,coalesce(document,id),version) where verified is not null;
create unique index doctor_bound_hash on welmity_admin.doctor_files(doctor,sha256) where verified is not null;
do $$ declare t text;begin foreach t in array array['doctor_intake','doctor_files'] loop
 execute format('alter table welmity_admin.%I enable row level security',t);
 execute format('revoke all on welmity_admin.%I from public,anon,authenticated,service_role',t);
 execute format('grant select,insert on welmity_admin.%I to welmity_admin_runtime',t);
 execute format('create policy staff_read on welmity_admin.%I for select to welmity_admin_runtime using ((select welmity_admin.site_actor()) is not null)',t);
 execute format('create policy staff_insert on welmity_admin.%I for insert to welmity_admin_runtime with check (actor=(select welmity_admin.site_actor()))',t);
 end loop;end $$;
grant update(verified) on welmity_admin.doctor_files to welmity_admin_runtime;
create policy bind_file on welmity_admin.doctor_files for update to welmity_admin_runtime using (actor=(select welmity_admin.site_actor()) and verified is null) with check (verified is not null);
create view welmity_admin.doctor_network as select doctor,registration,partnership,portal,listing,verification_hold,provenance,
 array(select employee from welmity_network.manager_assignment m where m.provider=s.id and m.period @> current_date order by is_primary desc,employee) managers
 from welmity_network.identity_state s where doctor is not null and (select welmity_admin.site_actor()) is not null;
create function welmity_admin.doctor_appointments() returns table(id uuid,doctor_slug text,hospital_slug text) language sql stable security definer set search_path=pg_catalog,pg_temp as $$
 select a.id,a.doctor_slug,a.hospital_slug from welmity_admin.doctor_affiliations a join welmity_network.affiliation_decision f on f.id=a.id and f.affiliation_version=a.version
 where (select welmity_admin.site_actor()) is not null and a.status='confirmed' and f.state='confirmed' and daterange(a.starts_on,a.expires_on,'[]') @> current_date and welmity_network.site_ready(a.hospital_slug)
$$;
revoke all on function welmity_admin.doctor_appointments() from public,anon,authenticated,service_role;
grant execute on function welmity_admin.doctor_appointments() to welmity_admin_runtime;
create view welmity_admin.current_appointments as select * from welmity_admin.doctor_appointments();
revoke all on welmity_admin.doctor_network,welmity_admin.current_appointments from public,anon,authenticated,service_role;
grant select on welmity_admin.doctor_network,welmity_admin.current_appointments to welmity_admin_runtime;
create function welmity_admin.doctor_submission() returns trigger language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
begin
 if new.actor is distinct from welmity_admin.site_actor() or not exists(select from welmity_admin.doctor_master where slug=new.doctor and version=new.version and updated_by=new.actor) then raise insufficient_privilege; end if;
 update welmity_network.identity_state set registration=case when new.event='Submitted' then 'submitted' else 'draft' end,revision=revision+1
 where doctor=new.doctor and registration in ('unknown','draft','submitted');
 return new;end $$;
create trigger record_intake after insert on welmity_admin.doctor_intake for each row execute function welmity_admin.doctor_submission();
commit;