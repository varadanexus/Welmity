import type {PoolClient} from 'pg';
import {emsPolicy} from './ems-access-db';
import {fields,issue,missing,validDates,type Profile} from './doctor-intake';
import {sha} from './confidential-drive';
import {reconcile,savedSpecialties,specialtyIssue} from './doctor-specialties';
type Row=Record<string,unknown>;
type Fail=(n:number,s:string)=>never;
const base=`from welmity_admin.doctor_master d join welmity_admin.doctor_network n on n.doctor=d.slug
 left join lateral (select * from welmity_admin.doctor_intake t where t.doctor=d.slug and t.version<=d.version order by t.version desc limit 1) i on true`;
const scope=`($1::text[] is null or d.slug=any($1))`;
const roster=`with appointments as (select doctor_slug,count(*) active from welmity_admin.current_appointments where $2::boolean group by doctor_slug),
 roster as (select d.slug,d.name,d.city,d.version,d.updated_at updated,'WLM-DR-'||lpad(d.doctor_number::text,greatest(6,length(d.doctor_number::text)),'0') reference,
 i.profile->>'country' country,coalesce(i.profile->>'primary',d.specialty_slugs[1]) as "primary",n.registration,n.portal,n.partnership,
 case when n.verification_hold then 'Hold' when d.verified_version=d.version and d.onboarding='approved' then 'Verified' when d.onboarding in ('submitted','under_review') then 'Pending' else 'Unverified' end verification,
 case when $2 then coalesce(ap.active,0) end active,case when not $2 then null when ap.active>0 then 'Active' else 'Awaiting affiliation' end affiliation,
 case when exists(select from public.welmity_providers p where p.slug=d.slug and p.kind='doctor' and p.published) then 'Published' else 'Unpublished' end publication,
 coalesce(i.managers,n.managers) staff ${base} left join appointments ap on ap.doctor_slug=d.slug where ${scope})`;
