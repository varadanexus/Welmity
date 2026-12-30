-- M03.5.4. WELMITY gokdkwtgudroxvkmibmn only.
begin;
set local search_path=pg_catalog,pg_temp;
set local lock_timeout='5s';
do $$ begin
 perform pg_advisory_xact_lock(784392636);
 if current_user<>'postgres' or session_user not in ('postgres','cli_login_postgres') or current_database()<>'postgres'
 or inet_server_port() is distinct from 5432 or pg_is_in_recovery()
 or (select system_identifier::text from pg_control_system()) is distinct from '7709920285411005668'
 or (select count(*) from supabase_migrations.schema_migrations)<>186
 or (select max(version) from supabase_migrations.schema_migrations) is distinct from '20261229130000'
 or (select md5(string_agg(version,',' order by version)) from supabase_migrations.schema_migrations) is distinct from 'df3773a3345d6f4002ad062cf9d13ef3'
 then raise exception 'Provider baseline mismatch'; end if;
end $$;

create table welmity_network.removal (
 batch uuid primary key default gen_random_uuid(), xid xid8 unique not null default pg_current_xact_id(),
 recorded_at timestamptz not null default clock_timestamp(), actor uuid, authority text not null,
 reason text not null, confirmation text not null, snapshot jsonb not null
);
create table welmity_network.retired (
 id uuid primary key, slug text unique not null, number bigint unique,
 batch uuid not null references welmity_network.removal
);
create table welmity_network.file_cleanup (
 id uuid primary key, batch uuid not null references welmity_network.removal,
 mapping jsonb not null, completed timestamptz
);
do $$ declare t text; begin
 foreach t in array array['removal','retired','file_cleanup'] loop
  execute format('alter table welmity_network.%I enable row level security',t);
  execute format('revoke all on welmity_network.%I from public,anon,authenticated,service_role,welmity_admin_runtime',t);
 end loop;
end $$;

-- Only exact before-images written by the private procedure in this transaction can leave.
create function welmity_network.removal_guard() returns trigger language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
begin
 if tg_op='DELETE' and exists(select from welmity_network.removal m,
 lateral jsonb_array_elements(m.snapshot->tg_table_name) x(row_data)
 where m.xid=pg_current_xact_id() and x.row_data=to_jsonb(old)) then return old; end if;
 raise exception 'Protected provider record';
end $$;
revoke all on function welmity_network.removal_guard() from public,anon,authenticated,service_role,welmity_admin_runtime;
create trigger immutable_removal before update or delete on welmity_network.removal for each row execute function welmity_network.removal_guard();
create trigger immutable_retired before update or delete on welmity_network.retired for each row execute function welmity_network.removal_guard();
create trigger immutable_history before update or delete on welmity_network.journal for each row execute function welmity_network.removal_guard();

-- Keep the original revision function and every insert/update check intact.
do $$ declare rel regclass; tr text; begin
 foreach rel in array array['welmity_network.schedule_scope'::regclass,
  'welmity_network.affiliation_decision'::regclass,
  'welmity_network.registration_key'::regclass,
  'welmity_admin.doctor_schedules'::regclass,
  'welmity_admin.doctor_affiliations'::regclass,
  'welmity_admin.doctor_credentials'::regclass,
  'welmity_admin.doctor_commercial'::regclass,
  'welmity_admin.hospital_credentials'::regclass,
  'welmity_admin.hospital_commercial'::regclass,
  'welmity_network.relationship'::regclass,
  'welmity_network.site_contact'::regclass,
  'welmity_network.site_detail'::regclass,
  'welmity_network.manager_assignment'::regclass,
  'welmity_network.drive_document_registry'::regclass,
  'welmity_network.drive_folder_registry'::regclass,
  'welmity_network.identity_state'::regclass,
  'welmity_admin.hospital_master'::regclass,
  'welmity_admin.doctor_master'::regclass] loop
  select tgname into tr from pg_trigger where tgrelid=rel and tgfoid='welmity_network.record_revision'::regproc;
  if found then
   execute format('drop trigger %I on %s',tr,rel);
   execute format('create trigger %I before insert or update on %s for each row execute function welmity_network.record_revision()',tr,rel);
  end if;
  execute format('create trigger protected_removal before delete on %s for each row execute function welmity_network.removal_guard()',rel);
 end loop;
end $$;

create function welmity_network.no_reuse() returns trigger language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
begin
 if tg_table_name='identity_state' then
  if exists(select from welmity_network.retired where id=new.id) then raise exception 'Retired provider identity'; end if;
 elsif exists(select from welmity_network.retired where slug=new.slug or number=(to_jsonb(new)->>'hospital_number')::bigint) then
  raise exception 'Retired provider identifier';
 end if;
 return new;
