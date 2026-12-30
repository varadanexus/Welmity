begin;
set local search_path=pg_catalog,pg_temp;
set local lock_timeout='5s';
do $$ begin
 perform pg_advisory_xact_lock(784392636);
 if current_user<>'postgres' or session_user not in ('postgres','cli_login_postgres') or current_database()<>'postgres'
 or inet_server_port() is distinct from 5432 or pg_is_in_recovery()
 or (select system_identifier::text from pg_control_system()) is distinct from '7709920285411005668'
 or (select count(*) from supabase_migrations.schema_migrations)<>190
 or (select max(version) from supabase_migrations.schema_migrations) is distinct from '20261231010000'
 or (select md5(string_agg(version,',' order by version)) from supabase_migrations.schema_migrations) is distinct from '8d73781ef6239f21287b29bb46432fff'
 then raise exception 'Outreach baseline mismatch'; end if;
end $$;
-- Extend exactly the verified workspace allowlist; retain the Owner, freshness and resource checks.
do $$ declare original text:=pg_get_functiondef('welmity_admin.ems_limits_v1(uuid,jsonb)'::regprocedure); amended text;
begin
 amended:=replace(original,'''hospitals'',''hospital-commercial''','''hospitals'',''hospital-outreach'',''hospital-commercial''');
 if md5(original)<>'0bc5d36f29ade27a7b48c3279974b31a' or amended=original then raise exception 'Unexpected workspace policy'; end if;
 execute amended;
end $$;
create table welmity_admin.hospital_prospects(
 id bigint generated always as identity primary key,
 campus_key text not null unique check(length(campus_key) between 5 and 1100),
 fields jsonb not null check(jsonb_typeof(fields)='object' and fields ?& array['name','city','status'] and octet_length(fields::text)<=70000),
 name text generated always as (fields->>'name') stored,
 manager uuid, directory_id uuid, crm_id uuid unique, hospital text unique,
 archived boolean not null default false, revision integer not null default 1,
 updated_at timestamptz not null default now(),
 check((hospital is not null)=(fields->>'status'='Converted'))
);
create index outreach_manager on welmity_admin.hospital_prospects(manager);
create index outreach_city on welmity_admin.hospital_prospects(lower(fields->>'city'));
create table welmity_admin.outreach_revisions(
 prospect bigint references welmity_admin.hospital_prospects(id), revision integer,
 actor uuid not null, happened timestamptz not null default clock_timestamp(),
 event text not null check(length(event) between 1 and 50), note text not null check(length(note)<=2000),
 snapshot jsonb not null, primary key(prospect,revision)
);
create function welmity_admin.outreach_record() returns trigger language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare employee uuid; operation text:=current_setting('welmity.outreach_event',true);
begin
 select u.id into strict employee from welmity_admin.sessions s join welmity_admin.users u on u.id=s.user_id
 where s.token_hash=current_setting('welmity.register_session',true) and s.expires_at>clock_timestamp() and u.active and not u.qa_account and not u.must_change_password;
 if tg_op='INSERT' and (new.revision<>1 or new.hospital is not null) or tg_op='UPDATE' and
 (new.id<>old.id or new.revision<>old.revision+1 or old.hospital is not null and (new.hospital is distinct from old.hospital or new.fields<>old.fields or new.manager is distinct from old.manager or new.directory_id is distinct from old.directory_id or new.crm_id is distinct from old.crm_id))
 then raise exception 'Invalid prospect revision'; end if;
 if new.hospital is not null and old.hospital is null and (operation<>'Converted' or not exists(select from welmity_admin.hospital_master h where h.slug=new.hospital and h.onboarding='draft' and h.published_version is null and h.verified_version is null)) then raise exception 'Registration draft required'; end if;
 insert into welmity_admin.outreach_revisions(prospect,revision,actor,event,note,snapshot)
 values(new.id,new.revision,employee,operation,coalesce(current_setting('welmity.outreach_note',true),''),to_jsonb(new)-'campus_key');
 insert into welmity_admin.audit(actor_id,module,action,target) values(employee,'hospital-outreach','outreach_revision',new.id::text);
 return new;
end $$;
revoke all on function welmity_admin.outreach_record() from public,anon,authenticated,service_role;
create trigger outreach_revision after insert or update on welmity_admin.hospital_prospects for each row execute function welmity_admin.outreach_record();
alter table welmity_admin.hospital_prospects enable row level security;
alter table welmity_admin.outreach_revisions enable row level security;
revoke all on welmity_admin.hospital_prospects,welmity_admin.outreach_revisions from public,anon,authenticated,service_role,welmity_admin_runtime;
grant select,insert,update on welmity_admin.hospital_prospects to welmity_admin_runtime;
grant select on welmity_admin.outreach_revisions to welmity_admin_runtime;
create policy outreach_runtime on welmity_admin.hospital_prospects to welmity_admin_runtime using (nullif(current_setting('welmity.register_session',true),'') is not null);
create policy outreach_history on welmity_admin.outreach_revisions for select to welmity_admin_runtime using (nullif(current_setting('welmity.register_session',true),'') is not null);
commit;