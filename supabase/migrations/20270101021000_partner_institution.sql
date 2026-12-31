begin;
set local search_path=pg_catalog,pg_temp;
set local lock_timeout='5s';
set local statement_timeout='8s';
do $$ begin
 perform pg_advisory_xact_lock(784392613);
 if current_user<>'postgres' or session_user not in ('postgres','cli_login_postgres') or current_database()<>'postgres'
 or inet_server_port() is distinct from 5432 or pg_is_in_recovery() or (select system_identifier::text from pg_control_system()) is distinct from '7709920285411005668'
 or (select count(*) from supabase_migrations.schema_migrations)<>206 or (select max(version) from supabase_migrations.schema_migrations)<>'20270101014000'
 or (select md5(string_agg(version,',' order by version)) from supabase_migrations.schema_migrations)<>'5a8b0724d962531d4cc6a66f98c11d35'
 or to_regclass('partner_private.request_log') is null or to_regclass('welmity_network.drive_folder_registry') is null then raise exception 'Unexpected partner baseline';end if;
end $$;
set local search_path=pg_catalog,partner_private,welmity_network,welmity_admin,pg_temp;
-- Hospital registry owns the three upper levels. Never expose the extension in corporate search.
create index institution_by_site on request_log(site,area,happened desc) where area like 'Hospital:%';
create trigger institution_snapshot after insert on request_log for each row when(new.area like 'Hospital:%') execute function partner_private.support_snapshot();
create function partner_private.institution_data(branch text,section text,practice boolean) returns jsonb language plpgsql stable security definer
 set search_path=pg_catalog,partner_private,welmity_network,welmity_admin,pg_temp as $$
declare core jsonb; items jsonb; approved jsonb; provider_id uuid;
begin
 select i.id,jsonb_build_object('name',h.name,'branch_name',h.branch_name,'city',h.city,'state',h.state,'website',h.website,'description',h.description,'group_name',h.group_name,'address',h.address,'postal_code',i.postal_code,'country',i.country,'hospital_type',i.hospital_type,'zone',i.zone,'currency',i.currency,'jurisdiction',i.jurisdiction,'hospital_id','WLM-HSP-'||lpad(h.hospital_number::text,greatest(6,length(h.hospital_number::text)),'0'),'registration',i.registration,'partnership',i.partnership,'listing',i.listing,'verified',not practice and site_ready(branch),'published',not practice and released('hospital',branch),'version',h.version,'revision',i.revision,'detail',d.revision,'capacity',coalesce(d.capacity,'{}')||jsonb_build_object('beds',h.beds,'icu_beds',h.icu_beds,'facilities',h.facilities),'international',d.international,'clinical',d.clinical,'specialties',h.specialty_slugs)
 into strict provider_id,core from hospital_master h join site_index i on i.hospital=h.slug left join site_detail d on d.id=i.id where h.slug=branch and ((practice and i.provenance='synthetic' and i.portal='disabled' and i.id='979f8ea6-8e7b-47a0-bf81-c8192b4c2aab') or (not practice and i.provenance='genuine'));
 if not practice and section in ('legal','groups') then
 select jsonb_agg(x) into items from (select id as ref,name,kind,role,country,jurisdiction,registration_type,registry_key,starts,ends,current_link from site_links where site=branch and kind=case section when 'legal' then 'legal_entity' else 'group' end order by starts desc,id limit 100)x;
 elsif section='representatives' and not practice then
 select jsonb_agg(x) into items from (select t.contact ref,d.name,d.email,d.phone,t.designation,t.category,t.department,t.responsibilities,d.revision from site_contacts t join directory_business_contacts d on d.id=t.contact where t.provider=provider_id and d.category='business' and d.status='active' and d.expires_at>now() order by d.name,d.id limit 100)x;
 elsif section in ('credentials','preview') and not practice then
 select jsonb_agg(x) into items from (select id ref,kind,category,issuer,case when section='credentials' then reference end reference,issued_on,valid_from,expires_on,status,version,case when expires_on<current_date then 'Expired' when expires_on<=current_date+reminder_days then 'Renewal due' end renewal from hospital_credentials where hospital_slug=branch and (section='credentials' or (status='confirmed' and daterange(valid_from,expires_on,'[]') @> current_date)) order by expires_on desc nulls last,id limit 100)x;
 elsif section='clinical' then items:=core->'clinical';
 elsif section='profile' and not practice then
 select jsonb_agg(x) into items from (select u.display_name as manager,m.is_primary from site_managers m join users u on u.id=m.employee where m.provider=provider_id and m.current_link and u.active and not u.qa_account order by m.is_primary desc,m.id limit 12)x;
 end if;
 select jsonb_agg(x) into approved from (select distinct on (coalesce(nullif(q.payload->>'ref',''),q.id::text)) q.id,q.rev,q.payload,q.happened from latest q where q.site=branch and q.area='Hospital:'||section and q.state='Approved' order by coalesce(nullif(q.payload->>'ref',''),q.id::text),q.happened desc limit 100)x;
 return jsonb_build_object('core',core,'items',coalesce(nullif(items,'null'),'[]'),'approved',coalesce(approved,'[]'));
