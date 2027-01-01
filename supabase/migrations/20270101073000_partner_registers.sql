begin;
set local search_path=pg_catalog,pg_temp;
set local lock_timeout='5s';
set local statement_timeout='12s';
do $migration$
declare
 inst text:=pg_get_functiondef('welmity_admin.institution(text,text,jsonb)'::regprocedure);
 core text:=pg_get_functiondef('welmity_admin.partner_portal_203(text,text,jsonb)'::regprocedure);
 windows text:=pg_get_functiondef('partner_private.request_windows(text,jsonb,boolean)'::regprocedure);
 marker text:='if op=''requests'' then';
 history_marker text:='if op in (''save'',''submit'') then';
begin
 perform pg_advisory_xact_lock(784392613);
 if current_user<>'postgres' or session_user not in ('postgres','cli_login_postgres') or current_database()<>'postgres'
 or inet_server_port() is distinct from 5432 or pg_is_in_recovery() or (select system_identifier::text from pg_control_system()) is distinct from '7709920285411005668'
 or (select count(*) from supabase_migrations.schema_migrations)<>214 or (select max(version) from supabase_migrations.schema_migrations)<>'20270101063000'
 or (select md5(string_agg(version,',' order by version)) from supabase_migrations.schema_migrations)<>'1d5c4129c1443e09fc48408ffc5bb1cd'
 or exists(select from (values ('welmity_admin.institution(text,text,jsonb)','464259fcc49b6e5776b82557956b7176'),
 ('welmity_admin.partner_portal_203(text,text,jsonb)','45c9fed4a7531667fea200bc22d74bd4'),
 ('partner_private.request_windows(text,jsonb,boolean)','149d5d37fb1b980f63187de280415e3d')) v(sig,digest) where (select md5(prosrc) from pg_proc where oid=v.sig::regprocedure) is distinct from v.digest)
 or strpos(inst,marker)=0 or strpos(inst,'and (target is null or q.id=target)')=0 or strpos(core,history_marker)=0
 or strpos(windows,'select card,n,a.id')=0 or strpos(windows,'join welmity_network.identity_state i')=0
 then raise exception 'Unexpected partner register baseline';end if;

 -- Inside the existing verified Owner branch. No draft payloads, no cross-site name grouping.
 inst:=replace(inst,marker,marker||$sql$
  if b->>'register'='hospitals' then
   with eligible as (
    select q.id,q.rev,q.site,q.area,q.state,q.happened,l.email,l.test_site is not null test,
     (case when l.test_site is null then 'live:' else 'test:' end)||coalesce('site:'||q.site,'application:'||q.id::text) bucket,
     coalesce(h.name,q.payload->>'name','Hospital application') name,
     coalesce(h.branch_name,q.payload->>'branch_name') branch_name,coalesce(h.city,q.payload->>'city') city,
     'WLM-HSP-'||lpad(h.hospital_number::text,greatest(6,length(h.hospital_number::text)),'0') hospital_reference,
     case when h.logo_ref ~ '^/(images|media|uploads)/[a-zA-Z0-9_/-]+[.](png|jpg|jpeg|webp|avif)$' then h.logo_ref end logo,
     left(coalesce(nullif(q.payload->>'subject',''),q.payload->>'document_title',q.payload->>'change_type',q.payload->>'department',q.payload->>'name'),180) subject
    from latest q join login l on l.person=q.author left join hospital_master h on h.slug=q.site
    where q.state<>'Draft' and (nullif(b->>'bucket','') is null or
     (case when l.test_site is null then 'live:' else 'test:' end)||coalesce('site:'||q.site,'application:'||q.id::text)=b->>'bucket')
   ), tagged as (
    select e.*, (coalesce(b->>'section','')='' or e.area=b->>'section')
     and strpos(lower(concat_ws(' ',e.site,e.name,e.branch_name,e.city,e.hospital_reference)),lower(left(coalesce(b->>'hospital',''),100)))>0
     and strpos(lower(concat_ws(' ',e.site,e.area,e.email,e.subject,e.id,e.name,e.branch_name,e.hospital_reference)),lower(left(coalesce(b->>'q',''),100)))>0 as matches
    from eligible e
   ), counted as (
    select t.*,matches and (coalesce(b->>'filter','')='' or state=b->>'filter') as hit from tagged t
   ), groupset as (
    select bucket,max(name) name,max(branch_name) branch_name,max(city) city,max(hospital_reference) hospital_reference,max(logo) logo,
     bool_or(test) test,max(happened) happened,count(*) total,count(*) filter(where state='Submitted') pending,
     count(*) filter(where state='Correction') correction,count(*) filter(where state='Approved') completed,count(*) filter(where state='Declined') declined,
     count(*) filter(where hit) hits,count(*) filter(where matches and state='Submitted') awaiting
    from counted group by bucket
   ), page_rows as (
    select * from groupset where hits>0 or nullif(b->>'bucket','') is not null
    order by (pending>0) desc,happened desc,bucket limit 26 offset case when nullif(b->>'bucket','') is null then skip_rows else 0 end
   ) select jsonb_build_object('pending',coalesce((select sum(awaiting) from groupset),0),
    'rows',coalesce((select jsonb_agg(g order by (pending>0) desc,happened desc,bucket) from page_rows g),'[]'),
    'more',(select count(*)>25 from page_rows),
    'tickets',case when nullif(b->>'bucket','') is not null then coalesce((select jsonb_agg(x) from (
     select id,rev,area,state,happened,email,subject,branch_name from counted where hit
     order by case when b->>'sort'='oldest' then happened end asc,happened desc,id limit 13 offset skip_rows)x),'[]') end)
   into result;return result;
  end if;
 $sql$);
 -- Page latest institutional requests, not arbitrary fragments of their revisions.
 inst:=replace(inst,'and (target is null or q.id=target)',
  'and (target is null or q.id=target) and (not coalesce((b->>''summaries'')::boolean,false) or not exists(select from request_log newer where newer.id=q.id and newer.rev>q.rev))');
 -- Scoped details only after session, membership, TEST and area checks. No other author's revisions.
 core:=replace(core,history_marker,$sql$
 if op='read' and b->>'submission' is not null then
  if area_key not in ('registration','profile','doctors','users','files','contact') then raise insufficient_privilege;end if;
  select jsonb_agg(x order by x.rev desc) into facts from (
   select r.id,r.rev,r.area,r.state,r.happened,r.payload,r.baseline,
    case when r.state='Draft' then (select t.feedback from request_log t where t.id=r.id and t.state='Correction' and t.rev<r.rev order by t.rev desc limit 1) else r.feedback end feedback,
    (select max(f.rev) from attachment f where f.id=r.id and f.rev<=r.rev) file_revision
   from request_log r where r.author=who and r.site is not distinct from branch and r.area=area_key and r.id=(b->>'submission')::uuid
   order by r.rev desc limit 20)x;
  if facts is null then raise insufficient_privilege;end if;
  return jsonb_build_object('revisions',facts);
 end if;
 $sql$||history_marker);
 -- Enrich only the structured projection. Leave immutable doctor_card snapshots alone.
 windows:=replace(windows,'select card,n,a.id',$sql$select card||jsonb_build_object('reference','WLM-DR-'||lpad(dm.doctor_number::text,greatest(6,length(dm.doctor_number::text)),'0'),'specialties',dm.specialty_slugs) as card,n,a.id$sql$);
 windows:=replace(windows,'join welmity_network.identity_state i','join welmity_admin.doctor_master dm on dm.slug=a.doctor_slug join welmity_network.identity_state i');
 execute inst;execute core;execute windows;
end $migration$;
commit;