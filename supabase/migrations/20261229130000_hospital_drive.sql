begin;
set local search_path=pg_catalog,pg_temp;
set local lock_timeout='5s';
do $$ begin
 perform pg_advisory_xact_lock(784392636);
 if current_user<>'postgres' or session_user not in ('postgres','cli_login_postgres') or current_database()<>'postgres'
 or inet_server_port() is distinct from 5432 or pg_is_in_recovery()
 or (select system_identifier::text from pg_control_system()) is distinct from '7709920285411005668'
 or (select count(*) from supabase_migrations.schema_migrations)<>185
 or (select max(version) from supabase_migrations.schema_migrations) is distinct from '20261229120000'
 or (select md5(string_agg(version,',' order by version)) from supabase_migrations.schema_migrations) is distinct from '0a0869afccf82e1bf1bacb9cc6f05002'
 then raise exception 'Hospital Drive baseline mismatch'; end if;
end $$;
-- Typed extension, deliberately not traversable by corporate explorer/mail operations.
create table welmity_network.drive_folder_registry(
 path text primary key, provider uuid references welmity_network.identity_state(id),
 drive_id text unique not null check(drive_id ~ '^[a-zA-Z0-9_-]{10,160}$'),
 folder_name text not null, ready boolean not null default false,
 created_by uuid not null, created_at timestamptz not null default now(),
 check((provider is null and path in ('Healthcare Network','Hospitals')) or
 (provider is not null and path in (provider::text,provider||'/Logo',provider||'/Hospital Photographs',provider||'/Media',provider||'/General Documents'))));
create table welmity_network.drive_document_registry(
 id uuid primary key default gen_random_uuid(),provider uuid not null references welmity_network.identity_state(id),
 category text not null check(category in ('Logo','Hospital Photographs','Media','General Documents')),
 folder_path text not null references welmity_network.drive_folder_registry(path),check(folder_path=provider||'/'||category),
 drive_id text unique not null check(drive_id ~ '^[a-zA-Z0-9_-]{10,160}$'),
 name text not null check(name ~ '^[A-Za-z0-9][A-Za-z0-9 ._()-]{0,119}$' and position('..' in name)=0),
 mime text not null check(mime in ('image/jpeg','image/png') or (category='General Documents' and mime='application/pdf')),
 sha256 text not null check(sha256 ~ '^[a-f0-9]{64}$'),size_bytes integer not null check(size_bytes between 1 and 2097152),
 prior uuid references welmity_network.drive_document_registry(id),status text not null default 'pending' check(status in ('pending','ready','archived')),
 created_by uuid not null,created_at timestamptz not null default now(),inactive_by uuid,inactive_at timestamptz);
create unique index site_one_logo on welmity_network.drive_document_registry(provider) where category='Logo' and status='ready';
create index site_files on welmity_network.drive_document_registry(provider,status,category);
alter table welmity_network.drive_folder_registry enable row level security;
alter table welmity_network.drive_document_registry enable row level security;
revoke all on welmity_network.drive_folder_registry,welmity_network.drive_document_registry from public,anon,authenticated,service_role,welmity_admin_runtime;
create view welmity_admin.site_files with (security_barrier=true) as
 select id,provider,category,name,mime,size_bytes,created_at from welmity_network.drive_document_registry
 where status='ready' and welmity_admin.site_actor() is not null;
revoke all on welmity_admin.site_files from public,anon,authenticated,service_role;
grant select on welmity_admin.site_files to welmity_admin_runtime;

-- Runtime additionally enforces live page/action/record policy at each phase.
create function welmity_admin.site_drive(s text,op text,p jsonb) returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare a uuid:=welmity_admin.site_actor(); u uuid; title text; cat text:=p->>'category'; target uuid:=(p->>'id')::uuid;
 paths text[]; names text[]; folders jsonb; f welmity_network.drive_document_registry%rowtype; j int;
begin
 select i.id,'WLM-HSP-'||lpad(h.hospital_number::text,greatest(6,length(h.hospital_number::text)),'0')||' — '||regexp_replace(h.name,'[[:cntrl:]/]',' ','g') into u,title
 from welmity_network.identity_state i join welmity_admin.hospital_master h on h.slug=i.hospital where h.slug=s;
 if a is null or u is null or current_setting('welmity.media_site',true) is distinct from s then raise insufficient_privilege; end if;
 if op not in ('preview','download') then perform pg_advisory_xact_lock(hashtextextended(u::text,186)); end if;
 if target is not null then
  select * into strict f from welmity_network.drive_document_registry where provider=u and id=target and status=case when op='finish' then 'pending' else 'ready' end;
  if cat is not null and cat<>f.category then raise exception 'Category changed'; end if;
  cat:=f.category;
 end if;
 if cat is null or cat not in ('Logo','Hospital Photographs','Media','General Documents') then raise exception 'Category unavailable'; end if;
 paths:=array['Healthcare Network','Hospitals',u::text,u||'/'||cat];names:=array['Healthcare Network','Hospitals',title,cat];
 if op='reserve' then
  if target is null and cat='Logo' and exists(select from welmity_admin.site_files where provider=u and category='Logo') then raise exception 'Replace existing logo'; end if;
  for j in 1..4 loop
   insert into welmity_network.drive_folder_registry(path,provider,drive_id,folder_name,created_by)
    values(paths[j],case when j>2 then u end,p->'ids'->>(j-1),names[j],a) on conflict(path) do nothing;
  end loop;
  select * into f from welmity_network.drive_document_registry where provider=u and category=cat and status='pending' and created_by=a and sha256=p->>'sha' and name=p->>'name' and prior is not distinct from target limit 1;
  if not found then
   insert into welmity_network.drive_document_registry(provider,category,folder_path,drive_id,name,mime,sha256,size_bytes,prior,created_by)
   values(u,cat,paths[4],p->'ids'->>4,p->>'name',p->>'mime',p->>'sha',(p->>'size')::int,target,a) returning * into f;
  end if;
 elsif op='finish' and f.created_by=a then
  if f.prior is not null then
   update welmity_network.drive_document_registry set status='archived',inactive_at=now(),inactive_by=a where id=f.prior and provider=u and category=cat and status='ready';
   if not found then raise exception 'Replacement conflict'; end if;
  end if;
  update welmity_network.drive_folder_registry set ready=true where path=any(paths) and not ready;
  update welmity_network.drive_document_registry set status='ready' where id=f.id;
 elsif op='remove' and target is not null then
  update welmity_network.drive_document_registry set status='archived',inactive_at=now(),inactive_by=a where id=target;
 elsif op not in ('preview','download') or target is null then raise insufficient_privilege;
 end if;
 insert into welmity_admin.audit(actor_id,module,action,target) values(a,'hospitals','file_'||op,s), (a,'hospitals','file_'||op,f.id::text);
 select jsonb_agg(jsonb_build_object('id',drive_id,'name',folder_name,'ready',ready) order by array_position(paths,path)) into folders from welmity_network.drive_folder_registry where path=any(paths);
 return jsonb_build_object('folders',folders,'file',to_jsonb(f));
end $$;
revoke all on function welmity_admin.site_drive(text,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function welmity_admin.site_drive(text,text,jsonb) to welmity_admin_runtime;
commit;