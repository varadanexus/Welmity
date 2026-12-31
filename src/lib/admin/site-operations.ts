import {randomUUID} from 'node:crypto';
import type {PoolClient} from 'pg';
import {networkAccess} from './network-access-db';
import {orgAllows} from './org-grants';
import {employeeProjection} from './employee-projection';
import {saveBusinessContact} from './contact-directory-db';
import {canWriteDirectory,validateDirectoryDraft,canAccessDirectory} from './contact-directory';
import {allowedPage} from './page-policy';
import {classified} from './lead-classification';
import {changeHospital} from './hospitals';
import {specialities} from '../specialities';
import {siteFields,numericFields,optionalRules,provenance,intake} from './site-fields';
type Row=Record<string,unknown>;
type Reject=(status:number,message:string)=>never;
type Actor=Parameters<typeof networkAccess>[1];
const S='welmity_admin.';
const base=` from ${S}hospital_master h join ${S}site_index i on i.hospital=h.slug `;
export const verified=`(h.verified_version is not distinct from h.version and h.verified_at is not null and not i.verification_hold
 and i.provenance='genuine' and i.registration='registered' and cardinality(i.missing)=0
 and exists(select from ${S}hospital_credentials hc where hc.hospital_slug=h.slug and hc.status='confirmed' and daterange(hc.valid_from,hc.expires_on,'[]') @> current_date)
 and not exists(select from unnest(i.required_credentials) req where not exists(select from ${S}hospital_credentials hc where hc.hospital_slug=h.slug and hc.status='confirmed'
 and daterange(hc.valid_from,hc.expires_on,'[]') @> current_date and lower(req) in (lower(hc.kind),lower(hc.category)))))`;
