begin;
set local search_path=pg_catalog,pg_temp;
set local lock_timeout='5s';
set local statement_timeout='8s';
do $$ begin
 perform pg_advisory_xact_lock(784392613);
 if current_user<>'postgres' or session_user not in ('postgres','cli_login_postgres') or current_database()<>'postgres'
 or inet_server_port() is distinct from 5432 or pg_is_in_recovery() or (select system_identifier::text from pg_control_system()) is distinct from '7709920285411005668'
 or (select count(*) from supabase_migrations.schema_migrations)<>200 or (select max(version) from supabase_migrations.schema_migrations)<>'20261231230000'
 or (select md5(string_agg(version,',' order by version)) from supabase_migrations.schema_migrations)<>'db9a9e55ac63445a21766262bc03bfdb'
 or exists(select from welmity_network.principal where realm='partner') or to_regclass('welmity_admin.doctor_events') is null then raise exception 'Unexpected Partner Connect baseline'; end if;
end $$;
create schema partner_private authorization postgres;
revoke all on schema partner_private from public,anon,authenticated,service_role,welmity_admin_runtime;
set local search_path=partner_private,welmity_network,welmity_admin,pg_catalog,pg_temp;
create table login(
 person uuid primary key references principal, email text not null, audience text not null check(audience in ('applicant','representative')),
 secret text, display text not null default '', unique(email,audience),check((audience='applicant' and secret is null) or (audience='representative' and secret is not null and secret ~ '^[a-f0-9]{64}$')));
create table challenge(ticket text primary key,email text not null,audience text not null,proof text not null,created timestamptz not null default now(),attempts int not null default 0);
create index challenge_recent on challenge(created);
create table browser(token text primary key, person uuid not null references login,expires timestamptz not null,idle timestamptz not null);
create index browser_person on browser(person);
create table entitlement(member uuid primary key references membership,rights text[] not null);
create table request_log(
 id uuid not null,rev int not null, author uuid not null references login,site text references hospital_master(slug),area text not null,
 state text not null check(state in ('Draft','Submitted','Correction','Approved','Declined')),payload jsonb not null,baseline jsonb,feedback text,reviewer uuid references users,
 happened timestamptz not null default clock_timestamp(),primary key(id,rev));
create index own_requests on request_log(author,site,happened desc);
create index incoming_requests on request_log(happened desc) where state<>'Draft';
create view latest as select r.* from request_log r where not exists(select from request_log n where n.id=r.id and n.rev>r.rev);
create table attachment(id uuid,rev int,primary key(id,rev),foreign key(id,rev) references request_log,bytes bytea not null check(octet_length(bytes) between 1 and 524288),digest text not null);
create table event_log(at_time timestamptz default clock_timestamp(),actor_id uuid not null,staff boolean not null,operation text not null,scope text,detail jsonb);
create index event_recent on event_log(at_time desc);
do $$ declare t text; begin
 foreach t in array array['login','challenge','browser','entitlement','request_log','attachment','event_log'] loop
 execute format('alter table partner_private.%I enable row level security',t);end loop;
end $$;
revoke all on all tables in schema partner_private from public,anon,authenticated,service_role,welmity_admin_runtime;

-- Explicit branch membership only; organization grants never imply site access.
create view grants_live as
 select m.principal,m.id,m.site,m.organization,e.rights,m.expires_at,o.name organization_name,h.name,h.branch_name
 from membership m join entitlement e on e.member=m.id join principal p on p.id=m.principal
 left join organization o on o.id=m.organization left join identity_state i on i.hospital=m.site left join hospital_master h on h.slug=m.site
 where p.realm='partner' and p.kind='representative' and p.status='active' and m.status='active' and m.expires_at>clock_timestamp()
 and ((o.id is not null and o.retired_at is null) or (i.provenance='genuine' and i.registration='registered' and i.portal='enabled'));
create view profile as select h.slug,h.name,h.branch_name,h.address,h.city,h.state,h.website,h.description,i.country,d.hospital_type,h.version,i.revision,d.revision section_revision
 from hospital_master h join identity_state i on i.hospital=h.slug left join site_detail d on d.id=i.id;
create function welmity_admin.partner_auth(op text,b jsonb) returns jsonb language plpgsql security definer
 set search_path=pg_catalog,partner_private,welmity_network,welmity_admin,pg_temp as $$