end $$;
revoke all on function partner_private.institution_data(text,text,boolean) from public,anon,authenticated,service_role,welmity_admin_runtime;
create function welmity_admin.institution(token_hash text,op text,b jsonb) returns jsonb language plpgsql security definer
 set search_path=pg_catalog,partner_private,welmity_network,welmity_admin,pg_temp as $$
declare person_id uuid;branch text;practice boolean;rights_list text[];section text:=b->>'section';target uuid:=(b->>'id')::uuid;oldrow request_log;fresh jsonb;stamp text;body jsonb:=b->'values';next_state text;note text:=nullif(trim(b->>'reason'),'');emp uuid;skip_rows int:=least(10000,greatest(0,(b->>'offset')::int));ref text;before_row jsonb;records jsonb;result jsonb;area_key text;
begin
 if token_hash is null then
  select e.id into strict emp from sessions s join users e on e.id=s.user_id join roles r on r.id=e.role_id where s.token_hash=current_setting('welmity.register_session',true) and s.expires_at>clock_timestamp() and e.active and not e.qa_account and not e.must_change_password and r.is_owner;
  if op='requests' then
   with matched as (select q.id,q.rev,q.site,q.area,q.state,q.happened,l.email,l.test_site is not null test,h.name,h.branch_name from latest q join login l on l.person=q.author left join hospital_master h on h.slug=q.site where q.state<>'Draft' and (coalesce(b->>'section','')='' or q.area=b->>'section') and strpos(lower(concat_ws(' ',q.site,h.name,h.branch_name,q.payload->>'branch_name')),lower(coalesce(b->>'hospital','')))>0 and strpos(lower(concat_ws(' ',q.site,q.area,l.email)),lower(coalesce(b->>'q','')))>0)
   select jsonb_build_object('pending',(select count(*) from matched where state='Submitted'),'rows',coalesce(jsonb_agg(x),'[]'),'more',count(*)>25) into result from (select * from matched where coalesce(b->>'filter','')='' or state=b->>'filter' order by happened desc,id limit 26 offset skip_rows)x;return result;
  end if;
  if op<>'decide' or length(coalesce(note,'')) not between 4 and 600 then raise insufficient_privilege;end if;
  perform pg_advisory_xact_lock(hashtextextended(target::text,206));
  select * into strict oldrow from latest where id=target and rev=(b->>'rev')::int and state='Submitted' and area like 'Hospital:%';
  branch:=oldrow.site;section:=split_part(oldrow.area,':',2);person_id:=oldrow.author;
  select l.test_site is not null into strict practice from login l join identity_state i on i.hospital=branch where l.person=person_id and (l.test_site is null or l.test_site=i.id);
  perform 1 from hospital_master where slug=branch for update;
  fresh:=institution_data(branch,section,practice);next_state:=b->>'state';
  if next_state='Approved' and oldrow.baseline->>'stamp' is distinct from md5(fresh::text) then raise exception 'Stale proposal';end if;
  if next_state='Review' and oldrow.reviewer is null then next_state:='Submitted';perform set_config('welmity.support_manifest',coalesce((select jsonb_agg(file)::text from support_versions where ticket=target and rev=oldrow.rev),'[]'),true);
  elsif next_state not in ('Approved','Correction','Declined') then raise insufficient_privilege;end if;
  insert into request_log values(target,oldrow.rev+1,person_id,branch,oldrow.area,next_state,oldrow.payload,oldrow.baseline,note,emp,default);
  result:=jsonb_build_object('practice',practice,'core',fresh->'core','items',fresh->'items');
 else
  select s.person,g.site,g.rights,l.test_site is not null into strict person_id,branch,rights_list,practice from browser s join grants_live g on g.principal=s.person join login l on l.person=s.person where s.token=token_hash and s.expires>clock_timestamp() and s.idle>clock_timestamp() and g.id=(b->>'membership')::uuid and g.site is not null and 'profile'=any(g.rights);
  if section not in ('profile','legal','groups','clinical','capacity','international','representatives','credentials','files','preview') or section is null then raise insufficient_privilege;end if;
  if section='files' and practice=false and not ('files'=any(rights_list) and (op='read' or 'upload'=any(rights_list))) then raise insufficient_privilege;end if;
  area_key:='Hospital:'||section;
  fresh:=institution_data(branch,section,practice);stamp:=md5(fresh::text);
  if op='read' then
   if section in ('profile','preview','files') then
    fresh:=fresh||jsonb_build_object('media',(select jsonb_agg(x order by x.happened desc) from (select distinct on(coalesce(nullif(payload->>'ref',''),id::text)) id,rev,payload,happened from latest where site=branch and area='Hospital:files' and state='Approved' order by coalesce(nullif(payload->>'ref',''),id::text),happened desc limit 100)x where x.payload->>'action'<>'Remove' and (section='files' or x.payload->>'category' not in ('Brochure','General document'))));
   end if;
   if section='groups' then
    select jsonb_agg(x) into records from (select g.id as membership,h.name,h.branch_name,h.city,h.address,i.registration,i.hospital_type,cardinality(i.missing) missing,not practice and site_ready(g.site) as verified from grants_live g join hospital_master h on h.slug=g.site join site_index i on i.hospital=g.site where g.principal=person_id and 'profile'=any(g.rights) and (g.site=branch or exists(select from site_links a join site_links z using(organization) where a.site=branch and z.site=g.site and a.kind='group' and a.current_link and z.current_link)) and strpos(lower(concat_ws(' ',h.name,h.branch_name,h.city)),lower(coalesce(b->>'q','')))>0 and (coalesce(b->>'status','')='' or i.registration=b->>'status') order by case when b->>'sort'='city' then h.city end,h.name,h.branch_name,g.id limit 13 offset skip_rows)x;
    fresh:=fresh||jsonb_build_object('branches',coalesce(records,'[]'));
   end if;
   if section='preview' then
    fresh:=jsonb_set(fresh,'{core,international}',coalesce(nullif(fresh#>'{core,international}','null'),'{}')-array['coordinators','phone','whatsapp','email']);
    fresh:=jsonb_set(fresh,'{core,capacity}',(fresh#>'{core,capacity}')-'source');
    fresh:=jsonb_set(fresh,'{core,clinical}',coalesce((select jsonb_agg(x-'department_contact') from jsonb_array_elements(coalesce(nullif(fresh#>'{core,clinical}','null'),'[]')) x),'[]'));
    if not practice then
     fresh:=fresh||jsonb_build_object('publishedProfile',(select jsonb_build_object('name',p.name,'city',p.city,'country',p.country,'description',p.description,'website',p.website,'branch_name',h.branch_name,'facilities',h.facilities) from public.welmity_providers p join public.welmity_hospital_profiles h using(slug) where p.slug=branch and p.kind='hospital' and p.published and released('hospital',branch)),
      'doctors',(select jsonb_agg(x) from (select distinct p.name,a.designation,f.department from doctor_affiliations a join affiliation_decision f on f.id=a.id and f.affiliation_version=a.version join public.welmity_providers p on p.slug=a.doctor_slug and p.kind='doctor' and p.published where a.hospital_slug=branch and f.state='confirmed' and a.status='confirmed' and daterange(a.starts_on,a.expires_on,'[]') @> current_date and doctor_ready(a.doctor_slug) and released('doctor',a.doctor_slug) order by p.name limit 40)x));
    end if;
    return (fresh-'approved')||jsonb_build_object('pending',(select jsonb_agg(distinct split_part(area,':',2)) from latest where author=person_id and site=branch and area like 'Hospital:%' and state in ('Draft','Correction','Submitted')));
   end if;
   select jsonb_agg(x) into records from (select q.id,q.rev,q.payload,q.baseline,q.state,q.feedback,q.happened,q.reviewer is not null reviewed,not exists(select from request_log t where t.id=q.id and t.rev>q.rev) as latest,exists(select from request_log t where t.id=q.id and t.state='Correction') corrected from request_log q where q.author=person_id and q.site=branch and q.area=area_key and (target is null or q.id=target) order by q.happened desc,q.rev desc limit 21 offset least(10000,greatest(0,(b->>'historyOffset')::int)))x;
   return fresh||jsonb_build_object('stamp',stamp,'history',coalesce(records,'[]'));
  end if;
  if not ('propose'=any(rights_list)) or section='preview' or op not in ('save','submit','withdraw') then raise insufficient_privilege;end if;
  perform 1 from login where person=person_id for update;
  if (select count(*) from request_log where author=person_id and happened>now()-interval '1 day')>=100 then raise exception 'Limit reached';end if;
  if target is not null then
   perform pg_advisory_xact_lock(hashtextextended(target::text,206));
   select * into strict oldrow from latest where id=target and author=person_id and site=branch and area=area_key and rev=(b->>'rev')::int and (state in ('Draft','Correction') or (op='withdraw' and state='Submitted' and reviewer is null));
  else target:=gen_random_uuid();end if;
  if op='withdraw' then
   if oldrow.state not in ('Submitted','Correction') or oldrow.id is null then raise insufficient_privilege;end if;
   body:=oldrow.payload;next_state:='Declined';note:='Withdrawn by author';before_row:=oldrow.baseline;
  else
   if stamp is distinct from b->>'stamp' or jsonb_typeof(body)<>'object' then raise exception 'Refresh proposal';end if;
   if oldrow.id is not null and (oldrow.baseline->>'stamp' is distinct from stamp or oldrow.payload->>'ref' is distinct from body->>'ref' or (section='files' and oldrow.payload->>'category' is distinct from body->>'category')) then raise exception 'Stale draft';end if;
   if section='files' and coalesce(body->>'category','')='' then raise exception 'Choose category';end if;
   ref:=nullif(body->>'ref','');
   before_row:=case when section='profile' then (fresh->'core')-array['clinical','capacity','international'] when section in ('capacity','international') then fresh->'core'->section else null end;
   if ref is not null then
    select v into before_row from jsonb_array_elements(fresh->'items') with ordinality as t(v,n) where coalesce(v->>'ref',n::text)=ref;
    if before_row is null then select v->'payload' into strict before_row from jsonb_array_elements(fresh->'approved') v where coalesce(nullif(v#>>'{payload,ref}',''),v->>'id')=ref;end if;
   end if;
   before_row:=coalesce(nullif(before_row,'null'),'{}')||jsonb_build_object('stamp',stamp);
   next_state:=case op when 'save' then 'Draft' else 'Submitted' end;note:=null;
   if next_state='Submitted' then
    if jsonb_typeof(b->'manifest') is distinct from 'array' then raise exception 'Check files';end if;
    perform set_config('welmity.support_manifest',coalesce((b->'manifest')::text,'[]'),true);
    if section='files' then
     if (body->>'action' in ('Replace','Remove'))<>(ref is not null) or (body->>'action'='Remove')<>(jsonb_array_length(b->'manifest')=0) or exists(select from support_files f where f.ticket=target and f.removed is null and f.mime not like 'image/%' and body->>'category' not in ('Brochure','General document')) then raise exception 'Check media';end if;
    end if;
    if section='groups' then
     perform pg_advisory_xact_lock(hashtextextended(branch,208));
     if exists(select from latest q where q.id<>target and q.site=branch and q.area=area_key and q.state in ('Approved','Submitted') and lower(q.payload->>'branch_name')=lower(body->>'branch_name') and lower(q.payload->>'city')=lower(body->>'city') and coalesce(ref,'')<>coalesce(nullif(q.payload->>'ref',''),q.id::text)) or (not practice and exists(select from hospital_master h join identity_state i on i.hospital=h.slug where i.provenance='genuine' and lower(h.name)=lower(body->>'name') and lower(h.branch_name)=lower(body->>'branch_name') and lower(h.city)=lower(body->>'city'))) then raise exception 'Duplicate branch';end if;
    end if;
   end if;
  end if;
  insert into request_log values(target,coalesce(oldrow.rev,0)+1,person_id,branch,area_key,next_state,body,before_row,note,null,default);
  result:=jsonb_build_object('id',target,'rev',coalesce(oldrow.rev,0)+1,'state',next_state);
 end if;
 insert into event_log(actor_id,staff,operation,scope,detail) values(coalesce(emp,person_id),emp is not null,'Hospital '||section||' '||next_state,branch,jsonb_build_object('id',target,'revision',coalesce(oldrow.rev,0)+1));return result;
end $$;
revoke all on function welmity_admin.institution(text,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function welmity_admin.institution(text,text,jsonb) to welmity_admin_runtime;
create or replace function welmity_admin.support_file(token_hash text,op text,b jsonb) returns jsonb language plpgsql security definer
 set search_path=pg_catalog,partner_private,welmity_network,welmity_admin,pg_temp as $$
declare bucket text;who uuid;staff_mode boolean:=token_hash is null; target uuid:=(b->>'ticket')::uuid;seq int:=(b->>'rev')::int;
 item request_log;current_item request_log;u uuid;title text;paths text[];names text[];folders jsonb;f support_files;v jsonb;j int;ids jsonb:=b->'ids';result jsonb;
begin
 if staff_mode then
  select e.id into strict who from sessions s join users e on e.id=s.user_id join roles r on r.id=e.role_id
   where s.token_hash=current_setting('welmity.register_session',true) and s.expires_at>clock_timestamp() and e.active and not e.qa_account and not e.must_change_password and r.is_owner;
  if op not in ('list','download','preview') then raise insufficient_privilege;end if;
  perform welmity_admin.partner_staff('detail',jsonb_build_object('id',target));
 else
  select s.person into strict who from browser s join grants_live g on g.principal=s.person where s.token=token_hash and s.expires>clock_timestamp() and s.idle>clock_timestamp()
   and g.id=(b->>'membership')::uuid and g.site is not null and exists(select from request_log q where q.id=target and q.rev=seq and ((q.area='contact' and q.author=s.person) or (q.area like 'Hospital:%' and 'profile'=any(g.rights) and (exists(select from login l where l.person=s.person and l.test_site is not null) or ((q.area<>'Hospital:files' or 'files'=any(g.rights) or (q.state='Approved' and q.payload->>'category' not in ('Brochure','General document'))) and (op not in ('reserve','upload','finish','remove') or 'upload'=any(g.rights)))) and (q.author=s.person or (q.area='Hospital:files' and q.state='Approved' and op in ('list','download','preview') and not exists(select from latest z where z.site=q.site and z.area=q.area and z.state='Approved' and z.happened>q.happened and z.payload->>'ref'=coalesce(nullif(q.payload->>'ref',''),q.id::text)))) and (op not in ('reserve','upload','finish','remove') or 'propose'=any(g.rights)))) and q.site=g.site);
 end if;
 perform pg_advisory_xact_lock(hashtextextended(target::text,206));
 select * into strict item from request_log where id=target and rev=seq and (area='contact' or area like 'Hospital:%') and (not staff_mode or state<>'Draft');
 if not staff_mode and op='history' then
  return (select jsonb_agg(x) from (select rev,state,feedback,happened from request_log where id=target and site=item.site and author=who order by rev desc limit 20)x);
 end if;
 select * into strict current_item from latest where id=target and site=item.site and author=item.author and (area='contact' or area like 'Hospital:%');
 select i.id,'WLM-HSP-'||lpad(h.hospital_number::text,greatest(6,length(h.hospital_number::text)),'0')||' — '||regexp_replace(h.name,'[[:cntrl:]/]',' ','g') into strict u,title
  from identity_state i join hospital_master h on h.slug=i.hospital join login l on l.person=item.author where i.hospital=item.site and
  ((l.test_site is null and i.provenance='genuine') or (l.test_site=i.id and i.provenance='synthetic' and i.portal='disabled'));
 paths:=array['Healthcare Network','Hospitals',u::text,u||'/communications',u||'/communications/'||target,u||'/communications/'||target||'/attachments'];
 names:=array['Healthcare Network','Hospitals',title,'Communications','Request '||target,'Attachments'];
 if item.area like 'Hospital:%' then
  bucket:=case when item.area<>'Hospital:files' then 'Restricted evidence' when (select payload->>'category' from request_log where id=target and rev=1) in ('Brochure','General document') then 'Institutional documents' else 'Hospital media' end;
  paths[4]:=u||'/institution/'||bucket;paths[5]:=paths[4]||'/'||target;paths[6]:=paths[5]||'/attachments';names[4]:=bucket;
 end if;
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
   select * into strict f from support_files a where a.ticket=target and a.id=(b->>'file')::uuid and a.provider=u and a.site=item.site and (a.author=item.author or (item.area='Hospital:files' and item.state='Approved')) and a.retired is null
   and (op='upload' or a.uploaded is not null) and case when seq=current_item.rev and item.state='Draft' then a.removed is null
   else exists(select from support_versions z where z.ticket=target and z.rev=seq and z.file=a.id) end;
  select jsonb_agg(jsonb_build_object('id',drive_id,'name',folder_name,'ready',ready) order by array_position(paths,path)) into folders from
   (select path,drive_id,folder_name,ready from drive_folder_registry where path=any(paths) union all select path,drive_id,folder_name,ready from support_folders where path=any(paths) and hospital=u::text)x;
  return jsonb_build_object('folders',folders,'file',to_jsonb(f));
 end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'name',a.name,'mime',a.mime,'bytes',a.bytes,'uploaded',a.uploaded,'author',case when staff_mode or who=a.author then l.email else 'Hospital representative' end,'digest',a.digest) order by a.created,a.id),'[]') into result
  from support_files a join login l on l.person=a.author where a.ticket=target and a.provider=u and a.site=item.site and (a.author=item.author or (item.area='Hospital:files' and item.state='Approved')) and a.retired is null and
 case when seq=current_item.rev and item.state='Draft' then a.removed is null else exists(select from support_versions z where z.ticket=target and z.rev=seq and z.file=a.id) end;
 return jsonb_build_object('files',result);
end $$;
revoke all on function welmity_admin.support_file(text,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function welmity_admin.support_file(text,text,jsonb) to welmity_admin_runtime;
-- Review only: retention policy does not authorize provider disposal. Quarantine stale
-- draft-only registrations in bounded batches, preserving metadata and immutable versions.

commit;
