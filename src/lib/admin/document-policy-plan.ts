// G9A policy planning only. Never use this preview as the sole authorization guard.
export const documentActions=['view','download','upload','rename','move','copy','version','archive','restore','email'] as const;
export type DocumentAction=typeof documentActions[number];
export type Effect='allow'|'deny';
export type Rule={kind:'role'|'user';subject:string;department:string;permissions:Partial<Record<DocumentAction,Effect>>};
export type Subject={id:string;role_id?:string;label:string};
export const MAX_RULES=200;
const uuid=(x:unknown):x is string=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x);
const obj=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const exact=(x:Record<string,unknown>,keys:string)=>Object.keys(x).sort().join(',')===keys;
export function policyRules(input:unknown,departments:readonly string[],roles:readonly string[],users:readonly string[]):Rule[]|null{
 if(!Array.isArray(input)||input.length>MAX_RULES)return null;
 const result:Rule[]=[],seen=new Set<string>();
 for(const row of input){
  if(!obj(row)||!exact(row,'department,kind,permissions,subject')||(row.kind!=='role'&&row.kind!=='user')||!uuid(row.subject)||!(row.kind==='role'?roles:users).includes(row.subject)||typeof row.department!=='string'||!departments.includes(row.department)||!obj(row.permissions))return null;
  const key=[row.kind,row.subject,row.department].join(':');if(seen.has(key))return null;seen.add(key);
  const permissions:Rule['permissions']={};
  for(const [action,effect] of Object.entries(row.permissions)){if(!documentActions.includes(action as DocumentAction)||(effect!=='allow'&&effect!=='deny'))return null;permissions[action as DocumentAction]=effect;}
  if(!Object.keys(permissions).length)return null;
  result.push({kind:row.kind,subject:row.subject,department:row.department,permissions});
 }
 return result.sort((a,b)=>[a.kind,a.subject,a.department].join(':').localeCompare([b.kind,b.subject,b.department].join(':')));
}
export function policyRevision(v:unknown):v is number{return typeof v==='number'&&Number.isSafeInteger(v)&&v>=0&&v<2147483647;}
// Denial takes precedence across role and individual rules. Missing allow = deny.
// All operations require view; email requires download, copy requires download and upload.
// This is a department preview only. G9B must enforce source AND destination separately.
export function previewPolicy(rules:readonly Rule[],role:string,user:string|null,department:string):Record<DocumentAction,boolean>{
 const relevant=rules.filter(r=>r.department===department&&((r.kind==='role'&&r.subject===role)||(r.kind==='user'&&r.subject===user)));
 const raw=(action:DocumentAction)=>relevant.some(r=>r.permissions[action]==='allow')&&!relevant.some(r=>r.permissions[action]==='deny');
 const result=Object.fromEntries(documentActions.map(a=>[a,raw(a)])) as Record<DocumentAction,boolean>;
 for(const a of documentActions)if(a!=='view')result[a]=result[a]&&result.view;
 result.email=result.email&&result.download;result.copy=result.copy&&result.download&&result.upload;
 return result;
}