end $$;
revoke all on function welmity_network.no_reuse() from public,anon,authenticated,service_role,welmity_admin_runtime;
create trigger prevent_reuse before insert or update on welmity_network.identity_state for each row execute function welmity_network.no_reuse();
create trigger prevent_reuse before insert or update on welmity_admin.hospital_master for each row execute function welmity_network.no_reuse();
create trigger prevent_reuse before insert or update on welmity_admin.doctor_master for each row execute function welmity_network.no_reuse();

create function welmity_network.require_admin(page text) returns uuid language plpgsql set search_path=pg_catalog,pg_temp as $$
declare a uuid:=welmity_admin.site_actor(); root boolean; lim jsonb; d record; area text:=split_part(page,'-',1);
begin
 select r.is_owner into strict root from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id
 join welmity_admin.sessions s on s.user_id=u.id where u.id=a and s.token_hash=current_setting('welmity.register_session',true)
 and s.expires_at>clock_timestamp() and u.active and not u.must_change_password and not u.qa_account for share of s,u,r;
 if root then return a; end if;
 select * into strict d from welmity_admin.delegated_access_v1() where employee=a;
 lim:=welmity_admin.ems_limits_v1(a,null)->page;
 if area in ('hospital','doctor') then area:=area||'s'; end if;
 if (page=any(d.resources) and d.effective @> array[page||'.read',page||'.write',page||'.edit']
 and (page not in ('hospitals','doctors','doctor-credentials','hospital-credentials','doctor-affiliations') or (page||'.verify')=any(d.effective))
 and (page not like '%-commercial' or (page||'.financial')=any(d.effective))
 and (not 'pages.explicit'=any(d.effective) or ('page:'||area||'/'||page||'.open')=any(d.effective))
 and (lim is null or (lim->>'active'='true' and lim->>'mode'='full' and (lim->>'ends' is null or (lim->>'ends')::timestamptz>clock_timestamp())))) is not true
 then raise insufficient_privilege; end if;
 return a;
end $$;
revoke all on function welmity_network.require_admin(text) from public,anon,authenticated,service_role,welmity_admin_runtime;

-- Invoker rights. No runtime grant. Shared by authenticated EMS and the single guarded cutover below.
create function welmity_network.remove_batch(h text[],d text[],a uuid,reason text,confirmation text,expected text)
returns jsonb language plpgsql set search_path=pg_catalog,pg_temp as $$
declare
 ids uuid[]; n int:=cardinality(h)+cardinality(d); rec record; rows_json jsonb; snap jsonb:='{}'; counts jsonb:='{}';
 blockers text[]:='{}'; label text; digest text; result jsonb; b uuid; affected int; files int; phase int;
