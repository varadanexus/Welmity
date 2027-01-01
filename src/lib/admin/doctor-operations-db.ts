import type {PoolClient} from 'pg';
import {emsPolicy} from './ems-access-db';
import {clinicalFields,clinicalPages,operations,right,qualifications,appointments,weekdays,modes,exceptionTypes} from './clinical-fields';
import {matchSpecialty,reconcile,savedSpecialties,specialtyIssue} from './doctor-specialties';
import {decisionChanges} from './doctor-decision-history';
type Row=Record<string,any>;
type Fail=(n:number,s:string)=>never;
const tables:Record<string,string>={'doctor-credentials':'doctor_credentials','doctor-affiliations':'doctor_affiliations','doctor-schedules':'doctor_schedules'};
const clean=(v:unknown)=>typeof v==='string'?v.trim():'';
const reference=`'WLM-DR-'||lpad(d.doctor_number::text,greatest(6,length(d.doctor_number::text)),'0')`;
const base=`from welmity_admin.doctor_master d join welmity_admin.doctor_network n on n.doctor=d.slug
 left join lateral(select * from welmity_admin.doctor_intake where doctor=d.slug and version<=d.version order by version desc limit 1)i on true`;
const approval=`exists(select from welmity_admin.doctor_events e where e.doctor=d.slug and e.area='doctor-expertise' and e.operation='verify' and (e.snapshot->>'intake')::int=i.version and not exists(select from welmity_admin.doctor_events later where later.doctor=e.doctor and later.area=e.area and later.version>e.version))`;
const currentLicense=`r.status='confirmed' and daterange(r.valid_from,r.expires_on,'[]') @> current_date`;
const date=(v:string)=>/^\d{4}-\d\d-\d\d$/.test(v)&&v>='1900-01-01'&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().startsWith(v);
const minutes=(v:string)=>/^([01]\d|2[0-3]):[0-5]\d$/.test(v)?Number(v.slice(0,2))*60+Number(v.slice(3)):-1;
export async function doctorOperations(c:PoolClient,a:Parameters<typeof emsPolicy>[1],b:Row,fail:Fail){
 const area=clean(b.area),slug=clean(b.slug),op=clean(b.op),act=clean(b.decision),id=clean(b.id),site=clean(b.site);
 const deny=()=>fail(403,'Clinical record or action unavailable.'),bad=(s:string)=>fail(400,s),stale=()=>fail(409,'Record changed. Reopen before continuing.');
 if(!Object.hasOwn(clinicalPages,area)||a.qa_account||a.must_change_password)return deny();
 const policy=await emsPolicy(c,a),can=(verb:string,key?:string)=>policy.allows(area,verb,key);
 const ids=policy.ids(area),doctors=policy.lookupCeiling('doctors'),sites=policy.lookupCeiling('hospitals'),links=policy.lookupCeiling('doctor-affiliations');
 const expertise=area==='doctor-expertise',credential=area==='doctor-credentials',aff=area==='doctor-affiliations',calendar=area==='doctor-schedules';
 const table=tables[area],fields=clinicalFields[area];
 if(!can('read')||slug&&doctors&&!doctors.includes(slug)||site&&sites&&!sites.includes(site))return deny();
 const q=async(sql:string,args:unknown[]=[])=> (await c.query(sql,args)).rows as Row[];
 const one=async(sql:string,args:unknown[]=[])=> (await q(sql,args))[0];
 const offset=Math.min(10000,Math.max(0,Number.isSafeInteger(b.page)?b.page:0))*25,search=clean(b.search).slice(0,120);
 const slice=(rows:Row[])=>({rows:rows.slice(0,25),more:rows.length>25});
 const audit=()=>q(`insert into welmity_admin.audit(actor_id,module,action,target) values($1,$2,$3,$4)`,[a.id,area,'clinical_'+(op==='commit'?act:op),slug+':'+id]);
 const childScope=expertise?'d.slug':`r.id::text`;
 const joins=expertise?'':`left join welmity_admin.${table} r on r.doctor_slug=d.slug and ($2::text[] is null or r.id::text=any($2))`+
  (aff?' left join welmity_admin.hospital_master h on h.slug=r.hospital_slug':calendar?` left join welmity_admin.doctor_affiliations af on af.id::text=r.calendar->>'affiliation' left join welmity_admin.hospital_master h on h.slug=af.hospital_slug`:'');
 const scope=`($1::text[] is null or d.slug=any($1)) and ($2::text[] is null or ${childScope}=any($2))`+
  (aff||calendar?` and ($3::text[] is null or h.slug=any($3) or r.id is null) and ($4='' or h.slug=$4)`:` and $3::text[] is null and $4=''`)+
  (calendar?` and ($5::text[] is null or af.id::text=any($5) or r.id is null)`:` and $5::text[] is null`);
 const args=[doctors,ids,aff||calendar?sites:null,aff||calendar?site:'',calendar?links:null];
 if(op==='list'){
  const state=expertise?`case when ${approval} then 'Verified claims' else 'Declared claims' end`:credential?`case when r.expires_on<current_date then 'Expired' when r.status='confirmed' then 'Verified' else coalesce(r.professional->>'state',r.status) end`:aff?`case when r.status<>'archived' and r.expires_on<current_date then 'Expired' else coalesce(r.appointment->>'state',r.status) end`:`case when r.status='active' and (not ck.eligible or not exists(select from welmity_admin.current_appointments ca where ca.id=af.id and af.version::text=r.calendar->>'affiliationVersion')) then 'Blocked' when r.calendar->>'expires_on'<current_date::text then 'Expired' else coalesce(r.calendar->>'state',r.status) end`;
  const detail=expertise?`i.profile->>'primary'`:credential?`concat_ws(' · ',coalesce(r.professional->>'category',r.kind),r.professional->>'qualification',r.issuer)`:aff?`concat_ws(' · ',h.name,h.branch_name,r.appointment->>'department',r.designation)`:`concat_ws(' · ',h.name,h.branch_name,r.day,r.start_time::text,r.calendar->>'zone')`;
  const rows=await q(`with reg as (select d.slug,d.name,d.city,d.version,${reference} reference,${expertise?'null::uuid':'r.id'} id,${detail} description,
   coalesce(${state},'Not configured') status,${expertise?'d.updated_at':'coalesce(r.updated_at,d.updated_at)'} updated,
   ${credential?`case when least(r.expires_on,nullif(r.professional->>'renewal','')::date)<=current_date+coalesce((r.professional->>'warning')::int,90) then 'Expiry / renewal due' end`:'null::text'} warning
   ${base} ${joins} ${calendar?'join welmity_admin.clinician_checks ck on ck.doctor=d.slug':''} where ${scope}),
   matches as (select * from reg where strpos(lower(concat_ws(' ',name,city,reference,description,status,warning)),lower($6))>0 and ($7='' or lower(status)=lower($7)))
   select *,count(*) over() total,count(id) over() records,count(*) filter(where status='confirmed') over() confirmed,count(*) filter(where status in ('pending','proposed')) over() pending from matches order by ${b.sort==='name'?'name':'updated desc'},slug,id limit 26 offset $8`,[...args,search,clean(b.filter),offset]);
  const branch=site&&(aff||calendar)?await one(`select concat_ws(' · ',name,branch_name) label from welmity_admin.hospital_master where slug=$1`,[site]):null;
  return {...slice(rows),branch:branch?.label};
 }
 if(op==='sites'&&aff&&can('create'))return slice(await q(`select h.slug id,concat_ws(' · ',h.name,h.branch_name,h.city) name from welmity_admin.hospital_master h where ($1::text[] is null or h.slug=any($1)) and strpos(lower(concat_ws(' ',name,branch_name,city,slug)),lower($2))>0 and (not exists(select from welmity_admin.doctor_network where doctor=$4 and provenance='synthetic') or h.slug=welmity_admin.practice_site($4,false,null)) order by name,slug limit 26 offset $3`,[sites,search,offset,slug]));
 if(op==='doctors'&&!expertise&&can('create'))return slice(await q(`select d.slug,d.name,${reference} reference from welmity_admin.doctor_master d where ($1::text[] is null or d.slug=any($1)) and strpos(lower(concat_ws(' ',name,${reference})),lower($2))>0 order by name,slug limit 26 offset $3`,[doctors,search,offset]));
 if(!slug||expertise&&(!can('read',slug)||id)||!expertise&&!(id?can('read',id):ids===null))return deny();
 if(op==='commit'&&b.op!=='commit')return deny();
 if(op==='commit'){
  if(!Object.hasOwn(operations[area],act)||!a.is_owner&&!a.permissions.includes(area+'.write')||!can(right(act,!!id||expertise),expertise?slug:id||undefined))return deny();
  await q('select slug from welmity_admin.doctor_master where slug=$1 for update',[slug]);
 }
 const d=await one(`select d.slug,d.name,d.version,${reference} reference,d.onboarding,d.specialty_slugs,d.verified_version,n.provenance,n.registration,n.verification_hold,i.version intake,i.profile,i.proposals,i.managers,${approval} claims,ck.licensed,ck.eligible,current_date::text today,
  exists(select from welmity_admin.current_appointments ca where ca.doctor_slug=d.slug) affiliated
  ${base} join welmity_admin.clinician_checks ck on ck.doctor=d.slug where d.slug=$1`,[slug]);
 if(!d)return deny();
 const practice=d.provenance==='synthetic';
 const candidate=aff&&!id&&d.provenance==='unknown'&&a.is_owner&&ids===null&&can('create');
 const testSite=(aff||calendar)&&a.is_owner&&(practice||candidate)?(await one('select welmity_admin.practice_site($1,false,null) site',[slug]))?.site:null;
 const practiceSite=testSite&&(!sites||sites.includes(testSite))?testSite:null;
 const appointmentsFrom=practice?`welmity_admin.doctor_affiliations a`:`welmity_admin.current_appointments ca join welmity_admin.doctor_affiliations a on a.id=ca.id`;
 const practiceFilter=practice?` and a.hospital_slug=welmity_admin.practice_site(a.doctor_slug,false,null) and a.status='pending' and a.appointment->>'state'='TEST' and a.starts_on is not null and (a.expires_on is null or a.expires_on>=current_date)`:'';
 const old=id?await one(`select to_jsonb(r) item from welmity_admin.doctor_master d ${joins} where ${scope} and d.slug=$6 and r.id::text=$7`,[...args,slug,id]):null;
 if(id&&!old)return deny();
 const r:Row=old?.item||{},p:Row=d.profile||{},full=ids===null;
 const file=(k:string)=>policy.allows('doctors','read',slug)&&policy.allows('doctors','file-'+k,slug);
 const files=file('view'),high=file('highly-restricted');
 const fileSql=`from welmity_admin.doctor_files where doctor=$1 and verified is not null and category<>'Profile photo' and ($2 or classification<>'Highly restricted')`;
 if(op==='files'&&files){await audit();return slice(await q(`select id::text,filename,category,classification,version,bytes,mime,sha256 ${fileSql} order by id desc limit 26 offset $3`,[slug,high,offset]))}
 if(op==='history'&&can('history',expertise?slug:id||undefined)){
  await audit();
  const rows=await q(`select e.version,e.operation,e.created_at,u.display_name reviewer,
   case when $4 and (e.evidence is null or $5 or f.classification<>'Highly restricted') then jsonb_build_object('source',e.source,'reason',e.reason,'evidence',f.version,'snapshot',e.snapshot,
    'prior',case when e.area='doctor-expertise' and e.operation='save' and not (e.snapshot?'before') then (select i.profile from welmity_admin.doctor_intake i where i.doctor=e.doctor and i.version<e.version order by i.version desc limit 1) end) end details
   from welmity_admin.doctor_events e join welmity_admin.users u on u.id=e.actor left join welmity_admin.doctor_files f on f.id=e.evidence where e.doctor=$1 and e.area=$2 and e.target is not distinct from $3::uuid order by e.created_at desc,e.id limit 26 offset $6`,[slug,area,id||null,files,high,offset]);
  return slice(rows.map(row=>{
   if(!row.details)return row;
   const {snapshot,prior,...details}=row.details;
   return {...row,details:{...details,changes:decisionChanges(area,row.operation,snapshot,prior)}};
  }));
 }
 const choices=async(initial:boolean)=>q(`select a.id,a.version,a.starts_on>current_date upcoming,
  h.name hospital,h.branch_name branch,a.appointment->>'department' department,a.designation,
  a.starts_on::text first_day,a.expires_on::text last_day,
  concat_ws(' · ',h.name,h.branch_name,a.appointment->>'department',a.designation,
    case when a.starts_on>current_date then 'Upcoming' end,concat(a.starts_on,' – ',coalesce(a.expires_on::text,'Open ended'))) name
  from ${appointmentsFrom} join welmity_admin.hospital_master h on h.slug=a.hospital_slug
  where a.doctor_slug=$1 ${practiceFilter} and ($2::text[] is null or h.slug=any($2)) and ($3::text[] is null or a.id::text=any($3))
  and strpos(lower(concat_ws(' ',h.name,h.branch_name,a.designation,a.appointment->>'department')),lower($4))>0
  and ($6='' or a.id::text=$6) and ($7='' or h.slug=$7)
  order by upcoming,name,a.id limit ${initial?2:26} offset $5`,[slug,sites,links,initial?'':search,initial?0:offset,id?r.calendar?.affiliation||'':'',site]);
 if(op==='appointments'&&calendar)return slice(await choices(false));
 const sides=aff&&id?await q(`select operation,actor=$3 mine from welmity_admin.doctor_events where target=$1 and version=$2 and operation in ('hospital-side','doctor-side') order by operation`,[id,r.version,a.id]):[];
 const stamp=aff&&id?JSON.stringify([r.status,sides.map(s=>s.operation)]):'';
 const requirements=credential&&full?await one(`select count(*) filter(where kind in ('Degree','Fellowship') and ${currentLicense})::int degrees,count(*) filter(where status='pending' or status='confirmed' and not (${currentLicense}))::int unresolved from welmity_admin.doctor_credentials r where doctor_slug=$1`,[slug]):null;
 const checklist=requirements?{'Genuine registered identity':d.provenance==='genuine'&&d.registration==='registered'&&!d.verification_hold,'Current non-conflicting registration':d.licensed,'Verified qualification':!!requirements.degrees,'Claims reviewed':d.claims,'No pending or lapsed evidence':!requirements.unresolved,'Eligible appointment (operational gate only)':d.affiliated}:null;
 if(op==='open'){
  await audit();
  const source:Row=expertise?p:credential?id?{...r,...r.professional}:{issuer:p.council,reference:p.registration,jurisdiction:p.jurisdiction,valid_from:p.valid_from,expires_on:p.expires_on,category:'Medical registration',warning:'90'}:aff?{...r,...r.appointment,site:r.hospital_slug||site}:id?{...r,...r.calendar}:{zone:p.timezone,duration_minutes:'30'};
  const input=Object.fromEntries(Object.keys(fields).map(k=>[k,String(source[k]??'')]));
  const proposals:Row[]=aff&&full?(d.proposals??[]).filter((x:Row)=>!sites||sites.includes(x.site)):[];
  const branches=aff?[input.site,practiceSite,...proposals.map(x=>x.site)].filter(Boolean):[];
  const siteNames=branches.length?Object.fromEntries((await q(`select slug,concat_ws(' · ',name,branch_name) label from welmity_admin.hospital_master where slug=any($1::text[]) and ($2::text[] is null or slug=any($2))`,[branches,sites])).map(x=>[x.slug,x.label])):{};
  const options=calendar&&(practice||id)?await choices(true):[];
  const selected=options.length===1?options[0]:undefined;
  if(selected)input.affiliation=selected.id;
  if(expertise)Object.assign(input,savedSpecialties(p,d.specialty_slugs));
  return {name:d.name,reference:d.reference,version:d.version,revision:r.version,registration:d.registration,provenance:d.provenance,verified:d.verified_version===d.version,claims:d.claims,eligible:d.eligible,checklist,sides,files,download:files&&file('download'),upload:files&&file('upload'),input,
   stamp,selected,practiceSite,canClassify:!!practiceSite&&candidate,state:r.appointment?.state||r.professional?.state||r.calendar?.state||r.status,periods:expertise?p.periods??[]:calendar?r.calendar?.periods??[]:[],
   declared:full&&credential?{qualification:p.qualifications,institution:p.institution,year:p.year,education:p.education,licences:p.licences,council:p.council,registration:p.registration,verification:p.verification}:calendar?{mode:p.mode,availability:p.availability}:null,
   proposals,siteNames};
 }
 if(op!=='commit'||b.confirm!==true)return deny();
 if(d.version!==b.version||id&&r.version!==b.revision||stamp!==b.stamp)return stale();
 const classify=b.classifyTest===true;
 if(classify&&(!candidate||!practiceSite||act!=='save'||b.input?.site!==practiceSite))return deny();
 const test=practice||classify;
 if(test){
  if(!a.is_owner||!practiceSite||!(aff?['save','terminate']:calendar?['save','archive']:[]).includes(act)||id&&(aff?r.appointment:r.calendar)?.state!=='TEST')return deny();
 }else if(!['unknown','genuine'].includes(d.provenance))return bad('Non-genuine or disputed identity: review unavailable.');
 const reason=clean(b.reason),source=clean(b.source),evidence=clean(b.evidence);
 if(reason.length>600||source.length>500||reason.length<10||!source)return bad('Give a source and a 10–600 character rationale.');
 if(evidence&&(!files||!/^\d{1,18}$/.test(evidence)||!await one(`select id ${fileSql} and id=$3`,[slug,high,evidence])))return deny();
 if(['verify','identity','professional','hospital-side','doctor-side','override'].includes(act)&&!evidence)return bad('Choose a verified custody version.');
 const input:Row=Object.fromEntries(Object.keys(fields).map(k=>[k,clean(b.input?.[k])]));
 const required=(...keys:string[])=>{if(keys.some(k=>!input[k]))bad('Complete: '+keys.filter(k=>!input[k]).map(k=>fields[k]).join(', '))};
 if(Object.values(input).some(v=>v.length>(expertise?3000:300)||v.includes('\0')))return bad('Field too long or invalid.');
 const event=async(target:string|null,version:number,snapshot:Row)=>{
  await q(`insert into welmity_admin.doctor_events(doctor,area,target,version,operation,source,reason,evidence,snapshot) values($1,$2,$3,$4,$5,$6,$7,$8,$9)`,[slug,area,target,version,act,source,reason,evidence||null,JSON.stringify(classify?{...snapshot,classification:'Owner confirmed unknown → synthetic'}:snapshot)]);await audit();return {ok:true};
 };
 const invalidate=()=>q(`update welmity_admin.doctor_master set version=version+1,verified_version=null,verified_by=null,verified_at=null,verification_note='',updated_by=$2,updated_at=now(),onboarding=case when onboarding='approved' then 'under_review' else onboarding end where slug=$1`,[slug,a.id]);
 const periods:Row[]=act==='save'&&Array.isArray(b.periods)?b.periods:[];
 if(periods.length>40||periods.some(x=>!x||typeof x!=='object'||!date(clean(x.from))||x.until&&(!date(clean(x.until))||x.until<x.from)))return bad('Check period dates (up to 40).');
 if(expertise){
  if(!d.intake)return bad('Complete an intake first.');
  const claims=act==='save'?input:p;
  const {ids:keys,display}=reconcile(claims);
  const issue=specialtyIssue(claims,savedSpecialties(p,d.specialty_slugs),true,act==='verify');
  if(act!=='correction'&&issue)return bad(issue);
  if(act==='save'){
   Object.assign(input,display);
   required('primary','clinical_expertise','description','experience_years','languages');
   if(!/^\d{1,3}$/.test(input.experience_years)||+input.experience_years>100||input.specialty_years&&(!/^\d{1,3}$/.test(input.specialty_years)||+input.specialty_years>+input.experience_years))return bad('Check total and specialty experience.');
   for(const [index,x] of periods.entries()){
    if(!clean(x.role)||!clean(x.institution)||x.from>d.today)return bad(`Appointment ${index+1}: enter an institution, role and non-future start date.`);
    if(x.specialty&&!matchSpecialty(clean(x.specialty)))return bad(`Appointment ${index+1}: select a catalogue specialty or clear the optional specialty.`);
   }
   const history=periods.map(x=>({institution:clean(x.institution),role:clean(x.role),from:x.from,until:clean(x.until),specialty:matchSpecialty(clean(x.specialty))?.name||''}));
   await q(`update welmity_admin.doctor_master set specialty_slugs=$2,description=$3,clinical_expertise=$4,languages=$5,experience_years=$6 where slug=$1`,[slug,keys,input.description,input.clinical_expertise,input.languages,input.experience_years]);
   await invalidate();
   await q(`insert into welmity_admin.doctor_intake(doctor,version,profile,managers,proposals,event) select doctor,$3,profile||$4::jsonb,managers,proposals,'Clinical claims' from welmity_admin.doctor_intake where doctor=$1 and version=$2`,[slug,d.intake,d.version+1,JSON.stringify({...input,periods:history})]);
   const before=Object.fromEntries([...Object.keys(fields),'periods'].map(k=>[k,p[k]]));
   return event(null,d.version+1,{before,after:{...input,periods:history},intake:d.version+1});
  }
  if(act==='verify'&&(d.provenance!=='genuine'||d.registration!=='registered'||d.verification_hold||!p.clinical_expertise||!p.description||keys.join()!==d.specialty_slugs.join()))return bad('Complete identity review and save catalogue claims before verification.');
  await invalidate();return event(null,d.version+1,{intake:d.intake,previousReview:d.claims?'Verified':'Declared',claims:Object.fromEntries(Object.keys(fields).map(k=>[k,p[k]])),periods:p.periods});
 }
 if(credential&&['identity','professional','return'].includes(act)){
  if(!full||id||!can('verify')||!d.intake)return deny();
  if(act==='identity'){
   if(d.registration!=='submitted'||d.onboarding!=='submitted'||d.verification_hold)return bad('Only a submitted identity without a hold can be registered.');
   await invalidate();return event(null,d.version+1,{intake:d.intake});
  }
  if(act==='professional'){
   if(!checklist||!Object.values(checklist).slice(0,-1).every(Boolean))return bad('Resolve professional review requirements first.');
   await q(`update welmity_admin.doctor_master set version=version+1,verified_version=version+1,verified_by=$2,verified_at=now(),verification_note=$3,onboarding='approved',updated_at=now(),updated_by=$2 where slug=$1`,[slug,a.id,reason]);
  }else await invalidate();
  return event(null,d.version+1,{checklist,intake:d.intake,previousReview:d.verified_version===d.version?'Approved':'Not approved'});
 }
 if(!id&&act!=='save'||act==='save'&&!id&&!full)return deny();
 const saving=act==='save';
 if(saving&&['issued','valid_from','expires_on','starts_on','renewal'].some(k=>input[k]&&!date(input[k])))return bad('Use valid dates.');
 if(saving&&input.expires_on&&input.expires_on<(input.valid_from||input.starts_on||input.issued))return bad('Expiry precedes start.');
 if(credential){
  const x=saving?input:{...r,...r.professional};
  if(saving){
   required('issuer','category','country','warning');
   if(x.category==='Medical registration')required('reference','jurisdiction','issued','valid_from');else required('institution','qualification','year');
   if(!qualifications.includes(x.category)||!/^\d{1,3}$/.test(x.warning)||+x.warning>365||x.issuer.length>150||x.jurisdiction.length>100||x.year&&(!/^\d{4}$/.test(x.year)||+x.year<1900||x.year>d.today.slice(0,4))||x.issued>d.today||x.issued&&x.expires_on&&x.expires_on<x.issued)return bad('Check category, issuer, year, dates and warning (0–365 days).');
  }
  const inactive=r.status==='archived'||r.professional?.state==='suspended';
  if(inactive&&act!=='restore'||act==='restore'&&!inactive)return bad('Restore an archived or suspended credential before review.');
  if(act==='verify'&&(d.provenance!=='genuine'||d.verification_hold||!x.category||x.valid_from>d.today||x.expires_on&&x.expires_on<d.today||r.status!=='pending'||r.professional?.state==='correction required'))return bad('Review current, corrected pending evidence only.');
  const kind=qualifications.slice(0,6).includes(x.category)?[qualifications[2],qualifications[3]].includes(x.category)?'Degree':x.category:'Other credential';
  if(kind==='Medical registration'&&!['reject','archive'].includes(act)){
   const duplicate=await one(`select 1 from welmity_admin.doctor_credentials where kind='Medical registration' and status not in ('rejected','archived') and id::text<>$1 and lower(btrim(issuer))=lower($2) and lower(btrim(professional->>'jurisdiction'))=lower($3) and regexp_replace(lower(reference),'[^[:alnum:]]','','g')=regexp_replace(lower($4),'[^[:alnum:]]','','g') limit 1`,[id,x.issuer,x.jurisdiction,x.reference]);
   if(duplicate)return bad('Registration already recorded. Review identity or amend the original.');
  }
  const state:Record<string,string>={verify:'confirmed',archive:'archived',reject:'rejected',suspend:'suspended',correction:'correction required'};
  const status=state[act]||'pending',meta={...(saving?input:r.professional),state:status};
  const args=[slug,kind,x.issuer,x.reference||'',x.valid_from||null,x.expires_on||null,['confirmed','archived','rejected'].includes(status)?status:'pending',a.id,JSON.stringify(meta),evidence?'WLM-DRF-'+evidence:''];
  const row=await one(id?`update welmity_admin.doctor_credentials set kind=$2,issuer=$3,reference=$4,valid_from=$5,expires_on=$6,status=$7,updated_by=$8,professional=$9,evidence_ref=coalesce(nullif($10,''),evidence_ref),updated_at=now(),version=version+1,reviewed_by=case when $7='pending' then null else $8 end,reviewed_at=case when $7<>'pending' then now() end where doctor_slug=$1 and id=$11 returning *`:
   `insert into welmity_admin.doctor_credentials(doctor_slug,kind,issuer,reference,valid_from,expires_on,status,updated_by,professional,evidence_ref) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning *`,id?[...args,id]:args);
  await invalidate();return event(row.id,row.version,{before:r,after:row});
 }
 if(aff){
  const x=saving?input:r.appointment,branch=saving?x.site:r.hospital_slug;
  if(!branch||sites&&!sites.includes(branch)||id&&branch!==r.hospital_slug)return deny();
  if(test&&branch!==practiceSite)return deny();
  if(!test&&branch===practiceSite)return bad('Explicitly confirm TEST classification before saving this practice link.');
  if(saving){required('site','department','designation','type','starts_on');if(!appointments.includes(x.type)||x.department.length>150)return bad('Check department and appointment type.')}
  const state=r.appointment?.state||r.status;
  if(state==='ended'||state==='archived'||!saving&&!x.department)return bad('Appointment ended or requires an amendment.');
  if(['suspended','disputed','rejected'].includes(state)&&!['restore','terminate'].includes(act))return bad('Reinstate for fresh confirmation before amending.');
  if(saving&&state==='confirmed'&&!can('suspend',id))return deny();
  const hospital=await one('select ready from welmity_admin.clinical_sites where hospital=$1',[branch]);
  if(!hospital)return deny();
  const confirming=['verify','override','hospital-side','doctor-side'].includes(act);
  if(confirming&&(state!=='pending'||!hospital.ready||!d.licensed||d.provenance!=='genuine'||d.registration!=='registered'||d.verification_hold||d.verified_version!==d.version||x.starts_on>d.today||x.expires_on&&x.expires_on<d.today))return bad('Confirmation requires a pending, current appointment, verified genuine doctor and eligible branch.');
  if(act==='hospital-side'||act==='doctor-side'){
   if(sides.some(s=>s.mine||s.operation===act)||await one('select 1 from welmity_admin.doctor_events where target=$1 and version=$2 and evidence=$3',[id,r.version,evidence]))return bad('Use distinct reviewers and evidence for each side.');
   return event(id,r.version,{department:x.department,branch});
  }
  if(act==='verify'&&sides.length!==2)return bad('Both independent evidence decisions are required.');
  if(act==='override'&&!can('verify',id))return deny();
  if(act==='submit'&&state!=='proposed'||act==='restore'&&!['suspended','disputed','rejected'].includes(state)||act==='suspend'&&state!=='confirmed'||act==='reject'&&!['pending','proposed'].includes(state))return bad('Use a valid transition for this appointment.');
  const states:Record<string,string>={save:'proposed',submit:'pending',restore:'pending',verify:'confirmed',override:'confirmed',dispute:'disputed',reject:'rejected',suspend:'suspended',terminate:'ended'};
  const next=states[act],meta={...x,state:test&&saving?'TEST':next};
  if(['proposed','pending','confirmed'].includes(next)&&await one(`select 1 from welmity_admin.doctor_affiliations where doctor_slug=$1 and id::text<>$2 and status not in ('archived','rejected') and daterange(starts_on,expires_on,'[]') && daterange($3::date,$4::date,'[]') and ((hospital_slug=$5 and lower(btrim(appointment->>'department'))=lower($6) and lower(btrim(designation))=lower($7)) or ($8='Yes' and appointment->>'principal'='Yes')) limit 1`,[slug,id,x.starts_on,x.expires_on||null,branch,x.department,x.designation,x.principal||'No']))return bad('Overlapping appointment or primary affiliation. Amend the existing record.');
  const status=next==='ended'?'archived':['confirmed','rejected'].includes(next)?next:'pending';
  const args=[slug,branch,x.designation,x.starts_on,x.expires_on||null,status,a.id,JSON.stringify(meta)];
  if(classify&&(await one('select welmity_admin.practice_site($1,true,$2) site',[slug,branch])).site!==branch)return deny();
  const row=await one(id?`update welmity_admin.doctor_affiliations set designation=$3,starts_on=$4::date,expires_on=$5::date,status=$6::text,updated_by=$7::uuid,appointment=$8::jsonb,version=version+$10::int,
   reviewed_by=case when $6::text='confirmed' then $7::uuid end,reviewed_at=case when $6::text='confirmed' then now() end,updated_at=now()
   where doctor_slug=$1 and hospital_slug=$2 and id=$9::uuid and version=$11::int returning *`:
   `insert into welmity_admin.doctor_affiliations(doctor_slug,hospital_slug,designation,starts_on,expires_on,status,updated_by,appointment,evidence_ref) values($1,$2,$3,$4,$5,$6,$7,$8,'') returning *`,id?[...args,id,confirming?0:1,r.version]:args);
  if(!row)return stale();
  return event(row.id,row.version,{before:r,after:row});
 }
 if(!calendar)return deny();
 if(saving&&id&&r.calendar?.affiliation&&input.affiliation!==r.calendar.affiliation)return bad('Use a new rule for another appointment.');
 if(saving&&r.status==='active'&&!can('suspend',id))return deny();
 if(r.status==='archived'&&act!=='restore'||act==='restore'&&r.status!=='archived'||act==='suspend'&&r.status!=='active'||act==='activate'&&r.status!=='draft')return bad('Check schedule state.');
 if(act==='suspend'||act==='archive'){
  const updated=await one(`update welmity_admin.doctor_schedules set version=version+1,status=$2,calendar=calendar||jsonb_build_object('state',$3::text),updated_by=$4,updated_at=now() where id=$1 returning *`,[id,act==='archive'?'archived':'draft',act==='archive'?'archived':'suspended',a.id]);
  return event(id,updated.version,{before:r,after:updated});
 }
 const x:Row=saving?input:r.calendar;
 if(!x?.affiliation||links&&!links.includes(x.affiliation)||!practice&&!d.eligible)return bad('Choose a current affiliation.');
 const appointment=await one(`select a.version,a.starts_on::text first_day,a.expires_on::text last_day from ${appointmentsFrom} where a.doctor_slug=$1 and a.id::text=$2 ${practiceFilter} and ($3::text[] is null or a.hospital_slug=any($3)) for share of a`,[slug,x.affiliation,sites]);
 if(saving&&!Number.isSafeInteger(b.linkVersion))return fail(409,'Affiliation version missing. Reload EMS to update the editor, then reselect the affiliation.');
 if(saving&&(!appointment||b.linkVersion!==appointment.version))return fail(409,'Affiliation changed or unavailable. Select the latest affiliation and review its dates before saving.');
 if(!appointment||!saving&&x.affiliationVersion!==appointment.version)return bad('Appointment unavailable or changed. Save a fresh configuration.');
 if(saving)required('day','mode','duration_minutes','zone','starts_on','expires_on','start_time','end_time');
 if(practice&&(x.starts_on<appointment.first_day||appointment.last_day&&x.expires_on>appointment.last_day))return bad(`Use dates within the TEST affiliation: ${appointment.first_day} – ${appointment.last_day||'open ended'}.`);
 const duration=Number(x.duration_minutes),validWindow=(start:string,end:string)=>minutes(start)>=0&&minutes(end)-minutes(start)>=duration;
 if(!modes.includes(x.mode)||!weekdays.includes(x.day)||!Number.isInteger(duration)||duration<5||duration>240||!validWindow(x.start_time,x.end_time))return bad('Check weekday, mode, duration (5–240 minutes) and ordered times.');
 if(x.starts_on<appointment.first_day||appointment.last_day&&x.expires_on>appointment.last_day||x.expires_on<d.today||Date.parse(x.expires_on)-Date.parse(x.starts_on)>366*86400000)return bad('Use current or future dates within the appointment, at most 366 days apart.');
 if(!/^(UTC|[A-Za-z_]+\/[A-Za-z_+0-9\/-]+)$/.test(x.zone)||!await one('select 1 from pg_timezone_names where name=$1',[x.zone]))return bad('Use a recognized IANA time zone.');
 const exceptions:Row[]=saving?periods.map(t=>({type:clean(t.type),from:clean(t.from),until:clean(t.until)||clean(t.from),start:clean(t.start),end:clean(t.end)})):x.periods;
 if(exceptions.some((t,i)=>!exceptionTypes.includes(t.type)||t.from<x.starts_on||t.until>x.expires_on||t.type==='Replacement window'&&!validWindow(t.start,t.end)||exceptions.slice(0,i).some(o=>o.from<=t.until&&o.until>=t.from)))return bad('Check exception type, date boundaries, overlaps and replacement times.');
 const status=act==='activate'?'active':'draft';
 const meta={...x,affiliationVersion:appointment.version,periods:exceptions,state:practice?'TEST':status,iso:weekdays.indexOf(x.day)+1};
 // Expand only a bounded weekly horizon. A replacement affects that rule's occurrences, not other branches.
 const result=await one(`with rules as (select $1::jsonb cfg,true candidate union all select calendar,false from welmity_admin.doctor_schedules where doctor_slug=$2 and id::text<>$3 and ${practice?`status='draft' and calendar->>'state'='TEST' and exists(select from welmity_admin.doctor_affiliations af where af.id::text=calendar->>'affiliation' and af.version::text=calendar->>'affiliationVersion' and af.status='pending' and af.appointment->>'state'='TEST')`:`status='active'`}),
 days as (select *,dt::date local_day from rules cross join lateral generate_series((cfg->>'starts_on')::timestamp,(cfg->>'expires_on')::timestamp,'1 day') dt where extract(isodow from dt)=(cfg->>'iso')::int),
 slots as (select candidate,cfg->>'zone' zone,local_day+coalesce(e->>'start',cfg->>'start_time')::time lo,local_day+coalesce(e->>'end',cfg->>'end_time')::time hi from days left join lateral jsonb_array_elements(cfg->'periods') e on local_day between (e->>'from')::date and (e->>'until')::date where e is null or e->>'type'='Replacement window'),
 instants as materialized(select *,timezone(slots.zone,lo) t1,timezone(slots.zone,hi) t2 from slots)
 select exists(select from rules where not candidate and not (cfg?'iso')) legacy,
 exists(select from instants where candidate) available,
 exists(select from instants where candidate and (t2-t1<>hi-lo or timezone(instants.zone,t1)<>lo or timezone(instants.zone,t2)<>hi)) invalid,
 exists(select from instants a join instants b on a.t1<b.t2 and b.t1<a.t2 where a.candidate and not b.candidate) conflict`,[JSON.stringify(meta),slug,id]);
 if(result.legacy||result.invalid||result.conflict||!result.available)return bad('No usable occurrence, time-zone transition, overlapping window or unbound active legacy rule. Review the doctor calendar.');
 const params=[slug,x.mode==='In person'?'In person':'Online',x.day,x.start_time,x.end_time,duration,x.notes||'',status,a.id,JSON.stringify(meta)];
 const updated=await one(id?`update welmity_admin.doctor_schedules set version=version+1,mode=$2,day=$3,start_time=$4,end_time=$5,duration_minutes=$6,notes=$7,status=$8,updated_by=$9,calendar=$10,updated_at=now() where doctor_slug=$1 and id=$11 and version=$12::int returning *`:
 `insert into welmity_admin.doctor_schedules(doctor_slug,mode,day,start_time,end_time,duration_minutes,notes,status,updated_by,calendar) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning *`,id?[...params,id,r.version]:params);
 if(!updated)return stale();
 return event(updated.id,updated.version,{before:r,after:updated});
}