const due=`r.status='confirmed' and r.expires_on between current_date and current_date+r.reminder_days`;
const numberSql=`'WLM-HSP-'||lpad(h.hospital_number::text,greatest(6,length(h.hospital_number::text)),'0')`;
const summary=`${numberSql} hospital_id,h.slug,h.name,h.branch_name,h.city,h.state,h.version,h.onboarding,i.revision,i.country,i.hospital_type,i.registration,i.partnership,i.provenance,i.listing,i.portal,i.verification_hold,${verified} verified,cardinality(i.missing) incomplete`;
const currentManager=` from ${S}site_managers m where m.provider=i.id and m.current_link`;
const links=` from ${S}site_links l where l.site=h.slug and l.current_link`;
const uuid=/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const childPages=['hospital-credentials','hospital-commercial'];
export async function hospitalDesk(c:PoolClient,a:Actor,b:Row,fail:Reject){
 const access=await networkAccess(c,a),op=String(b.op),page=String(b.page),admin=a.is_owner;
 if(a.qa_account||a.must_change_password||!['hospitals',...childPages].includes(page)||!access.can(page))fail(403,'Hospital page unavailable.');
 const text=(v:unknown,n=150,required=false)=>{if(v==null&&!required)return '';if(typeof v!=='string'||v.trim().length>n||required&&!v.trim())return fail(400,'Check required values and field lengths.');return v.trim()};
 const key=(v:unknown)=>{const s=text(v,36,true);if(!uuid.test(s))fail(400,'Invalid reference.');return s};
 const row=(v:unknown):Row=>v&&typeof v==='object'&&!Array.isArray(v)?v as Row:fail(400,'Check the submitted record.');
 const list=(v:unknown,max=60)=>Array.isArray(v)&&v.length<=max?v.map(row):fail(400,`Use at most ${max} records.`);
 const offset=Number(b.offset??0),size=Number(b.size??25),site=text(b.site,100),q=text(b.q,120);
 if(!Number.isSafeInteger(offset)||offset<0||!Number.isInteger(size)||size<1||size>60)fail(400,'Invalid window.');
 const window=` limit ${size+1} offset ${offset}`;
 const rows=async(sql:string,params:unknown[]=[])=> (await c.query(sql,params)).rows;
 const one=async(sql:string,params:unknown[]=[])=> (await rows(sql,params))[0];
 const log=async(action:string,id:string,module=page)=>{await c.query(`insert into ${S}audit(actor_id,module,action,target) values($1,$2,$3,$4)`,[a.id,module,action,id])};
 const batch=async(sql:string,args:unknown[])=>{const data=await rows(sql+window,args);return {rows:data.slice(0,size),more:data.length>size}};
 const scope=access.ids('hospitals'),allow=access.can,cred=access.ids('hospital-credentials');
 const logo=allow('hospitals','file-view')?`(select f.id from ${S}site_files f where f.provider=i.id and f.category='Logo') logo_id`:'null logo_id';
 const scopeSql=`($1::text[] is null or h.slug=any($1::text[]))`;
 const scoped=base+'where '+scopeSql;
 const check=(verb:string,id?:string)=>{if(!access.allows('hospitals',verb,id))fail(403,'Hospital action unavailable.')};
 const employees=async()=>{const ep=admin?null:await employeeProjection(c);return ep?.restricted?`welmity_admin.employee_visible(u.id) and ${Number(ep.name??0)>=1?'true':'false'}`:'true'};
 const titleAllowed=['memberships','designations','positions'].every(v=>orgAllows(a,v));
 const attribution=async(alias:string,when:string)=>{
  const visible=await employees();
  return `case when ${visible} then u.display_name end actor,
    case when u.id is not null and ${visible} then ${titleAllowed?`${S}site_event_title(${alias},${when})`:'null::text'} end designation`;
 };
 async function history(slug:string,id:string|null){
  const author=await attribution('u.id','(entry->>\'recorded_at\')::timestamptz');
  const records=await rows(`select jsonb_agg((entry-'actor_id')||to_jsonb(person) order by line) as revisions,
   (select ${S}site_clock()) as zone
   from ${S}site_revisions($1,$2,$3,$4) with ordinality as g(revisions,group_no)
   cross join lateral jsonb_array_elements(g.revisions) with ordinality as ev(entry,line)
   left join ${S}users u on u.id=(entry->>'actor_id')::uuid
   cross join lateral (select ${author}) person
   group by group_no order by group_no`,[slug,id,offset,size+1]);
  return {rows:records.slice(0,size),more:records.length>size};
 }
 if(op==='labels'&&childPages.includes(page))return {rows:await access.labels(page as 'hospital-credentials'|'hospital-commercial','hospitals',text(b.after,100),size)};
 if(childPages.includes(page)){
  const credential=page==='hospital-credentials',table=credential?'hospital_credentials':'hospital_commercial';
  const ceiling=access.lookupCeiling('hospitals');
  if(op==='history'&&credential){
   const id=key(b.id);
   if(!allow(page,'read',id))fail(403,'History unavailable.');
   const record=await one(`select hospital_slug from ${S}hospital_credentials where id=$1 and ($2::text[] is null or hospital_slug=any($2))`,[id,ceiling]);
   if(!record)fail(404,'Credential unavailable.');
   return history(record.hospital_slug,id);
  }
  if(op!=='children')return fail(400,'Unknown child request.');
  const financial=!credential&&allow(page,'financial');
  const fields=credential||financial?'r.*':'r.id,r.title,r.kind,r.status,r.version,r.updated_at,r.hospital_slug';
  const result=await batch(`select ${fields},h.name hospital_name${credential||financial?`,r.expires_on<current_date expired,(${credential?due:'r.expires_on between current_date and current_date+30'}) expiring`:''}
   from ${S}${table} r join ${S}hospital_master h on h.slug=r.hospital_slug where ($1::uuid[] is null or r.id=any($1)) and ($2::text[] is null or h.slug=any($2)) and ($3='' or h.slug=$3)
   and ($4='' or strpos(lower(h.name||' '||${credential?"r.issuer||' '||r.reference||' '||coalesce(r.category,'')":"r.title"}),lower($4))>0)
   and ($5='' or r.status=$5 ${credential?`or ($5='due' and ${due}) or ($5='expired' and r.expires_on<current_date) or ($5='suspended' and r.suspension_reason is not null)`:''}) order by r.updated_at desc,r.id`,[access.ids(page),ceiling,site,q,text(b.status)]);
  if(!admin)for(const r of result.rows){delete r.updated_by;delete r.reviewed_by}
  return result;
 }
 if(op==='summary')return one(`select count(*) sites,count(*) filter(where i.registration='registered') registered,count(*) filter(where ${verified}) verified,
  count(*) filter(where i.partnership='active') partners,count(*) filter(where ${verified} and i.partnership in ('none','ended')) nonpartners,
  count(*) filter(where i.registration in ('draft','submitted')) pending,count(*) filter(where cardinality(i.missing)>0) incomplete,
  count(*) filter(where not ${verified} and i.registration='submitted') awaiting,count(*) filter(where exists(select 1 ${currentManager})) managed,
  count(*) filter(where i.registration='suspended') suspended ${scoped}`,[scope]);
 if(op==='coverage')return one(`select count(distinct i.country) countries,count(distinct (i.country,h.city)) cities,
  count(distinct l.organization) groups,count(distinct h.slug) filter(where l.organization is not null or h.branch_name<>'') branches,
  (select count(distinct z) ${base} cross join lateral unnest(h.specialty_slugs) z where ${scopeSql}) specialties,
  (select count(*) ${base} join ${S}site_managers m on m.provider=i.id and m.current_link where ${scopeSql}) assignments
  ${base} left join ${S}site_links l on l.site=h.slug and l.role='group_member' and l.current_link where ${scopeSql}`,[scope]);
 if(op==='distribution')return batch(`select i.country,h.state,h.city,count(*) sites,count(*) filter(where ${verified}) verified ${scoped} group by 1,2,3 order by 4 desc,1,2,3`,[scope]);
 if(op==='renewals'){
  if(!allow('hospital-credentials'))return {due:null};
  return one(`select count(*) due from ${S}hospital_credentials r join ${S}hospital_master h on h.slug=r.hospital_slug where ${scopeSql} and ($2::uuid[] is null or r.id=any($2)) and ${due}`,[scope,cred]);
 }
 if(op==='activity')return batch(`select h.name,h.slug,x.action,x.created_at,(select ${S}site_clock()) zone,
  ${await attribution('x.actor_id','x.created_at')} ${base}
  join ${S}audit x on x.target=h.slug and x.module='hospitals'
  left join ${S}users u on u.id=x.actor_id
  where ${scopeSql} and ($2='' or h.slug=$2) order by x.created_at desc,x.id`,[scope,site]);
 if(op==='list'){
  const f=row(b.filters??{}),args:unknown[]=[scope],where=[scopeSql];
  function bind(v:unknown){args.push(v);return '$'+args.length}
  if(q)where.push(`strpos(lower((${numberSql})||' '||h.name||' '||h.slug||' '||h.city||' '||h.branch_name),lower(${bind(q)}))>0`);
  for(const col of ['country','state','city','hospital_type','registration','provenance','partnership','listing','portal','branch_name','onboarding']){
   if(!f[col])continue;
   if(col==='onboarding'&&f[col]==='incomplete'){where.push('cardinality(i.missing)>0');continue}
   where.push(`lower(${['state','city','branch_name','onboarding'].includes(col)?'h':'i'}.${col})=lower(${bind(text(f[col]))})`);
  }
  if(f.verification)where.push(f.verification==='held'?'i.verification_hold':f.verification==='verified'?verified:`not ${verified}`);
  if(f.group)where.push(`exists(select 1 ${links} and l.kind='group' and strpos(lower(l.name),lower(${bind(text(f.group))}))>0)`);
  if(f.manager)where.push(`exists(select from ${S}site_managers m join ${S}users u on u.id=m.employee where m.provider=i.id and m.current_link and ${await employees()} and strpos(lower(u.display_name),lower(${bind(text(f.manager))}))>0)`);
  if(f.specialty)where.push(`h.specialty_slugs @> array[${bind(text(f.specialty))}::text]`);
  if(f.credential){if(!allow('hospital-credentials'))fail(403,'Credential access required.');const status=f.credential==='due'?due:f.credential==='expired'?'r.expires_on<current_date':f.credential==='suspended'?'r.suspension_reason is not null':`r.status=${bind(text(f.credential))}`;
   where.push(`exists(select from ${S}hospital_credentials r where r.hospital_slug=h.slug and (${status}) and r.id=any(coalesce(${bind(cred)}::uuid[],array[r.id])))`)}
  const sort=f.sort==='recent'?'h.updated_at desc':f.sort==='oldest'?'h.updated_at':f.sort==='country'?'i.country':f.sort==='city'?'lower(h.city)':'lower(h.name)';
  return batch(`select ${summary},${logo},(select l.name ${links} and l.kind='group' order by l.name limit 1) group_label ${base} where ${where.join(' and ')} order by ${sort},h.slug`,args);
 }
 const directory=canAccessDirectory(a,'business')&&allow('directory-business')&&(admin||a.permissions.includes('directory-business.read'));
 const contactScope=access.ids('directory-business');
 const contacts=` from ${S}directory_business_contacts d where d.status='active' and d.category='business' and d.expires_at>now() and ($1::uuid[] is null or d.id=any($1))`;
 const canLead=admin||a.permissions.includes('leads.view_all')&&allowedPage(a,'leads/leads-hospitals');
 async function leads(id?:string){
  check('create');if(!canLead)fail(403,'Hospital leads unavailable.');
  await c.query(`select set_config('welmity.lead_owner',$1,true)`,[a.id]);
  const ep=admin?null:await employeeProjection(c);
  return rows(`select e.reference id,coalesce(e.public_reference,e.reference::text) name,e.revision from ${S}amity_live_enquiries e
   where not e.qa_record and e.archived_at is null and e.status='qualified' and e.expires_at>clock_timestamp()
   and ${classified('e.operational_details','null')}='hospitals' and coalesce(e.website_details#>>'{preferences,department,0}','hospitals')='hospitals'
   and (e.source<>'manual' or e.manual_details->>'permission'='granted') and not exists(select from ${S}patient_coordination_cases pc where pc.enquiry=e.reference)
   and not exists(select from ${S}site_index i where i.source_lead=e.reference) ${ep?.restricted?`and (e.assigned_to is null or ${S}employee_visible(e.assigned_to))`:''}
   and ($1::uuid is null or e.reference=$1) and strpos(lower(coalesce(e.public_reference,e.reference::text)),lower($2))>0 order by e.created_at desc limit 25 ${id?'for update of e':''}`,[id??null,id?'':q]);
 }
 if(op==='lookup'){
  if(b.kind==='lead')return {rows:await leads()};
  check('edit',site);
  if(b.kind==='manager')return {rows:await rows(`select u.id,u.display_name name from ${S}users u where u.active and not u.qa_account and not u.must_change_password and ${await employees()} and strpos(lower(u.display_name),lower($1))>0 order by name,u.id limit 25`,[q])};
  if(b.kind==='contact'&&directory)return {rows:await rows(`select d.id,d.name,d.organization ${contacts} and strpos(lower(concat_ws(' ',d.name,d.organization,d.phone,d.email)),lower($2))>0 order by d.name,d.id limit 25`,[contactScope,q])};
  if(b.kind==='organization')return {rows:await rows(`select distinct organization id,name,kind,country from ${S}site_links where ($1::text[] is null or site=any($1)) and ($3='' or kind=$3) and strpos(lower(name),lower($2))>0 order by name,id limit 25`,[scope,q,text(b.filterKind)])};
  if(b.kind==='treatment')return {rows:await rows(`select slug id,name from public.welmity_care_guides where published and strpos(lower(name),lower($1))>0 order by name limit 25`,[q])};
  return fail(403,'Lookup unavailable.');
 }
 if(op==='detail'||op==='history'||op==='candidates'){
  check('read',site);
  const tab=text(b.tab),review=tab==='review'||tab==='onboarding';
  const h=await one(`select ${summary},${logo},i.id,i.jurisdiction,i.registration_source,i.missing,i.decision,i.requirements,i.required_credentials,
   h.verified_at,h.address,h.description,h.website,h.group_name,i.zone,i.currency,i.postal_code,
   ${tab==='general'?'h.logo_ref,h.photo_refs,':''}
   ${tab==='clinical'?'d.clinical value,h.specialty_slugs,':tab==='capacity'?'d.capacity value,h.beds,h.icu_beds,h.facilities,':tab==='international'?'d.international value,':''}
   ${review?'i.evidence,':''}
   exists(select 1 ${links} and l.kind='group') grouped,
   exists(select 1 ${links} and l.kind='legal_entity') legal_link,
   (cardinality(h.specialty_slugs)>0 or coalesce(d.clinical,'[]'::jsonb)<>'[]'::jsonb) has_clinical,
   (h.beds is not null or h.icu_beds is not null or nullif(h.facilities,'') is not null or exists(select from jsonb_each_text(d.capacity) x where nullif(x.value,'') is not null and x.value<>'false')) has_capacity,
   exists(select from jsonb_each_text(d.international) x where nullif(x.value,'') is not null) has_international
   ${base} left join ${S}site_sections d on d.id=i.id where h.slug=$1`,[site]);
  if(!h)return fail(404,'Site unavailable.');
  if(op==='history')return history(site,null);
  if(op==='candidates')return batch(`select h.name,h.slug,h.city,i.country,i.provenance ${scoped} and h.slug<>$2 and (lower(h.name)=lower($3) or (h.website is not null and h.website=(select website from ${S}hospital_master where slug=$2)) or (h.address<>'' and lower(h.city)=lower($4) and lower(h.address)=(select lower(address) from ${S}hospital_master where slug=$2))) order by h.slug`,[scope,site,h.name,h.city]);
  // All profile sections and the summary share this exact set of registration and verification checks.
  {
   const visible=await employees();
   const credentialRead=allow('hospital-credentials','read')&&(access.lookupCeiling('hospitals')?.includes(site)??true);
   const credentials=await one(`select exists(select from ${S}hospital_credentials r where r.hospital_slug=$1 and r.status='confirmed' and daterange(r.valid_from,r.expires_on,'[]') @> current_date) as current_credential,
    array(select req from unnest($2::text[]) req where not exists(select from ${S}hospital_credentials r where r.hospital_slug=$1 and r.status='confirmed' and daterange(r.valid_from,r.expires_on,'[]') @> current_date and lower(req) in (lower(r.kind),lower(r.category)))) as missing_credentials,
    array(select u.display_name from ${S}site_managers m join ${S}users u on u.id=m.employee where m.provider=$3 and m.current_link and ${visible} order by u.display_name limit 20) managers,
    array(select d.name from ${S}site_contacts t join ${S}directory_business_contacts d on d.id=t.contact where t.provider=$3 and d.status='active' and d.category='business' and d.expires_at>now() and ($4::uuid[] is null or d.id=any($4)) order by d.name limit 20) representatives,
    (select jsonb_object_agg(category,n) from (select category,count(*) n from ${S}site_files where provider=$3 and $5::boolean group by category) f) files,
    (select jsonb_agg(z) from (select r.kind,r.category,r.status,r.valid_from,r.expires_on,${due} renewal,
      r.expires_on<current_date expired,(r.status='confirmed' and daterange(r.valid_from,r.expires_on,'[]') @> current_date) valid_now
      ${review?',r.issuer,r.reference,r.evidence_ref,r.reviewed_at':''} from ${S}hospital_credentials r where r.hospital_slug=$1 and ($6::uuid[] is null or r.id=any($6)) order by r.expires_on,r.id limit 20) z) credentials
    ${review?`,(select jsonb_agg(l) from (select kind,name,role,registration_type,registry_key,jurisdiction from ${S}site_links where site=$1 and current_link order by name limit 20) l) organizations,
    (select jsonb_build_object('clinical',d.clinical,'capacity',d.capacity,'international',d.international,'beds',h.beds,'icu_beds',h.icu_beds,'facilities',h.facilities,'specialties',h.specialty_slugs) ${base} left join ${S}site_sections d on d.id=i.id where h.slug=$1) sections,
    (select jsonb_agg(a) from (select action,created_at from ${S}audit where target=$1 and module='hospitals' and action in ('site_submit','site_correct','site_verify','site_hold','site_release','site_restore','site_suspend','site_classify','site_rules') order by created_at desc limit 8) a) decisions`:''}`,
    [site,h.required_credentials,h.id,directory?contactScope:[],allow('hospitals','file-view',site),credentialRead?cred:[]]);
   const excluded=['synthetic','qa'].includes(h.provenance);
   const missing:string[]=h.missing??[];
   const checks=[
    ...(!credentials.current_credential?['Current confirmed credential']:[]),
    ...credentials.missing_credentials.map((name:string)=>credentialRead?'Current credential · '+name:'Required credential outstanding'),
    ...(h.verification_hold?['Resolve verification hold']:[]),
    ...(h.provenance==='unknown'?['Confirm record origin with evidence']:!excluded&&h.provenance!=='genuine'?['Resolve the '+h.provenance.replaceAll('_',' ')+' classification']:[])
   ];
   Object.assign(h,credentials,{completion:{
    missing,registrationTotal:4+(h.requirements??[]).length,verification:checks,excluded
   }});
  }
  let extra:{rows:Row[];more:boolean}={rows:[],more:false};
  if(tab==='group'||tab==='legal')extra=await batch(`select * from ${S}site_links where site=$1 and kind=$2 order by starts desc,id`,[site,tab==='group'?'group':'legal_entity']);
  if(tab==='group')h.branches=await rows(`select distinct h.slug as slug,h.name,h.city,h.branch_name,${numberSql} hospital_id from ${S}site_links l join ${S}hospital_master h on h.slug=l.site where l.current_link and l.kind='group' and l.site<>$2 and ${scopeSql} and exists(select from ${S}site_links mine where mine.organization=l.organization and mine.site=$2 and mine.current_link) order by h.name,h.slug limit 60`,[scope,site]);
  if(tab==='manager')extra=await batch(`select m.id,m.starts,m.ends,m.is_primary,m.current_link,u.display_name name from ${S}site_managers m join ${S}users u on u.id=m.employee where m.provider=$1 and ${await employees()} order by m.starts desc,m.id`,[h.id]);
  if(tab==='contact'){
   if(!directory)return fail(403,'Business directory permission required.');
   extra=await batch(`select d.id,d.name,d.email,d.phone,d.method,d.permission,t.designation,t.category,t.department,t.responsibilities from (select * ${contacts}) d join ${S}site_contacts t on t.contact=d.id where t.provider=$2 order by d.name,d.id`,[contactScope,h.id]);
  }
  return {site:h,...extra};
 }
 const apply=async(slug:string,revision:string,action:string,p:Row)=>{
  try{await c.query(`select ${S}site_change($1,$2,$3,$4::jsonb)`,[slug,revision,action,p])}
  catch(err){const code=(err as {code?:string}).code;if(code==='P0001'&&action==='manager')return fail(409,'Check the employee and assignment dates. Primary assignments cannot overlap.');if(code==='23505')return fail(409,'This registration number or link already exists. Search existing records.');if(code==='23P01')return fail(409,'These dates overlap an existing assignment. End that assignment first.');if(code==='42501')return fail(403,'Operation not authorized.');if(['23505','23514','P0001','P0002','22000','22007','22008','40001'].includes(code??''))return fail(409,'Check timezone, dates, overlaps and version. Refresh before retrying.');throw err}
  await log('site_'+action,slug);
 };
 function general(v:Row,previewOnly=false){
  for(const field of (previewOnly?['name','city']:['name','city','description']))if(typeof v[field]!=='string'||!String(v[field]).trim())fail(400,'Enter the hospital '+field+'.');
  if(v.website){try{const url=new URL(String(v.website));if(url.protocol!=='https:'||url.username||url.password)throw Error()}catch{return fail(400,'Website must be a valid HTTPS address.')}}
  const d:Row={};for(const k of siteFields.general)d[k]=text(v[k],k==='description'?2000:k==='photo_refs'?2000:['address','website','logo_ref'].includes(k)?500:['city','state','hospital_type','jurisdiction','slug'].includes(k)?100:k==='postal_code'?32:150,['slug','name','city'].includes(k));
  if(!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(String(d.slug))||d.country&&!/^[A-Z]{2}$/.test(String(d.country))||d.currency&&!/^[A-Z]{3}$/.test(String(d.currency)))fail(400,'Check two-letter country and three-letter currency codes.');
  return d;
 }
 if(op==='create'||op==='preview'||op==='import'){
  check('create');const drafts=(op==='create'?[row(b.data)]:list(b.rows,25)).map(v=>{
   const stem=String(v.name??'').normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g,'-').slice(0,60).replace(/^-|-$/g,'')||'hospital';
   return general({...v,logo_ref:'',photo_refs:'',slug:stem+'-'+randomUUID()},op==='preview'&&b.checkOnly===true);
  });
  if(!drafts.length)return fail(400,'No drafts.');
  const matches=await rows(`select v.slug,
   (select h.slug from ${S}hospital_master h where lower(trim(h.name))=lower(trim(v.name)) and lower(trim(h.city))=lower(trim(v.city)) and lower(trim(coalesce(h.branch_name,'')))=lower(trim(coalesce(v.branch_name,''))) and lower(trim(coalesce(h.address,'')))=lower(trim(coalesce(v.address,''))) order by h.slug limit 1) existing,
   exists(select from ${S}hospital_master where slug=v.slug) or exists(select from ${S}doctor_master where slug=v.slug) conflict,
   exists(select from ${S}hospital_master h where lower(h.name)=lower(v.name) or (v.address<>'' and lower(h.city)=lower(v.city) and lower(h.address)=lower(v.address))) candidate
   from jsonb_to_recordset($1::jsonb) v(slug text,name text,city text,address text,branch_name text)`,[JSON.stringify(drafts)]);
  const identity=(r:Row)=>JSON.stringify(['name','city','branch_name','address'].map(k=>String(r[k]??'').trim().toLowerCase()));
  const preview=drafts.map((v,n)=>{
   const match=matches.find(r=>r.slug===v.slug),existing=match.existing;
   return {...v,resume:existing&&access.allows('hospitals','read',existing)?existing:null,conflict:!!existing||match.conflict||drafts.some((r,j)=>n!==j&&(r.slug===v.slug||identity(r)===identity(v))),candidate:match.candidate||drafts.some((r,j)=>n!==j&&String(v.name).toLowerCase()===String(r.name).toLowerCase())};
  });
  if(op==='preview')return {rows:preview};
  if(preview.some(r=>r.conflict))fail(409,'An identical site or identifier already exists. Open the existing registration or check the branch and address. No rows saved.');
  if(preview.some(r=>r.candidate)&&b.distinct!==true)fail(409,'Possible duplicate. Review and confirm distinct operating sites.');
  if(b.lead){if(op!=='create'||(await leads(key(b.lead)))[0]?.revision!==b.leadRevision||!Number.isInteger(b.leadRevision))fail(409,'Lead unavailable or changed.');}
  await c.query("select set_config('welmity.hospital_action',$1,true)",['site_'+op]);
  for(const d of drafts){
   const result=await changeHospital(c,a,'hospitals',{...d,operation:'draft',onboarding:'draft',specialty_slugs:'',facilities:''});
   if('error' in result)fail(result.status,result.error!);
   await apply(String(d.slug),'1','create',{...d,intake:op,lead:b.lead||null});
   if(b.lead)await log('hospital_converted',String(b.lead),'leads');
  }
  return {slug:drafts[0].slug,count:drafts.length};
 }
 if(op==='export'){
  const ids=list(b.rows).map(r=>text(r.slug,100,true));
  // No general read-to-export escalation for a Custom reader.
  if(!admin&&!['edit','verify','publish','unpublish',...(scope===null?['create']:[])].every(x=>allow('hospitals',x)))fail(403,'Export requires full hospital actions within scope.');
  for(const id of ids)check('read',id);
  const data=await rows(`select ${intake.map(k=>['country','zone','hospital_type'].includes(k)?'i.'+k:'h.'+k).join(',')} ${base} where h.slug=any($1::text[]) order by h.slug`,[ids]);
  for(const id of ids)await log('site_csv_export',id);
  return {rows:data};
 }
 const actions=['general','clinical','capacity','international','rules','classify','submit','correct','suspend','restore','hold','release','verify','relationship','manager','contact','unlink','endLink','endManager'];
 if(!actions.includes(op))return fail(400,'Unknown hospital operation.');
 await c.query("select set_config('welmity.hospital_action',$1,true)",['site_'+op]);
 const items=b.rows&&['suspend','restore','submit'].includes(op)?list(b.rows):[b];
 if(!items.length)fail(400,'Select sites.');
 for(const item of items){
  const slug=text(item.site,100,true),v=row(b.data??{}),review=['rules','classify','correct','suspend','restore','hold','release','verify'].includes(op);
  check(review?'verify':'edit',slug);
  const h=await one(`select h.*,i.id,i.registration,i.verification_hold,i.provenance,i.missing,i.required_credentials,i.revision ${base} where h.slug=$1 for update of h`,[slug]);
  if(!h||h.version!==item.version||h.revision!==item.revision)fail(409,'Site changed. Refresh and review before saving.');
  let data:Row={},invalidate=false;
  if(op==='general'){
   data=general({...v,slug,logo_ref:h.logo_ref,photo_refs:h.photo_refs});
   const changed=await changeHospital(c,a,'hospitals',{...data,edit:true,version:h.version,operation:'draft',beds:h.beds,icu_beds:h.icu_beds,facilities:h.facilities,specialty_slugs:h.specialty_slugs.join(','),onboarding:'draft'});
   if('error' in changed)fail(changed.status,changed.error!);
  }else if(op==='capacity'||op==='international'){
   const value:Row={};for(const field of siteFields[op]){
    const raw=v[field],val=numericFields.includes(field)&&typeof raw==='number'?String(raw):text(raw,field==='facilities'?2000:600);
    if(numericFields.includes(field)&&v[field+'_unavailable']===true){value[field]=null;value[field+'_unavailable']=true;continue}
    if(numericFields.includes(field)&&val&&(!/^\d{1,6}$/.test(val)||Number(val)>100000))fail(400,field.replaceAll('_',' ')+': enter a whole number from 0 to 100,000.');
    value[field]=numericFields.includes(field)?val?Number(val):null:val;
   }
   if(op==='capacity'){
    if(value.beds!=null&&value.icu_beds!=null&&Number(value.icu_beds)>Number(value.beds))fail(400,'ICU beds exceed total beds.');
    await c.query(`update ${S}hospital_master set beds=$2,icu_beds=$3,facilities=$4 where slug=$1`,[slug,value.beds,value.icu_beds,value.facilities]);
    delete value.beds;delete value.icu_beds;delete value.facilities;
   }
   data={value};invalidate=true;
  }else if(op==='clinical'){
   const departments=list(v.value).map(r=>Object.fromEntries(siteFields.clinical.map(k=>[k,text(r[k],500,k==='department')])));
   const specialties=[...new Set(departments.flatMap(r=>r.specialty.split(',').map((s:string)=>s.trim())).filter(Boolean))];
   if(specialties.some(s=>!specialities.some(t=>t.slug===s)))fail(400,'Choose a catalogue specialty.');
   const treatments=[...new Set(departments.flatMap(r=>r.treatments.split(',').map((x:string)=>x.trim()).filter(Boolean)))];
   if(treatments.length&&(await rows('select slug from public.welmity_care_guides where published and slug=any($1::text[])',[treatments])).length!==treatments.length)fail(400,'Use published treatment guide slugs.');
   const previous=await one(`select clinical from ${S}site_sections where id=$1`,[h.id]);
   const replaced=new Set((previous?.clinical??[]).flatMap((r:Row)=>String(r.specialty??'').split(',').map(s=>s.trim())));
   const retained=(h.specialty_slugs as string[]).filter(s=>!replaced.has(s)&&!specialties.includes(s));
   if(retained.length+specialties.length>50)fail(400,'Maximum 50 site specialties.');
   await c.query(`update ${S}hospital_master set specialty_slugs=$2 where slug=$1`,[slug,[...retained,...specialties]]);
   data={value:departments};invalidate=true;
  }else if(op==='rules'){
   const requirements=optionalRules.filter(x=>v[x]===true),credentials=[...new Set(text(v.credentials,1500).split(',').map(x=>x.trim()).filter(Boolean))];
   if(credentials.length>20||credentials.some(x=>x.length>100))fail(400,'Up to 20 credential categories.');
   data={requirements,credentials};invalidate=true;
  }else if(['relationship','manager','endLink','endManager'].includes(op)){
   const ending=op.startsWith('end');data={ends:text(v.ends,10,ending)};
   if(ending){data.id=key(v.id);if(op==='endManager'&&!await one(`select 1 from ${S}site_managers m join ${S}users u on u.id=m.employee where m.id=$1 and m.provider=$2 and ${await employees()}`,[data.id,h.id]))fail(403,'Assignment unavailable.')}
   else data.starts=text(v.starts,10,true);
   if(op==='relationship'){
    const org=text(v.organization,36),kind=text(v.kind),role=text(v.role);
    if(!org&&(!/^[A-Z]{2}$/.test(text(v.country,2))||!text(v.jurisdiction,100)||!text(v.name,180)))fail(400,'Enter organization name, country and jurisdiction.');
    if(!['group','legal_entity'].includes(kind)||!['group_member','operator','owner'].includes(role))fail(400,'Invalid relationship.');
    if(org&&!await one(`select 1 from ${S}site_links where organization=$1 and kind=$2 and ($3::text[] is null or site=any($3))`,[key(org),kind,scope]))fail(403,'Organization unavailable.');
    Object.assign(data,{kind,role,organization:org,name:text(v.name,180,!org),country:text(v.country,2,!org),jurisdiction:text(v.jurisdiction,100,!org),registration_type:text(v.registration_type,100),registry_key:text(v.registry_key,120)});
   }
   if(op==='manager'){
    data.employee=key(v.employee);data.primary=v.primary===true;
    if(v.replaceAssignment){
     const prior=await one(`select m.id,m.employee from ${S}site_managers m join ${S}users u on u.id=m.employee where m.id=$1 and m.provider=$2 and m.current_link and m.starts<$3::date and (m.ends is null or m.ends>=$3::date) and ${await employees()}`,[key(v.replaceAssignment),h.id,data.starts]);
     if(!prior||prior.employee===data.employee)fail(409,'Select another employee and a handover date after the current assignment began.');
     await apply(slug,h.revision,'endManager',{id:prior.id,ends:data.starts});
     h.revision=String(BigInt(h.revision)+BigInt(1));
    }
    if(!await one(`select 1 from ${S}users u where u.id=$1 and u.active and not u.qa_account and not u.must_change_password and ${await employees()}`,[data.employee]))fail(403,'Employee unavailable.');
   }
   invalidate=op==='relationship'||op==='endLink';
  }else if(op==='contact'||op==='unlink'){
   if(op==='contact'&&v.newContact===true){
    if(!directory||!canWriteDirectory(a)||contactScope!==null||!allow('directory-business','create'))fail(403,'Contact creation unavailable.');
    const draft=validateDirectoryDraft({id:randomUUID(),revision:null,category:'business',name:v.contact_name,organization:h.name,location:h.city,
     email:v.email??'',phone:v.phone??'',method:'none',permission:'unknown',permissionSource:'none',attested:v.attested});
    if(!draft)return fail(400,'Enter a contact name and valid email or international phone number, and confirm the directory entry.');
    if(await one(`select 1 from ${S}directory_business_contacts where status='active' and expires_at>now() and (($1<>'' and lower(email)=$1) or ($2<>'' and phone=$2))`,[draft.email,draft.phone]))fail(409,'Email or phone already exists. Search and link the directory entry.');
    if(!await saveBusinessContact(c,draft))fail(409,'Directory contact could not be created.');
    data.contact=draft.id;await log('directory_created',draft.id,'directory-business');
   }else data.contact=key(v.contact);
   if(!directory||!await one(`select 1 ${contacts} and d.id=$2`,[contactScope,data.contact]))fail(403,'Contact unavailable.');
   if(op==='contact')Object.assign(data,{department:text(v.department,100),designation:text(v.designation,120,true),category:text(v.category,100,true),responsibilities:text(v.responsibilities,600,true)});
  }else{
   if(!String(v.reason??'').trim())fail(400,'Enter a reason for this decision.');data.reason=text(v.reason,450,true);
   if(op==='classify'){
    if(!String(v.evidence??'').trim())fail(400,'Provide an evidence reference for this classification.');
    data.provenance=text(v.provenance);data.evidence=text(v.evidence,180,true);
    if(!provenance.includes(String(data.provenance))||['qa','synthetic'].includes(h.provenance)&&data.provenance!==h.provenance)fail(400,'Synthetic records must stay isolated.');
    invalidate=true;
   }
   if(op==='restore'&&h.registration!=='suspended'||['verify','submit','correct','suspend'].includes(op)&&h.registration==='suspended')fail(409,'Review the current suspension first.');
   if(op==='submit'||op==='verify'){
    if(h.missing.length)fail(400,'Incomplete: '+h.missing.join(', '));
    if(op==='verify'){
     if(['synthetic','qa'].includes(h.provenance))fail(409,'Synthetic and QA records are ineligible for genuine hospital verification and public publication.');
     if(h.provenance!=='genuine'||h.verification_hold)fail(409,'Verification requires a genuine hospital with no active hold.');
     if(await one(`select 1 from unnest($2::text[]) category_required where not exists(select from ${S}hospital_credentials where hospital_slug=$1 and status='confirmed' and (valid_from is null or valid_from<=current_date) and (expires_on is null or expires_on>=current_date) and lower(category_required) in (lower(kind),lower(category)))`,[slug,h.required_credentials??[]]))fail(409,'Applicable credential requirements not satisfied.');
     const result=await changeHospital(c,a,'hospitals',{slug,operation:'verify',version:h.version,reviewed:true,note:data.reason});
     if('error' in result)fail(result.status,result.error!);
    }
   }
   invalidate=['submit','correct','suspend','restore'].includes(op);
  }
  if(invalidate)await c.query(`update ${S}hospital_master set onboarding=$2,version=version+1,verified_at=null,verified_by=null,verified_version=null,verification_note='',updated_by=$3,updated_at=now() where slug=$1`,[slug,op==='suspend'?'suspended':['submit','restore'].includes(op)?'submitted':op==='correct'?'draft':'under_review',a.id]);
  await apply(slug,h.revision,op,data);
 }
 return {ok:true};
}
