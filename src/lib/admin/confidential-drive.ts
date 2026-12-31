import 'server-only';
import {createHash} from 'node:crypto';
import {DRIVE,ROOT,googleDriveMetadata} from './drive-connectivity';
import {MAX_BYTES,readLimited,writeReservedBytes} from './drive-documents';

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
async function privateAccess(token:string,id:string){
 const p=await googleDriveMetadata(token,`files/${id}/permissions`,{supportsAllDrives:'true',fields:'nextPageToken,permissions(type,deleted)',pageSize:'100'},fetch);
 if(p.nextPageToken||!Array.isArray(p.permissions)||!p.permissions.length||p.permissions.some(x=>x.type!=='user'||x.deleted))throw Error('Review Drive membership');
}
async function pinned(token:string,parent:string,name:string){
 const r=await googleDriveMetadata(token,'files',{q:`'${parent}' in parents and trashed=false and name='${name}'`,corpora:'drive',driveId:DRIVE,includeItemsFromAllDrives:'true',supportsAllDrives:'true',fields:`nextPageToken,incompleteSearch,files(${fields})`,pageSize:'2'},fetch);
 if(r.incompleteSearch||r.nextPageToken||!Array.isArray(r.files)||r.files.length!==1||sha(r.files[0].id)!==pins[name])throw Error('Folder unavailable');
 const v=r.files[0];verify(v,v.id,name,folder,parent);return String(v.id);
}
const ref=(kind:string,id:string)=>`WLM-${kind}-${String(id).padStart(6,'0')}`;
export async function transfer(token:string,o:ObjectRow,upload?:Buffer){
 if(!valid(o.drive_object)||!valid(o.folder_object))throw Error('Invalid binding');
 const area=['Agreement','MoU','NDA','Commercial agreement'].includes(o.category)?'Hospital Agreements':o.category==='Accreditation evidence'?'Hospital Accreditation Evidence':['Hospital licence','Legal document'].includes(o.category)?'Hospital Legal Documents':'Hospital Documents';
 const parent=await pinned(token,await pinned(token,ROOT,'Confidential Documents'),area);
 const doc=ref('DOC',o.document),name=[ref('HSP',o.hospital_number),o.agreement?ref('AGR',o.agreement):o.partnership?ref('PT',o.partnership):'',doc].filter(Boolean).join(' · ');
 const file=`${doc}-V${o.version}.${o.filename.split('.').pop()!.toLowerCase()}`;
 const get=async(id:string)=>await googleDriveMetadata(token,'files/'+id,{supportsAllDrives:'true',fields},fetch) as unknown as FileInfo;
 if(upload&&o.version===1){
  await privateAccess(token,parent);
  const r=await fetch('https://www.googleapis.com/drive/v3/files?supportsAllDrives=true&fields=id',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({id:o.folder_object,name,parents:[parent],mimeType:folder}),redirect:'error',signal:AbortSignal.timeout(6000)});
  await r.body?.cancel();if(!r.ok&&r.status!==409)throw Error('Folder unavailable');
 }
 const [f]=await Promise.all([get(o.folder_object),privateAccess(token,o.folder_object)]);
 verify(f,o.folder_object,name,folder,parent);
 if(upload)await writeReservedBytes(token,o.drive_object,{name:file,mime:o.mime,bytes:upload},o.folder_object,fetch);
 const [meta]=await Promise.all([get(o.drive_object),privateAccess(token,o.drive_object)]);
 verify(meta,o.drive_object,file,o.mime,o.folder_object);
 if(meta.sha256Checksum!==o.sha256||Number(meta.size)!==o.bytes)throw Error('Checksum mismatch');
 const response=await fetch(`https://www.googleapis.com/drive/v3/files/${o.drive_object}?alt=media&supportsAllDrives=true`,{headers:{Authorization:'Bearer '+token},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)});
 if(!response.ok)throw Error('Unavailable');
 const bytes=await readLimited(response,MAX_BYTES);
 if(bytes.length!==o.bytes||sha(bytes)!==o.sha256)throw Error('Integrity mismatch');
 return bytes;
}

export function parseUpload(b:Record<string,unknown>,fail:(n:number,s:string)=>never){
 const name=String(b.filename??'');
 if(!/^[\p{L}\p{N}][\p{L}\p{N} ._()\-]{0,152}\.(pdf|jpe?g|png|docx|xlsx)$/iu.test(name)||name.includes('..'))return fail(400,'Use a simple PDF, JPEG, PNG, DOCX or XLSX filename.');
 if(typeof b.data!=='string'||b.data.length>Math.ceil(MAX_BYTES/3)*4)return fail(413,'Select a file up to 2 MiB.');
 const bytes=Buffer.from(b.data,'base64'),ext=name.split('.').pop()!.toLowerCase();
 if(!bytes.length||bytes.length>MAX_BYTES||bytes.toString('base64')!==b.data)return fail(400,'File is empty, invalid or exceeds 2 MiB.');
 let mime='';
 if(ext==='pdf'){
  const pdf=bytes.toString('latin1');
  if(/^%PDF-[12]\.\d/.test(pdf)&&pdf.trimEnd().endsWith('%%EOF')&&pdf.includes('startxref')&&!/\/(?:JS|JavaScript|Launch|OpenAction|EmbeddedFile|RichMedia|Encrypt)\b/i.test(pdf))mime='application/pdf';
 }
 if(ext==='png'&&bytes.subarray(0,8).toString('hex')==='89504e470d0a1a0a'&&bytes.subarray(12,16).toString()==='IHDR')mime='image/png';
 if(['jpg','jpeg'].includes(ext)&&bytes.subarray(0,3).toString('hex')==='ffd8ff'&&bytes.subarray(-2).toString('hex')==='ffd9')mime='image/jpeg';
 if((ext==='docx'||ext==='xlsx')&&office(bytes,ext))mime='application/vnd.openxmlformats-officedocument.'+(ext==='docx'?'wordprocessingml.document':'spreadsheetml.sheet');
 if(!mime)return fail(400,'File content does not match its extension, or the Office file is protected, oversized or contains macros.');
 return {name,mime,bytes,hash:sha(bytes)};
}
// Inspect bounded ZIP directory entries without extracting untrusted attachments.
function office(b:Buffer,ext:string){
 const end=b.length-22;
 if(end<30||b.readUInt32LE(0)!==0x04034b50||b.readUInt32LE(end)!==0x06054b50)return false;
 const entries=b.readUInt16LE(end+10),names=new Set<string>();let p=b.readUInt32LE(end+16),total=0;
 if(entries>2048)return false;
 for(let i=0;i<entries;i++){
  if(p+46>end||b.readUInt32LE(p)!==0x02014b50||b.readUInt16LE(p+8)&1)return false;
  total+=b.readUInt32LE(p+24);const len=b.readUInt16LE(p+28),name=b.toString('utf8',p+46,p+46+len),local=b.readUInt32LE(p+42);
  if(total>32*1024*1024||local+30>p||b.readUInt32LE(local)!==0x04034b50||b.toString('utf8',local+30,local+30+len)!==name||names.has(name)||/vbaProject|\.\.|^\/|\\/i.test(name))return false;
  names.add(name);p+=46+len+b.readUInt16LE(p+30)+b.readUInt16LE(p+32);
 }
 return p===end&&names.has('[Content_Types].xml')&&names.has(ext==='docx'?'word/document.xml':'xl/workbook.xml');
}