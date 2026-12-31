begin;
set local statement_timeout='8s';
do $$ begin
 if current_database()<>'postgres' or inet_server_port()<>5432 or
 (select system_identifier::text from pg_control_system())<>'7709920285411005668' or
 (select count(*)<>194 or max(version)<>'20261231140000' or md5(string_agg(version,',' order by version))<>'730965a3bb7318df87ba9b3491647c93' from supabase_migrations.schema_migrations)
 then raise exception 'Unexpected Drive baseline';end if;
end $$;

-- Preserve the exact filtered projection, owner and runtime access across the type change.
drop view welmity_admin.site_files;
do $$ declare t regclass; ddl text; begin
 foreach t in array array['welmity_admin.drive_document_registry'::regclass,'welmity_admin.drive_document_versions'::regclass,'welmity_network.drive_document_registry'::regclass] loop
  execute format('alter table %s drop constraint %I, alter column size_bytes type bigint, add check(size_bytes>0)',t,(select relname from pg_class where oid=t)||'_size_bytes_check');
 end loop;
 ddl:=pg_get_functiondef('welmity_admin.site_drive(text,text,jsonb)'::regprocedure);
 if strpos(ddl,'(p->>''size'')::int,')=0 then raise exception 'Unexpected site_drive';end if;
 execute replace(ddl,'(p->>''size'')::int,','(p->>''size'')::bigint,');
end $$;
create view welmity_admin.site_files with(security_barrier=true) as
 select id,provider,category,name,mime,size_bytes,created_at from welmity_network.drive_document_registry
 where status='ready' and welmity_admin.site_actor() is not null;
alter view welmity_admin.site_files owner to postgres;
revoke all on welmity_admin.site_files from public,anon,authenticated,service_role;
grant select on welmity_admin.site_files to welmity_admin_runtime;
alter table welmity_admin.confidential_objects drop constraint confidential_objects_bytes_check,
 alter column bytes type bigint,add check(bytes>0);

-- Server-only resumable capability. No file bodies or bearer tokens.
create table welmity_admin.drive_ranges(
 object_id text primary key, actor uuid not null default welmity_admin.site_actor(),
 binding text not null, location text, position_bytes bigint not null default 0,
 scan jsonb not null default '{}', lease uuid, locked_until timestamptz,
 started timestamptz not null default now(), pending_hash text);
alter table welmity_admin.drive_ranges enable row level security;
revoke all on welmity_admin.drive_ranges from public,anon,authenticated,service_role;
grant select,insert,update on welmity_admin.drive_ranges to welmity_admin_runtime;
create policy own_ranges on welmity_admin.drive_ranges to welmity_admin_runtime
 using(actor=welmity_admin.site_actor()) with check(actor=welmity_admin.site_actor());
commit;