import type {PoolClient} from 'pg';
import {cmsFields} from '../cms-fields';
import {allowedPage} from './page-policy';
import {emsAreas,emsOptions,ordinaryCatalogs,scopedRegister,evidenceRegisters,statusRegisters,reviewAction,type Limit} from './ems-access';
type Actor={id:string;is_owner:boolean;qa_account?:boolean;must_change_password:boolean;permissions:string[];administratorRevision?:string;administratorResources?:ReadonlySet<string>};
type Row=Record<string,unknown>;
type Reject=(status:number,message:string)=>never;
const catalogs:Record<string,string>={
 'doctor-expertise':'doctor_master',
 'hospital-agreements':'agreements','hospital-documents':'agreement_documents',
 'hospital-partnerships':'hospital_partnerships',
 'hospital-outreach':'hospital_prospects',
 hospitals:'hospital_master',doctors:'doctor_master','hospital-credentials':'hospital_credentials','hospital-commercial':'hospital_commercial',
 'doctor-credentials':'doctor_credentials','doctor-commercial':'doctor_commercial','doctor-affiliations':'doctor_affiliations','doctor-schedules':'doctor_schedules',
 enquiries:'ops_enquiries',cases:'ops_cases',referrals:'ops_referrals',packages:'service_packages','treatment-pricing':'treatment_pricing','directory-business':'directory_business_contacts',
 media:'records',seo:'records',settings:'records'
};
const masters=['hospitals','doctors','treatments','doctor-expertise'];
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
 if(m==='hospital-agreements'||m==='hospital-documents')await c.query("select set_config('welmity.agreement_access','allowed',true)");
 let change:Row|null=null;
 if(b.op==='save'){
  const {mode,resources,operations,generation,ends,confirm}=b;
  if(confirm!==true||!['none','assigned','full'].includes(String(mode))||typeof mode!=='string'||!Array.isArray(resources)||resources.length>500||resources.some(k=>typeof k!=='string'||!k||k.length>180)||!Array.isArray(operations)||operations.some(k=>!options.includes(k))||mode!=='none'&&!operations.includes('read')||mode!=='assigned'&&resources.length||mode!=='full'&&operations.some(k=>k==='create'||k==='purge'))return fail(400,'Invalid scope or operations.');
  const count=m==='cms'?cmsFields.filter(f=>resources.includes(f.key)).length:(await c.query(`select count(*)::int n from ${table(m)} where ${condition(m)} and ${key(m)}::text=any($1::text[])`,[resources])).rows[0].n;
  if(count!==resources.length)fail(409,'Remove unavailable resources and refresh.');
  change={workspace:m,mode,resources,operations:[...new Set([...operations,'selected'])],generation,ends,confirm};
 }else if(b.op!=='read')fail(400,'Invalid action.');
 const scope=(await limits(c,emp,change))[m]??null;
 if(scope)scope.operations=scope.operations.filter(k=>k!=='selected');
 const items=m==='hospital-agreements'||m==='hospital-documents'?
  (await c.query(`select id::text id,reference name from ${table(m)} where strpos(lower(reference),lower($1))>0 order by id desc limit 50 offset $2`,[q,offset])).rows:
  m==='cms'?cmsFields.map(f=>({id:f.key,name:f.group+' / '+f.label})).filter(f=>(f.name+' '+f.id).toLowerCase().includes(q.toLowerCase())).slice(offset,offset+50):
 (await c.query(`select * from (select ${key(m)}::text id,coalesce(j->>'test_code',j->>'name',j->>'title',j->>'doctor_slug',j->>'hospital_slug',j->>'treatment_slug',j->>'status','Record') name from ${table(m)} t cross join lateral (select to_jsonb(t) j) x where ${condition(m)}) y where strpos(lower(name||' '||id),lower($1))>0 order by name,id limit 50 offset $2`,[q,offset])).rows;
 return {scope,items};
}
import {doctorOps} from './doctor-intake';
export async function emsPolicy(c:PoolClient,a:Actor){
 const state=a.is_owner||a.qa_account||a.must_change_password?{} as Record<string,Limit>:await limits(c,a.id);
 if(a.administratorRevision&&a.administratorResources&&!a.is_owner&&!a.qa_account&&!a.must_change_password){
  for(const m of a.administratorResources){
   if(!scopedRegister(m)||Object.hasOwn(state,m)||!a.permissions.includes(m+'.read'))continue;
   state[m]={active:true,mode:'full',operations:emsOptions(m).filter(k=>a.permissions.includes(m+'.'+k)),resources:[],ends:null,generation:a.administratorRevision+':'+m};
  }
 }
 if(!a.is_owner&&!a.qa_account&&!a.must_change_password&&ordinaryCatalogs.some(m=>!state[m]&&a.permissions.includes(m+'.read'))){
  const reviewed=(await c.query(`select b.version,r.permissions from welmity_admin.sessions s join welmity_admin.users u on u.id=s.user_id join welmity_admin.roles r on r.id=u.role_id join welmity_admin.business_role_scope b on b.role_id=r.id
   where s.token_hash=current_setting('welmity.register_session',true) and u.id=$1 and s.expires_at>clock_timestamp() and u.active and not u.qa_account and not u.must_change_password and not r.is_owner and b.approved and not b.archived and to_jsonb(b)->>'catalog_defaults'='true'`,[a.id])).rows[0];
  if(reviewed)for(const m of ordinaryCatalogs){
   const has=(verb:string)=>a.permissions.includes(m+'.'+verb)&&reviewed.permissions.includes(m+'.'+verb);
   if(Object.hasOwn(state,m)||!has('read'))continue;
   const operations=emsOptions(m).filter(op=>op==='read'||(reviewed.permissions.includes(m+'.selected')?has(op):op==='detail'||(op==='publish'||op==='verify'||op==='unpublish'?has(op==='unpublish'?'publish':op):op!=='history'&&has('write'))));
   state[m]={active:true,mode:'full',operations,resources:[],ends:null,generation:reviewed.version+':'+m};
  }
 }
 if(!a.is_owner&&!a.qa_account&&!a.must_change_password)for(const m of Object.keys(emsAreas)){
  if(state[m]||!a.permissions.includes(m+'.selected')||!a.permissions.includes(m+'.read'))continue;
  // A selected business register has no implicit role ceiling. Patient and
  // enquiry registers always require an organization-approved record scope.
  if(['enquiries','cases','referrals'].includes(m))continue;
  state[m]={active:true,mode:'full',operations:[],resources:[],ends:null,generation:'page:'+m};
 }
 function allows(m:string,op='read',id?:unknown){
  if(a.is_owner)return true;
  if(m==='doctors'&&doctorOps.includes(op)&&!a.permissions.includes('doctors.selected'))return false;
  if(m==='hospitals'&&op.startsWith('file-')&&(!a.permissions.includes('hospitals.selected')||!a.permissions.includes('hospitals.file-view')))return false;
  const s=state[m];
  const requested=op;
  // Explicit page actions replace the historical operation list, not the
  // resource selection or expiry. Missing scope is never an assigned record.
  if(scopedRegister(m)&&a.permissions.includes(m+'.selected')){
   if(!allowedPage(a,emsAreas[m]+'/'+m)||!a.permissions.includes(m+'.read')||!a.permissions.includes(m+'.'+op)||!emsOptions(m).includes(op))return false;
   if(!s)return false;
   return s.active&&(s.ends===null||Date.parse(s.ends)>Date.now())&&(s.mode==='full'||
    s.mode==='assigned'&&op!=='create'&&op!=='purge'&&s.resources.length>0&&(id===undefined||typeof id==='string'&&s.resources.includes(id)));
  }
  if(s?.operations.includes('selected')&&!s.operations.includes(requested))return false;
  if(!a.permissions.includes(m+'.selected')){
   if(op==='unpublish')op='publish';
   if(['enquiries','cases','referrals'].includes(m)&&['archive','restore'].includes(op))op='edit';
   if(evidenceRegisters.includes(m)&&['reject','archive','restore'].includes(op))op='verify';
   if(statusRegisters.includes(m)&&['activate','archive','restore'].includes(op)){
    if(['media','settings','seo'].includes(m))op=op==='restore'?'archive':op;
    else op='edit';
   }
  }
  if((op==='verify'||op==='publish'&&m!=='treatments'||op==='erase'||op==='purge')&&!a.permissions.includes(m+'.'+op))return false;
  if(op!=='read'&&a.permissions.includes(m+'.selected')&&!a.permissions.includes(m+'.'+op))return false;
  if((op==='create'||op==='purge')&&s?.mode!=='full')return false;
  return scopedRegister(m)&&!!s?.active&&allowedPage(a,emsAreas[m]+'/'+m)&&(a.permissions.includes(m+'.read')||m==='directory-business'&&op==='read'&&a.permissions.includes('directory_projection.business_labels'))&&s.operations.includes('read')&&s.operations.includes(s.operations.includes('selected')?requested:op)&&
   (s.ends===null||Date.parse(s.ends)>Date.now())&&
   (s.mode==='full'||s.mode==='assigned'&&s.resources.length>0&&(id===undefined||typeof id==='string'&&s.resources.includes(id)));
 }
 function linked(r:Row,page?:string){return Object.entries(fields).every(([k,m])=>{
  if(!r[k])return true;
  if(k==='hospital_slug'&&(page==='hospital-credentials'||page==='hospital-commercial')){
   const ceiling=lookupCeiling('hospitals');
   return typeof r[k]==='string'&&(ceiling===null||ceiling.includes(String(r[k])));
  }
  return allows(m,'read',r[k]);
 });}
 function ids(m:string){return !allows(m)?[]:a.is_owner||state[m].mode==='full'?null:state[m].resources;}
 function project(m:string,data:{rows:Row[];roles?:Row[]}){
  const rows=data.rows.filter(r=>typeof r[key(m)]==='string'&&allows(m,'read',r[key(m)])&&linked(r)).map(r=>{
   const row={...r};
   for(const k of ['updated_by','created_by','verified_by','reviewed_by','published_by','verification_note'])delete row[k];
   if(!allows(m,'detail')){delete row.detail;if(catalogs[m]==='records')row.detail_editable=false;}
   if(!allows(m,'history')&&m==='cms')row.history=[];
   if(!allows(m,'financial')&&emsOptions(m).includes('financial'))for(const k of Object.keys(row))if(!['id','title','name','hospital_slug','doctor_slug','treatment_slug','hospital_name','doctor_name','treatment_name','status','version','updated_at','kind','expired'].includes(k))delete row[k];
   if(m==='doctors'||m==='hospitals')delete row.current_credentials;
   return row;
  });
  const roles=data.roles?.filter(r=>{const parent=r.kind==='treatment'?'treatments':r.kind==='hospital'||r.type==='hospital'||m.startsWith('hospital-')?'hospitals':m.startsWith('doctor-')?'doctors':'enquiries';return (typeof r.id==='string'||r.kind==='link-access')&&allows(parent,'read',r.id)&& (parent!=='enquiries'||allows(m,'link'));});
  return {rows,roles};
 }
 async function transition(m:string,b:Row,fail:Reject){
  const guide=m==='treatments',op=b.operation,id=b[key(m)];
  const synthetic=['enquiries','cases','referrals'].includes(m);
  if((op==='archive'||op==='restore')&&(synthetic||statusRegisters.includes(m)&&catalogs[m]!=='records')){
   if(typeof id!=='string'||b.edit!==true||!allows(m,op,id)||synthetic&&b.synthetic!==true||emsOptions(m).includes('financial')&&!allows(m,'financial',id))return fail(403,'Record action not permitted.');
   const row=(await c.query(`select * from ${table(m)} where id::text=$1 for update`,[id])).rows[0];
   if(!row||!linked(row,m)||row.version!==b.version||(row.status==='archived')!==(op==='restore'))return fail(409,'Record changed. Refresh before continuing.');
   const status=op==='archive'?'archived':m==='enquiries'?'new':m==='referrals'?'received':'draft';
   const result=await c.query(`update ${table(m)} set status=$2,version=version+1,updated_at=now(),updated_by=$3 where id=$1 and version=$4`,[id,status,a.id,row.version]);
   if(result.rowCount!==1)return fail(409,'Record unavailable.');
   return true;
  }
  if(typeof op!=='string'||!(guide?['publish','unpublish']:['archive','restore']).includes(op)||!guide&&catalogs[m]!=='records')return false;
  if(b.edit!==true||typeof id!=='string'||!allows(m,op,id)||!a.is_owner&&!a.permissions.includes(m+'.write'))return fail(403,'Record action not permitted.');
  const current=(await c.query(`select * from ${table(m)} where ${condition(m)} and ${key(m)}::text=$1 for update`,[id])).rows[0];
  if(!current||b.expected!==(guide?current.published:current.status)||guide&&current.published===(op==='publish')||!guide&&((current.status==='archived')!==(op==='restore')||new Date(current.updated_at).toISOString()!==b.updated))return fail(409,'Record changed. Refresh before continuing.');
  if(guide){
   if((await c.query('update public.welmity_care_guides set published=$2 where slug=$1',[id,op==='publish'])).rowCount!==1)return fail(409,'Guide unavailable.');
  }
  else {
   const status=op==='archive'?'archived':'draft';
   if(m!=='settings'&&(await c.query("select to_regclass('welmity_admin.register_policy') is not null installed")).rows[0].installed){
    if(!(await c.query('select welmity_admin.register_edit($1,$2,$3::jsonb) ok',[m,id,{title:current.title,status}])).rows[0].ok)return fail(409,'Record unavailable.');
   }else if((await c.query('update welmity_admin.records set status=$3,updated_by=$4,updated_at=now() where module=$1 and id=$2',[m,id,status,a.id])).rowCount!==1)return fail(409,'Record unavailable.');
  }
  return true;
 }
 async function write(m:string,b:Row,fail:Reject){
  const deny=()=>fail(403,'Operation or record outside current scope.');
  const action=b.operation,id=b[key(m)];
  if(!a.permissions.includes(m+'.write')||!allows(m,'read')||b.edit!==undefined&&typeof b.edit!=='boolean')deny();
  if(m==='directory-business')deny();
  const master=m==='doctors'||m==='hospitals';
  const review=master?action==='verify':['doctor-credentials','doctor-affiliations','hospital-credentials'].includes(m)&&action==='review';
  const publish=master&&(action==='publish'||action==='unpublish')||m==='cms'&&action==='publish';
  if(!review&&!publish&&action!==undefined&&action!=='save'&&action!=='draft')deny();
  const create=m!=='cms'&&!review&&!publish&&b.edit!==true;
  if(create&&key(m)==='id'&&id!=null)deny();
  const required=create?'create':review?master?'verify':reviewAction(b.status):publish?action==='unpublish'?'unpublish':'publish':'edit';
  if(!allows(m,required,create?undefined:id)||create&&ids(m)!==null||!create&&typeof id!=='string')deny();
  if(m==='cms')return;
  const prior=create?null:(await c.query(`select * from ${table(m)} where ${condition(m)} and ${key(m)}::text=$1 for update`,[id])).rows[0];
  if(!create&&(!prior||!linked(prior,m))||!linked(b,m))deny();
  if(emsOptions(m).includes('financial')&&!allows(m,'financial'))deny();
  if(m==='treatments'&&(typeof b.published!=='boolean'||prior?.published&&!b.published&&!allows(m,'unpublish',id)||b.published&&!allows(m,'publish',id)))deny();
  if(evidenceRegisters.includes(m)&&prior?.status==='archived'&&!allows(m,'restore',id))deny();
  if(statusRegisters.includes(m)||['cases','enquiries','referrals'].includes(m)){
   if(typeof b.status!=='string'||b.status!==b.status.trim())deny();
   if(prior?.status==='archived'&&b.status!=='archived'&&!allows(m,'restore',id))deny();
   if(b.status==='archived'&&prior?.status!=='archived'&&!allows(m,'archive',id))deny();
   if(b.status==='active'&&prior?.status!=='active'&&!allows(m,'activate',id))deny();
  }
  if(catalogs[m]==='records'){
   if((prior?.status==='active'||b.status==='active')&&!allows(m,'activate',id)||b.status==='archived'&&!allows(m,'archive',id))deny();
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
 // A technical parent label needs no extra page grant, but an explicit
 // assigned/denied resource ceiling still applies to that projection.
 function lookupCeiling(m:'doctors'|'hospitals'|'doctor-affiliations'){
  const s=state[m];
  if(a.is_owner||!s)return null;
  if(!s.active||s.mode==='none'||(s.ends!==null&&!(Date.parse(s.ends)>Date.now())))return [];
  return s.mode==='full'?null:s.resources;
 }
 return {allows,ids,project,write,transition,revision,lookupCeiling};
}

export async function emsNavigation(c:PoolClient,a:Actor){
 if(a.is_owner||a.qa_account)return a;
 const ready=(await c.query("select to_regprocedure('welmity_admin.ems_limits_v1(uuid,jsonb)') is not null ready")).rows[0].ready;
 const policy=ready&&!a.must_change_password?await emsPolicy(c,a):null;
 const permissions=a.permissions.filter(p=>{
  const [m,op]=p.split('.');
  if(m==='cases'&&['view_assigned','view_all','assign','update','stage','close','review','history_assignments'].includes(op))return true;
  if(scopedRegister(m)&&op==='selected')return true;
  if(p==='directory_projection.business_labels')return policy?.allows('directory-business');
  if(!scopedRegister(m))return true;
  if(op==='write')return emsOptions(m).some(k=>!['read','detail','history','financial'].includes(k)&&policy?.allows(m,k))&&(m==='hospital-partnerships'||!emsOptions(m).includes('financial')||policy?.allows(m,'financial'));
  return policy?.allows(m,op);
 });
 // Project legacy resource operations only into the UI, never into stored
 // role grants or the actor used to authorize mutations.
 for(const m of Object.keys(emsAreas)){
  if(!permissions.includes(m+'.write')||permissions.includes(m+'.selected'))continue;
  for(const op of emsOptions(m))if(!['read','verify','publish','erase','purge'].includes(op)&&policy?.allows(m,op)&&!permissions.includes(m+'.'+op))permissions.push(m+'.'+op);
 }
 return {...a,emsRevision:policy?.revision??'',permissions};
}