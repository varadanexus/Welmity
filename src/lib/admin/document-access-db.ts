import type {PoolClient} from 'pg';
import {publicFolders,departmentEnabled,pilotEnabled,organizationEnabled} from './drive-documents';
import {zohoReadEnabled,zohoAttachmentsEnabled,zohoOutgoingAttachmentsEnabled,zohoReadConfig,zohoSendConfig} from './zoho-connectivity';
import {delegatedWriteEnabled,delegatedLifecycleEnabled,delegatedTransferEnabled,delegatedSubfolderTransferEnabled,delegatedSubfolderWriteEnabled,delegatedVersionEnabled,delegatedIncomingEnabled,delegatedEmailEnabled} from './document-policy-plan';
import {effectiveGrants} from './staff-access-db';
import {allowedDocumentOperation,documentOperations,documentLocation,documentDependencies,documentExplicit,type DocumentAuthority} from './document-operation-access';
import {delegatedReadEnabled,delegatedScope,subfolderBlocks,subfolderOperationDenials,subfolderOperationPreview} from './document-policy-plan';

type Fail=(status:number,message:string)=>never;
type Staff={id:string;role_id:string;permissions:string[];is_owner:boolean;must_change_password:boolean;qa_account?:boolean};
const bound=new WeakMap<Staff,DocumentAuthority>();
export const driveAuthority=(a:Staff)=>bound.get(a);
export const rootAccess=(a:Staff,id:string)=>{const s=bound.get(a);return !!s&&documentLocation(s,id)};
export const driveCan=(a:Staff,key:string)=>!!bound.get(a)?.operations.includes(key);
const uuid=(x:unknown):x is string=>typeof x==='string'&&/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/.test(x);
async function ready(c:PoolClient,fail:Fail){
 const row=(await c.query(`select to_regprocedure('welmity_admin.drive_access(uuid,jsonb)') is not null
  and to_regprocedure('welmity_admin.drive_resource_allowed(text,text,uuid)') is not null
  and to_regclass('welmity_admin.email_employee_access') is not null as ready`)).rows[0];
 if(!row?.ready)fail(503,'Document access controls are not installed.');
}
function released(k:string){
 if(k.startsWith('incoming-'))return delegatedIncomingEnabled()&&zohoReadEnabled()&&zohoAttachmentsEnabled()&&(k!=='incoming-save'||delegatedWriteEnabled());
 if(k.startsWith('email-'))return process.env.WELMITY_ZOHO_STAFF_SEND_ENABLED==='true'&&departmentEnabled()&&delegatedEmailEnabled()&&zohoOutgoingAttachmentsEnabled();
 if(k.startsWith('version-'))return departmentEnabled()&&delegatedVersionEnabled();
 if(['lifecycle-list','archive','restore','recycle'].includes(k))return delegatedLifecycleEnabled();
 if(['move','copy','transfer-scope'].includes(k))return departmentEnabled()&&delegatedTransferEnabled();
 if(['subfolder-move','subfolder-copy','subfolder-transfer-list'].includes(k))return departmentEnabled()&&organizationEnabled()&&delegatedSubfolderTransferEnabled();
 if(k.startsWith('subfolder-'))return organizationEnabled()&&delegatedSubfolderWriteEnabled();
 if(['write-scope','rename','upload'].includes(k))return delegatedWriteEnabled();
 return ['list','download','star'].includes(k);
}
function permitted(a:Staff,s:DocumentAuthority){
 const eligible=documentOperations.filter(k=>s.operations.includes(k)&&released(k)&&allowedDocumentOperation(a,'document_ops.'+k)
  &&(!k.startsWith('incoming-')||s.resources.some(x=>x.active&&x.kind==='incoming'))
  &&(!k.startsWith('email-')||s.resources.some(x=>x.active&&x.kind==='outgoing')));
 return eligible.filter(k=>documentDependencies('document_ops.'+k).every(p=>p===documentExplicit||eligible.includes(p.slice('document_ops.'.length))));
}
// Actor objects are freshly loaded by actor() at every authorization boundary.
export async function bindDrive(c:PoolClient,a:Staff,key:string,fail:Fail){
 if(a.is_owner||a.qa_account||a.must_change_password||!delegatedReadEnabled()||!pilotEnabled())fail(403,'Document access unavailable.');
 await ready(c,fail);
 await c.query("select set_config('welmity.drive_policy_reader',$1,true)",[a.id]);
 const s:DocumentAuthority=(await c.query('select welmity_admin.drive_access($1) v',[a.id])).rows[0].v;
 if(!s?.active||!['assigned','full'].includes(s.mode))fail(403,'Document scope unavailable.');
 s.operations=permitted(a,s);
 if(!s.operations.includes('list')||!s.operations.includes(key.slice('document_ops.'.length)))fail(403,'Document operation denied.');
 bound.set(a,s);
}
export function driveFolders(a:Staff){
 const s=bound.get(a);
 return publicFolders().filter(f=>s?.active&&(departmentEnabled()||f.name==='16 Templates')&&(s.mode==='full'||s.resources.some(x=>x.active&&x.department===f.id)));
}
export function driveMailbox(a:Staff,kind:'incoming'|'outgoing'){
 return bound.get(a)?.resources.find(x=>x.kind===kind&&x.active)?.id;
}