declare ch challenge; who uuid; addr text:=b->>'email'; mode_key text:=b->>'mode'; key_hash text:=b->>'ticket';
begin
 if op='issue' then
  perform pg_advisory_xact_lock(784392614);
  delete from challenge where created<now()-interval '1 day';
  delete from browser where idle<=now() or expires<=now();
  if mode_key not in ('applicant','representative') or length(addr)>254 or (select count(*) from challenge)>=100
   or exists(select from challenge where email=addr and created>now()-interval '90 seconds')
   or (select count(*) from challenge where email=addr)>=6 then return 'false';end if;
  if mode_key='representative' and not exists(select from login l join grants_live g on g.principal=l.person where l.email=addr and l.audience=mode_key and l.secret=b->>'secret') then return 'false';end if;
  insert into challenge(ticket,email,audience,proof) values(key_hash,addr,mode_key,b->>'proof');return 'true';
 elsif op='verify' then
  update challenge set attempts=attempts+1 where ticket=key_hash and attempts<5 and created>now()-interval '10 minutes' returning * into ch;
  if not found or ch.proof is distinct from b->>'proof' then return 'false';end if;
  delete from challenge where ticket=key_hash;
  select person into who from login where email=ch.email and audience=ch.audience for update;
  if who is null and ch.audience='applicant' then
   insert into principal(realm,kind,status) values('partner','applicant','active') returning id into who;
   insert into login(person,email,audience) values(who,ch.email,ch.audience);
  end if;
  if not exists(select from principal where id=who and realm='partner' and kind=ch.audience and status='active') or
    (ch.audience='representative' and not exists(select from grants_live where principal=who)) then return 'false';end if;
  insert into browser values(b->>'token',who,now()+interval '8 hours',now()+interval '30 minutes');
  insert into event_log(actor_id,staff,operation) values(who,false,'Sign in');return 'true';
 end if;raise exception 'Invalid action';
end $$;

create function welmity_admin.partner_staff(op text,b jsonb) returns jsonb language plpgsql security definer
 set search_path=pg_catalog,partner_private,welmity_network,welmity_admin,pg_temp as $$
declare emp uuid;person_id uuid;branch text:=nullif(b->>'site','');org uuid:=nullif(b->>'organization','')::uuid;
 target uuid:=nullif(b->>'id','')::uuid;expect_rev bigint:=(b->>'rev')::bigint; item request_log; m membership;
 rights_list text[]; addr text:=b->>'email'; next_state text:=b->>'state'; note text:=trim(b->>'reason');result jsonb; obj jsonb;
