import {PART,fileDigest,digestPart,hexDigest} from '../../lib/admin/file-digest';
type Body=Record<string,unknown>;
const endpoint='/api/welmity-admin';
export async function uploadFile(file:File,body:Body,signal:AbortSignal,selector='',progress?:(n:number)=>void){
 const sha256=await fileDigest(file,signal,n=>progress?.(Math.round(n*15)));
 let offset=0;
 while(offset<file.size){
  signal.throwIfAborted();
  const bytes=new Uint8Array(await file.slice(offset,offset+PART).arrayBuffer());
  let raw='';for(let i=0;i<bytes.length;i+=8192)raw+=String.fromCharCode(...bytes.subarray(i,i+8192));
  const response=await fetch(endpoint+(selector?'?'+selector+'=1':''),{method:'POST',signal,cache:'no-store',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,data:btoa(raw),size:file.size,offset,sha256})}).catch(()=>{throw Error(signal.aborted?'Upload cancelled.':'Connection interrupted. Retry the original file to resume.')});
  if(response.status===401||response.status===403)window.dispatchEvent(new Event('ems:denied'));
  const v=await response.clone().json().catch(()=>null);
  if(!response.ok||!v)throw Object.assign(Error(v?.error||`Transfer interrupted (HTTP ${response.status}). Check the register before retrying.`),{status:response.status});
  if(v.next===undefined){progress?.(100);return response}
  if(!Number.isSafeInteger(v.next)||v.next<=offset||v.next>=file.size||v.next%PART)throw Error('Invalid resume position. Retry the original file.');
  offset=v.next;progress?.(15+Math.floor(84*offset/file.size));
 }
 throw Error('Empty file.');
}
export async function downloadRanges(request:(offset:number)=>Promise<{bytes:Uint8Array<ArrayBuffer>;size:number;digest:string}>,type:string){
 let offset=0,total=0,digest='',state:number[]|undefined;
 const parts:Blob[]=[];
 do{
  const r=await request(offset);
  if(offset&&(r.size!==total||r.digest!==digest)||!Number.isSafeInteger(r.size)||r.size<=offset||r.bytes.length!==Math.min(PART,r.size-offset))throw Error('Download changed or incomplete. Reopen the file.');
  total=r.size;digest=r.digest;state=digestPart(r.bytes,offset,offset+r.bytes.length===total,state);
  parts.push(new Blob([r.bytes]));offset+=r.bytes.length;
 }while(offset<total);
 if(hexDigest(state)!==digest)throw Error('Download SHA-256 mismatch. File not released.');
 return new Blob(parts,{type});
}
export async function documentFetch(url:string,init:RequestInit){
 const first=await fetch(url,init);
 if(!first.ok||!first.headers.has('x-file-size'))return first;
 const blob=await downloadRanges(async offset=>{
  const headers=new Headers(init.headers);headers.set('x-file-offset',String(offset));
  const res=offset?await fetch(url,{...init,headers}):first;
  if(!res.ok)throw Error('Download interrupted. Check access and retry.');
  return {bytes:new Uint8Array(await res.arrayBuffer()),size:Number(res.headers.get('x-file-size')),digest:res.headers.get('x-file-digest')??''};
 },'application/octet-stream');
 const headers=new Headers(first.headers);headers.delete('content-encoding');headers.set('content-length',String(blob.size));
 return new Response(blob,{headers});
}