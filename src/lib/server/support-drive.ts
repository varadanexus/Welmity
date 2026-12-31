import 'server-only';
import type {PoolClient} from 'pg';
import {hospitalDriveIds,hospitalPath,pilotToken,readLimited,writeReservedBytes} from '../admin/drive-documents';
import {DRIVE,ROOT,folderMap,googleDriveMetadata} from '../admin/drive-connectivity';
import {privateAccess} from '../admin/confidential-drive';
import {mimeFor,limit,type SupportFile} from '../support-types';
import {inspectSupport} from './support-inspect';
type Row=Record<string,any>;
type Run=(fn:(c:PoolClient)=>Promise<Row>)=>Promise<Row>;
export async function supportDrive(run:Run,session:string|null,b:Row){
 const op=String(b.task),input={ticket:b.ticket,rev:b.rev,membership:b.membership,file:b.file};
 if(!['list','download','preview','reserve','upload','remove'].includes(op)||!session&&!['list','download','preview'].includes(op))throw Error('Unavailable');
 const invoke=(action:string,extra:Row={})=>run(async c=>(await c.query('select welmity_admin.support_file($1,$2,$3::jsonb) as data',[session,action,JSON.stringify({...input,...extra})])).rows[0].data);
 if(op==='list'||op==='remove')return invoke(op);
 if(op==='reserve'){
  if(!Array.isArray(b.batch)||!b.batch.length||b.batch.length>5||b.confirmed!==true)throw Error('Invalid batch');
  const batch=b.batch.map((x:Row)=>{
   if(typeof x.name!=='string'||mimeFor(x.name)!==x.mime||!Number.isInteger(x.bytes)||x.bytes<1||x.bytes>limit||!/^[a-f0-9]{64}$/.test(x.digest))throw Error('Invalid attachment');
   return {name:x.name,mime:x.mime,bytes:x.bytes,digest:x.digest};
  });
  const existing=await invoke('list');if(existing.files.length+batch.length>5)throw Error('Limit');
  return invoke(op,{ids:await hospitalDriveIds(await pilotToken(),6+batch.length),batch});
 }
 const {folders,file:f}=await invoke(op),upload=op==='upload';
 const ids=[...folders.map((x:Row)=>x.id),f.drive_id];
 if(folders.length!==6||new Set(ids).size!==7||ids.some(id=>!/^[-\w]{10,160}$/.test(id)||id===ROOT||folderMap.some(x=>x[1]===id))||folders[0].name!=='Healthcare Network'||folders[1].name!=='Hospitals'||!/^WLM-HSP-\d{6,} — /.test(folders[2].name)||!['Communications','Restricted evidence','Institutional documents','Hospital media'].includes(folders[3].name)||folders[4].name!=='Request '+f.ticket||folders[5].name!=='Attachments')throw Error('Destination mismatch');
 const bytes=upload?Buffer.from(String(b.data),'base64'):null;
 if(bytes)inspectSupport(f,bytes);
 const token=await pilotToken(),parent=folders[5].id,name=f.id+'.'+f.name.split('.').pop().toLowerCase();
 await hospitalPath(token,folders,upload);await privateAccess(token,parent);
 if(bytes&&!f.uploaded)await writeReservedBytes(token,f.drive_id,{bytes,name,mime:f.mime},parent,fetch);
 const [meta]=await Promise.all([googleDriveMetadata(token,'files/'+f.drive_id,{supportsAllDrives:'true',fields:'id,name,driveId,trashed,mimeType,sha256Checksum,size,parents'},fetch),privateAccess(token,f.drive_id)]);
 if(meta.id!==f.drive_id||meta.driveId!==DRIVE||meta.trashed!==false||meta.name!==name||meta.mimeType!==f.mime||meta.sha256Checksum!==f.digest||Number(meta.size)!==f.bytes||!Array.isArray(meta.parents)||meta.parents.length!==1||meta.parents[0]!==parent)throw Error('File changed');
 if(upload)return invoke('finish');
 const res=await fetch(`https://www.googleapis.com/drive/v3/files/${f.drive_id}?supportsAllDrives=true&alt=media`,{headers:{Authorization:'Bearer '+token},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000)});
 if(!res.ok)throw Error('Unavailable');const raw=await readLimited(res,f.bytes),text=inspectSupport(f,raw);
 const current=await invoke('list');if(!current.files.some((x:SupportFile)=>x.id===f.id))throw Error('Access changed');
 if(op==='preview'&&f.mime.startsWith('application/')&&f.mime!=='application/pdf')return {text:text.trim()||'No readable text. Download to review in a protected viewer.'};
 return {data:raw.toString('base64')};
}