begin
 select u.id into strict emp from sessions s join users u on u.id=s.user_id join roles r on r.id=u.role_id
 where s.token_hash=current_setting('welmity.register_session',true) and s.expires_at>clock_timestamp() and u.active and not u.qa_account and not u.must_change_password and r.is_owner;
 if op='queue' then
  return jsonb_build_object('rows',(select jsonb_agg(x) from (select q.id,q.rev,q.site,q.area,q.state,q.happened,l.email from latest q join login l on l.person=q.author where q.state<>'Draft' and (nullif(b->>'filter','') is null or q.state=b->>'filter') order by happened desc limit 25 offset least(10000,coalesce((b->>'offset')::int,0))) x),
  'events',(select jsonb_agg(x) from (select e.at_time,coalesce(u.display_name,l.email) actor,e.operation,e.scope,e.detail from event_log e left join users u on e.staff and u.id=e.actor_id left join login l on not e.staff and l.person=e.actor_id order by at_time desc limit 30)x));
 elsif op='scope' then
  return jsonb_build_object('sites',(select jsonb_agg(x) from (select i.hospital site,h.name,h.branch_name,i.portal,i.revision,i.registration,i.provenance from identity_state i join hospital_master h on h.slug=i.hospital where strpos(lower(concat_ws(' ',h.name,h.slug,h.branch_name)),lower(coalesce(b->>'q','')))>0 order by h.name,i.hospital limit 30)x),
   'organizations',(select jsonb_agg(x) from (select id,name,kind from organization where retired_at is null and strpos(lower(name),lower(coalesce(b->>'q','')))>0 order by name limit 30)x),
   'members',(select jsonb_agg(x) from (select a.id,a.site,a.organization,a.status,a.expires_at,a.revision,l.email,e.rights from membership a join login l on l.person=a.principal join entitlement e on e.member=a.id where a.site=branch or a.organization=org order by a.status,l.email limit 50 offset least(10000,coalesce((b->>'offset')::int,0)))x));
 elsif op='detail' then
  select * into strict item from latest where id=target and state<>'Draft';
  return jsonb_build_object('item',to_jsonb(item),'email',(select email from login where person=item.author),'history',(select jsonb_agg(x) from (select q.rev,q.payload,q.feedback,q.state,q.happened,u.display_name reviewer from request_log q left join users u on u.id=q.reviewer where q.id=target and q.state<>'Draft' order by rev desc limit 20)x));
 elsif op='evidence' then
  select jsonb_build_object('data',encode(f.bytes,'base64'),'digest',f.digest) into strict result from attachment f join request_log q using(id,rev) where f.id=target and f.rev=expect_rev and q.state<>'Draft';
 else
  if coalesce(length(note),0) not between 4 and 500 then raise exception 'Reason required';end if;
  if op='invite' then
   select * into strict item from latest where id=target and area='doctors' and state='Approved' and rev=expect_rev;
   branch:=item.site;
   if not exists(select from grants_live g where g.site=branch and g.principal=item.author and g.rights @> array['doctors','invite']) or exists(select from event_log e where e.operation='invite' and e.detail->>'id'=target::text and e.at_time>now()-interval '24 hours') then raise exception 'Invitation unavailable';end if;
   if nullif(item.payload->>'doctor','') is not null then
    select t.profile->>'email' into strict addr from doctor_master d join doctor_intake t on t.doctor=d.slug and t.version<=d.version where d.slug=item.payload->>'doctor' and doctor_ready(d.slug) and released('doctor',d.slug) order by t.version desc limit 1;
   else addr:=item.payload->>'professional_email';end if;
   result:=jsonb_build_object('recipient',addr,'reference',target);
  elsif op='gate' then
   update identity_state set portal=next_state,revision=revision+1 where hospital=branch and revision=expect_rev and portal<>'revoked' and next_state in ('enabled','suspended','revoked') and (next_state<>'enabled' or provenance='genuine' and registration='registered');
   if not found then raise exception 'Invalid gate';end if;
   delete from browser where person in(select principal from membership where site=branch);
   delete from challenge where audience='representative' and email in(select l.email from login l join membership a on a.principal=l.person where a.site=branch);
  elsif op='rotate' then
   update membership set revision=revision+1 where id=target and revision=expect_rev and status<>'revoked' returning * into strict m;
   update login set secret=b->>'secret' where person=m.principal and audience='representative' returning email into strict addr;
   delete from browser where person=m.principal;
   delete from challenge where email=addr and audience='representative';
   branch:=m.site;org:=m.organization;result:='{"created":true}';
  elsif op in ('grant','change') then
   rights_list:=array(select jsonb_array_elements_text(b->'rights'));
   if not rights_list <@ array['profile','propose','doctors','invite','contracts','files','upload','users','manage','reports'] then raise exception 'Invalid rights';end if;
   if op='grant' then
    if not (num_nonnulls(branch,org)=1 and ((branch is not null and exists(select from identity_state where hospital=branch and provenance='genuine' and registration='registered' and portal='enabled')) or (org is not null and exists(select from organization where id=org and retired_at is null)))) then raise exception 'Scope unavailable';end if;
    select person into person_id from login where email=addr and audience='representative' for update;
    if person_id is null then
     insert into principal(realm,kind,status,provisioned_by) values('partner','representative','active',emp) returning id into person_id;
     insert into login(person,email,audience,secret) values(person_id,addr,'representative',b->>'secret');
     result:='{"created":true}';
    elsif not exists(select from membership where principal=person_id and status<>'revoked') then
     update login set secret=b->>'secret' where person=person_id;result:='{"created":true}';
    end if;
    insert into membership(principal,organization,site,provisioned_by,status,expires_at) values(person_id,org,branch,emp,'active',now()+interval '180 days') returning * into m;
   else
    update membership set status=next_state,revision=revision+1,expires_at=case when next_state='active' then now()+interval '180 days' else expires_at end where id=target and revision=expect_rev and status<>'revoked' and next_state in ('active','suspended','revoked') returning * into strict m;
    person_id:=m.principal;
   end if;
   insert into entitlement values(m.id,rights_list) on conflict(member) do update set rights=excluded.rights;
   delete from browser where person=person_id;
   delete from challenge where audience='representative' and email=(select email from login where person=person_id);
   target:=m.id;branch:=m.site;org:=m.organization;
  elsif op='decide' then
   select * into strict item from latest where id=target and state='Submitted' and rev=expect_rev;
   if next_state not in ('Correction','Declined','Approved') then raise exception 'Invalid decision';end if;
   if next_state='Approved' and item.area='registration' and not exists(select from identity_state where hospital=branch and provenance not in ('synthetic','qa','historical','duplicate_candidate')) then raise exception 'Select intake';end if;
   if next_state='Approved' and item.area='profile' and (select to_jsonb(p) from profile p where p.slug=item.site) is distinct from item.baseline then raise exception 'Stale profile';end if;
   insert into request_log values(target,item.rev+1,item.author,item.site,item.area,next_state,item.payload,item.baseline,note,emp,default);
   if item.area='registration' and next_state='Approved' then result:=jsonb_build_object('intake',branch);end if;
  else raise exception 'Unknown action';end if;
 end if;
 insert into event_log(actor_id,staff,operation,scope,detail) values(emp,true,op,coalesce(branch,org::text),jsonb_build_object('id',target,'state',next_state,'reason',note,'rights',rights_list,'prior_revision',expect_rev));
 return coalesce(result,'{"ok":true}'::jsonb);
