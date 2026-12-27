import type {PoolClient} from 'pg';
import {hospitalFields} from './hospital-fields';
type Actor={id:string;is_owner:boolean;permissions:string[]};
type Body=Record<string,unknown>;
const S='welmity_admin.';
const can=(a:Actor,p:string)=>a.is_owner||a.permissions.includes(p);
const reject=(status:number,error:string)=>({status,error});
const ok=(action:string,target:string)=>({status:200,action,target});
function txt(v:unknown,max=150,required=false){if(v==null&&!required)return '';if(typeof v!=='string'||v.trim().length>max||(required&&!v.trim()))throw new Error('validation');return v.trim()}
function date(v:unknown){if(v==null||v==='')return null;if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v)||!Number.isFinite(Date.parse(v))||new Date(v).toISOString().slice(0,10)!==v)throw new Error('validation');return v}
function num(v:unknown,max:number,integer=false){if(v==null||v==='')return null;if(typeof v!=='number'||!Number.isFinite(v)||v<0||v>max||(integer&&!Number.isInteger(v)))throw new Error('validation');return v}
function slug(v:unknown){const s=txt(v,100,true);if(!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(s))throw new Error('validation');return s}
function uuid(v:unknown){const s=txt(v,36,true);if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s))throw new Error('validation');return s}
function version(v:unknown){if(typeof v!=='number'||!Number.isSafeInteger(v)||v<1)throw new Error('validation');return v}
function url(v:unknown){const s=txt(v,500);if(!s)return null;const u=new URL(s);if(u.protocol!=='https:'||u.username||u.password)throw new Error('validation');return u.toString()}
function values(m:string,b:Body):Body{const d:Body={};for(const f of hospitalFields[m]){if(f.kind==='select'){if(typeof b[f.key]!=='string'||!f.options?.includes(b[f.key] as string))throw new Error('validation');d[f.key]=b[f.key]}else if(f.kind==='date')d[f.key]=date(b[f.key]);else if(f.kind==='number')d[f.key]=num(b[f.key],f.key==='commission_percent'?100:100000,f.key!=='commission_percent');else if(f.key==='slug'||f.kind==='hospital')d[f.key]=slug(b[f.key]);else if(f.key==='website')d[f.key]=url(b[f.key]);else d[f.key]=txt(b[f.key],f.max??150,f.required)}return d}
export async function listHospitals(c:PoolClient,m:string){
 if(m==='hospitals'){const {rows}=await c.query(`select h.*,coalesce(p.published,false) as live,(select count(*)::int from ${S}hospital_credentials cr where cr.hospital_slug=h.slug and cr.status='confirmed' and (cr.valid_from is null or cr.valid_from<=current_date) and (cr.expires_on is null or cr.expires_on>=current_date)) as current_credentials from ${S}hospital_master h left join public.welmity_providers p on p.slug=h.slug and p.kind='hospital' order by h.name limit 500`);return {rows}}
 const {rows:roles}=await c.query(`select slug as id,name from ${S}hospital_master order by name limit 500`);
 const table=m==='hospital-credentials'?'hospital_credentials':'hospital_commercial';
 const {rows}=await c.query(`select r.*,h.name as hospital_name,(r.expires_on is not null and r.expires_on<current_date) as expired,(r.expires_on between current_date and current_date+30) as expiring from ${S}${table} r join ${S}hospital_master h on h.slug=r.hospital_slug order by r.updated_at desc limit 500`);return {rows,roles};
}
// Every write goes through the existing API transaction, server authorization, and advisory lock.
// Private details are not copied into the public listing; only the explicit projection is published.
async function invalidate(c:PoolClient,s:string){await c.query(`update ${S}hospital_master set version=version+1,verified_version=null,verified_at=null,verified_by=null,verification_note='',onboarding=case when onboarding='suspended' then 'suspended' else 'under_review' end,updated_at=now() where slug=$1`,[s]);}
async function getMaster(c:PoolClient,s:string){return (await c.query(`select * from ${S}hospital_master where slug=$1 for update`,[s])).rows[0]}
export async function changeHospital(c:PoolClient,a:Actor,m:string,b:Body){
 if(!can(a,`${m}.read`)||!can(a,`${m}.write`))return reject(403,'Access denied.');
 try{
 const op=b.operation??'draft';
 if(m==='hospitals'){
  const s=slug(b.slug);const h=await getMaster(c,s);
  if(op==='draft'){
   const d=values(m,b);const bed=d.beds as number|null,icu=d.icu_beds as number|null;if(bed!==null&&icu!==null&&icu>bed)return reject(400,'ICU beds cannot exceed total beds.');
   const specialties=String(d.specialty_slugs).split(',').map(v=>v.trim()).filter(Boolean).map(slug);if(specialties.length>50)return reject(400,'Maximum 50 specialties.');d.specialty_slugs=[...new Set(specialties)];
   const keys=Object.keys(d).filter(k=>k!=='slug');const vals=keys.map(k=>d[k]);
   if(b.edit===true){if(!h)return reject(404,'Hospital not found.');if(h.version!==version(b.version))return reject(409,'Refresh: hospital was changed.');await c.query(`update ${S}hospital_master set ${keys.map((k,i)=>`${k}=$${i+2}`).join(',')},version=version+1,verified_version=null,verified_at=null,verified_by=null,verification_note='',updated_at=now(),updated_by=$${keys.length+2} where slug=$1`,[s,...vals,a.id]);}
   else {if(h)return reject(409,'Hospital slug exists.');if((await c.query('select 1 from public.welmity_providers where slug=$1',[s])).rowCount)return reject(409,'Slug already belongs to a provider.');await c.query(`insert into ${S}hospital_master(slug,${keys.join(',')},updated_by) values(${Array.from({length:keys.length+2},(_,i)=>'$'+(i+1)).join(',')})`,[s,...vals,a.id]);}
   return ok('hospital_draft_saved',s);
  }
  if(!h)return reject(404,'Hospital not found.');if(h.version!==version(b.version))return reject(409,'Refresh: hospital was changed.');
  if(op==='verify'||op==='publish'){
   if(!can(a,`hospitals.${op}`))return reject(403,`${op==='verify'?'Verification':'Publishing'} permission required.`);
   if(b.reviewed!==true)return reject(400,'Confirm review first.');
   const n=(await c.query(`select count(*)::int as n from ${S}hospital_credentials where hospital_slug=$1 and status='confirmed' and (valid_from is null or valid_from<=current_date) and (expires_on is null or expires_on>=current_date)`,[s])).rows[0].n;
   if(!n)return reject(400,'At least one independently confirmed current credential is required.');
   if(op==='verify'){const note=txt(b.note,1000,true);await c.query(`update ${S}hospital_master set verified_version=version,verified_at=now(),verified_by=$2,verification_note=$3,onboarding='approved',updated_at=now() where slug=$1`,[s,a.id,note]);return ok('hospital_verified',s)}
   if(h.verified_version!==h.version||h.onboarding!=='approved')return reject(400,'The current hospital draft must be verified first.');
   await c.query("select set_config('welmity.hospital_publish_gate','on',true)");const r=await c.query(`insert into public.welmity_providers(slug,name,kind,city,description,specialty_slugs,website,verified_at,published) values($1,$2,'hospital',$3,$4,$5,$6,$7,true) on conflict(slug) do update set name=excluded.name,city=excluded.city,description=excluded.description,specialty_slugs=excluded.specialty_slugs,website=excluded.website,verified_at=excluded.verified_at,published=true where welmity_providers.kind='hospital'`,[s,h.name,h.city,h.description,h.specialty_slugs,h.website,h.verified_at]);if(!r.rowCount)return reject(409,'Slug belongs to a different provider type.');await c.query(`insert into public.welmity_hospital_profiles(slug,group_name,branch_name,state,address,beds,icu_beds,facilities) values($1,$2,$3,$4,$5,$6,$7,$8) on conflict(slug) do update set group_name=excluded.group_name,branch_name=excluded.branch_name,state=excluded.state,address=excluded.address,beds=excluded.beds,icu_beds=excluded.icu_beds,facilities=excluded.facilities`,[s,h.group_name,h.branch_name,h.state,h.address,h.beds,h.icu_beds,h.facilities]);await c.query(`update ${S}hospital_master set published_version=version,updated_at=now() where slug=$1`,[s]);return ok('hospital_published',s);
  }
  if(op==='unpublish'){
   if(!can(a,a.permissions.includes('hospitals.selected')?'hospitals.unpublish':'hospitals.publish'))return reject(403,'Unpublish permission required.');
   await c.query("select set_config('welmity.hospital_publish_gate','on',true)");
   await c.query("update public.welmity_providers set published=false where slug=$1 and kind='hospital'",[s]);
   await c.query(`update ${S}hospital_master set published_version=null,updated_at=now() where slug=$1`,[s]);return ok('hospital_unpublished',s)
  }
  return reject(400,'Unknown hospital operation.');
 }
 const table=m==='hospital-credentials'?'hospital_credentials':'hospital_commercial';
 if(op==='review'&&m==='hospital-credentials'){
  const decision=a.permissions.includes(m+'.selected')?b.status==='rejected'?'reject':b.status==='archived'?'archive':'verify':'verify';
  if(!can(a,m+'.'+decision))return reject(403,'Credential review permission required.');if(b.reviewed!==true||typeof b.status!=='string'||!['confirmed','rejected','archived'].includes(b.status))return reject(400,'Confirm credential review.');const id=uuid(b.id);const current=(await c.query(`select * from ${S}${table} where id=$1 for update`,[id])).rows[0];if(!current)return reject(404,'Credential not found.');if(current.version!==version(b.version))return reject(409,'Refresh: credential was changed.');
  if(b.status==='confirmed'&&!(await c.query(`select 1 from ${S}${table} where id=$1 and (valid_from is null or valid_from<=current_date) and (expires_on is null or expires_on>=current_date)`,[id])).rowCount)return reject(400,'Credential is not currently valid.');
  await c.query(`update ${S}${table} set status=$2,reviewed_by=$3,reviewed_at=now(),version=version+1,updated_at=now() where id=$1`,[id,b.status,a.id]);await invalidate(c,current.hospital_slug);return ok('hospital_credential_reviewed',id);
 }
 if(op!=='draft')return reject(400,'Unknown register operation.');
 const d=values(m,b);const s=String(d.hospital_slug);if(!await getMaster(c,s))return reject(404,'Hospital not found.');const start=d.valid_from??d.starts_on;if(start&&d.expires_on&&String(start)>String(d.expires_on))return reject(400,'Expiry must be on or after the start date.');if(m==='hospital-commercial'&&d.contact_email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(d.contact_email)))return reject(400,'Invalid business email.');
 const keys=Object.keys(d).filter(k=>k!=='hospital_slug');const vals=keys.map(k=>d[k]);let id:string;
 const extra=m==='hospital-credentials'?",status='pending',reviewed_by=null,reviewed_at=null":`,updated_by=$${keys.length+2}`;
 if(b.edit===true){id=uuid(b.id);const cur=(await c.query(`select hospital_slug,version from ${S}${table} where id=$1 for update`,[id])).rows[0];if(!cur||cur.hospital_slug!==s)return reject(404,'Record not found; hospital is immutable.');if(cur.version!==version(b.version))return reject(409,'Refresh: record was changed.');await c.query(`update ${S}${table} set ${keys.map((k,i)=>`${k}=$${i+2}`).join(',')},version=version+1,updated_at=now()${extra} where id=$1`,[id,...vals,...(m==='hospital-commercial'?[a.id]:[])]);}
 else{const all=m==='hospital-commercial'?[s,...vals,a.id]:[s,...vals];id=(await c.query(`insert into ${S}${table}(hospital_slug,${keys.join(',')}${m==='hospital-commercial'?',updated_by':''}) values(${all.map((_,i)=>'$'+(i+1)).join(',')}) returning id`,all)).rows[0].id}
 if(m==='hospital-credentials')await invalidate(c,s);
 return ok(m==='hospital-credentials'?'hospital_credential_saved':'hospital_commercial_saved',id);
 }catch(e){if(e instanceof Error&&(e.message==='validation'||e instanceof TypeError&&e.message==='Invalid URL'))return reject(400,'Check field values and required fields.');throw e}
}
