import type {PoolClient} from 'pg';
import {cmsFields} from '../cms-fields';
import {allowedPage} from './page-policy';
import {emsAreas,emsOptions,ordinaryCatalogs,scopedRegister,type Limit} from './ems-access';
type Actor={id:string;is_owner:boolean;qa_account?:boolean;must_change_password:boolean;permissions:string[]};
type Row=Record<string,unknown>;
type Reject=(status:number,message:string)=>never;
const catalogs:Record<string,string>={
 hospitals:'hospital_master',doctors:'doctor_master','hospital-credentials':'hospital_credentials','hospital-commercial':'hospital_commercial',
 'doctor-credentials':'doctor_credentials','doctor-commercial':'doctor_commercial','doctor-affiliations':'doctor_affiliations','doctor-schedules':'doctor_schedules',
 enquiries:'ops_enquiries',cases:'ops_cases',referrals:'ops_referrals',packages:'service_packages','treatment-pricing':'treatment_pricing','directory-business':'directory_business_contacts',
 media:'records',seo:'records',settings:'records'
};
const masters=['hospitals','doctors','treatments'];
const fields:Record<string,string>={doctor_slug:'doctors',hospital_slug:'hospitals',treatment_slug:'treatments',enquiry_id:'enquiries'};
const key=(m:string)=>masters.includes(m)?'slug':m==='cms'?'key':'id';
const table=(m:string)=>m==='treatments'?'public.welmity_care_guides':'welmity_admin.'+catalogs[m];
const condition=(m:string)=>catalogs[m]==='records'?`module='${m}'`:m==='directory-business'?'expires_at>now()':'true';
async function limits(c:PoolClient,id:string,change:Row|null=null):Promise<Record<string,Limit>>{
 return (await c.query('select welmity_admin.ems_limits_v1($1,$2::jsonb) limits',[id,change])).rows[0].limits;
}
export async function emsAdmin(c:PoolClient,a:Actor,b:Row,fail:Reject){
 if(!a.is_owner||a.qa_account||a.must_change_password)fail(403,'Owner required.');
 const m=b.workspace,emp=b.employee;
 if(typeof m!=='string'||!scopedRegister(m)||typeof emp!=='string')return fail(400,'Select an employee and workspace.');
 const q=typeof b.query==='string'?b.query.trim().slice(0,120):'';
 const offset=Number(b.offset??0);if(!Number.isSafeInteger(offset)||offset<0||offset>1000000)fail(400,'Invalid page.');
 if(!(await c.query("select to_regprocedure('welmity_admin.ems_limits_v1(uuid,jsonb)') is not null ready")).rows[0].ready)fail(409,'EMS scope proposal required.');
 const options=emsOptions(m);
 let change:Row|null=null;
 if(b.op==='save'){
  const {mode,resources,operations,generation,ends,confirm}=b;
  if(confirm!==true||!['none','assigned','full'].includes(String(mode))||typeof mode!=='string'||!Array.isArray(resources)||resources.length>500||resources.some(k=>typeof k!=='string'||!k||k.length>180)||!Array.isArray(operations)||operations.some(k=>!options.includes(k))||mode!=='none'&&!operations.includes('read')||mode!=='assigned'&&resources.length||mode!=='full'&&operations.some(k=>k==='create'||k==='purge'))return fail(400,'Invalid scope or operations.');
  const count=m==='cms'?cmsFields.filter(f=>resources.includes(f.key)).length:(await c.query(`select count(*)::int n from ${table(m)} where ${condition(m)} and ${key(m)}::text=any($1::text[])`,[resources])).rows[0].n;
  if(count!==resources.length)fail(409,'Remove unavailable resources and refresh.');
  change={workspace:m,mode,resources,operations,generation,ends,confirm};
 }else if(b.op!=='read')fail(400,'Invalid action.');
 const scope=(await limits(c,emp,change))[m]??null;
 const items=m==='cms'?cmsFields.map(f=>({id:f.key,name:f.group+' / '+f.label})).filter(f=>(f.name+' '+f.id).toLowerCase().includes(q.toLowerCase())).slice(offset,offset+50):
 (await c.query(`select * from (select ${key(m)}::text id,coalesce(j->>'test_code',j->>'name',j->>'title',j->>'doctor_slug',j->>'hospital_slug',j->>'treatment_slug',j->>'status','Record') name from ${table(m)} t cross join lateral (select to_jsonb(t) j) x where ${condition(m)}) y where strpos(lower(name||' '||id),lower($1))>0 order by name,id limit 50 offset $2`,[q,offset])).rows;
 return {scope,items};
}
export async function emsPolicy(c:PoolClient,a:Actor){
 const state=a.is_owner||a.qa_account||a.must_change_password?{} as Record<string,Limit>:await limits(c,a.id);
 if(!a.is_owner&&!a.qa_account&&!a.must_change_password&&ordinaryCatalogs.some(m=>!state[m]&&a.permissions.includes(m+'.read'))){
  const reviewed=(await c.query(`select b.version,r.permissions from welmity_admin.sessions s join welmity_admin.users u on u.id=s.user_id join welmity_admin.roles r on r.id=u.role_id join welmity_admin.business_role_scope b on b.role_id=r.id
   where s.token_hash=current_setting('welmity.register_session',true) and u.id=$1 and s.expires_at>clock_timestamp() and u.active and not u.qa_account and not u.must_change_password and not r.is_owner and b.approved and not b.archived and to_jsonb(b)->>'catalog_defaults'='true'`,[a.id])).rows[0];
  if(reviewed)for(const m of ordinaryCatalogs){
   const has=(verb:string)=>a.permissions.includes(m+'.'+verb)&&reviewed.permissions.includes(m+'.'+verb);
   if(Object.hasOwn(state,m)||!has('read'))continue;
   const operations=emsOptions(m).filter(op=>op==='read'||op==='detail'||(op==='publish'||op==='verify'?has(op):op!=='history'&&has('write')));
   state[m]={active:true,mode:'full',operations,resources:[],ends:null,generation:reviewed.version+':'+m};
  }
 }
 function allows(m:string,op='read',id?:unknown){
  if(a.is_owner)return true;
  const s=state[m];
  return scopedRegister(m)&&!!s?.active&&allowedPage(a,emsAreas[m]+'/'+m)&&(a.permissions.includes(m+'.read')||m==='directory-business'&&op==='read'&&a.permissions.includes('directory_projection.business_labels'))&&s.operations.includes('read')&&s.operations.includes(op)&&
   (s.ends===null||Date.parse(s.ends)>Date.now())&&
   (s.mode==='full'||s.mode==='assigned'&&s.resources.length>0&&(id===undefined||typeof id==='string'&&s.resources.includes(id)));
 }
 function linked(r:Row){return Object.entries(fields).every(([k,m])=>!r[k]||allows(m,'read',r[k]));}
 function ids(m:string){return !allows(m)?[]:a.is_owner||state[m].mode==='full'?null:state[m].resources;}
 function project(m:string,data:{rows:Row[];roles?:Row[]}){
  const rows=data.rows.filter(r=>typeof r[key(m)]==='string'&&allows(m,'read',r[key(m)])&&linked(r)).map(r=>{
   const row={...r};
   for(const k of ['updated_by','created_by','verified_by','reviewed_by','published_by','verification_note'])delete row[k];
   if(!allows(m,'detail'))delete row.detail;
   if(!allows(m,'history')&&m==='cms')row.history=[];
   if(!allows(m,'financial')&&emsOptions(m).includes('financial'))for(const k of Object.keys(row))if(!['id','title','name','hospital_slug','doctor_slug','treatment_slug','hospital_name','doctor_name','treatment_name','status','version','updated_at','kind','expired'].includes(k))delete row[k];
   if(m==='doctors'||m==='hospitals')delete row.current_credentials;
   return row;
  });
  const roles=data.roles?.filter(r=>{const parent=r.kind==='treatment'?'treatments':r.kind==='hospital'||r.type==='hospital'||m.startsWith('hospital-')?'hospitals':m.startsWith('doctor-')?'doctors':'enquiries';return (typeof r.id==='string'||r.kind==='link-access')&&allows(parent,'read',r.id)&& (parent!=='enquiries'||allows(m,'link'));});
  return {rows,roles};
 }
 async function write(m:string,b:Row,fail:Reject){
  const deny=()=>fail(403,'Operation or record outside current scope.');
  const action=b.operation,id=b[key(m)];
  if(m==='directory-business')deny();
  const master=m==='doctors'||m==='hospitals';
  const review=master?action==='verify':['doctor-credentials','doctor-affiliations','hospital-credentials'].includes(m)&&action==='review';
  const publish=master&&(action==='publish'||action==='unpublish')||m==='cms'&&action==='publish';
  if(!review&&!publish&&action!==undefined&&action!=='save'&&action!=='draft')deny();
  const create=m!=='cms'&&!review&&!publish&&b.edit!==true;
  if(!allows(m,create?'create':review?'verify':publish?'publish':'edit',create?undefined:id)||create&&ids(m)!==null||!create&&typeof id!=='string')deny();
  if(m==='cms')return;
  const prior=create?null:(await c.query(`select * from ${table(m)} where ${condition(m)} and ${key(m)}::text=$1 for update`,[id])).rows[0];
  if(!create&&(!prior||!linked(prior))||!linked(b))deny();
  if(emsOptions(m).includes('financial')&&!allows(m,'financial'))deny();
  if(m==='treatments'&&(prior?.published||b.published===true)&&!allows(m,'publish'))deny();
  if(catalogs[m]==='records'){
   if(b.status==='active'&&!allows(m,'activate')||b.status==='archived'&&!allows(m,'archive')||prior?.status==='active'&&!allows(m,'activate')||prior?.status==='archived'&&!allows(m,'archive'))deny();
   if(!allows(m,'detail')){
    if(b.detail)deny();
    if(prior)b.detail=prior.detail;
   }
  }
  if(['enquiries','cases','referrals'].includes(m)){
   const date=prior?.follow_up_on;
   const saved=date instanceof Date?[date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-'):date??'';
   if((b.follow_up_on||'')!==saved&&!allows(m,'follow-up'))deny();
   if((b.enquiry_id||null)!==(prior?.enquiry_id??null)&&!allows(m,'link'))deny();
  }
 }
 const revision=Object.values(state).filter(s=>s.active).map(s=>s.generation).sort().join(':');
 return {allows,ids,project,write,revision};
}

export async function emsNavigation(c:PoolClient,a:Actor){
 if(a.is_owner||a.qa_account)return a;
 const ready=(await c.query("select to_regprocedure('welmity_admin.ems_limits_v1(uuid,jsonb)') is not null ready")).rows[0].ready;
 const policy=ready&&!a.must_change_password?await emsPolicy(c,a):null;
 return {...a,emsRevision:policy?.revision??'',permissions:a.permissions.filter(p=>{
  const [m,op]=p.split('.');
  if(m==='cases'&&op!=='read'&&op!=='write')return true;
  if(p==='directory_projection.business_labels')return policy?.allows('directory-business');
  if(!scopedRegister(m))return true;
  if(op==='write')return ['edit','create','publish','verify','archive','erase'].some(k=>policy?.allows(m,k))&&(!emsOptions(m).includes('financial')||policy?.allows(m,'financial'));
  return policy?.allows(m,op);
 })};
}