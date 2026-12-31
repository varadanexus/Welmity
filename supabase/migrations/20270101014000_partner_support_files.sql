begin;
set local search_path=pg_catalog,pg_temp;
set local lock_timeout='5s';
set local statement_timeout='8s';
do $$ begin
 perform pg_advisory_xact_lock(784392613);
 if current_user<>'postgres' or session_user not in ('postgres','cli_login_postgres') or current_database()<>'postgres'
 or inet_server_port() is distinct from 5432 or pg_is_in_recovery() or (select system_identifier::text from pg_control_system()) is distinct from '7709920285411005668'
 or (select count(*) from supabase_migrations.schema_migrations)<>205 or (select max(version) from supabase_migrations.schema_migrations)<>'20270101011000'
 or (select md5(string_agg(version,',' order by version)) from supabase_migrations.schema_migrations)<>'e4493aeb57c07a7662b80a85ed43138d'
 or to_regclass('partner_private.request_log') is null or to_regclass('welmity_network.drive_folder_registry') is null then raise exception 'Unexpected partner baseline';end if;
end $$;
set local search_path=pg_catalog,partner_private,welmity_network,welmity_admin,pg_temp;
-- Hospital registry owns the three upper levels. Never expose the extension in corporate search.
create table partner_private.support_folders(
 path text primary key,hospital text not null references welmity_network.drive_folder_registry(path),
 drive_id text unique not null check(drive_id ~ '^[a-zA-Z0-9_-]{10,160}$'),folder_name text not null,ready boolean not null default false);
create table partner_private.support_files(
 id uuid primary key default gen_random_uuid(),ticket uuid not null,origin int not null,foreign key(ticket,origin) references request_log(id,rev),
 site text not null,author uuid not null references login(person),provider uuid not null references identity_state(id),
 drive_id text unique not null check(drive_id ~ '^[a-zA-Z0-9_-]{10,160}$'),name text not null,mime text not null,
 bytes int not null check(bytes between 1 and 2097152),digest text not null check(digest ~ '^[a-f0-9]{64}$'),
 created timestamptz not null default now(),uploaded timestamptz,removed timestamptz,retired timestamptz,trashed timestamptz,
 unique(ticket,id));
create unique index support_distinct on support_files(ticket,digest) where removed is null;
create index support_rate on support_files(author,created);
create table partner_private.support_versions(ticket uuid not null,rev int not null,file uuid not null,primary key(ticket,rev,file),
 foreign key(ticket,rev) references request_log(id,rev),foreign key(ticket,file) references support_files(ticket,id));
alter table support_files enable row level security;
alter table support_folders enable row level security;
alter table support_versions enable row level security;
revoke all on support_files,support_folders,support_versions from public,anon,authenticated,service_role,welmity_admin_runtime;

-- Serialize attachment changes with every transition, including EMS decisions.
create function partner_private.support_snapshot() returns trigger language plpgsql security definer
 set search_path=pg_catalog,partner_private,pg_temp as $$
declare expected jsonb;actual jsonb;
begin
 perform pg_advisory_xact_lock(hashtextextended(new.id::text,206));
 if new.state='Submitted' then
  expected:=coalesce(nullif(current_setting('welmity.support_manifest',true),'')::jsonb,'[]');
  select coalesce(jsonb_agg(id::text),'[]') into actual from support_files where ticket=new.id and removed is null;
  if not (actual @> expected and expected @> actual) or exists(select from support_files where ticket=new.id and removed is null and uploaded is null) then raise exception 'Check attachments before submitting';end if;
 end if;
 insert into support_versions select new.id,new.rev,id from support_files where ticket=new.id and removed is null and uploaded is not null;
 return new;
end $$;
revoke all on function partner_private.support_snapshot() from public,anon,authenticated,service_role,welmity_admin_runtime;
create trigger support_snapshot after insert on request_log for each row when(new.area='contact') execute function partner_private.support_snapshot();

create function welmity_admin.support_file(token_hash text,op text,b jsonb) returns jsonb language plpgsql security definer
 set search_path=pg_catalog,partner_private,welmity_network,welmity_admin,pg_temp as $$