// G9B.1: delegated current-document read permissions only. Never use for mutations or mail.
export type ReadActor={id:string;role_id:string;is_owner:boolean;must_change_password:boolean};
export type ReadFolder={id:string;name:string;download:boolean};
export const delegatedReadEnabled=()=>process.env.WELMITY_GDRIVE_POLICY_PLANNING_ENABLED==='true'&&process.env.WELMITY_GDRIVE_DELEGATED_READ_ENABLED==='true';
export function delegatedScope(actor:ReadActor,plan:unknown,folders:readonly {id:string;name:string}[],enabled:boolean,allDepartments=folders):{revision:number;folders:ReadFolder[]}|null{
 if(!enabled||actor.is_owner||actor.must_change_password||!plan||typeof plan!=='object')return null;
 const p=plan as {revision:unknown;rules:unknown};if(!policyRevision(p.revision)||!Array.isArray(p.rules)||p.rules.length>MAX_RULES)return null;
 // Historical assignments can reference removed subjects; they cannot match the authenticated actor.
 // The stored plan is still validated completely, including canonical UUIDs and rule shape.
 const roles:string[]=[],users:string[]=[];
 for(const row of p.rules){if(!row||typeof row!=='object'||Array.isArray(row)||typeof row.subject!=='string')return null;if(row.kind==='role')roles.push(row.subject);else if(row.kind==='user')users.push(row.subject);else return null;}
 const rules=policyRules(p.rules,allDepartments.map(f=>f.id),roles,users);if(!rules)return null;
 const allowed=folders.flatMap(f=>{const v=previewPolicy(rules,actor.role_id,actor.id,f.id);return v.view?[{...f,download:v.download}]:[];});
 return {revision:p.revision,folders:allowed};
}
export const sameReadScope=(a:{revision:number;folders:ReadFolder[]},b:{revision:number;folders:ReadFolder[]})=>a.revision===b.revision&&JSON.stringify(a.folders)===JSON.stringify(b.folders);
export function delegatedListRequest(b:Record<string,unknown>){
 if(Object.keys(b).sort().join(',')!=='action,query,view'||b.action!=='drive-delegated-list'||typeof b.query!=='string'||b.query.length>120||/[\x00-\x1f\x7f]/.test(b.query)||typeof b.view!=='string'||!['all','favorites','recent','frequent'].includes(b.view))return null;
 return {query:b.query.trim(),view:b.view as 'all'|'favorites'|'recent'|'frequent'};
}
const delegatedUuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export function delegatedFileRequest(b:Record<string,unknown>){
 if(typeof b.id!=='string'||!delegatedUuid.test(b.id)||typeof b.revision!=='string'||!(/^[0-9a-f]{64}$/).test(b.revision))return null;
 if(b.action==='drive-delegated-download'&&Object.keys(b).sort().join(',')==='action,id,revision')return {id:b.id,revision:b.revision,starred:null};
 if(b.action==='drive-delegated-star'&&Object.keys(b).sort().join(',')==='action,id,revision,starred'&&typeof b.starred==='boolean')return {id:b.id,revision:b.revision,starred:b.starred};
 return null;
}

// G9B.2A: lifecycle privileges are separate from read and other mutations.
export const delegatedLifecycleEnabled=()=>delegatedReadEnabled()&&process.env.WELMITY_GDRIVE_DELEGATED_LIFECYCLE_ENABLED==='true';
export type LifecycleFolder={id:string;name:string;archive:boolean;restore:boolean};
export function delegatedLifecycleScope(actor:ReadActor,plan:unknown,folders:readonly {id:string;name:string}[],enabled:boolean,allDepartments=folders):{revision:number;folders:LifecycleFolder[]}|null{
 const read=delegatedScope(actor,plan,folders,enabled,allDepartments);if(!read)return null;
 // delegatedScope has already validated the entire stored plan, including its subject and department IDs.
 const rules=(plan as {rules:Rule[]}).rules;
 return {revision:read.revision,folders:read.folders.flatMap(f=>{const p=previewPolicy(rules,actor.role_id,actor.id,f.id);return p.archive||p.restore?[{id:f.id,name:f.name,archive:p.archive,restore:p.restore}]:[];})};
}
export function lifecycleListRequest(b:Record<string,unknown>){
 if(!exact(b,'action,query,view')||b.action!=='drive-delegated-lifecycle-list'||typeof b.query!=='string'||b.query.length>120||/[\x00-\x1f\x7f]/.test(b.query)||(b.view!=='ready'&&b.view!=='archived'&&b.view!=='recycled'))return null;
 return {query:b.query.trim(),view:b.view};
}
export function lifecycleChangeRequest(b:Record<string,unknown>){
 if(!exact(b,'action,confirmed,id,operation,policyRevision,revision')||b.action!=='drive-delegated-lifecycle-change'||b.confirmed!==true||!uuid(b.id)||!policyRevision(b.policyRevision)||typeof b.revision!=='string'||!(/^[0-9a-f]{64}$/).test(b.revision)||(b.operation!=='archive'&&b.operation!=='recycle'&&b.operation!=='restore'))return null;
 return {id:b.id,operation:b.operation,policyRevision:b.policyRevision,revision:b.revision};
}

