// Server-side only. Initial rollout handles non-confidential templates only.
import {createHash,randomUUID} from 'node:crypto';
import {pdfEnvelope} from './pdf-envelope';
import {ROOT,DRIVE,folderMap,driveCredential,driveEnabled,getDriveToken,googleDriveMetadata} from './drive-connectivity';
export const PILOT_FOLDER=folderMap.find(f=>f[0]==='16 Templates')![1];
// Explicitly allow only public, non-confidential categories; all other folders fail closed.
const PUBLIC_NAMES=['16 Templates','11 Marketing & Branding','14 Policies & SOPs','01 Corporate & Administration'];
export const publicFolders=()=>folderMap.filter(f=>PUBLIC_NAMES.includes(f[0])&&f[2]===ROOT).map(f=>({id:f[1],name:f[0]}));
export const departmentEnabled=()=>pilotEnabled()&&process.env.WELMITY_GDRIVE_PUBLIC_DEPARTMENTS_ENABLED==='true';
export function allowedFolder(id:unknown){const f=publicFolders().find(f=>f.id===id);if(!f|| (f.id!==PILOT_FOLDER&&!departmentEnabled()))throw Error('Destination unavailable.');return f;}
// Corporate labels never contain hospital record references. Healthcare Network
// is a separate, server-mapped destination inside this same Drive connection.
const ORGANIZATION_CATEGORIES:Record<string,readonly string[]>={
 '01 Corporate & Administration':['Corporate','Public Announcements','Brand Guidelines'],
 '11 Marketing & Branding':['Campaigns','Brand Assets','Promotional Materials'],
 '14 Policies & SOPs':['Public Policies','Public SOPs','Guidelines'],
 '16 Templates':['Corporate','Communications','Operations']
};
export const organizationEnabled=()=>departmentEnabled()&&process.env.WELMITY_GDRIVE_ORGANIZATION_ENABLED==='true';
export const organizationCategories=(id:unknown)=>{const f=publicFolders().find(f=>f.id===id);return f?ORGANIZATION_CATEGORIES[f.name]??[]:[];};
export function organizationName(folderId:string,v:unknown){
 if(!organizationEnabled()||!v||typeof v!=='object'||Array.isArray(v))throw Error('Organized storage disabled or invalid.');
 const b=v as Record<string,unknown>;
 if(!['category','category,reference'].includes(Object.keys(b).sort().join(','))||typeof b.category!=='string'||!organizationCategories(folderId).includes(b.category))throw Error('Invalid organization category.');
 if(b.reference!==undefined&&(typeof b.reference!=='string'||! /^[A-Z]{2,8}-[0-9]{1,12}$/.test(b.reference)))throw Error('Use a non-confidential business reference such as CMP-000001.');
 return b.category+(b.reference?' - '+b.reference:'');
}
function validOrganizationName(folderId:string,name:unknown):name is string{return typeof name==='string'&&organizationCategories(folderId).some(c=>name===c||name.startsWith(c+' - ')&&/^[A-Z]{2,8}-[0-9]{1,12}$/.test(name.slice(c.length+3)));}
// Inline helpers are limited to the separate mail adapter; EMS files use ranges.
const MAIL_INLINE_BYTES=18*1024*1024;
export async function uploadParent(token:string,folder:string,subfolder_id?:string,subfolder_name?:string){
 await checkFolder(token,fetch,true,folder);
 return verifySubfolder(token,folder,{subfolder_id,subfolder_name},fetch,true);
}
export type HospitalMapping={folders:{id:string;name:string;ready:boolean}[];file:RegisteredFile&{id:string;name:string;category:string}};
export async function hospitalDriveIds(token:string,count=5){
 const v=await googleDriveMetadata(token,'files/generateIds',{count:String(count),space:'drive',type:'files'},fetch);
 if(!Array.isArray(v.ids)||v.ids.length!==count||!v.ids.every(idOk))throw Error('Drive reservation unavailable.');
 return v.ids;
}
export async function hospitalTransfer(token:string,{folders,file}:HospitalMapping,input?:Pick<PilotFile,'sha'|'mime'|'name'>,trash=false,prepare=false){
 if(!pilotEnabled()||folders.length!==4||folders[0].name!=='Healthcare Network'||folders[1].name!=='Hospitals'||!/^WLM-HSP-\d{6,} — /.test(folders[2].name)||folders[3].name!==file.category||!['Logo','Hospital Photographs','Media','General Documents'].includes(file.category))throw Error('Invalid healthcare destination.');
 const ids=[...folders.map(f=>f.id),file.drive_id];
 if(new Set(ids).size!==5||ids.some(id=>!idOk(id)||id===ROOT||folderMap.some(x=>x[1]===id)))throw Error('Invalid mapping.');
 await hospitalPath(token,folders,!!input);
 const parent=folders[3].id;
 if(input){
  if(input.sha!==file.sha256||input.mime!==file.mime||input.name!==file.name)throw Error('File changed.');
  if(prepare)return;
 }
 const meta=await get(token,file.drive_id,fetch);
 if(meta.id!==file.drive_id||meta.name!==file.name||meta.driveId!==DRIVE||(!trash&&meta.trashed!==false)||meta.mimeType!==file.mime||meta.sha256Checksum!==file.sha256||Number(meta.size)!==Number(file.size_bytes)||!Array.isArray(meta.parents)||meta.parents.length!==1||meta.parents[0]!==parent)throw Error('File changed.');
 if(trash){
  if(input||file.category==='General Documents')throw Error('Retained file.');
  if(meta.trashed===true)return;
  if(meta.trashed!==false)throw Error('Unknown Drive state.');
  const response=await fetch('https://www.googleapis.com/drive/v3/files/'+file.drive_id+'?supportsAllDrives=true&fields=id,trashed',{
   method:'PATCH',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({trashed:true}),
   cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8000)});
  if(!response.ok)throw Error('Drive cleanup unavailable.');
  const result=await response.json();
  if(result.id!==file.drive_id||result.trashed!==true)throw Error('Drive cleanup incomplete.');
 }
}
export async function hospitalPath(token:string,folders:HospitalMapping['folders'],input:boolean){
 const root=await get(token,ROOT,fetch);
 if(!isFolder(root,ROOT)||String(root.name).toLowerCase()!=='welmity')throw Error('Root changed.');
 async function ensure(i:number){
  const {id,name,ready}=folders[i],parent=i?folders[i-1].id:ROOT;
  if(!ready){
   if(!input)throw Error('Incomplete destination.');
   const escaped=name.replaceAll('\\','\\\\').replaceAll("'","\\'");
   const v=await googleDriveMetadata(token,'files',{q:`'${parent}' in parents and trashed=false and name='${escaped}'`,driveId:DRIVE,corpora:'drive',supportsAllDrives:'true',includeItemsFromAllDrives:'true',pageSize:'2',fields:'nextPageToken,incompleteSearch,files(id)'},fetch);
   if(v.nextPageToken||v.incompleteSearch||!Array.isArray(v.files)||v.files.some(x=>x?.id!==id))throw Error('Ambiguous destination.');
   if(!v.files.length){
    const res=await fetch('https://www.googleapis.com/drive/v3/files?supportsAllDrives=true&fields=id',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({id,name,parents:[parent],mimeType:'application/vnd.google-apps.folder'}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8000)});
    await res.body?.cancel();if(!res.ok&&res.status!==409)throw Error('Provisioning unavailable.');
   }
  }
  const item=await get(token,id,fetch);
  if(!isFolder(item,id)||item.name!==name||!Array.isArray(item.parents)||item.parents.length!==1||item.parents[0]!==parent||input&&i===folders.length-1&&(item.capabilities as Record<string,unknown>)?.canAddChildren!==true)throw Error('Folder changed.');
 }
 if(folders.every(f=>f.ready))await Promise.all(folders.map((_,i)=>ensure(i)));
 else for(let i=0;i<folders.length;i++)await ensure(i);
}
export const pilotEnabled=()=>driveEnabled()&&process.env.WELMITY_GDRIVE_PILOT_ENABLED==='true'&&!!driveCredential();
const idOk=(v:unknown):v is string=>typeof v==='string'&&/^[a-zA-Z0-9_-]{10,160}$/.test(v);
export type PilotFile={name:string;mime:string;bytes:Buffer;sha:string;folderId:string;subfolderName?:string;subfolderId?:string};
export function validatePilotFile(v:unknown):PilotFile {if(!v||typeof v!=='object'||Array.isArray(v))throw Error('Invalid file.');const b=v as Record<string,unknown>;
 if(b.nonConfidential!==true||!['data,mime,name,nonConfidential','data,folderId,mime,name,nonConfidential','data,folderId,mime,name,nonConfidential,organization'].includes(Object.keys(b).sort().join(',')))throw Error('Confirm non-confidential pilot content.');
 if(typeof b.name!=='string'||! /^[A-Za-z0-9][A-Za-z0-9 ._()-]{0,119}$/.test(b.name)||b.name.includes('..'))throw Error('Use a simple file name (letters, numbers, spaces, dash, underscore).');
 if(typeof b.data!=='string'||b.data.length>Math.ceil(MAIL_INLINE_BYTES/3)*4||! /^[A-Za-z0-9+/]+={0,2}$/.test(b.data))throw Error('File is empty or too large.');
 const bytes=Buffer.from(b.data,'base64');if(!bytes.length||bytes.length>MAIL_INLINE_BYTES||bytes.toString('base64')!==b.data)throw Error('Invalid or oversized file.');
 const mime= b.mime;const name=b.name;const lower=name.toLowerCase();
 if(mime==='application/pdf'&&lower.endsWith('.pdf'))pdfEnvelope(bytes,0,bytes.length);
 else if(!(mime==='image/png'&&lower.endsWith('.png')&&bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))||mime==='image/jpeg'&&/\.jpe?g$/.test(lower)&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255))throw Error('Only PDF, PNG or JPEG matching the file signature is accepted.');
 const folderId=allowedFolder(b.folderId===undefined?PILOT_FOLDER:b.folderId).id;
 const subfolderName=b.organization===undefined?undefined:organizationName(folderId,b.organization);
 return {name,mime:mime as string,bytes,folderId,subfolderName,sha:createHash('sha256').update(bytes).digest('hex')};}