begin
 if n is null or n not between 1 and 25 then raise exception 'Invalid provider selection'; end if;
 -- Serialize only the short inspection/commit transaction, never human review or Drive I/O.
 lock table welmity_network.schedule_scope,
  welmity_network.affiliation_decision,
  welmity_network.registration_key,
  welmity_admin.doctor_schedules,
  welmity_admin.doctor_affiliations,
  welmity_admin.doctor_credentials,
  welmity_admin.doctor_commercial,
  welmity_admin.hospital_credentials,
  welmity_admin.hospital_commercial,
  welmity_network.relationship,
  welmity_network.site_contact,
  welmity_network.site_detail,
  welmity_network.manager_assignment,
  welmity_network.drive_document_registry,
  welmity_network.drive_folder_registry,
  welmity_network.identity_state,
  welmity_admin.hospital_master,
  welmity_admin.doctor_master,
  public.welmity_providers,welmity_admin.treatment_pricing,welmity_network.membership,
  welmity_network.principal,welmity_network.profile_claim in share row exclusive mode;
 select array_agg(id order by id) into ids from welmity_network.identity_state where hospital=any(h) or doctor=any(d);
 if cardinality(ids) is distinct from n then raise exception 'Selection changed'; end if;
 if exists(select from public.welmity_providers where slug=any(h||d))
 or exists(select from welmity_network.identity_state where id=any(ids) and (listing not in ('unreleased','withdrawn') or portal='enabled' or verification_hold))
 or exists(select from welmity_admin.hospital_master where slug=any(h) and published_version is not null)
 or exists(select from welmity_admin.doctor_master where slug=any(d) and published_version is not null)
 then blockers:=array_append(blockers,'Resolve publication, portal access or verification hold'); end if;
 if exists(select from welmity_admin.treatment_pricing where hospital_slug=any(h)) then blockers:=array_append(blockers,'Resolve linked pricing'); end if;
 if exists(select from welmity_admin.doctor_affiliations where hospital_slug=any(h) and not (doctor_slug=any(d)))
 then blockers:=array_append(blockers,'Hospital still linked to a doctor'); end if;
 if exists(select from welmity_network.membership where site=any(h)) or exists(select from welmity_network.principal where doctor=any(d))
 or exists(select from welmity_network.profile_claim where doctor=any(d)) then blockers:=array_append(blockers,'Resolve portal memberships or claims'); end if;
 if exists(select from welmity_network.drive_document_registry where provider=any(ids) and status='pending')
 then blockers:=array_append(blockers,'Complete pending file transfers'); end if;
 select count(*) into files from welmity_network.drive_document_registry where provider=any(ids) and status='ready' and category<>'General Documents';
 for phase in 1..2 loop
  for rec in select * from (values
   (0,'welmity_network','schedule_scope','id in (select id from welmity_admin.doctor_schedules where doctor_slug=any($2))'),
   (1,'welmity_network','affiliation_decision','id in (select id from welmity_admin.doctor_affiliations where doctor_slug=any($2))'),
   (2,'welmity_network','registration_key','id in (select id from welmity_admin.doctor_credentials where doctor_slug=any($2))'),
   (3,'welmity_admin','doctor_schedules','doctor_slug=any($2)'),
   (4,'welmity_admin','doctor_affiliations','doctor_slug=any($2)'),
   (5,'welmity_admin','doctor_credentials','doctor_slug=any($2)'),
   (6,'welmity_admin','doctor_commercial','doctor_slug=any($2)'),
   (7,'welmity_admin','hospital_credentials','hospital_slug=any($1)'),
   (8,'welmity_admin','hospital_commercial','hospital_slug=any($1)'),
   (9,'welmity_network','relationship','site=any($1)'),
   (10,'welmity_network','site_contact','provider=any($3)'),
   (11,'welmity_network','site_detail','id=any($3)'),
   (12,'welmity_network','manager_assignment','provider=any($3)'),
   (13,'welmity_network','drive_document_registry','provider=any($3)'),
   (14,'welmity_network','drive_folder_registry','provider=any($3)'),
   (15,'welmity_network','identity_state','id=any($3)'),
   (16,'welmity_admin','hospital_master','slug=any($1)'),
   (17,'welmity_admin','doctor_master','slug=any($2)')
  ) as targets(seq,ns,rel,predicate) order by seq loop
   if phase=1 then
    execute format('select coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)),''[]''::jsonb) from %I.%I t where %s',rec.ns,rec.rel,rec.predicate)
     into rows_json using h,d,ids;
    snap:=snap||jsonb_build_object(rec.rel,rows_json);
    if jsonb_array_length(rows_json)>0 then counts:=counts||jsonb_build_object(rec.rel,jsonb_array_length(rows_json)); end if;
   elsif counts ? rec.rel then
    execute format('delete from %I.%I where %s',rec.ns,rec.rel,rec.predicate) using h,d,ids;
    get diagnostics affected=row_count;
    if affected<>(counts->>rec.rel)::int then raise exception 'Dependency changed'; end if;
   end if;
  end loop;
  exit when phase=2;
  if a is not null then
   for rec in select replace(k,'_','-') as child from jsonb_object_keys(counts) k
    where k in ('hospital_credentials','hospital_commercial','doctor_credentials','doctor_affiliations','doctor_schedules','doctor_commercial')
   loop
    if welmity_network.require_admin(rec.child) is distinct from a then raise insufficient_privilege; end if;
   end loop;
   if counts ? 'drive_document_registry' and exists(select from welmity_admin.delegated_access_v1()
     where employee=a and not effective @> array['hospitals.file-view','hospitals.file-remove'])
    then raise insufficient_privilege; end if;
  end if;
  label:='DELETE '||n;
  digest:=encode(sha256(convert_to(jsonb_build_array(a,snap,blockers)::text,'UTF8')),'hex');
  result:=jsonb_build_object('revision',digest,'phrase',label,'counts',counts,'blockers',blockers,'files',files,
   'providers',(select jsonb_agg(jsonb_build_object('name',item->>'name','slug',item->>'slug','number',item->>'hospital_number'))
    from jsonb_array_elements((snap->'hospital_master')||(snap->'doctor_master')) items(item)));
  if expected is null then return result; end if;
  if expected<>digest or cardinality(blockers)>0 or confirmation is distinct from label or reason is null
   or length(btrim(reason)) not between 8 and 500 or reason !~ '[^[:space:]]' then raise exception 'Review deletion again'; end if;
  insert into welmity_network.removal(actor,authority,reason,confirmation,snapshot)
   values(a,case when a is null then 'M03.5.4 Owner instruction' else 'EMS Administrator' end,btrim(reason),label,snap) returning batch into b;
  insert into welmity_network.retired select i.id,coalesce(i.hospital,i.doctor),m.hospital_number,b
   from welmity_network.identity_state i left join welmity_admin.hospital_master m on m.slug=i.hospital where i.id=any(ids);
  insert into welmity_admin.audit(actor_id,module,action,target)
   select a,case when hospital is null then 'doctors' else 'hospitals' end,'permanent_delete',coalesce(hospital,doctor)
   from welmity_network.identity_state where id=any(ids);
  insert into welmity_network.file_cleanup(id,batch,mapping)
   select f.id,b,jsonb_build_object('file',to_jsonb(f),'folders',
    (select jsonb_agg(jsonb_build_object('id',g.drive_id,'name',g.folder_name,'ready',g.ready) order by array_position(paths.path_list,g.path))
     from welmity_network.drive_folder_registry g where g.path=any(paths.path_list)))
   from welmity_network.drive_document_registry f cross join lateral
    (select array['Healthcare Network','Hospitals',f.provider::text,f.folder_path] path_list) paths
   where f.provider=any(ids) and f.status='ready' and f.category<>'General Documents';
 end loop;
 return jsonb_build_object('batch',b,'files',files);
