'use client';
import {useEffect,useRef,useState} from 'react';
import {useRegisterActions} from './register-authority';
import WelmityPdfPreview from './welmity-pdf-preview';
import {changed,useResumeRead} from './use-safe-refresh';

type Asset={id:string;name:string;category:string;mime:string;size_bytes:number};
export type Batch={category:string;files:File[];id?:string};
const categories=['Logo','Hospital Photographs','Media','General Documents'];
type List={rows:Asset[];more:boolean;enabled:boolean};
const endpoint='/api/welmity-admin';
function denied(status:number){if(status===401||status===403)window.dispatchEvent(new Event('ems:denied'))}
async function read(site:string,op:string,signal:AbortSignal,extra:object){
 const r=await fetch(endpoint,{method:'POST',cache:'no-store',credentials:'same-origin',signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'hospital-media',site,op,...extra})});
 denied(r.status);const data=await r.json();if(!r.ok)throw Object.assign(Error(data.error||'File unavailable.'),{status:r.status});return data;
}
async function blob(site:string,id:string,op:string,signal:AbortSignal){
 const v=await read(site,op,signal,{id});
 return new Blob([Uint8Array.from(atob(v.data),x=>x.charCodeAt(0))],{type:v.mime});
}
// Share concurrent previews within the mounted desk only; never persist file bytes.
type Flight={controller:AbortController;task:Promise<Blob>;users:number};
let activeImages=0;
const queue:Array<()=>void>=[];
async function thumbnail(site:string,id:string,signal:AbortSignal){
 if(activeImages>=3)await new Promise<void>(resolve=>queue.push(resolve));else activeImages++;
 try{signal.throwIfAborted();return await blob(site,id,'preview',signal)}
 finally{const next=queue.shift();if(next)next();else activeImages--}
}
export function HospitalImage({site,id,alt,flights}:{site:string;id:string;alt:string;flights:Map<string,Flight>}){
 const el=useRef<HTMLSpanElement>(null),[src,set]=useState(''),[failed,fail]=useState(false);
 useEffect(()=>{
  set('');fail(false);let url='',alive=true,flight:Flight|undefined;const key=site+':'+id;
  const observer=new IntersectionObserver(entries=>{
   if(!alive||!entries.some(e=>e.isIntersecting))return;observer.disconnect();
   flight=flights.get(key);
   if(!flight){const controller=new AbortController();flight={controller,users:0,task:thumbnail(site,id,controller.signal)};flights.set(key,flight)}
   flight.users++;flight.task.then(data=>{if(alive){url=URL.createObjectURL(data);set(url)}},()=>{if(alive)fail(true)});
  });
  observer.observe(el.current!);
  return()=>{alive=false;observer.disconnect();if(url)URL.revokeObjectURL(url);if(flight&&!--flight.users){flight.controller.abort();flights.delete(key)}};
 },[site,id,flights]);
 return <span ref={el} className="hd-image">{src?<img src={src} alt={alt} onError={()=>fail(true)}/>:failed?'Unavailable':'…'}</span>;
}
export function useHospitalImages(){return useRef(new Map<string,Flight>()).current}

