begin;
set local search_path=pg_catalog,pg_temp;
set local lock_timeout='5s';
set local statement_timeout='10s';
do $$
begin
 perform pg_advisory_xact_lock(784392613);
 if current_user<>'postgres' or session_user not in ('postgres','cli_login_postgres') or current_database()<>'postgres'
 or inet_server_port() is distinct from 5432 or pg_is_in_recovery() or (select system_identifier::text from pg_control_system()) is distinct from '7709920285411005668'
 or (select count(*) from supabase_migrations.schema_migrations)<>212 or (select max(version) from supabase_migrations.schema_migrations)<>'20270101043000'
 or (select md5(string_agg(version,',' order by version)) from supabase_migrations.schema_migrations)<>'dfaecce64fbef09d92bc5e45f265ce0f'
 or exists(select from (values ('welmity_admin.partner_portal_203(text,text,jsonb)','17edeb788c6dd7d4aa8667f0d8d39a00'),
 ('welmity_admin.partner_portal(text,text,jsonb)','cee9d0b9b3062080952d2cbb56db06f4'),('welmity_admin.institution(text,text,jsonb)','956ab1fe4cde85f8fb41578fe7ada1e3'),
 ('welmity_admin.partner_staff(text,jsonb)','d82590455f0201f1774f55084ec48749')) v(sig,digest) where (select md5(prosrc) from pg_proc where oid=v.sig::regprocedure) is distinct from v.digest)
 then raise exception 'Unexpected request workflow baseline';end if;
end $$;

-- Invoker-only: input is the bounded set of cards already authorized by partner_portal.
-- Do not change doctor_card: existing approval guards compare that snapshot verbatim.
create function partner_private.request_windows(location_key text,cards jsonb,practice boolean) returns jsonb
language sql stable set search_path=pg_catalog,partner_private,welmity_admin,welmity_network,pg_temp as $$
 with visible as materialized (
  select card,n,a.id,a.version,a.doctor_slug,i.zone from jsonb_array_elements(cards) with ordinality t(card,n)
  join doctor_affiliations a on a.id=(card->>'affiliation_id')::uuid and a.hospital_slug=location_key
  join affiliation_decision d on d.id=a.id and d.affiliation_version=a.version
  join site_index i on i.hospital=location_key
  where n<=41 and ((practice and i.provenance='synthetic' and a.status='pending' and d.state='pending' and a.appointment->>'state'='TEST')
   or (not practice and i.provenance='genuine' and d.state='confirmed' and a.status='confirmed'))
 ), matched as (
  select v.id,s.id sid,s.version,s.calendar c,row_number() over(partition by v.id order by s.calendar->>'iso',s.start_time,s.id) rn
  from visible v join schedule_scope z on z.affiliation=v.id and z.affiliation_version=v.version
  join doctor_schedules s on s.id=z.id and s.version=z.schedule_version and s.doctor_slug=v.doctor_slug
  where ((practice and s.status='draft' and s.calendar->>'state'='TEST') or (not practice and v.card->>'professionally_eligible'='true' and s.status='active'))
   and s.calendar->>'expires_on'>=current_date::text and s.calendar->>'affiliation'=v.id::text and s.calendar->>'affiliationVersion'=v.version::text
 ), grouped as (
  select id,jsonb_agg(jsonb_build_object('key',md5(sid::text||':'||version::text),'day',c->>'day','start_time',c->>'start_time','end_time',c->>'end_time',
   'mode',c->>'mode','zone',c->>'zone','duration_minutes',c->>'duration_minutes','starts_on',c->>'starts_on','expires_on',c->>'expires_on',
   'periods',(select jsonb_agg(jsonb_build_object('type',e->>'type','from',e->>'from','until',e->>'until','start',e->>'start','end',e->>'end')) from jsonb_array_elements(c->'periods') e)) order by rn) list
  from matched where rn<=40 group by id
 ) select coalesce(jsonb_agg(v.card||jsonb_build_object('branch_zone',v.zone,'windows',coalesce(g.list,'[]')) order by v.n),'[]') from visible v left join grouped g on g.id=v.id
$$;
revoke all on function partner_private.request_windows(text,jsonb,boolean) from public,anon,authenticated,service_role,welmity_admin_runtime;

-- Read the current record only after the existing staff detail gate has authorized this request.
create function partner_private.review_context(entry jsonb,practice boolean) returns jsonb language plpgsql stable
set search_path=pg_catalog,partner_private,welmity_admin,welmity_network,pg_temp as $$
declare branch_key text:=entry->>'site'; category text:=entry->>'area'; section_key text:=substr(category,10); prior jsonb:=entry->'baseline';
 p jsonb:=entry->'payload'; fresh jsonb; current_row jsonb; link_ref text:=nullif(p->>'ref',''); changed boolean;
