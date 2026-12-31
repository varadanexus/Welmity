import 'server-only';
import {createHash,randomUUID} from 'node:crypto';
import type {PoolClient} from 'pg';
import {PART,digestPart,hexDigest} from './file-digest';
import {readLimited} from './drive-documents';
import {inspectPart,type Scan} from './file-inspection';

export class TransferError extends Error{constructor(message:string,readonly status=400){super(message)}}
type Run=<T>(fn:(c:PoolClient)=>Promise<T>)=>Promise<T>;
const hash=(x:string|Buffer)=>createHash('sha256').update(x).digest('hex');
const endpoint='https://www.googleapis.com/upload/drive/v3/files';
export function part(b:Record<string,unknown>,name:string){
 const {data,size,offset,sha256}=b;
 const ext=name.split('.').pop()?.toLowerCase();
 const mime=ext==='pdf'?'application/pdf':ext==='png'?'image/png':ext==='jpg'||ext==='jpeg'?'image/jpeg':ext==='docx'?'application/vnd.openxmlformats-officedocument.wordprocessingml.document':ext==='xlsx'?'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':'';
 if(!mime)throw new TransferError('Unsupported format. Choose a listed file type.',415);
 if(typeof size!=='number'||!Number.isSafeInteger(size)||size<1||typeof offset!=='number'||!Number.isSafeInteger(offset)||offset<0||offset>=size||offset%PART||typeof data!=='string'||data.length>PART*4/3||typeof sha256!=='string'||!/^\w{64}$/.test(sha256)||/[^a-f0-9]/.test(sha256))throw new TransferError('Invalid transfer details. Refresh and reselect the non-empty original file.');
 const bytes=Buffer.from(data,'base64');
 if(bytes.length!==Math.min(PART,size-offset)||bytes.toString('base64')!==data)throw new TransferError('Incomplete chunk. Retry the original file.');
 const file={bytes,offset,size,mime,name,hash:sha256};
 if(!offset)inspectPart(file,{});
 return file;
}
export type Part=ReturnType<typeof part>;
async function google(token:string,url:string,method:string,headers:Record<string,string>,body?:BodyInit){
 if(!url.startsWith(endpoint+'?'))throw new TransferError('Invalid Drive session.',502);
 const res=await fetch(url,{method,headers:{Authorization:'Bearer '+token,...headers},body,redirect:'manual',cache:'no-store',signal:AbortSignal.timeout(18000)}).catch(()=>{throw new TransferError('Drive connection interrupted. Retry the same file.',503)});
 if(!res.ok&&![308,404,410,409].includes(res.status)){
  const reason=(await res.json().catch(()=>null))?.error?.errors?.[0]?.reason;
  throw new TransferError(reason==='storageQuotaExceeded'?'Drive storage is full.':res.status===429||/rateLimit|dailyLimit/i.test(reason)?'Drive quota reached. Retry later.':res.status===403?'Drive refused this write. Check folder access and upload quota.':res.status===413?'Drive rejected the file size.':`Drive upload failed (HTTP ${res.status}). Retry the original file.`,res.status===429?429:502);
 }
 await res.body?.cancel();return res;
}
// No connection is held during a provider call. The lease serializes requests
// even on different function instances. Persist intent before each PUT.
export async function sendPart(run:Run,token:string,id:string,parent:string,name:string,f:Part){
 const binding=hash(JSON.stringify([parent,name,f.mime,f.size,f.hash])),lease=randomUUID();
 const row=await run(async c=>(await c.query(`insert into welmity_admin.drive_ranges as r(object_id,binding,lease,locked_until)
 values($1,$2,$3,now()+interval '65 seconds') on conflict(object_id) do update set lease=$3,locked_until=excluded.locked_until
 where r.binding=$2 and (r.lease is null or r.locked_until<now()) returning *`,[id,binding,lease])).rows[0]);
 if(!row)throw new TransferError('Upload is busy or details changed. Retry the original file in a minute.',409);
 async function save(sql:string,args:unknown[]=[]){
  const n=await run(async c=>(await c.query('update welmity_admin.drive_ranges set '+sql+' where object_id=$1 and lease=$2',[id,lease,...args])).rowCount);
  if(!n)throw new TransferError('Upload session changed. Retry.',409);
 }
 const reset=async()=>{await save("location=null,position_bytes=0,scan='{}',pending_hash=null");throw new TransferError('Drive session expired. Retry to restart the original file.',409)};
 try{
  const start=Number(row.position_bytes),end=start+f.bytes.length;
  if(start===f.size)return start;
  if(start!==f.offset)return start;
  const scan:Scan=row.scan;
  inspectPart(f,scan);
  scan.words=digestPart(f.bytes,start,end===f.size,scan.words);
  if(end===f.size&&hexDigest(scan.words)!==f.hash)throw new TransferError('SHA-256 mismatch. Reselect the unchanged original file.');
  const pending=hash(f.bytes);
  if(row.pending_hash&&row.pending_hash!==pending)throw new TransferError('The interrupted chunk changed. Use the original file.',409);
  let url:string=row.location,accepted=start;
  if(!url){
   const init=await google(token,endpoint+'?uploadType=resumable&supportsAllDrives=true&fields=id','POST',{'Content-Type':'application/json','X-Upload-Content-Type':f.mime,'X-Upload-Content-Length':String(f.size)},JSON.stringify({id,name,parents:[parent],mimeType:f.mime}));
   if(init.status===409)return f.size; // caller must independently verify the reserved object
   url=init.headers.get('location')??'';
   if(!init.ok||!url.startsWith(endpoint+'?'))throw new TransferError('Drive did not issue a valid upload session.',502);
   await save('location=$3,started=now()',[url]);
  }
  async function put(pos?:number){
   const res=await google(token,url,'PUT',{'Content-Type':f.mime,'Content-Range':pos===undefined?`bytes */${f.size}`:`bytes ${pos}-${end-1}/${f.size}`},pos===undefined?new Uint8Array():new Uint8Array(f.bytes.subarray(pos-start)));
   if(res.status===404||res.status===410)return reset();
   if(res.ok||res.status===409)return f.size;
   const range=res.headers.get('range');return range?Number(/^bytes=0-(\d+)$/.exec(range)?.[1])+1:0;
  }
  if(row.pending_hash)accepted=await put();
  if(accepted>=start&&accepted<end){await save('pending_hash=$3',[pending]);accepted=await put(accepted)}
  if(accepted!==end)throw new TransferError('Drive did not confirm the full chunk. Retry to resume.',503);
  await save('position_bytes=$3,scan=$4::jsonb,pending_hash=null,location=case when $5 then null else location end',[end,end===f.size?{}:scan,end===f.size]);
  return end;
 }finally{await save('lease=null,locked_until=null')}
}

export async function readPart(token:string,id:string,size:number,digest:string,offset=0){
 if(!Number.isSafeInteger(offset)||offset<0||offset%PART||offset>=size)throw new TransferError('Invalid download range.');
 const end=Math.min(offset+PART,size);
 const r=await fetch(`https://www.googleapis.com/drive/v3/files/${id}?alt=media&supportsAllDrives=true`,{headers:{Authorization:'Bearer '+token,Range:`bytes=${offset}-${end-1}`},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(16000)});
 if(!(r.status===206&&r.headers.get('content-range')===`bytes ${offset}-${end-1}/${size}`||r.status===200&&!offset&&end===size)){await r.body?.cancel();throw new TransferError('Drive refused the requested range.',502)}
 const bytes=await readLimited(r,PART);
 if(bytes.length!==end-offset||size<=PART&&hash(bytes)!==digest)throw new TransferError('Drive returned incomplete or changed content.',502);
 return {bytes,size,digest};
}