export function DropFiles({onBatch,disabled=false,fixed,area}:{onBatch:(b:Batch)=>void;disabled?:boolean;fixed?:Asset;area?:string}){
 if(!fixed&&!area)return <div className="hd-upload-grid">{categories.map(category=><DropFiles key={category} area={category} disabled={disabled} onBatch={onBatch}/>)}</div>;
 return <UploadArea onBatch={onBatch} disabled={disabled} fixed={fixed} area={area}/>;
}
function UploadArea({onBatch,disabled,fixed,area}:{onBatch:(b:Batch)=>void;disabled:boolean;fixed?:Asset;area?:string}){
 const kind=fixed?.category??area??'Logo',[confirmed,confirm]=useState(false),[error,warn]=useState('');
 const pdf=kind==='General Documents',single=!!fixed||kind==='Logo';
 function accept(list:FileList|null){
  if(!list?.length||disabled)return;
  if(!confirmed)return warn('Confirm that these files are non-confidential first.');
  const files=Array.from(list);
  if(files.length>(single?1:10))return warn(single?'Choose one file.':'Choose at most ten files.');
  if(files.some(f=>! /^[A-Za-z0-9][A-Za-z0-9 ._()-]{0,119}$/.test(f.name)||f.name.includes('..')))return warn('Rename the file using letters, numbers, spaces, parentheses, underscores or hyphens. Maximum 120 characters.');
  if(files.some(f=>!f.size||f.size>2097152||!['image/jpeg','image/png',...(pdf?['application/pdf']:[])].includes(f.type)))return warn('Check the file type and 2 MiB size limit.');
  warn('');onBatch({category:kind,files,id:fixed?.id});
 }
 return <fieldset disabled={disabled} className="hd-drop" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();accept(e.dataTransfer.files)}}>
 <legend>{fixed?'Replace '+fixed.name:kind}</legend>
 <p>Drop or choose {pdf?'PDF, ':''}JPEG or PNG · 2 MiB each. {single?'One file.':'Up to ten files.'}</p>
 <label><input type="checkbox" checked={confirmed} onChange={e=>confirm(e.target.checked)}/> Non-confidential only. No patient data, agreements, IDs or credential evidence.</label>
 <input type="file" aria-label={fixed?'Replacement file':'Choose '+kind} disabled={!confirmed} multiple={!single} accept={'image/jpeg,image/png'+(pdf?',application/pdf':'')} onChange={e=>{accept(e.target.files);e.target.value=''}}/>
 {error&&<p role="alert">{error}</p>}</fieldset>;
}
async function upload(site:string,b:Batch,file:File,progress:(n:number)=>void,signal:AbortSignal){
 const data=await new Promise<string>((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result).split(',')[1]);r.onerror=()=>reject(Error('File could not be read.'));r.readAsDataURL(file)});
 if(signal.aborted)return;
 await new Promise<void>((resolve,reject)=>{
  const xhr=new XMLHttpRequest();xhr.open('POST',endpoint);xhr.timeout=60000;xhr.setRequestHeader('Content-Type','application/json');
  const cancel=()=>xhr.abort();signal.addEventListener('abort',cancel,{once:true});xhr.onloadend=()=>signal.removeEventListener('abort',cancel);
  xhr.upload.onprogress=e=>{if(e.lengthComputable)progress(Math.min(99,Math.round(100*e.loaded/e.total)))};
  xhr.onerror=xhr.ontimeout=xhr.onabort=()=>reject(Error('Transfer interrupted. Retry the same file.'));
  xhr.onload=()=>{denied(xhr.status);try{const v=JSON.parse(xhr.responseText);if(xhr.status===200&&v.ok)resolve();else reject(Error(v.error||'Upload rejected.'))}catch{reject(Error('Unable to confirm the transfer.'))}};
  xhr.send(JSON.stringify({action:'hospital-media',site,op:b.id?'replace':'upload',category:b.category,id:b.id,file:{name:file.name,mime:file.type,data,nonConfidential:true}}));
 });
}