begin
 if branch_key is null then return '{}';end if;
 if category like 'Hospital:%' then
  fresh:=institution_data(branch_key,section_key,practice);
  changed:=prior->>'stamp' is distinct from md5(fresh::text);
  if section_key='profile' then current_row:=(fresh->'core')-array['capacity','international','clinical'];
  elsif section_key in ('capacity','international') then current_row:=fresh->'core'->section_key;
  elsif link_ref is not null then
   select v into current_row from jsonb_array_elements(fresh->'items') with ordinality t(v,n) where coalesce(v->>'ref',n::text)=link_ref limit 1;
   if not found then select v->'payload' into current_row from jsonb_array_elements(fresh->'approved') v where coalesce(nullif(v#>>'{payload,ref}',''),v->>'id')=link_ref limit 1;end if;
  end if;
 elsif category='doctors' and p?'change_type' and (not practice or p?'ems_link') then
  if practice then select card into current_row from practice_doctors(branch_key,p->>'change_type'='Schedule change','',0,p->>'affiliation_id') limit 1;
  else current_row:=doctor_card(branch_key,(p->>'affiliation_id')::uuid,p->>'change_type'='Schedule change');end if;
  changed:=current_row is distinct from prior;
 elsif category='profile' then
  select to_jsonb(h) into current_row from profile h where h.slug=branch_key;
  changed:=current_row is distinct from prior;
 end if;
 return jsonb_build_object('current',current_row,'stale',changed);
exception when no_data_found or insufficient_privilege or invalid_text_representation then return '{"stale":true}';
end $$;
revoke all on function partner_private.review_context(jsonb,boolean) from public,anon,authenticated,service_role,welmity_admin_runtime;

do $$
declare core text:=pg_get_functiondef('welmity_admin.partner_portal_203(text,text,jsonb)'::regprocedure);
 portal text:=pg_get_functiondef('welmity_admin.partner_portal(text,text,jsonb)'::regprocedure);
 staff text:=pg_get_functiondef('welmity_admin.partner_staff(text,jsonb)'::regprocedure);
 inst text:=pg_get_functiondef('welmity_admin.institution(text,text,jsonb)'::regprocedure);
 put text:='insert into request_log(id,rev,author,site,area,state,payload,baseline)';
 scope_key text:=$a$area_key:=result->>'page';branch:=result#>>'{scope,site}';$a$;
 marker text:=$a$return result||jsonb_build_object('test',exists(select from login where person=(result#>>'{item,author}')::uuid and test_site is not null));$a$;
begin
 if strpos(core,put)=0 or strpos(portal,scope_key)=0 or strpos(staff,marker)=0 or strpos(inst,'else target:=gen_random_uuid();end if;')=0 then raise exception 'Missing request anchors';end if;
 -- Repeated initial writes collide on the existing (id,rev) key. Later writes retain all existing revision checks.
 core:=replace(core,'target:=coalesce(target,gen_random_uuid());',$b$target:=coalesce(target,md5(who::text||':'||(b->>'requestKey')::uuid::text)::uuid,gen_random_uuid());$b$);
 inst:=replace(inst,'else target:=gen_random_uuid();end if;',$b$else target:=coalesce(md5(person_id::text||':'||(b->>'requestKey')::uuid::text)::uuid,gen_random_uuid());end if;$b$);
 core:=replace(core,$a$if area_key='files' then$a$,$a$if area_key='files' and op='submit' then$a$);
 core:=replace(core,put,$b$
  if area_key='doctors' and data_in->>'change_type'='Schedule change' then
   if data_in?'changes' then
    if previous is null or previous->>'more_hours'='true' then raise exception 'Doctor record changed';end if;
    facts:=partner_private.request_windows(branch,jsonb_build_array(previous),acct.test_site is not null)->0;
    if facts is null then raise exception 'Doctor record changed';end if;
    data_in:=data_in||jsonb_build_object('schedule_context',jsonb_build_object('windows',facts->'windows','branch_zone',facts->'branch_zone'));
    result:=result||jsonb_build_object('scheduleCheck',facts);
   elsif item.payload?'changes' or (b?'requestKey' and (item.id is null or item.payload->>'change_type' is distinct from 'Schedule change')) then raise exception 'Structured windows required';end if;
  end if;
  $b$||put);
 portal:=replace(portal,scope_key,scope_key||$b$
 if area_key='doctors' and branch is not null and b->>'doctorView'='schedules' and jsonb_typeof(result->'affiliations')='array' then
  result:=result||jsonb_build_object('affiliations',partner_private.request_windows(branch,result->'affiliations',coalesce((result->>'test')::boolean,false)));
 end if;
 $b$);
 -- Preserve the last sender-visible correction on resumed draft revisions, never invent a reviewer event.
 portal:=replace(portal,'r.happened,r.feedback,case when area_key=r.area',$b$r.happened,case when r.state='Draft' then (select t.feedback from request_log t where t.id=r.id and t.state='Correction' and t.rev<r.rev order by t.rev desc limit 1) else r.feedback end feedback,case when area_key=r.area$b$);
 inst:=replace(inst,'q.state,q.feedback,q.happened,q.reviewer',$b$q.state,case when q.state='Draft' then (select f.feedback from request_log f where f.id=q.id and f.state='Correction' and f.rev<q.rev order by f.rev desc limit 1) else q.feedback end feedback,q.happened,q.reviewer$b$);
 staff:=replace(staff,marker,$b$result:=result||jsonb_build_object('test',exists(select from login where person=(result#>>'{item,author}')::uuid and test_site is not null));
 return result||partner_private.review_context(result->'item',(result->>'test')::boolean);$b$);
 if strpos(core,'requestKey')=0 or strpos(inst,'requestKey')=0 or strpos(core,'scheduleCheck')=0 or strpos(portal,'end feedback')=0 or strpos(inst,'end feedback')=0 then raise exception 'Incomplete request changes';end if;
 execute core;execute portal;execute inst;execute staff;
end $$;
commit;