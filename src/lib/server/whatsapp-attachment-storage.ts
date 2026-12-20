import {randomUUID} from 'node:crypto';
import {transaction} from '../admin/db';
import {DRIVE,folderMap,driveEnabled,driveCredential,getDriveToken,googleDriveMetadata} from '../admin/drive-connectivity';
import {openInboxText,sealInboxText} from './whatsapp-live-inbox-crypto';
import {ATTACHMENT_MAX,boundedBytes,decryptAttachment,encryptAttachment,fetchTwilioAttachment,validMime} from './whatsapp-attachment-crypto';
export const ATTACHMENT_ROOT='1nijn1wTl2cI43vfgasApzUEBkw5cQyKD';
const WA_ROOT=folderMap.find(f=>f[0]==='WhatsApp')![1];
const folderMime='application/vnd.google-apps.folder';
const fileMime='application/octet-stream';
const fields='id,name,mimeType,parents,driveId,trashed,size,sha256Checksum,capabilities(canAddChildren,canDownload)';
const idOk=(id:unknown):id is string=>typeof id==='string'&&/^[A-Za-z0-9_-]{10,160}$/.test(id);
export const attachmentsEnabled=()=>process.env.WELMITY_WHATSAPP_ATTACHMENTS_ENABLED==='true'&&process.env.WELMITY_WHATSAPP_INBOX_CAPTURE==='true'&&driveEnabled();
type Row={id:string;message_sid:string;media_sid:string;mime:string;conversation_id:string;occurred_at:Date;drive_id:string|null;drive_parent:string|null;cipher_sha:string|null;wrapped_key:string|null;key_fingerprint:string|null;size_bytes:number|null};
async function token(){
 if(!attachmentsEnabled())throw Error('Attachments disabled');
 const c=driveCredential();if(!c)throw Error('Drive unavailable');
 return getDriveToken(c,fetch,'https://www.googleapis.com/auth/drive');
}
async function driveMeta(t:string,id:string){
 if(!idOk(id))throw Error('Invalid Drive ID');
 const r=await fetch('https://www.googleapis.com/drive/v3/files/'+id+'?'+new URLSearchParams({supportsAllDrives:'true',fields}),{headers:{Authorization:'Bearer '+t},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(5000)});
 if(r.status===404){await r.body?.cancel();return null;}
 return JSON.parse((await boundedBytes(r,65536)).toString()) as Record<string,unknown>;
}
function verifyFolder(v:Record<string,unknown>|null,id:string,parent:string,name:string,write:boolean){
 if(!v||v.id!==id||v.driveId!==DRIVE||v.trashed!==false||v.mimeType!==folderMime||v.name!==name||!Array.isArray(v.parents)||v.parents.length!==1||v.parents[0]!==parent||write&&(v.capabilities as Record<string,unknown>|undefined)?.canAddChildren!==true)throw Error('Drive hierarchy unavailable');
}
async function genId(t:string){
 const v=await googleDriveMetadata(t,'files/generateIds',{count:'1',space:'drive',type:'files'},fetch);
 if(!Array.isArray(v.ids)||v.ids.length!==1||!idOk(v.ids[0]))throw Error('Drive reservation unavailable');
 return v.ids[0];
}
async function folder(t:string,path:string,parent:string,name:string){
 const candidate=await genId(t);
 const id=await transaction(async c=>(await c.query('select welmity_admin.whatsapp_attachment_folder($1,$2,$3) as id',[path,candidate,parent])).rows[0]?.id);
 if(!idOk(id))throw Error('Drive folder reservation unavailable');
 let v=await driveMeta(t,id);
 if(!v){
  const list=await googleDriveMetadata(t,'files',{q:"'"+parent+"' in parents and trashed = false and name = '"+name+"'",corpora:'drive',driveId:DRIVE,includeItemsFromAllDrives:'true',supportsAllDrives:'true',fields:'nextPageToken,incompleteSearch,files(id)'},fetch);
  if(list.incompleteSearch||list.nextPageToken||!Array.isArray(list.files)||list.files.some(x=>!x||x.id!==id))throw Error('Drive folder conflict');
  const r=await fetch('https://www.googleapis.com/drive/v3/files?supportsAllDrives=true',{method:'POST',headers:{Authorization:'Bearer '+t,'Content-Type':'application/json'},body:JSON.stringify({id,name,mimeType:folderMime,parents:[parent]}),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(5000)});
  await r.body?.cancel();if(!r.ok&&r.status!==409)throw Error('Drive folder creation unavailable');
  v=await driveMeta(t,id);
 }
 verifyFolder(v,id,parent,name,true);return id;
}
async function organizedParent(t:string,row:Row){
 verifyFolder(await driveMeta(t,ATTACHMENT_ROOT),ATTACHMENT_ROOT,WA_ROOT,'Inbound Attachments',true);
 if(!/^[0-9a-f-]{36}$/.test(row.conversation_id))throw Error('Invalid conversation');
 const date=new Date(row.occurred_at);
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit'}).formatToParts(date);
 const y=parts.find(p=>p.type==='year')!.value,m=parts.find(p=>p.type==='month')!.value;
 const year=await folder(t,y,ATTACHMENT_ROOT,y);
 const month=await folder(t,y+'/'+m,year,m);
 return folder(t,y+'/'+m+'/'+row.conversation_id,month,row.conversation_id);
}
function verifyFile(v:Record<string,unknown>|null,id:string,parent:string,sha:string,size:number,name:string){
 if(!v||v.id!==id||v.driveId!==DRIVE||v.name!==name||v.trashed!==false||v.mimeType!==fileMime||v.sha256Checksum!==sha||Number(v.size)!==size+28||!Array.isArray(v.parents)||v.parents.length!==1||v.parents[0]!==parent)throw Error('Drive file integrity');
}
function provider(row:Row){
 if(!validMime(row.mime))throw Error('unsupported');
 return fetchTwilioAttachment(process.env.WELMITY_TWILIO_ACCOUNT_SID?.trim()??'',process.env.WELMITY_TWILIO_API_KEY_SID?.trim()??'',process.env.WELMITY_TWILIO_API_KEY_SECRET?.trim()??'',row.message_sid,row.media_sid,row.mime);
}
export async function storeAttachment(id:string){
 if(!attachmentsEnabled())return;
 const lease=randomUUID();
 let row:Row|undefined;
 try{
  row=await transaction(async c=>(await c.query('select * from welmity_admin.whatsapp_attachment_claim($1,$2)',[id,lease])).rows[0]);
  if(!row)return;
  if(!validMime(row.mime))throw Error('unsupported');
  const t=await token(),name='WA-'+row.id+'.enc';
  if(row.drive_id&&row.drive_parent&&row.cipher_sha&&row.wrapped_key&&row.size_bytes){
   const existing=await driveMeta(t,row.drive_id);
   if(existing){verifyFile(existing,row.drive_id,row.drive_parent,row.cipher_sha,row.size_bytes,name);
    await transaction(c=>c.query('select welmity_admin.whatsapp_attachment_finish($1,$2,$3)',[id,lease,'ready']));return;}
  }
  const bytes=await provider(row);
  const parent=await organizedParent(t,row);
  if(row.drive_parent&&row.drive_parent!==parent)throw Error('Drive parent changed');
  const driveId=row.drive_id??await genId(t);
  // Retry exactly the same encrypted bytes for a previously reserved Drive ID.
  // If Twilio content changed, never upload different bytes under that reservation.
  const previous=row.wrapped_key&&row.key_fingerprint?openInboxText(row.id,row.wrapped_key,row.key_fingerprint):undefined;
  const sealed=encryptAttachment(row.id,row.mime,bytes,previous);
  if(row.cipher_sha&&sealed.sha!==row.cipher_sha)throw Error('Prior reservation differs');
  const wrapped=previous?{ciphertext:row.wrapped_key!,fingerprint:row.key_fingerprint!}:sealInboxText(row.id,sealed.material);
  const reserved=await transaction(async c=>(await c.query('select welmity_admin.whatsapp_attachment_reserve($1,$2,$3,$4,$5,$6,$7,$8) as ok',[id,lease,driveId,parent,sealed.sha,wrapped.ciphertext,wrapped.fingerprint,bytes.length])).rows[0]?.ok);
  if(reserved!==true)throw Error('Reservation unavailable');
  const boundary='welmity_'+randomUUID().replaceAll('-','');
  const body=Buffer.concat([Buffer.from('--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+JSON.stringify({id:driveId,name,mimeType:fileMime,parents:[parent]})+'\r\n--'+boundary+'\r\nContent-Type: application/octet-stream\r\n\r\n'),sealed.payload,Buffer.from('\r\n--'+boundary+'--\r\n')]);
  const r=await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true',{method:'POST',headers:{Authorization:'Bearer '+t,'Content-Type':'multipart/related; boundary='+boundary},body:new Uint8Array(body),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(12000)});
  await r.body?.cancel();if(!r.ok&&r.status!==409)throw Error('Drive upload unavailable');
  verifyFile(await driveMeta(t,driveId),driveId,parent,sealed.sha,bytes.length,name);
  await transaction(c=>c.query('select welmity_admin.whatsapp_attachment_finish($1,$2,$3)',[id,lease,'ready']));
 }catch(e){
  if(row)await transaction(c=>c.query('select welmity_admin.whatsapp_attachment_finish($1,$2,$3)',[id,lease,e instanceof Error&&['unsupported','oversize'].includes(e.message)?'unsupported':'failed'])).catch(()=>{});
 }
}
export async function readAttachment(row:Row){
 if(!validMime(row.mime)||!row.drive_id||!row.drive_parent||!row.cipher_sha||!row.wrapped_key||!row.key_fingerprint||!row.size_bytes)throw Error('Attachment unavailable');
 const t=await token(),id=row.drive_id;
 verifyFile(await driveMeta(t,id),id,row.drive_parent,row.cipher_sha,row.size_bytes,'WA-'+row.id+'.enc');
 const r=await fetch('https://www.googleapis.com/drive/v3/files/'+id+'?alt=media&supportsAllDrives=true',{headers:{Authorization:'Bearer '+t},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000)});
 const payload=await boundedBytes(r,ATTACHMENT_MAX+28);
 return decryptAttachment(row.id,row.mime,payload,openInboxText(row.id,row.wrapped_key,row.key_fingerprint).split(".")[0],row.cipher_sha,row.size_bytes);
}