export default function HospitalMedia({site,initial,consume,refresh,lock,flights}:{site:string;initial?:Batch[];consume:(remaining?:Batch[])=>void;refresh:()=>void;lock:(b:boolean)=>void;flights:Map<string,Flight>}){
 const can=useRegisterActions('hospitals'),[data,set]=useState<List>(),[offset,page]=useState(0),[epoch,bump]=useState(0),[error,warn]=useState(''),[busy,wait]=useState(false),[progress,show]=useState(''),[replace,choose]=useState<Asset>(),[preview,view]=useState<{url:string;file:Asset}>();
 const [retry,retain]=useState<Batch[]>([]),[success,done]=useState('');
 const current=useRef<AbortController|null>(null),started=useRef(false);
 useEffect(()=>()=>current.current?.abort(),[]);
 useEffect(()=>()=>{if(preview)URL.revokeObjectURL(preview.url)},[preview]);
 useEffect(()=>{const ac=new AbortController();read(site,'list',ac.signal,{offset}).then(v=>{if(!ac.signal.aborted)set(v)},e=>{if(ac.signal.aborted)return;if([401,403,404].includes(e.status)){set(undefined);view(undefined)}warn(e.message)});return()=>ac.abort()},[site,offset,epoch]);
 useResumeRead(()=>bump(x=>x+1),!busy&&!replace,'hospitals');
 async function transfer(work:(signal:AbortSignal)=>Promise<void>,mutate=false){
  if(current.current)return;const ac=new AbortController();current.current=ac;wait(true);lock(true);warn('');
  try{await work(ac.signal)}catch(e){if(!ac.signal.aborted){if([401,403].includes((e as {status?:number}).status??0)){set(undefined);view(undefined)}warn((e as Error).message)}}
  finally{current.current=null;if(!ac.signal.aborted){wait(false);lock(false);show('');if(mutate){view(undefined);choose(undefined);page(0);bump(x=>x+1);refresh();changed('hospitals')}}}
 }
 function send(input:Batch|Batch[]){
  if(current.current)return;
  const batches=Array.isArray(input)?input:[input];
  done('');retain([]);
  void transfer(async signal=>{
   const total=batches.reduce((n,b)=>n+b.files.length,0);let saved=0;
   for(const [n,batch] of batches.entries())for(const [i,f] of batch.files.entries()){
    if(signal.aborted)return;
    const update=(v:number)=>show(`${saved+1}/${total} · ${f.name} · ${v===99?'Verifying…':v+'%'}`);update(0);
    try{await upload(site,batch,f,update,signal);saved++;done('Uploaded '+f.name+' · '+saved+' of '+total)}
    catch(e){
     const remaining=[{...batch,files:batch.files.slice(i)},...batches.slice(n+1)];
     retain(remaining);consume(remaining);throw Error(f.name+': '+(e as Error).message);
    }
   }
   consume();
  },true);
 }
 useEffect(()=>{if(initial?.length&&!started.current&&data?.enabled){started.current=true;send(initial)}},[initial,data]);
 function open(file:Asset,download=false){void transfer(async signal=>{
  const bytes=await blob(site,file.id,download?'download':'preview',signal);if(signal.aborted)return;
  const url=URL.createObjectURL(bytes);if(!download){view({url,file});return}
  const link=document.createElement('a');link.href=url;link.download=file.name;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 })}
 return <><p role="status">{progress||(!data&&!error?'Opening gallery…':data&&!data.enabled?'Drive transfers are currently disabled.':'')}</p>{error&&<p role="alert">{error}</p>}
 {success&&<p className="hd-note" role="status">{success}</p>}
 {!!retry.length&&<div><p>Waiting to upload: {retry.flatMap(b=>b.files.map(f=>f.name)).join(', ')}</p><button disabled={busy} onClick={()=>send(retry)}>Retry remaining files</button> <button disabled={busy} onClick={()=>{retain([]);consume()}}>Clear selection</button></div>}
 {data?.enabled&&!retry.length&&(replace||can('file-upload'))&&<DropFiles key={replace?.id??'new'} fixed={replace} disabled={busy} onBatch={send}/>}
 {data?.enabled&&!data.rows.length&&!busy&&<p className="hd-empty">No files yet for this hospital.</p>}
 {replace&&<button disabled={busy} onClick={()=>choose(undefined)}>Cancel replacement</button>}
 {preview&&<div><button onClick={()=>view(undefined)}>Close preview</button>{preview.file.mime==='application/pdf'?<WelmityPdfPreview src={preview.url} name={preview.file.name}/>:<img className="hd-full" alt={preview.file.name} src={preview.url}/>}</div>}
 <div className="hd-gallery">{data?.rows.map(f=><fieldset key={f.id} disabled={busy}><legend>{f.category}</legend>
 {f.mime.startsWith('image/')&&<HospitalImage site={site} id={f.id} alt={f.name} flights={flights}/>}
 <p>{f.name} · {Math.ceil(f.size_bytes/1024)} KiB</p>
 <button onClick={()=>open(f)}>Preview</button>{can('file-download')&&<button onClick={()=>open(f,true)}>Download</button>}
 {can('file-replace')&&<button onClick={()=>choose(f)}>Replace</button>}
 {can('file-remove')&&<button onClick={()=>{if(confirm('Remove this file from the hospital? Archived history is retained.'))void transfer(async signal=>{await read(site,'remove',signal,{id:f.id})},true)}}>Remove</button>}</fieldset>)}</div>
 {offset>0&&<button disabled={busy} onClick={()=>page(offset-100)}>Previous files</button>}{data?.more&&<button disabled={busy} onClick={()=>page(offset+100)}>More files</button>}</>;
}