// G9B.2B: independently gated, limited upload and rename permissions.
export const delegatedWriteEnabled=()=>delegatedReadEnabled()&&process.env.WELMITY_GDRIVE_DELEGATED_WRITE_ENABLED==='true';
export function delegatedWriteScope(actor:ReadActor,plan:unknown,folders:readonly {id:string;name:string}[],enabled:boolean,allDepartments=folders){
 const read=delegatedScope(actor,plan,folders,enabled,allDepartments);if(!read)return null;
 const rules=(plan as {rules:Rule[]}).rules;
 return {revision:read.revision,folders:read.folders.flatMap(f=>{const p=previewPolicy(rules,actor.role_id,actor.id,f.id);return p.upload||p.rename?[{id:f.id,name:f.name,upload:p.upload,rename:p.rename}]:[];})};
}
export function delegatedUploadRequest(b:unknown){
 if(!obj(b)||!exact(b,'confirmed,data,folderId,mime,name,nonConfidential,policyRevision')||b.confirmed!==true||b.nonConfidential!==true||!policyRevision(b.policyRevision)||typeof b.folderId!=='string'||typeof b.name!=='string'||typeof b.mime!=='string'||typeof b.data!=='string')return null;
 return {policyRevision:b.policyRevision,file:{name:b.name,mime:b.mime,data:b.data,folderId:b.folderId,nonConfidential:true}};
}
export function delegatedRenameRequest(b:Record<string,unknown>){
 if(!exact(b,'action,confirmed,id,policyRevision,revision,stem')||b.action!=='drive-delegated-rename'||b.confirmed!==true||!uuid(b.id)||!policyRevision(b.policyRevision)||typeof b.revision!=='string'||!(/^[0-9a-f]{64}$/).test(b.revision)||typeof b.stem!=='string'||b.stem.length>120||!b.stem.trim())return null;
 return {id:b.id,policyRevision:b.policyRevision,revision:b.revision,stem:b.stem};
}

// G9B.2C1: independently gated transfers between approved department roots.
export const delegatedTransferEnabled=()=>delegatedReadEnabled()&&process.env.WELMITY_GDRIVE_DELEGATED_TRANSFER_ENABLED==='true';
export function delegatedTransferScope(actor:ReadActor,plan:unknown,folders:readonly {id:string;name:string}[],enabled:boolean,allDepartments=folders){
 const read=delegatedScope(actor,plan,folders,enabled,allDepartments);if(!read)return null;
 const rules=(plan as {rules:Rule[]}).rules;
 return {revision:read.revision,folders:read.folders.flatMap(f=>{const p=previewPolicy(rules,actor.role_id,actor.id,f.id);const move=p.move&&p.download,copy=p.copy;return move||copy?[{id:f.id,name:f.name,move,copy,upload:p.upload}]:[];})};
}
export function delegatedTransferRequest(b:Record<string,unknown>){
 const copy=b.action==='drive-delegated-copy';if(!copy&&b.action!=='drive-delegated-move')return null;
 if(!exact(b,copy?'action,confirmed,id,operationId,policyRevision,revision,targetFolder':'action,confirmed,id,policyRevision,revision,targetFolder')||b.confirmed!==true||!uuid(b.id)||!policyRevision(b.policyRevision)||typeof b.revision!=='string'||!/^[0-9a-f]{64}$/.test(b.revision)||typeof b.targetFolder!=='string'||!/^[a-zA-Z0-9_-]{10,160}$/.test(b.targetFolder))return null;
 if(copy&&(!uuid(b.operationId)||b.operationId===b.id))return null;
 return {id:b.id,policyRevision:b.policyRevision,revision:b.revision,targetFolder:b.targetFolder,operation:copy?'copy' as const:'move' as const,operationId:copy?String(b.operationId):null};
}

