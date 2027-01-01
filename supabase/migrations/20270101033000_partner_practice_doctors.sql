begin;
set local search_path=pg_catalog,pg_temp;
set local lock_timeout='5s';
set local statement_timeout='8s';
do $$ begin
 perform pg_advisory_xact_lock(784392613);
 if current_user<>'postgres' or session_user not in ('postgres','cli_login_postgres') or current_database()<>'postgres'
 or inet_server_port() is distinct from 5432 or pg_is_in_recovery() or (select system_identifier::text from pg_control_system()) is distinct from '7709920285411005668'
 or (select count(*) from supabase_migrations.schema_migrations)<>209 or (select max(version) from supabase_migrations.schema_migrations)<>'20270101030000'
 or (select md5(string_agg(version,',' order by version)) from supabase_migrations.schema_migrations)<>'90f0c0169dd19cef254161aa696c4b5a'
 or not exists(select from welmity_network.identity_state where id='979f8ea6-8e7b-47a0-bf81-c8192b4c2aab' and provenance='synthetic' and portal='disabled' and hospital is not null)
 then raise exception 'Unexpected practice baseline';end if;
end $$;
set local search_path=pg_catalog,partner_private,welmity_network,welmity_admin,pg_temp;

-- Fictional directory only. No identifiers point to operational providers or appointments.
create function partner_private.practice_doctors() returns table(code text,card jsonb)
language sql immutable set search_path=pg_catalog,pg_temp as $$
 select slug,jsonb_build_object('name',display_name,'designation',role_name,'department',department_name,
  'affiliation_id',link,'record_version',md5(link||hours),'starts_on','2027-01-01','expires_on','2027-12-31',
  'professionally_eligible',true,'consultation_hours',hours,'environment','TEST')
 from (values
 ('practice-aster','TEST · Dr Aster Example','Consultant','Cardiology','fe8a7121-c3c9-45b8-8954-923ec990e701',E'Monday 09:00–12:00 Asia/Kolkata · In person · 30 min\n15 February 2027 · Unavailable'),
 ('practice-river','TEST · Dr River Example','Visiting consultant','Neurology','fe8a7121-c3c9-45b8-8954-923ec990e702',E'Wednesday 14:00–16:00 Asia/Kolkata · Video · 20 min\n10 March 2027 · Instead: 15:00–17:00')
 ) v(slug,display_name,role_name,department_name,link,hours)
$$;
revoke all on function partner_private.practice_doctors() from public,anon,authenticated,service_role,welmity_admin_runtime;