declare who uuid;staff_mode boolean:=token_hash is null; target uuid:=(b->>'ticket')::uuid;seq int:=(b->>'rev')::int;
 item request_log;current_item request_log;u uuid;title text;paths text[];names text[];folders jsonb;f support_files;v jsonb;j int;ids jsonb:=b->'ids';result jsonb;
begin
 if staff_mode then
  select e.id into strict who from sessions s join users e on e.id=s.user_id join roles r on r.id=e.role_id
   where s.token_hash=current_setting('welmity.register_session',true) and s.expires_at>clock_timestamp() and e.active and not e.qa_account and not e.must_change_password and r.is_owner;
  if op not in ('list','download','preview') then raise insufficient_privilege;end if;
  perform welmity_admin.partner_staff('detail',jsonb_build_object('id',target));
 else
  select s.person into strict who from browser s join grants_live g on g.principal=s.person where s.token=token_hash and s.expires>clock_timestamp() and s.idle>clock_timestamp()
   and g.id=(b->>'membership')::uuid and g.site is not null and exists(select from request_log q where q.id=target and q.rev=seq and q.area='contact' and q.author=s.person and q.site=g.site);
 end if;
 perform pg_advisory_xact_lock(hashtextextended(target::text,206));
 select * into strict item from request_log where id=target and rev=seq and area='contact' and (not staff_mode or state<>'Draft');
 if not staff_mode and op='history' then
  return (select jsonb_agg(x) from (select rev,state,feedback,happened from request_log where id=target and site=item.site and author=who order by rev desc limit 20)x);
 end if;
 select * into strict current_item from latest where id=target and site=item.site and author=item.author and area='contact';
 select i.id,'WLM-HSP-'||lpad(h.hospital_number::text,greatest(6,length(h.hospital_number::text)),'0')||' — '||regexp_replace(h.name,'[[:cntrl:]/]',' ','g') into strict u,title
  from identity_state i join hospital_master h on h.slug=i.hospital join login l on l.person=item.author where i.hospital=item.site and
  ((l.test_site is null and i.provenance='genuine') or (l.test_site=i.id and i.provenance='synthetic' and i.portal='disabled'));
 paths:=array['Healthcare Network','Hospitals',u::text,u||'/communications',u||'/communications/'||target,u||'/communications/'||target||'/attachments'];
 names:=array['Healthcare Network','Hospitals',title,'Communications','Request '||target,'Attachments'];
 if op in ('reserve','upload','finish','remove') then
  if staff_mode or current_item.rev<>seq or item.state<>'Draft' then raise insufficient_privilege;end if;
  if op='reserve' then
   perform pg_advisory_xact_lock(hashtextextended(who::text,207));
   perform pg_advisory_xact_lock(hashtextextended(u::text,186));
   if jsonb_array_length(b->'batch') not between 1 and 5 or (select count(*) from support_files where author=who and created>now()-interval '1 day')+jsonb_array_length(b->'batch')>25 then raise exception 'Upload limit';end if;
   for j in 1..3 loop
    insert into drive_folder_registry(path,provider,drive_id,folder_name,created_by) values(paths[j],case when j=3 then u end,ids->>(j-1),names[j],who) on conflict(path) do nothing;
   end loop;
   for j in 4..6 loop
    insert into support_folders(path,hospital,drive_id,folder_name) values(paths[j],u::text,ids->>(j-1),names[j]) on conflict(path) do nothing;
   end loop;
   j:=6;
   for v in select jsonb_array_elements(b->'batch') loop
    insert into support_files(ticket,origin,site,author,provider,drive_id,name,mime,bytes,digest) values(target,seq,item.site,who,u,ids->>j,v->>'name',v->>'mime',(v->>'bytes')::int,v->>'digest');j:=j+1;
   end loop;
   if (select count(*) from support_files where ticket=target and removed is null)>5 then raise exception 'Attachment limit';end if;
  else
   select * into strict f from support_files where ticket=target and id=(b->>'file')::uuid and provider=u and removed is null;
   if op='remove' then
    update support_files set removed=now() where id=f.id;
   elsif op='finish' then
    update drive_folder_registry set ready=true where path=any(paths) and not ready;
    update support_folders set ready=true where path=any(paths) and not ready;
    update support_files set uploaded=coalesce(uploaded,now()) where id=f.id;
    -- Draft membership is captured on save; never accumulate removed files in a revision.
   end if;
  end if;
 elsif op not in ('list','preview','download') then raise insufficient_privilege;end if;
 if op<>'list' then
  insert into event_log(actor_id,staff,operation,scope,detail) values(who,staff_mode,'Support attachment '||op,item.site,jsonb_build_object('id',target,'revision',seq,'file',b->>'file'));
 end if;
 if op in ('upload','preview','download') then
  select * into strict f from support_files a where a.ticket=target and a.id=(b->>'file')::uuid and a.provider=u and a.site=item.site and a.author=item.author and a.retired is null
   and (op='upload' or a.uploaded is not null) and case when seq=current_item.rev and item.state='Draft' then a.removed is null
   else exists(select from support_versions z where z.ticket=target and z.rev=seq and z.file=a.id) end;
  select jsonb_agg(jsonb_build_object('id',drive_id,'name',folder_name,'ready',ready) order by array_position(paths,path)) into folders from
   (select path,drive_id,folder_name,ready from drive_folder_registry where path=any(paths) union all select path,drive_id,folder_name,ready from support_folders where path=any(paths) and hospital=u::text)x;
  return jsonb_build_object('folders',folders,'file',to_jsonb(f));
 end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'name',a.name,'mime',a.mime,'bytes',a.bytes,'uploaded',a.uploaded,'author',l.email,'digest',a.digest) order by a.created,a.id),'[]') into result
 from support_files a join login l on l.person=a.author where a.ticket=target and a.provider=u and a.site=item.site and a.author=item.author and a.retired is null and
 case when seq=current_item.rev and item.state='Draft' then a.removed is null else exists(select from support_versions z where z.ticket=target and z.rev=seq and z.file=a.id) end;
 return jsonb_build_object('files',result);