// G9B.2C2: historical file operations require explicit version + download access.
export const delegatedVersionEnabled=()=>delegatedReadEnabled()&&process.env.WELMITY_GDRIVE_VERSIONS_ENABLED==='true'&&process.env.WELMITY_GDRIVE_DELEGATED_VERSIONS_ENABLED==='true';
export function delegatedVersionScope(actor:ReadActor,plan:unknown,folders:readonly {id:string;name:string}[],enabled:boolean,allDepartments=folders){
 const read=delegatedScope(actor,plan,folders,enabled,allDepartments);if(!read)return null;
 const rules=(plan as {rules:Rule[]}).rules;
 return {revision:read.revision,folders:read.folders.flatMap(f=>{const p=previewPolicy(rules,actor.role_id,actor.id,f.id);return p.version&&p.download?[{id:f.id,name:f.name,upload:p.upload}]:[];})};
}
export function delegatedVersionRequest(b:Record<string,unknown>){
 const action=b.action;const list=action==='drive-delegated-version-list',download=action==='drive-delegated-version-download',activate=action==='drive-delegated-version-activate';
 if(!list&&!download&&!activate||!exact(b,list?'action,id,policyRevision,revision':download?'action,id,policyRevision,revision,versionId':'action,confirmed,id,policyRevision,revision,versionId')||!uuid(b.id)||!policyRevision(b.policyRevision)||typeof b.revision!=='string'||!/^[0-9a-f]{64}$/.test(b.revision)||!list&&!uuid(b.versionId)||activate&&b.confirmed!==true)return null;
 return {id:b.id,policyRevision:b.policyRevision,revision:b.revision,versionId:list?null:String(b.versionId),operation:list?'list' as const:download?'download' as const:'activate' as const};
}
export function delegatedVersionUploadRequest(b:unknown){
 if(!obj(b)||!exact(b,'confirmed,data,id,mime,nonConfidential,notes,operationId,policyRevision,revision')||b.confirmed!==true||b.nonConfidential!==true||!uuid(b.id)||!uuid(b.operationId)||b.id===b.operationId||!policyRevision(b.policyRevision)||typeof b.revision!=='string'||!/^[0-9a-f]{64}$/.test(b.revision)||typeof b.data!=='string'||b.data.length>2796204||typeof b.mime!=='string'||!['application/pdf','image/png','image/jpeg'].includes(b.mime)||typeof b.notes!=='string'||b.notes.length>500)return null;
 return {id:b.id,operationId:b.operationId,policyRevision:b.policyRevision,revision:b.revision,data:b.data,mime:b.mime,notes:b.notes,nonConfidential:true};
}

// G9B.3A: document transmission does not grant mailbox read access.
export const delegatedEmailEnabled=()=>delegatedReadEnabled()&&process.env.WELMITY_GDRIVE_DELEGATED_EMAIL_ENABLED==='true';
export function delegatedEmailScope(actor:ReadActor,plan:unknown,folders:readonly {id:string;name:string}[],enabled:boolean,allDepartments=folders){
 const read=delegatedScope(actor,plan,folders,enabled,allDepartments);if(!read)return null;
 const rules=(plan as {rules:Rule[]}).rules;
 return {revision:read.revision,folders:read.folders.filter(f=>f.download&&previewPolicy(rules,actor.role_id,actor.id,f.id).email).map(f=>({id:f.id,name:f.name}))};
}
// Explicit server-side UUID mapping. Reject malformed or shared assignments in their entirety.
export function assignedSendingMailbox(raw:unknown,userId:string):string|null{
 if(typeof raw!=='string'||raw.length>40000||!uuid(userId))return null;
 try{const p:unknown=JSON.parse(raw);if(!obj(p)||Object.keys(p).length>200)return null;const seen=new Set<string>();for(const [u,m] of Object.entries(p)){if(!uuid(u)||!uuid(m)||seen.has(m))return null;seen.add(m);}return Object.hasOwn(p,userId)&&uuid(p[userId])?p[userId]:null;}catch{return null;}
}
export function delegatedEmailRequest(b:Record<string,unknown>){
 if(!exact(b,'action,confirmed,content,id,mailboxId,nonConfidential,operationId,policyRevision,revision,subject,to')||b.action!=='drive-delegated-email-send'||b.confirmed!==true||b.nonConfidential!==true||!uuid(b.id)||!uuid(b.mailboxId)||!uuid(b.operationId)||!policyRevision(b.policyRevision)||typeof b.revision!=='string'||!/^[a-f0-9]{64}$/.test(b.revision)||typeof b.to!=='string'||b.to.length>254||! /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/.test(b.to)||typeof b.subject!=='string'||!b.subject.trim()||b.subject.length>200||typeof b.content!=='string'||!b.content.trim()||b.content.length>12000)return null;
 return {id:b.id,revision:b.revision,policyRevision:b.policyRevision,mailboxId:b.mailboxId,operationId:b.operationId,to:b.to,subject:b.subject,content:b.content};
}