end $$;
revoke all on function welmity_network.remove_batch(text[],text[],uuid,text,text,text) from public,anon,authenticated,service_role,welmity_admin_runtime;

create function welmity_admin.provider_removal(page text,op text,keys text[],reason text,confirmation text,expected text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare a uuid; h text[]:='{}'; d text[]:='{}'; answer jsonb;
begin
 if page='hospitals' then h:=keys; elsif page='doctors' then d:=keys; else raise insufficient_privilege; end if;
 a:=welmity_network.require_admin(page);
 if op='inspect' then expected:=null;
 elsif op is distinct from 'delete' or expected is null then raise insufficient_privilege; end if;
 answer:=welmity_network.remove_batch(h,d,a,reason,confirmation,expected);
 if welmity_network.require_admin(page) is distinct from a then raise insufficient_privilege; end if;
 return answer;
end $$;
revoke all on function welmity_admin.provider_removal(text,text,text[],text,text,text) from public,anon,authenticated,service_role;
grant execute on function welmity_admin.provider_removal(text,text,text[],text,text,text) to welmity_admin_runtime;

-- The EMS service consumes only committed, previously approved jobs. Never accept a Drive ID from the browser.
create function welmity_admin.provider_cleanup(done uuid) returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare a uuid:=welmity_network.require_admin('hospitals'); job jsonb;
begin
 if exists(select from welmity_admin.delegated_access_v1() where employee=a and not effective @> array['hospitals.file-view','hospitals.file-remove'])
 then raise insufficient_privilege; end if;
 if done is not null then
  update welmity_network.file_cleanup set completed=clock_timestamp() where id=done and completed is null;
  if found then insert into welmity_admin.audit(actor_id,module,action,target) values(a,'hospitals','media_trashed',done::text); end if;
  return null;
 end if;
 select mapping into job from welmity_network.file_cleanup where completed is null order by id for update skip locked limit 1;
 return job;
end $$;
revoke all on function welmity_admin.provider_cleanup(uuid) from public,anon,authenticated,service_role;
grant execute on function welmity_admin.provider_cleanup(uuid) to welmity_admin_runtime;

-- One-time Owner-directed cutover. No impersonated session, callable bypass or future wildcard cleanup.
do $$
declare h text[]:=array['welmity-demo-hospital']; d text[]:=array['welmity-test-doctor']; review jsonb;
begin
 review:=welmity_network.remove_batch(h,d,null,null,null,null);
 if review->'counts' is distinct from '{"hospital_master":1,"doctor_master":1,"identity_state":2}'::jsonb
 or (select count(*) from welmity_network.identity_state)<>2
 or not exists(select from welmity_network.identity_state i join welmity_admin.hospital_master m on i.hospital=m.slug
  where i.id='55bb649e-ca1e-4537-8d94-03d34a81e8db' and i.revision=1 and m.slug=h[1] and m.hospital_number=1 and m.version=2 and m.name='WELMITY Demo Hospital')
 or not exists(select from welmity_network.identity_state i join welmity_admin.doctor_master m on i.doctor=m.slug
  where i.id='6a30ec84-5372-47bd-ab05-54ca38184d87' and i.revision=1 and m.slug=d[1] and m.version=3 and m.name='WELMITY Test Doctor')
 then raise exception 'Owner inventory mismatch'; end if;
 perform welmity_network.remove_batch(h,d,null,'Owner-confirmed synthetic inventory removal under M03.5.4','DELETE 2',review->>'revision');
 if exists(select from welmity_network.identity_state) or exists(select from welmity_admin.hospital_master)
 or exists(select from welmity_admin.doctor_master) or (select count(*) from welmity_network.retired)<>2
 then raise exception 'Incomplete synthetic removal'; end if;
end $$;
commit;