export async function administerDrive(c:PoolClient,b:Record<string,unknown>,fail:Fail){
 await ready(c,fail);
 const {op,employee,kind,query='',offset=0}=b;
 if(typeof query!=='string'||query.length>120||typeof offset!=='number'||!Number.isSafeInteger(offset)||offset<0||offset>1000000)fail(400,'Invalid search.');
 if(op==='people'){
  const items=(await c.query(`select u.id,concat_ws(' · ',u.display_name,u.email) name from welmity_admin.users u join welmity_admin.roles r on u.role_id=r.id
   where not r.is_owner and not u.qa_account and strpos(lower(concat_ws(' ',u.display_name,u.email)),lower($1))>0 order by u.display_name,u.id limit 50 offset $2`,[query,offset])).rows;
  return {items};
 }
 if(!uuid(employee)||typeof kind!=='string'||!['folder','subfolder','document','incoming','outgoing'].includes(kind))fail(400,'Choose an employee and resource type.');
 const changing=op==='scope'||op==='grant'||op==='revoke';
 if(changing)await c.query('select pg_advisory_xact_lock(61702842)');
 else if(op!=='inspect')fail(400,'Unknown document access operation.');
 const a=(await c.query(`select u.id,u.email,u.active,u.role_id,u.must_change_password,r.is_owner,${effectiveGrants} permissions from welmity_admin.users u join welmity_admin.roles r on u.role_id=r.id where u.id=$1 and not r.is_owner and not u.qa_account for share of u,r`,[employee])).rows[0];
 if(!a)fail(403,'Employee unavailable.');
 await c.query("select set_config('welmity.drive_policy_admin','yes',true)");
 const plan=(await c.query('select revision,rules,subfolder_blocks,subfolder_operation_denials from welmity_admin.drive_policy_plan where singleton')).rows[0];
 const all=publicFolders(),blocks=subfolderBlocks(plan?.subfolder_blocks),denials=subfolderOperationDenials(plan?.subfolder_operation_denials);
 if(!plan||!blocks||!denials||!delegatedScope({...a,must_change_password:false},plan,all,true,all))fail(503,'Document policy unavailable.');
 const s:DocumentAuthority=(await c.query('select welmity_admin.drive_access($1) v',[employee])).rows[0].v;
 const eligible=a.active&&!a.must_change_password;
 const options=documentOperations.filter(k=>allowedDocumentOperation(a,'document_ops.'+k));
 const operations=s.active?permitted(a,s).filter(k=>{
  try{if(k.startsWith('incoming-'))return zohoReadConfig().has(a.email);if(k.startsWith('email-'))return zohoSendConfig().has(a.email);return true}catch{return false}
 }):[];
 if(changing){
  if(b.confirm!==true||b.generation!==s.generation||b.revision!==plan.revision)fail(409,'Access changed. Refresh and review.');
  if(b.ends!==null&&(typeof b.ends!=='string'||!Number.isFinite(Date.parse(b.ends))||Date.parse(b.ends)<=Date.now()))fail(400,'Choose a future expiry or leave it blank.');
  if(op==='scope'){
   if(!['none','assigned','full'].includes(String(b.mode))||!Array.isArray(b.operations)||b.operations.length>documentOperations.length||b.mode!=='none'&&(!eligible||!b.operations.includes('list')||b.operations.some(k=>!options.includes(k))))fail(400,'Choose permitted operations including list.');
  }else if(typeof b.id!=='string'||!b.id||b.id.length>160||op==='grant'&&(!eligible||!s.active))fail(400,'Invalid assignment.');
  if(op==='grant'&&kind!=='incoming'&&kind!=='outgoing'){
   if(typeof b.department!=='string'||!all.some(f=>f.id===b.department)||!(b.child===null||typeof b.child==='string')||!subfolderOperationPreview(plan.rules,blocks,denials,a.role_id,a.id,b.department,b.child??'').view)fail(403,'Outside authorized storage policy.');
  }
  return (await c.query('select welmity_admin.drive_access($1,$2::jsonb) v',[employee,JSON.stringify(b)])).rows[0].v;
 }
 const mailbox=kind==='incoming'||kind==='outgoing';
 type Item={id:string;name:string;department:string|null;child:string|null};
 let items:Item[];
 if(kind==='folder')items=all.filter(f=>f.name.toLowerCase().includes(query.toLowerCase())).map(f=>({...f,department:f.id,child:null}));
 else if(mailbox){
  const mail=(s as DocumentAuthority&{mail?:{id:string;incoming:boolean;outgoing:boolean}|null}).mail;
  items=mail&&mail[kind==='incoming'?'incoming':'outgoing']&&!offset&&a.email.toLowerCase().includes(query.toLowerCase())?[{id:mail.id,name:a.email,department:null,child:null}]:[];
 }
 else {
  const catalog=kind==='subfolder'?`select drive_id id,folder_name name,department_id department,drive_id child from welmity_admin.drive_folder_registry`:
   `select id::text,concat_ws(' / ',subfolder_name,name,status) name,folder_id department,subfolder_id child from welmity_admin.drive_document_registry where status in ('ready','archived','recycled')`;
  items=(await c.query(`select * from (${catalog}) x where department=any($1::text[]) and strpos(lower(name),lower($2))>0 order by name,id limit 50 offset $3`,[all.map(f=>f.id),query,offset])).rows;
 }
 const live=eligible&&pilotEnabled()&&delegatedReadEnabled()&&operations.includes('list');
 return {scope:s,revision:plan.revision,eligible,options,operations:live?operations:[],items:items.map(row=>{
  const assignment=s.resources.find(x=>x.kind===kind&&x.id===row.id);
  const folder=all.find(f=>f.id===row.department);
  const policy=folder&&subfolderOperationPreview(plan.rules,blocks,denials,a.role_id,a.id,folder.id,row.child??'');
  const covered=mailbox?assignment?.active:folder&&documentLocation(s,folder.id,row.child,row.id);
  const allowed=live&&covered&&(mailbox||policy?.view&&(departmentEnabled()||folder?.name==='16 Templates'));
  return {...row,name:folder&&kind!=='folder'?folder.name+' / '+row.name:row.name,assignment,selectable:mailbox||!!policy?.view,
   effective:!allowed?[]:mailbox?operations.filter(k=>k.startsWith(kind==='incoming'?'incoming-':'email-')):
    operations.filter(o=>{
     if(!policy)return false;
     if(o==='list'||o==='star')return policy.view;
     if(o==='email-send')return policy.email&&(!row.child||organizationEnabled()&&process.env.WELMITY_GDRIVE_DELEGATED_SUBFOLDER_EMAIL_ENABLED==='true');
     if(o.startsWith('version-'))return o!=='version-scope'&&policy.version&&(!row.child||organizationEnabled()&&process.env.WELMITY_GDRIVE_DELEGATED_SUBFOLDER_VERSIONS_ENABLED==='true')&&(!['version-upload','version-activate'].includes(o)||policy.upload);
     if(o==='upload'||o==='subfolder-create')return kind==='folder'&&policy.upload;
     if(o==='subfolder-upload')return kind==='subfolder'&&policy.upload;
     if(o==='archive'||o==='recycle')return policy.archive;
     if(o==='copy'||o==='move')return !row.child&&policy[o];
     if(o==='subfolder-copy'||o==='subfolder-move')return policy[o==='subfolder-copy'?'copy':'move'];
     return (o==='restore'||o==='rename'||o==='download')&&policy[o];
    })};
 })};
}