// G9B.3B: independent, explicitly assigned incoming primary mailbox.
export const delegatedIncomingEnabled=()=>delegatedReadEnabled()&&process.env.WELMITY_GDRIVE_DELEGATED_INCOMING_ENABLED==='true';

// G9C.1: a block only subtracts inherited permissions; it never grants access.
export const MAX_SUBFOLDER_BLOCKS=200;
export type SubfolderBlock={kind:'role'|'user';subject:string;folderId:string};
export function subfolderBlock(input:unknown):SubfolderBlock|null{
 if(!obj(input)||!exact(input,'folderId,kind,subject')||(input.kind!=='role'&&input.kind!=='user')||!uuid(input.subject)||typeof input.folderId!=='string'||!/^[a-zA-Z0-9_-]{10,160}$/.test(input.folderId))return null;
 return {kind:input.kind,subject:input.subject,folderId:input.folderId};
}
export const subfolderBlockKey=(b:SubfolderBlock)=>[b.folderId,b.kind,b.subject].join(':');
export function subfolderBlocks(input:unknown):SubfolderBlock[]|null{
 if(!Array.isArray(input)||input.length>MAX_SUBFOLDER_BLOCKS)return null;
 const rows:SubfolderBlock[]=[],seen=new Set<string>();
 for(const value of input){const b=subfolderBlock(value);if(!b)return null;const k=subfolderBlockKey(b);if(seen.has(k))return null;seen.add(k);rows.push(b);}
 return rows.sort((a,b)=>subfolderBlockKey(a).localeCompare(subfolderBlockKey(b)));
}
export function subfolderInheritedPolicy(rules:readonly Rule[],blocks:readonly SubfolderBlock[],role:string,user:string|null,department:string,folderId:string){
 const result=previewPolicy(rules,role,user,department);
 if(blocks.some(b=>b.folderId===folderId&&(b.kind==='role'?b.subject===role:b.subject===user)))for(const action of documentActions)result[action]=false;
 return result;
}

// G9C.2: granular restrictions are deny-only; department and whole-folder blocks remain authoritative.
export const MAX_SUBFOLDER_OPERATION_DENIALS=200;
export type SubfolderOperationDenial=SubfolderBlock&{operation:DocumentAction};
export function subfolderOperationDenial(input:unknown):SubfolderOperationDenial|null{
 if(!obj(input)||!exact(input,'folderId,kind,operation,subject')||!documentActions.includes(input.operation as DocumentAction))return null;
 const b=subfolderBlock({kind:input.kind,subject:input.subject,folderId:input.folderId});return b?{...b,operation:input.operation as DocumentAction}:null;
}
export const subfolderOperationKey=(r:SubfolderOperationDenial)=>`${subfolderBlockKey(r)}:${r.operation}`;
export function subfolderOperationDenials(input:unknown):SubfolderOperationDenial[]|null{
 if(!Array.isArray(input)||input.length>MAX_SUBFOLDER_OPERATION_DENIALS)return null;
 const out:SubfolderOperationDenial[]=[],seen=new Set<string>();for(const raw of input){const r=subfolderOperationDenial(raw);if(!r)return null;const key=subfolderOperationKey(r);if(seen.has(key))return null;seen.add(key);out.push(r);}return out.sort((a,b)=>subfolderOperationKey(a).localeCompare(subfolderOperationKey(b)));
}
export function subfolderOperationPreview(rules:readonly Rule[],blocks:readonly SubfolderBlock[],denials:readonly SubfolderOperationDenial[],role:string,user:string|null,department:string,folderId:string){
 const effective=subfolderInheritedPolicy(rules,blocks,role,user,department,folderId);
 for(const r of denials)if(r.folderId===folderId&&(r.kind==='role'?r.subject===role:r.subject===user))effective[r.operation]=false;
 for(const op of documentActions)if(op!=='view')effective[op]=effective[op]&&effective.view;
 effective.copy=effective.copy&&effective.download&&effective.upload;effective.email=effective.email&&effective.download;effective.move=effective.move&&effective.download;effective.version=effective.version&&effective.download;return effective;
}