end $$;
revoke all on function welmity_admin.support_file(text,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function welmity_admin.support_file(text,text,jsonb) to welmity_admin_runtime;
-- Review only: retention policy does not authorize provider disposal. Quarantine stale
-- draft-only registrations in bounded batches, preserving metadata and immutable versions.
create function welmity_admin.support_retention(apply_review boolean) returns jsonb language plpgsql security definer
 set search_path=pg_catalog,partner_private,welmity_admin,pg_temp as $$
declare emp uuid;f support_files;total int:=0;
begin
 select e.id into strict emp from sessions s join users e on e.id=s.user_id join roles r on r.id=e.role_id
 where s.token_hash=current_setting('welmity.register_session',true) and s.expires_at>clock_timestamp() and e.active and not e.qa_account and not e.must_change_password and r.is_owner;
 if not exists(select from drive_retention_plan where singleton and holds='[]' and rules='[]' for share) then return '{"held":true}';end if;
 for f in select a.* from support_files a where a.retired is null and a.created<now()-interval '30 days'
  and (a.removed<now()-interval '30 days' or exists(select from latest q where q.id=a.ticket and q.state='Draft' and q.happened<now()-interval '30 days' and not exists(select from grants_live g where g.principal=a.author and g.site=a.site)))
  and not exists(select from support_versions z join request_log q on q.id=z.ticket and q.rev=z.rev where z.ticket=a.ticket and z.file=a.id and q.state<>'Draft') order by a.created limit 25 loop
  perform pg_advisory_xact_lock(hashtextextended(f.ticket::text,206));
  if exists(select from support_versions z join request_log q on q.id=z.ticket and q.rev=z.rev where z.ticket=f.ticket and z.file=f.id and q.state<>'Draft') then continue;end if;
  if apply_review then
   update support_files set removed=coalesce(removed,now()),retired=now() where id=f.id and retired is null;
   insert into event_log(actor_id,staff,operation,scope,detail) values(emp,true,'Draft attachment quarantined',f.site,jsonb_build_object('id',f.ticket,'file',f.id));
  end if;total:=total+1;
 end loop;return jsonb_build_object('count',total);
end $$;
revoke all on function welmity_admin.support_retention(boolean) from public,anon,authenticated,service_role;
grant execute on function welmity_admin.support_retention(boolean) to welmity_admin_runtime;
commit;