begin;
set local search_path=pg_catalog,pg_temp;
set local lock_timeout='5s';
set local statement_timeout='8s';
do $$ begin
 perform pg_advisory_xact_lock(784392613);
 if current_user<>'postgres' or session_user not in ('postgres','cli_login_postgres') or current_database()<>'postgres'
 or inet_server_port() is distinct from 5432 or pg_is_in_recovery() or (select system_identifier::text from pg_control_system()) is distinct from '7709920285411005668'
 or (select count(*) from supabase_migrations.schema_migrations)<>208 or (select max(version) from supabase_migrations.schema_migrations)<>'20270101022000'
 or (select md5(string_agg(version,',' order by version)) from supabase_migrations.schema_migrations)<>'1d5c7fc502f555370e4fbbee45645935'
 or to_regclass('welmity_network.schedule_scope') is null then raise exception 'Unexpected M03.10.9 baseline';end if;
end $$;
set local search_path=pg_catalog,partner_private,welmity_network,welmity_admin,pg_temp;

-- Private, invoker-only projection. Never include evidence, contact details, notes or raw calendars.
create function partner_private.doctor_card(location_key text,link_key uuid,with_hours boolean) returns jsonb
language sql stable set search_path=pg_catalog,partner_private,welmity_network,welmity_admin,pg_temp as $$
 with confirmed as materialized (
  select a.id,a.version,d.slug,d.name,a.designation,f.department,a.starts_on,a.expires_on,
   daterange(a.starts_on,a.expires_on,'[]') @> current_date and site_ready(location_key) and doctor_ready(d.slug) ready
  from doctor_affiliations a join affiliation_decision f on f.id=a.id and f.affiliation_version=a.version
  join doctor_master d on d.slug=a.doctor_slug join identity_state i on i.doctor=d.slug
  where a.id=link_key and a.hospital_slug=location_key and i.provenance='genuine' and f.state='confirmed' and a.status='confirmed'
 ), windows as (
  select s.id,s.version,s.calendar c from confirmed a join schedule_scope z on z.affiliation=a.id and z.affiliation_version=a.version
  join doctor_schedules s on s.id=z.id and s.version=z.schedule_version and s.doctor_slug=a.slug
  where with_hours and a.ready and s.status='active' and s.calendar->>'expires_on'>=current_date::text
   and s.calendar->>'affiliation'=a.id::text and s.calendar->>'affiliationVersion'=a.version::text
  order by s.calendar->>'iso',s.start_time,s.id limit 41
 ), hours as (
  select string_agg(concat_ws(' ',c->>'day',concat(c->>'start_time','–',c->>'end_time'),c->>'zone','·',c->>'mode',
   c->>'duration_minutes','min ·',c->>'starts_on','to',c->>'expires_on',
   (select string_agg(concat_ws(' ', '·',case when e->>'type'='Replacement window' then concat('Instead: ',e->>'start','–',e->>'end') else 'Unavailable' end,e->>'from','to',e->>'until'), ' ' order by e->>'from') from jsonb_array_elements(c->'periods') e)), E'\n' order by c->>'iso',c->>'start_time',id) filter(where rn<=40) summary,
   string_agg(id::text||':'||version::text,',' order by id) revisions,count(*) total from (select *,row_number() over(order by c->>'iso',c->>'start_time',id) rn from windows) w
 )
 select jsonb_strip_nulls(jsonb_build_object('affiliation_id',a.id,'record_version',md5(concat_ws(':',a.id,a.version,a.ready,h.revisions)),
  'name',a.name,'designation',a.designation,'department',a.department,'starts_on',a.starts_on,'expires_on',a.expires_on,
  'professionally_eligible',a.ready,'consultation_hours',case when with_hours then h.summary end,'more_hours',h.total>40))
 from confirmed a cross join hours h
$$;
revoke all on function partner_private.doctor_card(text,uuid,boolean) from public,anon,authenticated,service_role,welmity_admin_runtime;

-- Keep the existing browser/grant, request concurrency, revision and audit machinery.
do $migration$
declare f text:=pg_get_functiondef('welmity_admin.partner_portal_203(text,text,jsonb)'::regprocedure);
 read_anchor text:=$a$select jsonb_agg(x) into facts from (select d.name,a.designation,f.department,a.starts_on,a.expires_on,f.state,doctor_ready(d.slug) professionally_eligible from doctor_affiliations a join doctor_master d on d.slug=a.doctor_slug join identity_state i on i.doctor=d.slug join affiliation_decision f on f.id=a.id and f.affiliation_version=a.version where a.hospital_slug=branch and i.provenance='genuine' and f.state='confirmed' and a.status='confirmed' order by d.name limit 40 offset skip_rows)x;$a$;
 write_anchor text:=$a$elsif area_key='doctors' and op='submit' and nullif(data_in->>'doctor','') is not null then
   if not exists(select from doctor_master d where d.slug=data_in->>'doctor' and doctor_ready(d.slug) and released('doctor',d.slug)) then raise exception 'Unavailable doctor';end if;$a$;
 send_anchor text:=$a$select * into strict item from latest where id=target and area='doctors' and state='Approved' and rev=expect_rev;$a$;
 review_anchor text:=$a$if next_state='Approved' and item.area='profile'$a$;