// G9C.3A: independent switch; no expansion of existing root upload routes.
export const delegatedSubfolderWriteEnabled=()=>delegatedWriteEnabled()&&process.env.WELMITY_GDRIVE_DELEGATED_SUBFOLDER_WRITE_ENABLED==='true';
export function delegatedSubfolderCreateRequest(b:unknown){
 if(!obj(b)||!exact(b,'action,category,confirmed,folderId,nonConfidential,policyRevision,reference')||b.action!=='drive-delegated-subfolder-create'||b.confirmed!==true||b.nonConfidential!==true||!policyRevision(b.policyRevision)||typeof b.folderId!=='string'||! /^[a-zA-Z0-9_-]{10,160}$/.test(b.folderId)||typeof b.category!=='string'||b.category.length>80||typeof b.reference!=='string'||(b.reference!==''&&!/^[A-Z]{2,8}-[0-9]{1,12}$/.test(b.reference)))return null;
 return {folderId:b.folderId,policyRevision:b.policyRevision,organization:{category:b.category,...(b.reference?{reference:b.reference}:{})}};
}
export function delegatedSubfolderUploadRequest(b:unknown){
 if(!obj(b)||!exact(b,'confirmed,data,folderId,mime,name,nonConfidential,policyRevision,subfolderId')||typeof b.subfolderId!=='string'||! /^[a-zA-Z0-9_-]{10,160}$/.test(b.subfolderId)||b.subfolderId===b.folderId)return null;
 const {subfolderId,...root}=b;const q=delegatedUploadRequest(root);return q?{...q,subfolderId}:null;
}

// G9C.3B: independent, deny-only subfolder transfers. Root-only legacy routes stay unchanged.
export const delegatedSubfolderTransferEnabled=()=>delegatedTransferEnabled()&&process.env.WELMITY_GDRIVE_DELEGATED_SUBFOLDER_TRANSFER_ENABLED==='true';
export function delegatedSubfolderTransferRequest(b:unknown){
 if(!obj(b)||!exact(b,'action,confirmed,id,nonConfidential,operationId,policyRevision,revision,targetFolder,targetSubfolder')||b.action!=='drive-delegated-subfolder-move'&&b.action!=='drive-delegated-subfolder-copy'||b.nonConfidential!==true||!uuid(b.operationId)||b.operationId===b.id||b.targetSubfolder!==null&&(typeof b.targetSubfolder!=='string'||! /^[a-zA-Z0-9_-]{10,160}$/.test(b.targetSubfolder)||b.targetSubfolder===b.targetFolder))return null;
 const operation=b.action==='drive-delegated-subfolder-copy'?'copy':'move';
 const root=delegatedTransferRequest({action:'drive-delegated-'+operation,confirmed:b.confirmed,id:b.id,policyRevision:b.policyRevision,revision:b.revision,targetFolder:b.targetFolder,...(operation==='copy'?{operationId:b.operationId}:{})});
 return root?{...root,operationId:b.operationId,targetSubfolder:b.targetSubfolder as string|null}:null;
}