const clean=(v:unknown)=>typeof v==='string'?v.trim():'';
export async function doctorDesk(c:PoolClient,a:Parameters<typeof emsPolicy>[1],b:Row,fail:Fail){
 const deny=()=>fail(403,'Doctor access unavailable.');
 if(a.qa_account||a.must_change_password)return deny();
 const policy=await emsPolicy(c,a),ids=policy.ids('doctors'),slug=clean(b.slug),op=clean(b.op);
 const can=(k:string,id?:string)=>policy.allows('doctors',k,id);
 if(!can('read',slug||undefined))return deny();
 if(['connect-status','connect-grant','connect-revoke'].includes(op)){
  if(!a.is_owner||!can('assign')||!can('edit'))return deny();
  const version=Number(b.version);
  if(op!=='connect-status'&&(!Number.isSafeInteger(version)||version<0||b.confirmed!==true))return deny();
  const {rows}=await c.query('select welmity_admin.doctor_access($1,$2) result',[op,op==='connect-status'?null:version]);
  return rows[0].result??fail(409,'Access changed or unavailable. Refresh and check the activated TEST membership.');
 }
 const q=(sql:string,args:unknown[]=[])=>c.query(sql,args).then(x=>x.rows);
 const audit=(action:string,target:string)=>q(`insert into welmity_admin.audit(actor_id,module,action,target) values($1,'doctors',$2,$3)`,[a.id,action,target]);
 const sites=policy.ids('hospitals'),aff=sites===null&&policy.ids('doctor-affiliations')===null;
 const values=[ids,aff];
 const page=Math.min(10000,Math.max(0,Number.isSafeInteger(b.page)?Number(b.page):0));
 if(op==='overview'){
  const [metrics]=await q(`${roster} select count(*) total,count(*) filter(where registration='registered') registered,count(*) filter(where registration='draft') drafts,
   count(*) filter(where verification='Pending') pending,count(*) filter(where verification='Verified') verified,
   case when $2 then coalesce(sum(active),0) end affiliations,case when $2 then count(*) filter(where active=0) end independent,
   count(*) filter(where partnership='active') partners,count(*) filter(where partnership='none') nonpartners,count(*) filter(where partnership='unknown') unknown,
   count(*) filter(where publication='Published') published,count(*) filter(where cardinality(staff)>0) assigned,count(*) filter(where cardinality(staff)=0) unassigned,
   (select jsonb_agg(t) from (select city,country,count(*) n from roster group by city,country order by n desc limit 12)t) geography,
   (select jsonb_agg(t) from (select "primary" specialty,count(*) n from roster group by 1 order by n desc limit 12)t) specialties,
   (select jsonb_agg(t) from (select u.display_name manager,count(*) n from roster r cross join lateral unnest(r.staff) x join welmity_admin.users u on u.id=x group by u.id order by n desc limit 12)t) managers from roster`,values);
  if(policy.ids('doctor-credentials')===null)metrics.expiring=(await q(`select count(*) n from welmity_admin.doctor_credentials c join welmity_admin.doctor_master d on d.slug=c.doctor_slug where ${scope} and c.status='confirmed' and c.expires_on between current_date and current_date+90`,[ids]))[0].n;
  const activity=can('history')?await q(`select d.name,i.event,i.created_at,u.display_name employee from welmity_admin.doctor_intake i join welmity_admin.doctor_master d on d.slug=i.doctor join welmity_admin.users u on u.id=i.actor where ${scope} order by i.created_at desc limit 10`,[ids]):null;
  return {metrics,activity};
 }
 if(op==='list'||op==='export'){
  if(op==='export'&&!can('export'))return deny();
  const sort=['reference','name','city','updated','registration','verification'].find(k=>k===b.sort)||'updated';
  const filter=['registration','verification','affiliation','partnership','portal','publication','city','country','primary'].find(k=>k===b.filter)||'registration';
  const selected=Array.isArray(b.selected)?b.selected.slice(0,25).map(clean):[];
  const rows=await q(`${roster} select r.*,array_to_string(array(select u.display_name from unnest(staff) with ordinality as m(id,n) join welmity_admin.users u on u.id=m.id order by n),', ') managers from roster r
   where strpos(lower(concat_ws(' ',name,city,country,reference,"primary")),lower($3))>0 and ($4='' or lower("${filter}")=lower($4)) and ($5::text[] is null or slug=any($5)) order by "${sort}" ${b.desc?'desc':'asc'},slug limit 26 offset $6`,[...values,clean(b.search).slice(0,100),clean(b.value),selected.length?selected:null,selected.length?0:page*25]);
  if(op==='export')await audit('doctor_export',rows.slice(0,25).map(r=>r.reference).join(','));
  return {rows:rows.slice(0,25).map(({staff,...r})=>r),more:rows.length>25};
 }
 if(op==='options'){
  const search=clean(b.search).slice(0,100);
  const employees=can('assign')?await q(`select id,display_name name from welmity_admin.users where active and not qa_account and strpos(lower(display_name),lower($1))>0 order by display_name limit 100`,[search]):[];
  const hospitals=can('affiliation-proposal')?await q(`select slug id,concat_ws(' · ',name,branch_name,city) name from welmity_admin.hospital_master where ($1::text[] is null or slug=any($1)) and strpos(lower(concat_ws(' ',name,branch_name,city)),lower($2))>0 order by name limit 100`,[sites,search]):[];
  return {employees,hospitals};
 }
 if(op==='history'){
  if(!slug||!can('history',slug))return deny();
  return {rows:await q(`select i.version,i.created_at,i.event,u.display_name employee,i.profile from welmity_admin.doctor_intake i join welmity_admin.users u on u.id=i.actor where i.doctor=$1 order by version desc limit 10 offset $2`,[slug,page*10])};
 }
 if(op==='files'){
  if(!slug||!can('file-view',slug))return deny();
  await audit('doctor_file_list',slug);
  return {rows:await q(`select id::text,coalesce(document,id)::text ref,version,category,classification,filename,mime,bytes,sha256,retain_until,legal_hold,verified from welmity_admin.doctor_files where doctor=$1 and verified is not null and ($2 or classification<>'Highly restricted') order by id desc limit 25 offset $3`,[slug,can('file-highly-restricted',slug),page*25])};
 }
 const load=`select d.slug,d.version,d.onboarding,d.specialty_slugs,n.registration,coalesce(i.managers,n.managers) managers,coalesce(i.proposals,'[]') proposals,
 coalesce(i.profile,jsonb_build_object('name',d.name,'city',d.city,'state',d.state,'description',d.description,'designation',d.designation,'qualifications',d.qualifications,'experience_years',d.experience_years::text,'clinical_expertise',d.clinical_expertise,'website',d.website,'languages',d.languages,'primary',d.specialty_slugs[1])) profile ${base}`;
 const old=slug?(await q(`${load} where d.slug=$1`,[slug]))[0]:null;
 if(slug&&!old)return fail(409,'Doctor unavailable.');
 if(old){Object.assign(old.profile,savedSpecialties(old.profile,old.specialty_slugs));delete old.specialty_slugs}
 if(op==='detail'&&old){
  const proposals=old.proposals.filter((v:Profile)=>policy.allows('hospitals','read',v.site));
  const appointments=await q(`select h.name,h.branch_name from welmity_admin.current_appointments x join welmity_admin.hospital_master h on h.slug=x.hospital_slug where doctor_slug=$1 and ($2::text[] is null or x.id::text=any($2)) and ($3::text[] is null or h.slug=any($3)) limit 50`,[slug,policy.ids('doctor-affiliations'),sites]);
  await audit('doctor_open',slug);
  return {...old,proposals,appointments};
 }
 // Mutations below always operate on reviewed, locked master versions.
 const bad=(s:string)=>fail(400,s);
 const validateManagers=async(v:unknown)=>{
  if(!Array.isArray(v)||v.length>12||new Set(v).size!==v.length||v.some(x=>typeof x!=='string')||(await q('select id from welmity_admin.users where active and not qa_account and id::text=any($1::text[])',[v])).length!==v.length)return bad('Choose active, distinct managers.');
  return v as string[];
 };
 const importing=op==='import'||op==='preview',bulk=op==='bulk',submit=op==='submit';
 if(!importing&&!bulk&&!submit&&op!=='save')return bad('Unknown doctor operation.');
 if(!a.is_owner&&!a.permissions.includes('doctors.write'))return deny();
 const input=importing?b.rows:bulk?b.selected:[b.profile];
 if(!Array.isArray(input)||!input.length||input.length>50||slug&&(importing||bulk))return bad('Choose 1–50 records.');
 const batch:{slug:string;version:number;profile:Profile;managers:string[];proposals:Profile[];event:string}[]=[];
 if(bulk){
  if(!can('bulk')||!can('assign')||b.confirm!==true)return deny();
  const managers=await validateManagers(b.managers);
  if(!managers.length)return bad('Choose a primary manager.');
  const records=await q(`${load} where d.slug=any($1::text[]) for update of d`,[input.map(x=>clean(x?.slug))]);
  if(records.length!==input.length)return fail(409,'Selection changed.');
  for(const r of records){
   if(!can('assign',r.slug)||!can('bulk',r.slug)||!can('edit',r.slug))return deny();
   if(r.onboarding!=='draft'||!input.some(x=>x.slug===r.slug&&x.version===r.version))return fail(409,'Choose current drafts only.');
   batch.push({slug:r.slug,version:r.version,profile:r.profile,proposals:r.proposals,managers:[managers[0],...r.managers.slice(1).filter((x:string)=>x!==managers[0])],event:'Manager assigned'});
  }
 }else{
  if(importing&&!can('import')||!can(old?'edit':'create',slug||undefined)||!old&&ids!==null||submit&&(!can('submit',slug)||!old||b.confirm!==true))return deny();
  if(old&&(old.version!==b.version||!['draft','submitted'].includes(old.onboarding)||!['unknown','draft','submitted'].includes(old.registration)))return fail(409,'Reopen a current, editable registration.');
  let managers=old?.managers??[],proposals=old?.proposals??[];
  if(!importing&&b.managers!==undefined){if(!can('assign',slug||undefined))return deny();managers=await validateManagers(b.managers)}
  if(!importing&&b.proposals!==undefined){
   if(!can('affiliation-proposal',slug||undefined)||!Array.isArray(b.proposals)||b.proposals.length>20)return deny();
   const keys=['site','department','designation','type','valid_from','expires_on'];
   const list=b.proposals.map(v=>Object.fromEntries(keys.map(k=>[k,clean(v?.[k]).slice(0,160)])));
   if(list.some(x=>!x.site||!policy.allows('hospitals','read',x.site)||!validDates(x))||(await q('select slug from welmity_admin.hospital_master where slug=any($1::text[])',[list.map(x=>x.site)])).length!==list.length)return bad('Check distinct sites and dates.');
   proposals=[...proposals.filter((v:Profile)=>!policy.allows('hospitals','read',v.site)),...list];
  }
  for(const item of input){
   const profile=Object.fromEntries(Object.keys(fields).map(k=>[k,clean(item?.[k])])) as Profile;
   const problem=specialtyIssue(profile,old?.profile,submit)||issue(profile);if(problem)return bad(`Row ${batch.length+1}: ${problem}`);
   Object.assign(profile,reconcile(profile).display);
   if(submit&&missing(profile).length)return bad('Complete required sections before submission.');
   batch.push({slug,version:old?.version??0,profile:{...old?.profile,...profile},managers,proposals,event:submit?'Submitted':importing?'Imported':'Draft saved'});
  }
  const duplicates=await q(`with candidates as (select n,lower(p->>'name') person,lower(p->>'city') city,lower(p->>'email') email,lower(p->>'registration') reg,lower(p->>'council') council from jsonb_array_elements($1::jsonb) with ordinality x(p,n)),
   existing as (select 0 n,lower(d.name) person,lower(d.city) city,lower(i.profile->>'email') email,lower(i.profile->>'registration') reg,lower(i.profile->>'council') council ${base} where d.slug<>$2 union all select * from candidates)
   select distinct x.n::int line from candidates x join existing e on x.n<>e.n and ((x.person=e.person and x.city=e.city) or (x.email<>'' and x.email=e.email) or (x.reg<>'' and x.reg=e.reg and x.council=e.council))`,[JSON.stringify(batch.map(x=>x.profile)),slug]);
  const digest=sha(JSON.stringify([a.id,batch]));
  if(op==='preview')return {duplicates:duplicates.map(x=>x.line),digest};
  if(duplicates.length)return fail(409,'Possible duplicate doctor. Review identity before saving.');
  if(importing&&(b.digest!==digest||b.confirm!==true))return fail(409,'Review the current mapping first.');
 }
 const data=JSON.stringify(batch.map(x=>({...x,slug:x.slug||'dr-'+crypto.randomUUID(),specialties:reconcile(x.profile).ids})));
 const result=await q(`with input as materialized (select x.slug key,x.* from jsonb_to_recordset($1::jsonb) x(slug text,version int,profile jsonb,managers uuid[],proposals jsonb,event text,specialties text[])),
 saved as (insert into welmity_admin.doctor_master as d(slug,name,city,state,description,designation,qualifications,experience_years,clinical_expertise,languages,website,onboarding,updated_by,specialty_slugs)
 select key,profile->>'name',profile->>'city',profile->>'state',profile->>'description',profile->>'designation',profile->>'qualifications',nullif(profile->>'experience_years','')::int,profile->>'clinical_expertise',profile->>'languages',nullif(profile->>'website',''),case when event='Submitted' then 'submitted' else 'draft' end,$2,specialties from input
 on conflict(slug) do update set specialty_slugs=case when $3::boolean then d.specialty_slugs else excluded.specialty_slugs end,name=excluded.name,city=excluded.city,state=excluded.state,description=excluded.description,designation=excluded.designation,qualifications=excluded.qualifications,experience_years=excluded.experience_years,clinical_expertise=excluded.clinical_expertise,languages=excluded.languages,website=excluded.website,onboarding=excluded.onboarding,updated_by=$2,updated_at=now(),version=d.version+1,verified_version=null,verified_at=null,verified_by=null,verification_note=''
 where d.version=(select version from input where key=d.slug) returning slug,version)
 select slug as doctor,version from saved`,[data,a.id,bulk]);
 if(result.length!==batch.length)return fail(409,'Registration changed. Reload before saving.');
 await q(`insert into welmity_admin.doctor_intake(doctor,version,profile,managers,proposals,event)
 select slug,version+1,profile,managers,proposals,event from jsonb_to_recordset($1::jsonb) x(slug text,version int,profile jsonb,managers uuid[],proposals jsonb,event text)`,[data]);
 await audit('doctor_'+op,result.map(r=>r.doctor).join(','));return {count:result.length,...result[0]};
}