export async function readLimited(r:Request|Response,max:number){if(Number(r.headers.get('content-length')||0)>max)throw Error('Request too large.');if(!r.body)throw Error('Empty request.');const reader=r.body.getReader();const chunks:Uint8Array[]=[];let n=0;try{for(;;){const x=await reader.read();if(x.done)break;n+=x.value.byteLength;if(n>max)throw Error('Request too large.');chunks.push(x.value);}return Buffer.concat(chunks);}finally{await reader.cancel().catch(()=>{});}}
const fileFields='id,name,mimeType,parents,driveId,trashed,size,sha256Checksum,capabilities(canAddChildren,canDownload)';
export {writeBytes as writeReservedBytes};
const get=(token:string,id:string,request:typeof fetch)=>{if(!idOk(id))throw Error('Invalid Drive ID.');return googleDriveMetadata(token,`files/${id}`,{supportsAllDrives:'true',fields:fileFields},request);};
function isFolder(v:Record<string,unknown>,id:string){return v.id===id&&v.driveId===DRIVE&&v.trashed===false&&v.mimeType==='application/vnd.google-apps.folder';}
async function checkFolder(token:string,request:typeof fetch,write:boolean,folderId:string=PILOT_FOLDER){const expected=allowedFolder(folderId);const [root,folder]=await Promise.all([get(token,ROOT,request),get(token,expected.id,request)]);if(!isFolder(root,ROOT)||String(root.name).toLowerCase()!=='welmity'||!isFolder(folder,expected.id)||folder.name!==expected.name||!Array.isArray(folder.parents)||folder.parents.length!==1||folder.parents[0]!==ROOT)throw Error('Folder hierarchy changed.');if(write&&(!folder.capabilities||typeof folder.capabilities!=='object'||(folder.capabilities as Record<string,unknown>).canAddChildren!==true))throw Error('Drive write access unavailable.');}
export async function pilotToken(request:typeof fetch=fetch){if(!pilotEnabled())throw Error('Pilot disabled.');const c=driveCredential();if(!c)throw Error('Drive unavailable.');return getDriveToken(c,request,'https://www.googleapis.com/auth/drive');}
export async function reserveDriveId(token:string,request:typeof fetch=fetch,folderId:string=PILOT_FOLDER){await checkFolder(token,request,true,folderId);const v=await googleDriveMetadata(token,'files/generateIds',{count:'1',space:'drive',type:'files'},request);if(!Array.isArray(v.ids)||v.ids.length!==1||!idOk(v.ids[0]))throw Error('No Drive ID.');return v.ids[0];}
type Subfolder={subfolder_id?:string|null;subfolder_name?:string|null};
export type RegisteredFile={drive_id:string;mime:string;sha256:string;size_bytes:number;folder_id?:string}&Subfolder;
function actualParent(department:string,row:Subfolder){
 const f=allowedFolder(department);
 if(!row.subfolder_id&&!row.subfolder_name)return f.id;
 if(!idOk(row.subfolder_id)||!validOrganizationName(department,row.subfolder_name)||row.subfolder_id===ROOT||folderMap.some(x=>x[1]===row.subfolder_id))throw Error('Invalid organized destination.');
 return row.subfolder_id;
}
async function verifySubfolder(token:string,department:string,row:Subfolder,request:typeof fetch,write:boolean){
 const id=actualParent(department,row);if(id===department)return id;
 const v=await get(token,id,request);
 if(!isFolder(v,id)||v.name!==row.subfolder_name||!Array.isArray(v.parents)||v.parents.length!==1||v.parents[0]!==department)throw Error('Organized folder hierarchy changed.');
 if(write&&(!v.capabilities||typeof v.capabilities!=='object'||(v.capabilities as Record<string,unknown>).canAddChildren!==true))throw Error('Organized folder not writable.');
 return id;
}
// A durable reserved ID comes from the DB before any folder creation. Never create with a new ID on retry.
export async function ensureOrganizationFolder(token:string,department:string,name:string,id:string,request:typeof fetch=fetch){
 if(!organizationEnabled())throw Error('Organized storage disabled.');const row={subfolder_id:id,subfolder_name:name};actualParent(department,row);await checkFolder(token,request,true,department);
 const v=await googleDriveMetadata(token,'files',{q:`'${department}' in parents and trashed = false and mimeType = 'application/vnd.google-apps.folder' and name = '${name}'`,corpora:'drive',driveId:DRIVE,includeItemsFromAllDrives:'true',supportsAllDrives:'true',pageSize:'100',fields:'nextPageToken,incompleteSearch,files(id)'},request);
 if(v.incompleteSearch===true||v.nextPageToken||!Array.isArray(v.files)||v.files.length>1||v.files.some(x=>!x||typeof x!=='object'||x.id!==id))throw Error('Conflicting folder name; review Drive manually.');
 if(v.files.length===0){
  const r=await request('https://www.googleapis.com/drive/v3/files?'+new URLSearchParams({supportsAllDrives:'true',fields:'id'}),{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({id,name,mimeType:'application/vnd.google-apps.folder',parents:[department]}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000)});
  await r.body?.cancel();if(!r.ok&&r.status!==409)throw Error('Folder creation outcome unverified.');
 }
 return verifySubfolder(token,department,row,request,true);
}
function verifyMeta(v:Record<string,unknown>,row:RegisteredFile){if(v.id!==row.drive_id||v.driveId!==DRIVE||v.trashed!==false||!Array.isArray(v.parents)||v.parents.length!==1||v.parents[0]!==actualParent(row.folder_id??PILOT_FOLDER,row)||v.mimeType!==row.mime||Number(v.size)!==Number(row.size_bytes)||v.sha256Checksum!==row.sha256)throw Error('File metadata mismatch.');}
export async function writePilot(token:string,id:string,file:PilotFile,request:typeof fetch=fetch){if(!idOk(id))throw Error('Invalid Drive ID.');await checkFolder(token,request,true,file.folderId);const parent=await verifySubfolder(token,file.folderId,{subfolder_id:file.subfolderId,subfolder_name:file.subfolderName},request,true);await writeBytes(token,id,file,parent,request);await verifyRegistered(token,{drive_id:id,mime:file.mime,sha256:file.sha,size_bytes:file.bytes.length,folder_id:file.folderId,subfolder_id:file.subfolderId,subfolder_name:file.subfolderName},request);}
async function writeBytes(token:string,id:string,file:Pick<PilotFile,'name'|'mime'|'bytes'>,parent:string,request:typeof fetch){const boundary='welmity_'+randomUUID().replace(/-/g,'');const head=Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({id,name:file.name,mimeType:file.mime,parents:[parent]})}\r\n--${boundary}\r\nContent-Type: ${file.mime}\r\n\r\n`);const tail=Buffer.from(`\r\n--${boundary}--\r\n`);const res=await request('https://www.googleapis.com/upload/drive/v3/files?'+new URLSearchParams({uploadType:'multipart',supportsAllDrives:'true',fields:fileFields}),{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':`multipart/related; boundary=${boundary}`},body:new Uint8Array(Buffer.concat([head,file.bytes,tail])),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)});await res.body?.cancel();if(!res.ok&&res.status!==409)throw Error('Drive upload outcome unverified.');}
export async function verifyRegistered(token:string,row:RegisteredFile,request:typeof fetch=fetch){await checkFolder(token,request,false,row.folder_id??PILOT_FOLDER);await verifySubfolder(token,row.folder_id??PILOT_FOLDER,row,request,false);verifyMeta(await get(token,row.drive_id,request),row);}
// Metadata-only rename. Never trust browser-supplied Drive IDs or paths.
export function validatedRename(row:RegisteredFile&{name:string},stem:unknown){
 const ext=row.name.match(/\.(pdf|png|jpe?g)$/i)?.[0];
 if(!ext||typeof stem!=='string'||!stem.trim()||stem!==stem.trim())throw Error('Invalid file name.');
 const name=stem+ext;
 if(!/^[A-Za-z0-9][A-Za-z0-9 ._()-]{0,119}$/.test(name)||name.includes('..')||!(row.mime==='application/pdf'&&/^\.pdf$/i.test(ext)||row.mime==='image/png'&&/^\.png$/i.test(ext)||row.mime==='image/jpeg'&&/^\.jpe?g$/i.test(ext)))throw Error('Invalid file name or extension.');
 return name;
}
export async function renameRegistered(token:string,row:RegisteredFile&{name:string},stem:unknown,request:typeof fetch=fetch){
 if(!pilotEnabled())throw Error('Document storage disabled.');
 const name=validatedRename(row,stem),department=row.folder_id??PILOT_FOLDER;
 await checkFolder(token,request,false,department);await verifySubfolder(token,department,row,request,false);
 const before=await get(token,row.drive_id,request);verifyMeta(before,row);
 // A retry of the exact same desired name can recover from a previous ambiguous result.
 if(before.name===name)return name;
 if(before.name!==row.name)throw Error('Drive filename differs from the registry. Review the last rename before retrying.');
 const response=await request('https://www.googleapis.com/drive/v3/files/'+row.drive_id+'?'+new URLSearchParams({supportsAllDrives:'true',fields:fileFields}),{method:'PATCH',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({name}),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)});
 await response.body?.cancel().catch(()=>{});
 if(!response.ok)throw Error('Rename not verified.');
 const after=await get(token,row.drive_id,request);verifyMeta(after,row);
 if(after.name!==name)throw Error('Rename not verified.');
 return name;
}
// Moves only between approved public departments and verified, registered subfolders.
export type MoveDestination={folder_id:string;subfolder_id:string|null;subfolder_name:string|null};
export async function moveRegistered(token:string,row:RegisteredFile&{name:string},destination:MoveDestination,request:typeof fetch=fetch){
 if(!pilotEnabled()||!departmentEnabled())throw Error('Departmental storage disabled.');
 const source=row.folder_id??PILOT_FOLDER,target=destination.folder_id;
 await checkFolder(token,request,false,source);const oldParent=await verifySubfolder(token,source,row,request,false);
 await checkFolder(token,request,true,target);const newParent=await verifySubfolder(token,target,destination,request,true);
 const desired={...row,...destination};const before=await get(token,row.drive_id,request);
 if(before.name!==row.name)throw Error('File name changed.');
 // Recover a lost provider response without issuing another move.
 if(Array.isArray(before.parents)&&before.parents.length===1&&before.parents[0]===newParent){verifyMeta(before,desired);return destination;}
 verifyMeta(before,row);if(oldParent===newParent)return destination;
 const response=await request('https://www.googleapis.com/drive/v3/files/'+row.drive_id+'?'+new URLSearchParams({supportsAllDrives:'true',fields:fileFields,addParents:newParent,removeParents:oldParent}),{method:'PATCH',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:'{}',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)});
 await response.body?.cancel().catch(()=>{});if(!response.ok)throw Error('Move not verified.');
 const after=await get(token,row.drive_id,request);verifyMeta(after,desired);if(after.name!==row.name)throw Error('File name changed.');return destination;
}
// Explicit copies keep their own reserved Drive ID and registry reference.
export function registeredCopyName(row:RegisteredFile&{name:string}){
 const ext=row.name.match(/\.(pdf|png|jpe?g)$/i)?.[0];if(!ext)throw Error('Invalid source name.');
 const stem=('Copy of '+row.name.slice(0,-ext.length)).slice(0,120-ext.length).trimEnd();return validatedRename(row,stem);
}
export async function prepareRegisteredCopy(token:string,row:RegisteredFile&{name:string},destination:MoveDestination,request:typeof fetch=fetch){
 if(!pilotEnabled()||!departmentEnabled())throw Error('Departmental storage disabled.');
 const source=row.folder_id??PILOT_FOLDER;await checkFolder(token,request,false,source);await verifySubfolder(token,source,row,request,false);
 const meta=await get(token,row.drive_id,request);verifyMeta(meta,row);if(meta.name!==row.name)throw Error('Source name changed.');
 await checkFolder(token,request,true,destination.folder_id);await verifySubfolder(token,destination.folder_id,destination,request,true);

 return {name:registeredCopyName(row),mime:row.mime,source:row.drive_id,size:Number(row.size_bytes),sha:row.sha256,folderId:destination.folder_id,subfolderId:destination.subfolder_id??undefined,subfolderName:destination.subfolder_name??undefined};
}
export async function verifyNamedRegistered(token:string,row:RegisteredFile&{name:string},request:typeof fetch=fetch){await verifyRegistered(token,row,request);const meta=await get(token,row.drive_id,request);verifyMeta(meta,row);if(meta.name!==row.name)throw Error('Copy filename mismatch.');}
export async function writeRegisteredCopy(token:string,id:string,file:Awaited<ReturnType<typeof prepareRegisteredCopy>>,request:typeof fetch=fetch){
 if(!pilotEnabled()||!departmentEnabled())throw Error('Departmental storage disabled.');
 const parent=await uploadParent(token,file.folderId,file.subfolderId,file.subfolderName);
 const response=await request('https://www.googleapis.com/drive/v3/files/'+file.source+'/copy?supportsAllDrives=true&fields=id',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({id,name:file.name,parents:[parent]}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(16000)});
 await response.body?.cancel();if(!response.ok&&response.status!==409)throw Error('Drive copy unavailable.');
 const meta=await get(token,id,request);
 verifyMeta(meta,{drive_id:id,mime:file.mime,sha256:file.sha,size_bytes:file.size,folder_id:file.folderId,subfolder_id:file.subfolderId,subfolder_name:file.subfolderName});
 if(meta.name!==file.name)throw Error('Copy filename mismatch.');
}
export async function downloadPilot(token:string,row:RegisteredFile,request:typeof fetch=fetch){await verifyRegistered(token,row,request);return readBytes(token,row,request);}
async function readBytes(token:string,row:RegisteredFile,request:typeof fetch){const res=await request('https://www.googleapis.com/drive/v3/files/'+row.drive_id+'?supportsAllDrives=true&alt=media',{headers:{Authorization:'Bearer '+token},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)});if(!res.ok)throw Error('Download unavailable.');const bytes=await readLimited(res,Math.min(MAIL_INLINE_BYTES,Number(row.size_bytes)));if(bytes.length!==Number(row.size_bytes)||createHash('sha256').update(bytes).digest('hex')!==row.sha256)throw Error('File checksum changed.');return bytes;}