begin
 f:=replace(f,chr(13),'');write_anchor:=replace(write_anchor,chr(13),'');
 if strpos(f,read_anchor)=0 or strpos(f,write_anchor)=0 then raise exception 'Unexpected portal function';end if;
 f:=replace(f,read_anchor,$read$
  if branch is null or acct.test_site is not null or not exists(select from identity_state where hospital=branch and provenance='genuine') then raise exception 'Not granted';end if;
  if b->>'doctorView' is distinct from 'invite' then
   select jsonb_agg(partner_private.doctor_card(branch,x.id,b->>'doctorView'='schedules') order by x.name,x.id) into facts from (
    select a.id,d.name from doctor_affiliations a join doctor_master d on d.slug=a.doctor_slug join identity_state i on i.doctor=d.slug
    join affiliation_decision f on f.id=a.id and f.affiliation_version=a.version
    where a.hospital_slug=branch and i.provenance='genuine' and f.state='confirmed' and a.status='confirmed'
    and strpos(lower(concat_ws(' ',d.name,a.designation,f.department)),lower(left(coalesce(b->>'doctorFilter',''),100)))>0
    order by d.name,a.id limit 40 offset skip_rows)x;
  else facts:=null;end if;
 $read$);
 execute replace(f,write_anchor,$write$
  elsif area_key='doctors' and (item.payload->>'change_type') is distinct from (data_in->>'change_type') and item.id is not null then
   raise exception 'Invalid request type';
  elsif area_key='doctors' and data_in?'change_type' then
   if not coalesce(rights_list @> array['doctors','invite'],false) or acct.test_site is not null or branch is null
    or not coalesce(data_in->>'change_type' in ('Affiliation change','Schedule change'),false)
    or (item.id is not null and item.payload->>'affiliation_id' is distinct from data_in->>'affiliation_id') then raise exception 'Invalid proposal';end if;
   previous:=partner_private.doctor_card(branch,(data_in->>'affiliation_id')::uuid,data_in->>'change_type'='Schedule change');
   if previous is null or previous->>'record_version' is distinct from data_in->>'record_version'
    or (data_in->>'change_type'='Schedule change' and (previous->>'professionally_eligible'<>'true' or previous->>'more_hours'='true')) then raise exception 'Doctor record changed';end if;
   if op='submit' and (nullif(data_in->>'effective_date','')::date is null or nullif(trim(data_in->>'proposal'),'') is null or nullif(trim(data_in->>'reason'),'') is null) then raise exception 'Incomplete proposal';end if;
   -- The parent RPC already holds the author's login row lock.
   if exists(select from latest q where q.author=who and q.site=branch and q.id<>target and q.area='doctors' and q.state in ('Draft','Submitted','Correction')
    and q.payload->>'record_version'=previous->>'record_version' and q.payload->>'change_type'=data_in->>'change_type') then raise exception 'Pending doctor change';end if;
   data_in:=data_in||jsonb_build_object('subject',concat(data_in->>'change_type',' · ',previous->>'name'));
  elsif area_key='doctors' and nullif(data_in->>'doctor','') is null then
   data_in:=data_in||jsonb_build_object('subject',concat('Invitation · ',data_in->>'new_doctor_name'));
  elsif area_key='doctors' then
   select data_in||jsonb_build_object('subject','Invitation · '||d.name) into strict data_in from doctor_master d
    where d.slug=data_in->>'doctor' and doctor_ready(d.slug) and released('doctor',d.slug);
  $write$);
 f:=pg_get_functiondef('partner_private.partner_staff(text,jsonb)'::regprocedure);
 if strpos(f,send_anchor)=0 or strpos(f,review_anchor)=0 then raise exception 'Unexpected review function';end if;
 f:=replace(f,send_anchor,send_anchor||$send$
  if item.payload?'change_type' then raise exception 'Not an invitation';end if;
 $send$);
 execute replace(f,review_anchor,$review$
  if next_state='Approved' and item.area='doctors' and item.payload?'change_type' then
   if not exists(select from grants_live g join login l on l.person=g.principal where l.test_site is null and g.site=item.site and g.principal=item.author and g.rights @> array['doctors','invite'])
    or partner_private.doctor_card(item.site,(item.payload->>'affiliation_id')::uuid,item.payload->>'change_type'='Schedule change') is distinct from item.baseline then raise exception 'Doctor record changed';end if;
  end if;
 $review$||review_anchor);
end $migration$;
commit;