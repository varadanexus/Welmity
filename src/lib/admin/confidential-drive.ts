import 'server-only';
import {createHash} from 'node:crypto';
import {DRIVE,ROOT,googleDriveMetadata} from './drive-connectivity';
import {part} from './drive-ranges';

const folder='application/vnd.google-apps.folder';
const pins:Record<string,string>={
 'Confidential Documents':'414fcba8dc41ccf122a1eec88b00e0e2ff0a4787c81b3697ab99ef0171167f75',
 'Hospital Legal Documents':'3e2a44e2d27e184fcd856923d6b646f0c2d7ca0ad1154c4d39f9ee1955205b96',
 'Hospital Accreditation Evidence':'2b2ff83a95f4269ae03d7a0f8cd63443b3e1729448ef36bf705a743cea69c08a',
 'Hospital Agreements':'f0e835b8c83943217d30a95831b5ad56b866806fe7ac4ba00bb8b31da12ef0a7',
 'Hospital Documents':'15cd5bb6bc93b89542fe22553637fc16848457bffe17b06e7f12537a58d8d1f1'
};
export const sha=(bytes:Buffer|string)=>createHash('sha256').update(bytes).digest('hex');
type ObjectRow={folder_object:string;drive_object:string;hospital_number:string;agreement:string|null;partnership:string|null;document:string;version:number;category:string;bytes:number;mime:string;sha256:string;filename:string};
type FileInfo={id:string;driveId:string;parents:string[];mimeType:string;name:string;trashed:boolean;size?:string;sha256Checksum?:string};
const fields='id,driveId,parents,mimeType,name,trashed,size,sha256Checksum';
const valid=(id:string)=>/^[A-Za-z0-9_-]{10,200}$/.test(id);
function verify(v:FileInfo,id:string,name:string,mime:string,parent:string){
 if(!valid(id)||v.id!==id||v.driveId!==DRIVE||v.name!==name||v.mimeType!==mime||v.trashed!==false||v.parents?.length!==1||v.parents[0]!==parent)throw Error('Binding mismatch');
}
export async function privateAccess(token:string,id:string){
 const p=await googleDriveMetadata(token,`files/${id}/permissions`,{supportsAllDrives:'true',fields:'nextPageToken,permissions(type,deleted)',pageSize:'100'},fetch);
 if(p.nextPageToken||!Array.isArray(p.permissions)||!p.permissions.length||p.permissions.some(x=>x.type!=='user'||x.deleted))throw Error('Review Drive membership');
}
async function pinned(token:string,parent:string,name:string){
 const r=await googleDriveMetadata(token,'files',{q:`'${parent}' in parents and trashed=false and name='${name}'`,corpora:'drive',driveId:DRIVE,includeItemsFromAllDrives:'true',supportsAllDrives:'true',fields:`nextPageToken,incompleteSearch,files(${fields})`,pageSize:'2'},fetch);
 if(r.incompleteSearch||r.nextPageToken||!Array.isArray(r.files)||r.files.length!==1||sha(r.files[0].id)!==pins[name])throw Error('Folder unavailable');
 const v=r.files[0];verify(v,v.id,name,folder,parent);return String(v.id);
}
const ref=(kind:string,id:string)=>`WLM-${kind}-${String(id).padStart(6,'0')}`;
export async function transfer(token:string,o:ObjectRow,upload?:boolean,doctorNumber?:string){
 if(!valid(o.drive_object)||!valid(o.folder_object))throw Error('Invalid binding');
 const area=['Agreement','MoU','NDA','Commercial agreement'].includes(o.category)?'Hospital Agreements':o.category==='Accreditation evidence'?'Hospital Accreditation Evidence':['Hospital licence','Legal document'].includes(o.category)?'Hospital Legal Documents':'Hospital Documents';
 const root=await pinned(token,ROOT,'Confidential Documents');
 const parent=doctorNumber?root:await pinned(token,root,area);
 const doc=ref(doctorNumber?'DRF':'DOC',o.document),name=doctorNumber?`${ref('DR',doctorNumber)} · ${doc}`:[ref('HSP',o.hospital_number),o.agreement?ref('AGR',o.agreement):o.partnership?ref('PT',o.partnership):'',doc].filter(Boolean).join(' · ');
 const file=`${doc}-V${o.version}.${o.filename.split('.').pop()!.toLowerCase()}`;
 const get=async(id:string)=>await googleDriveMetadata(token,'files/'+id,{supportsAllDrives:'true',fields},fetch) as unknown as FileInfo;
 if(upload&&o.version===1){
  await privateAccess(token,parent);
  const r=await fetch('https://www.googleapis.com/drive/v3/files?supportsAllDrives=true&fields=id',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({id:o.folder_object,name,parents:[parent],mimeType:folder}),redirect:'error',signal:AbortSignal.timeout(6000)});
  await r.body?.cancel();if(!r.ok&&r.status!==409)throw Error('Folder unavailable');
 }
 const [f]=await Promise.all([get(o.folder_object),privateAccess(token,o.folder_object)]);
 verify(f,o.folder_object,name,folder,parent);
 if(upload)return file;
 const [meta]=await Promise.all([get(o.drive_object),privateAccess(token,o.drive_object)]);
 verify(meta,o.drive_object,file,o.mime,o.folder_object);
 if(meta.sha256Checksum!==o.sha256||Number(meta.size)!==Number(o.bytes))throw Error('Checksum mismatch');
 return file;
}
export function parseUpload(b:Record<string,unknown>,fail:(n:number,s:string)=>never){
 const name=String(b.filename??'');
 if(!/^[\p{L}\p{N}][\p{L}\p{N} ._()\-]{0,152}\.(pdf|jpe?g|png|docx|xlsx)$/iu.test(name)||name.includes('..'))return fail(400,'Use a simple PDF, JPEG, PNG, DOCX or XLSX filename.');
 return part(b,name);
}
