'use client';
import {useEffect,useRef,useState} from 'react';
import {externalFiles,fileBody,FileInfo,type Payload} from '@/components/portal/support-files';
import {formats,mimeFor,limit,type SupportFile} from '@/lib/support-types';
import type {Portal} from './use-portal';
type Batch={files:SupportFile[];pending?:boolean;error?:string;progress?:Record<string,number>;local?:Record<string,File>;loaded?:boolean;hidden?:boolean};
async function describe(file:File){
 const mime=mimeFor(file.name);
 if(!file.size||file.size>limit||file.type&&file.type!=='application/octet-stream'&&file.type!==mime)throw Error('Check file size, extension and type.');
 const hash=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());
 return {name:file.name,bytes:file.size,mime,digest:Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('')};
}
async function upload(file:File,body:Payload,signal:AbortSignal,progress:(n:number)=>void){
 let raw='';const bytes=new Uint8Array(await file.arrayBuffer());
 for(let i=0;i<bytes.length;i+=8192)raw+=String.fromCharCode(...bytes.subarray(i,i+8192));
 return new Promise<Payload>((resolve,reject)=>{
  if(signal.aborted)return reject();const xhr=new XMLHttpRequest();xhr.open('POST','/api/partner-connect');xhr.timeout=65000;
  xhr.setRequestHeader('Content-Type','application/json');xhr.setRequestHeader('X-Support-File','1');xhr.responseType='json';
  xhr.upload.onprogress=e=>{if(e.lengthComputable)progress(Math.round(95*e.loaded/e.total))};
  xhr.onload=()=>xhr.status===200&&xhr.response?.files?resolve(xhr.response):reject();xhr.onabort=xhr.onerror=xhr.ontimeout=()=>reject();
  signal.addEventListener('abort',()=>xhr.abort(),{once:true});xhr.send(JSON.stringify({...body,data:btoa(raw)}));
 });
}
export function useAttachments(data:Payload|null,key:string,item:Payload|undefined,save:()=>Promise<any>){
 const [batches,set]=useState<Record<string,Batch>>({});const jobs=useRef(new Map<string,AbortController>());
 const batch:Batch=batches[key]||{files:[]};const ticket=item?.id,rev=item?.rev;
 const patch=(v:Partial<Batch>)=>set(prev=>({...prev,[key]:{...(prev[key]??{files:[]}),...v}}));
 const reset=()=>set(prev=>{const next={...prev};delete next[key];return next});
 useEffect(()=>()=>{jobs.current.forEach(x=>x.abort());jobs.current.clear()},[]);
 async function work(mode:'list'|'add'|'remove'|'retry',selected:File[]=[],target?:SupportFile){
  if(!data||jobs.current.has(key))return;
  const ctl=new AbortController();jobs.current.set(key,ctl);patch({pending:true,error:''});
  const send=externalFiles(data);let ref={ticket,rev},files=batch.files;const progress={...batch.progress};
  try{
   if(mode==='list'){const r=await send({...ref,task:'list'},ctl.signal);patch({files:r.files,loaded:true});return}
   const desc=await Promise.all(selected.map(describe));
   if(mode==='add'&&(files.length+desc.length>5||new Set([...files,...desc].map(x=>x.digest)).size!==files.length+desc.length))throw Error('Choose up to five distinct files.');
   if(mode==='retry'&&(desc.length!==1||desc[0]?.digest!==target?.digest))throw Error('Reselect the original file or remove this upload.');
   if(!ticket||item?.state==='Correction'){
    const saved=await save();if(!saved)throw Error('Save the draft before attaching files.');ref={ticket:saved.id,rev:saved.rev};
   }
   if(mode==='remove'){
    const r=await send({...ref,task:'remove',file:target!.id},ctl.signal);const local={...batch.local};delete local[target!.digest];patch({files:r.files,loaded:true,local});return;
   }
   const local={...batch.local};desc.forEach((d,i)=>local[d.digest]=selected[i]);
   if(mode==='add'){
    const r=await send({...ref,task:'reserve',confirmed:true,batch:desc},ctl.signal);files=r.files;
   }
   patch({files,local,loaded:true});
   for(const d of desc){
    const f=files.find(x=>x.digest===d.digest)!;
    function mark(n:number){progress[f.id]=n;patch({progress:{...progress}})}
    mark(0);
    try{
     const r=await upload(local[d.digest],fileBody(data,{...ref,task:'upload',file:f.id}),ctl.signal,mark);
     files=r.files;mark(100);patch({files});
    }catch{mark(-1)}
   }
  }catch(e){patch({error:e instanceof Error?e.message:'Check your draft and retry.',loaded:false})}
  finally{jobs.current.delete(key);patch({pending:false})}
 }
 useEffect(()=>{if(data?.page==='contact'&&ticket&&!jobs.current.has(key))void work('list')},[key,ticket,rev]);
 const blocked=!!batch.pending||!!ticket&&!batch.loaded||batch.files.some(f=>!f.uploaded);
 return {batch,work,reset,patch,blocked,cancel:()=>jobs.current.get(key)?.abort(),uploading:Object.values(batches).some(b=>b.pending)};
}
function Thumb({file}:{file:File}){
 const [url,set]=useState('');useEffect(()=>{const u=URL.createObjectURL(file);set(u);return()=>URL.revokeObjectURL(u)},[file]);
 return url?<img className="sf-thumb" loading="lazy" src={url} alt="Selected image"/>:null;
}
export function Attachments({c}:{c:{attachments:ReturnType<typeof useAttachments>;data:Payload|null;busy:boolean;draft:{item:Payload}}}){
 const {batch:b,work}=c.attachments,[ok,confirm]=useState(false),input=useRef<HTMLInputElement>(null),retry=useRef<SupportFile|undefined>(undefined);
 const item=c.draft.item,disabled=b.pending||c.busy;
 function pick(files:FileList|null){if(files?.length&&ok&&!disabled)void work(retry.current?'retry':'add',Array.from(files),retry.current);retry.current=undefined}
 return <div className="sf-files"><div className="sf-drop" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();retry.current=undefined;pick(e.dataTransfer.files)}}>
 <strong>Attachments · {b.files.length} / 5</strong>{b.pending&&<button type="button" onClick={c.attachments.cancel}>Cancel transfer</button>}<small>JPG, JPEG, PNG, WebP, PDF, DOC, DOCX, XLS or XLSX · 2 MiB each. No macros. Adding files saves a new request as a draft.</small>
 <label><input type="checkbox" checked={ok} onChange={e=>confirm(e.target.checked)}/>No medical records or patient-identifiable information. {c.data?.test?'All content is fictional.':''}</label>
 <input hidden type="file" multiple accept={Object.keys(formats).map(x=>'.'+x).join(',')} ref={input} onChange={e=>{pick(e.target.files);e.target.value=''}}/>
 <button type="button" disabled={!ok||disabled||b.files.length>=5} onClick={()=>{retry.current=undefined;input.current?.click()}}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M21 11 12 20a6 6 0 0 1-9-9l9-9a4 4 0 0 1 6 6l-9 9a2 2 0 0 1-3-3l8-8"/></svg>Attach files or drop here</button></div>
 {b.pending&&<small role="status">Processing attachments…</small>}{b.error&&<div role="alert">{b.error} {item.id&&<button type="button" onClick={()=>work('list')}>Reload attachments</button>}</div>}
 {b.files.map(f=>{const n=b.progress?.[f.id],file=b.local?.[f.digest];return <div key={f.id}>{file&&f.mime.startsWith('image/')&&<Thumb file={file}/>}
 <FileInfo file={f} ticket={item.id} rev={item.rev} send={externalFiles(c.data!)}/><div className="ep-tools">
 {f.uploaded?<small>Uploaded</small>:<><progress aria-label={f.name} max={100} value={Math.max(0,n||0)}/><small>{n===-1?'Upload failed':n===95?'Verifying…':`${n||0}%`}</small><button type="button" disabled={!ok||disabled} onClick={()=>{if(file)void work('retry',[file],f);else{retry.current=f;input.current?.click()}}}>Retry{!file?' · reselect original':''}</button></>}
 <button type="button" disabled={disabled} onClick={()=>work('remove',[],f)}>Remove</button></div></div>})}</div>;
}