end $$;

create function welmity_admin.partner_portal(op text,token_hash text,b jsonb) returns jsonb language plpgsql security definer
 set search_path=pg_catalog,partner_private,welmity_network,welmity_admin,pg_temp as $$
declare who uuid; acct login; grant_row grants_live; branch text; rights_list text[]; area_key text:=b->>'page';
 target uuid:=nullif(b->>'id','')::uuid; item request_log; data_in jsonb:=b->'values'; result jsonb; facts jsonb; previous jsonb;
 new_state text; required_right text; seq int; skip_rows int:=greatest(0,least(coalesce((b->>'offset')::int,0),10000));
begin
 update browser set idle=now()+interval '30 minutes' where token=token_hash and expires>clock_timestamp() and idle>clock_timestamp() returning person into who;
 if who is null then return null;end if;
 select l.* into strict acct from login l join principal p on p.id=l.person and p.kind=l.audience where l.person=who and p.realm='partner' and p.status='active';
 if op in ('logout','everywhere') then
  delete from browser where person=who and (op='everywhere' or token=token_hash);
  insert into event_log(actor_id,staff,operation) values(who,false,op);return '{}';
 end if;
 if op='settings' then
  update login set display=left(b->>'display',90) where person=who returning * into acct;
  insert into event_log(actor_id,staff,operation) values(who,false,op);
 end if;
 if op='resume' then area_key:=case when acct.audience='applicant' then 'registration' else 'dashboard' end;op:='read';end if;
 result:=jsonb_build_object('email',acct.email,'mode',acct.audience,'display',acct.display,'page',area_key);
 if acct.audience='representative' then
  select * into grant_row from grants_live where principal=who and (nullif(b->>'membership','') is null or id=(b->>'membership')::uuid) order by site nulls last,id limit 1;
  if not found then return null;end if;
  branch:=grant_row.site;rights_list:=grant_row.rights;
  result:=result||jsonb_build_object('scope',grant_row,'scopes',(select jsonb_agg(x) from (select id,site,name,branch_name,organization_name from grants_live where principal=who order by site nulls last,id limit 100)x));
  if branch is null and area_key not in ('dashboard','groups','users','account') then raise exception 'Branch required';end if;
  if area_key in ('profile','clinical','capacity','international','credentials') and not ('profile'=any(rights_list)) or area_key in ('doctors','contracts','files','reports','users') and not(area_key=any(rights_list)) then raise exception 'Not granted';end if;
  if area_key='registration' then raise exception 'Applicant only';end if;
 elsif area_key not in ('registration','account') then raise exception 'Applicant only';end if;
 if op in ('save','submit') then
  required_right:=case area_key when 'profile' then 'propose' when 'doctors' then 'invite' when 'users' then 'manage' when 'files' then 'upload' when 'contact' then '' when 'registration' then '' else 'deny' end;
  if required_right<>'' and not coalesce(required_right=any(rights_list),false) then raise exception 'Write denied';end if;
  if branch is null and area_key='users' then raise exception 'Select a branch';end if;
  perform 1 from login where person=who for update;
  if target is not null then
   select * into strict item from latest where id=target and author=who and site is not distinct from branch and area=area_key and state in ('Correction','Draft') and rev=(b->>'rev')::int;
  elsif area_key in ('registration','profile') and exists(select from latest where author=who and area=area_key and site is not distinct from branch and state in ('Draft','Submitted','Correction')) then raise exception 'Resume current request';end if;
  target:=coalesce(target,gen_random_uuid());seq:=coalesce(item.rev,0)+1;
  new_state:=case op when 'save' then 'Draft' else 'Submitted' end;
  if area_key='profile' then
   select to_jsonb(p) into strict previous from profile p where slug=branch;
   if previous->>'version' is distinct from b->>'version' or previous->>'revision' is distinct from b->>'revision' then raise exception 'Profile changed';end if;
  elsif area_key='doctors' and op='submit' and nullif(data_in->>'doctor','') is not null then
   if not exists(select from doctor_master d where d.slug=data_in->>'doctor' and doctor_ready(d.slug) and released('doctor',d.slug)) then raise exception 'Unavailable doctor';end if;
  end if;
  if (select count(*) from request_log where author=who and happened>now()-interval '1 day')>=100 then raise exception 'Limit reached';end if;
  insert into request_log(id,rev,author,site,area,state,payload,baseline) values(target,seq,who,branch,area_key,new_state,data_in,previous);
  if area_key='files' then
   if op<>'submit' or (select count(*) from attachment f join request_log q using(id,rev) where q.site=branch and q.happened>now()-interval '1 day')>=8 then raise exception 'File limit';end if;
   insert into attachment values(target,seq,decode(b->>'data','base64'),b->>'digest');
  end if;
  insert into event_log(actor_id,staff,operation,scope,detail) values(who,false,new_state,branch,jsonb_build_object('area',area_key,'id',target,'revision',seq));
  result:=result||jsonb_build_object('saved',target);
 elsif op='file' and area_key='files' then
  select jsonb_build_object('data',encode(f.bytes,'base64'),'digest',f.digest) into strict facts from attachment f join request_log q using(id,rev) where f.id=target and f.rev=(b->>'rev')::int and q.site=branch and q.author=who;
  insert into event_log(actor_id,staff,operation,scope,detail) values(who,false,op,branch,jsonb_build_object('id',target));return facts;
 elsif op='agreement' and area_key='contracts' and 'files'=any(rights_list) then
  select jsonb_build_object('text',s.packet->>'body','digest',s.digest) into strict facts from agreements a join agreement_steps s on s.agreement=a.id and s.revision=a.revision where a.party_kind='Hospital' and a.party_key=branch and a.provenance='genuine' and a.execution='Executed' and a.reference=b->>'reference' and a.revision=(b->>'rev')::int and s.frozen is not null;
  insert into event_log(actor_id,staff,operation,scope,detail) values(who,false,op,branch,jsonb_build_object('reference',b->>'reference','revision',b->>'rev'));return facts;
 elsif op not in ('read','settings') then raise exception 'Unknown action';end if;
 if area_key='account' then return result||jsonb_build_object('activity',(select jsonb_agg(x) from (select at_time,operation from event_log where not staff and actor_id=who and scope is null order by at_time desc limit 10)x));end if;
 if branch is not null and area_key in ('dashboard','contact') then
  select jsonb_build_object('registration',i.registration,'verification',site_ready(branch),'partnership',i.partnership,'listing',i.listing,'published',released('hospital',branch),
   'departments',(select jsonb_array_length(d.clinical) from site_detail d where d.id=i.id),
   'requirements',(select d.required_credentials from site_detail d where d.id=i.id),
   'affiliated_doctors',(select count(distinct a.doctor_slug) from doctor_affiliations a join affiliation_decision f on f.id=a.id and f.affiliation_version=a.version where a.hospital_slug=branch and f.state='confirmed' and a.status='confirmed' and daterange(a.starts_on,a.expires_on,'[]') @> current_date and doctor_ready(a.doctor_slug)),
   'managers',(select jsonb_agg(x) from (select u.display_name,m.is_primary from manager_assignment m join users u on u.id=m.employee where m.provider=i.id and m.period @> current_date and u.active and not u.qa_account limit 10)x)) into facts from identity_state i where i.hospital=branch;
  result:=result||jsonb_build_object('overview',facts);
 elsif area_key='profile' then select to_jsonb(p) into facts from profile p where p.slug=branch;result:=result||jsonb_build_object('current',facts);
 elsif area_key='groups' then
  select jsonb_agg(x) into facts from (select o.name,o.kind,o.country,r.role,r.site from relationship r join organization o on o.id=r.organization where r.period @> current_date and o.retired_at is null and (r.site=branch or r.organization=grant_row.organization and exists(select from grants_live g where g.principal=who and g.site=r.site)) limit 50)x;
  result:=result||jsonb_build_object('links',facts);
 elsif area_key in ('clinical','capacity','international') then
  select case area_key when 'clinical' then (select jsonb_agg(v-'department_contact') from jsonb_array_elements(d.clinical) v) when 'capacity' then (d.capacity-'source')||jsonb_build_object('beds',h.beds,'icu_beds',h.icu_beds,'facilities',h.facilities) else d.international-'coordinators' end into facts from identity_state i join site_detail d using(id) join hospital_master h on h.slug=i.hospital where i.hospital=branch;
  result:=result||jsonb_build_object('details',facts);
 elsif area_key='preview' then
  select jsonb_build_object('name',p.name,'city',p.city,'country',p.country,'description',p.description,'website',p.website,'branch',h.branch_name,'facilities',h.facilities) into facts from public.welmity_providers p join public.welmity_hospital_profiles h using(slug) where p.slug=branch and p.kind='hospital' and p.published and released('hospital',branch);
  result:=result||jsonb_build_object('published',facts);
 elsif area_key='doctors' then
  select jsonb_agg(x) into facts from (select d.name,a.designation,f.department,a.starts_on,a.expires_on,f.state,doctor_ready(d.slug) professionally_eligible from doctor_affiliations a join doctor_master d on d.slug=a.doctor_slug join identity_state i on i.doctor=d.slug join affiliation_decision f on f.id=a.id and f.affiliation_version=a.version where a.hospital_slug=branch and i.provenance='genuine' and f.state='confirmed' and a.status='confirmed' order by d.name limit 40 offset skip_rows)x;
  result:=result||jsonb_build_object('affiliations',facts);
  if length(trim(b->>'q'))>=3 and 'invite'=any(rights_list) then
   result:=result||jsonb_build_object('matches',(select jsonb_agg(x) from (select p.slug,p.name,p.city from public.welmity_providers p where p.kind='doctor' and p.published and strpos(lower(p.name),lower(b->>'q'))>0 and doctor_ready(p.slug) and released('doctor',p.slug) order by p.name limit 15)x));end if;
 elsif area_key='users' then
  result:=result||jsonb_build_object('members',(select jsonb_agg(x) from (select l.email,g.expires_at,g.rights from grants_live g join login l on l.person=g.principal where g.site=branch or g.organization=grant_row.organization order by l.email limit 40 offset skip_rows)x));
 end if;
 if area_key in ('dashboard','credentials') and 'profile'=any(rights_list) then
  result:=result||jsonb_build_object('credentials',(select jsonb_agg(x) from (select kind,category,issuer,status,expires_on,case when expires_on<current_date then 'Expired' when expires_on<=current_date+reminder_days then 'Renew soon' end alert from hospital_credentials where hospital_slug=branch and status<>'archived' order by expires_on limit 40)x));end if;
 if area_key in ('dashboard','contracts','files') and 'contracts'=any(rights_list) then
  result:=result||jsonb_build_object('agreements',(select jsonb_agg(x) from (select a.reference,a.agreement_type,a.execution,a.revision,s.phase,a.effective,a.expires,a.renewal,case when a.expires<current_date then 'Expired' when least(a.expires,a.renewal)<=current_date+60 then 'Renewal due' end alert from agreements a join agreement_steps s on s.agreement=a.id and s.revision=a.revision where a.party_key=branch and a.party_kind='Hospital' and a.provenance='genuine' and a.execution='Executed' order by a.expires limit 30)x));end if;
 if branch is not null or acct.audience='applicant' then
  result:=result||jsonb_build_object('requests',(select jsonb_agg(x) from (select r.id,r.rev,r.area,r.state,r.happened,r.feedback,case when area_key=r.area then r.payload end payload,case when area_key=r.area then r.baseline end baseline,
   (select max(f.rev) from attachment f where f.id=r.id) file_revision from latest r where r.author=who and r.site is not distinct from branch and (r.area=area_key or area_key in ('dashboard','reports') and case r.area when 'contact' then true else r.area=any(rights_list) end) order by happened desc limit 25 offset skip_rows)x));
 end if;
 return result;
end $$;
revoke all on function welmity_admin.partner_auth(text,jsonb),welmity_admin.partner_staff(text,jsonb),welmity_admin.partner_portal(text,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function welmity_admin.partner_auth(text,jsonb),welmity_admin.partner_staff(text,jsonb),welmity_admin.partner_portal(text,text,jsonb) to welmity_admin_runtime;
commit;