-- Keep the authenticated session, live grant lookup, author lock, revision checks, daily cap and audit insert.
do $migration$
declare f text:=pg_get_functiondef('welmity_admin.partner_portal_203(text,text,jsonb)'::regprocedure);
 scope_anchor text:='branch:=grant_row.site;rights_list:=grant_row.rights;';
 change_anchor text:=$a$elsif area_key='doctors' and data_in?'change_type' then$a$;
 gate_anchor text:=$a$page_key not in ('dashboard','profile','contact','account')$a$;
 allowed_anchor text:=$a$allowed:=array(select jsonb_array_elements_text(result#>'{scope,rights}'))||array['contact'];$a$;
begin
 if strpos(f,scope_anchor)=0 or strpos(f,change_anchor)=0 or strpos(f,$a$if branch is null or acct.test_site is not null$a$)=0
 or strpos(f,$a$when 'doctors' then 'invite'$a$)=0 then raise exception 'Unexpected Partner Connect core';end if;
 f:=replace(f,scope_anchor,scope_anchor||$scope$
  if acct.test_site is not null then
   if acct.test_site<>'979f8ea6-8e7b-47a0-bf81-c8192b4c2aab' or grant_row.organization is not null
    or rights_list is distinct from array['profile','propose'] or not exists(select from identity_state i where i.id=acct.test_site and i.hospital=branch and i.provenance='synthetic' and i.portal='disabled') then raise insufficient_privilege;end if;
   -- Local request visibility only. Never return, persist or synthesize an invite entitlement.
   if area_key in ('dashboard','doctors') then rights_list:=array_append(rights_list,'doctors');end if;
   if area_key='doctors' and (op not in ('read','save','submit') or grant_row.id is distinct from (b->>'membership')::uuid) then raise insufficient_privilege;end if;
  end if;
  if area_key='doctors' and op in ('save','submit') and coalesce((b->>'practiceDoctors')::boolean,false) is distinct from (acct.test_site is not null) then raise insufficient_privilege;end if;
 $scope$);
 f:=replace(f,$a$when 'doctors' then 'invite'$a$,$a$when 'doctors' then case when acct.test_site is not null then 'propose' else 'invite' end$a$);
 f:=replace(f,change_anchor,$write$
  elsif area_key='doctors' and acct.test_site is not null then
   if data_in?'professional_email' or data_in::text like '%@%' then raise exception 'Fictional details only';end if;
   if data_in?'change_type' then
    select p.card into previous from partner_private.practice_doctors() p where p.card->>'affiliation_id'=data_in->>'affiliation_id';
    if previous is null or previous->>'record_version' is distinct from data_in->>'record_version'
     or not coalesce(data_in->>'change_type' in ('Affiliation change','Schedule change'),false)
     or (item.id is not null and item.payload->>'affiliation_id' is distinct from data_in->>'affiliation_id') then raise exception 'Doctor record changed';end if;
    if op='submit' and (nullif(data_in->>'effective_date','')::date is null or nullif(trim(data_in->>'proposal'),'') is null or nullif(trim(data_in->>'reason'),'') is null) then raise exception 'Incomplete proposal';end if;
    if exists(select from latest q where q.author=who and q.site=branch and q.id<>target and q.area='doctors' and q.state in ('Draft','Submitted','Correction') and q.payload->>'record_version'=previous->>'record_version' and q.payload->>'change_type'=data_in->>'change_type') then raise exception 'Pending doctor change';end if;
    data_in:=data_in||jsonb_build_object('subject',concat(data_in->>'change_type',' · ',previous->>'name'));
   elsif nullif(data_in->>'doctor','') is not null then
    select data_in||jsonb_build_object('subject',concat('Simulated invitation · ',p.card->>'name')) into strict data_in from partner_private.practice_doctors() p where p.code=data_in->>'doctor';
   else
    data_in:=data_in||jsonb_build_object('subject',concat('TEST · Simulated invitation · ',data_in->>'new_doctor_name'));
   end if;
   data_in:=data_in||jsonb_build_object('environment','TEST');
  $write$||change_anchor);
 -- Insert before the genuine projection, never before the invitation write branch.
 f:=replace(f,$a$if branch is null or acct.test_site is not null$a$,$read$
  if acct.test_site is not null then
   if b->>'doctorView'='invite' then
    result:=result||jsonb_build_object('matches',(select jsonb_agg(jsonb_build_object('slug',p.code,'name',p.card->>'name','city',p.card->>'department') order by p.code)
     from partner_private.practice_doctors() p where strpos(lower(p.card->>'name'),lower(trim(coalesce(b->>'q',''))))>0));
   else
    result:=result||jsonb_build_object('affiliations',(select jsonb_agg(p.card order by p.code) from partner_private.practice_doctors() p
     where skip_rows=0 and strpos(lower(concat_ws(' ',p.card->>'name',p.card->>'designation',p.card->>'department')),lower(coalesce(b->>'doctorFilter','')))>0));
   end if;
  else
  $read$||$a$if branch is null or acct.test_site is not null$a$);
 if strpos(f,$a$elsif area_key='users' then$a$)=0 then raise exception 'Unexpected doctor boundary';end if;
 execute replace(f,$a$elsif area_key='users' then$a$,$a$end if; elsif area_key='users' then$a$);
 f:=pg_get_functiondef('welmity_admin.partner_portal_204(text,text,jsonb)'::regprocedure);
 if strpos(f,gate_anchor)=0 or strpos(f,$a$page_key not in ('profile','contact')$a$)=0 or strpos(f,'{"test":true}')=0 then raise exception 'Unexpected practice gate';end if;
 f:=replace(f,gate_anchor,$a$page_key not in ('dashboard','profile','contact','account','doctors')$a$);
 f:=replace(f,$a$page_key not in ('profile','contact')$a$,$a$page_key not in ('profile','contact','doctors')$a$);
 execute replace(f,'{"test":true}','{"test":true,"practiceDoctors":true}');
 f:=pg_get_functiondef('welmity_admin.partner_portal(text,text,jsonb)'::regprocedure);
 if strpos(f,allowed_anchor)=0 then raise exception 'Unexpected request filter';end if;
 execute replace(f,allowed_anchor,allowed_anchor||$a$
 if result#>>'{scope,practiceDoctors}'='true' and result->>'test'='true' then allowed:=array_append(allowed,'doctors');end if;
 $a$);
end $migration$;
commit;