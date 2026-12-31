'use client';
import {confirmOriginal} from './pdf-download';
import {uploadFile,downloadRanges} from './file-transfer';
import {useEffect,useRef,useState} from 'react';
import WelmityPdfPreview from './welmity-pdf-preview';

type Row=Record<string,unknown>;
type Reply={item?:Row;error?:string;data?:string;mime?:string;filename?:string;size?:number;digest?:string};
export function FileActions({id,revision,row,can,request}:{id:string;revision:unknown;row:Row;can:(op:string)=>boolean;request:(body:Row)=>Promise<Reply>}){
 const [src,view]=useState(''),[pending,setPending]=useState(''),[error,note]=useState('');
 const live=useRef(true);
 useEffect(()=>{live.current=true;return ()=>{live.current=false}},[]);
 useEffect(()=>()=>{if(src)URL.revokeObjectURL(src)},[src]);
 async function read(op:'preview'|'download'){
  if(op==='download'&&!confirmOriginal(row.mime,row.filename))return;
  
  if(pending)return;
  note('');setPending(op);
  try{
   let filename='';
   const blob=await downloadRanges(async offset=>{
    if(!live.current)throw Error('Cancelled.');
    const r=await request({op,id,revision,version:row.version,offset});
    if(!r.data||!r.filename||op==='preview'&&r.mime!=='application/pdf')throw Error('File unavailable.');
    filename=r.filename;
    return {bytes:Uint8Array.from(atob(r.data),c=>c.charCodeAt(0)),size:Number(r.size),digest:r.digest??''};
   },op==='preview'?'application/pdf':'application/octet-stream');
   if(!live.current)return;
   const url=URL.createObjectURL(blob);
   if(op==='preview')view(url);
   else{const link=document.createElement('a');link.href=url;link.download=filename;link.click();setTimeout(()=>URL.revokeObjectURL(url),30000)}
  }catch(e){note((e as Error).message||'File unavailable.')}finally{setPending('')}
 }
 return <><div className="ag-line">
  {can('preview')&&row.mime==='application/pdf'&&<button disabled={!!pending} onClick={()=>src?view(''):void read('preview')}>{src?'Close preview':'Preview PDF'}</button>}
  {can('download')&&<button disabled={!!pending} onClick={()=>void read('download')}>Download V{String(row.version)}</button>}
  {pending&&<span role="status">Verifying file…</span>}{error&&<p role="alert">{error}</p>}
 </div>{src&&<WelmityPdfPreview expanded src={src} name={String(row.filename)}/>}</>;
}

export function Uploader({body,ready,done,denied,working}:{body:Row;ready:boolean;done:(item:Row)=>void;denied:()=>void;working:(v:boolean)=>void}){
 const [file,choose]=useState<File>(),[progress,report]=useState<number>(),[error,note]=useState('');
 const active=useRef<AbortController|null>(null),running=progress!==undefined;
 const [match,setMatch]=useState<{duplicates:{id:string;reference:string;version:number;title:string;filename:string;classification:string;reusable:boolean}[];canSeparate:boolean}>();
 const modal=useRef<HTMLDialogElement>(null),attempt=useRef(''),decision=useRef<Row>({});
 const destination=JSON.stringify(body);
 useEffect(()=>{decision.current={};setMatch(undefined)},[destination]);
 useEffect(()=>{if(match)modal.current?.showModal()},[match]);
 useEffect(()=>()=>{const x=active.current;active.current=null;x?.abort()},[]);
 function pick(f?:File){if(running)return;note('');choose(undefined);if(!f)return;
  attempt.current=crypto.randomUUID();decision.current={};setMatch(undefined);
  if(!f.size||! /\.(pdf|docx|xlsx|jpe?g|png)$/i.test(f.name)){note('Select a non-empty PDF, DOCX, XLSX, JPEG or PNG.');return}choose(f);
 }
 async function send(choice?:Row){
  if(active.current||!file||!ready)return;
  if(body.legal_hold&&!confirm('Apply a legal hold that cannot be released in EMS?'))return;
  if(choice){decision.current=choice;setMatch(undefined)}
  const x=new AbortController();active.current=x;working(true);report(0);note('');
  try{
   const response=await uploadFile(file,{...body,...decision.current,attempt:attempt.current,action:'hospital-documents',filename:file.name},x.signal,'',report);
   const r=await response.json();
   if(r.duplicates){setMatch(r);return}
   if(!r.item?.id)throw Error('Registration not confirmed. Check the register.');
   if(active.current===x&&r.item)done(r.item);
  }catch(e){if([401,403].includes((e as {status:number}).status))denied();note(x.signal.aborted?'Cancelled. Retry the same file to resume.':(e as Error).message)}finally{if(active.current===x){active.current=null;report(undefined);working(false)}}
 }
 return <div className="ag-upload">
  {match&&<dialog ref={modal} aria-label="Duplicate Detected" style={{height:'auto',maxHeight:'80vh',width:'min(560px,92vw)',padding:22,overflow:'auto'}} onCancel={()=>setMatch(undefined)}>
   <h2>Duplicate Detected</h2><p>Identical SHA-256. Reuse retains the original permissions and protection settings. No signature is inferred.</p>
   {match.duplicates.map(r=><article key={r.id}><strong>{r.reference} · V{r.version} · {r.title}</strong><small>{r.filename} · {r.classification}</small>{r.reusable&&<button onClick={()=>send({reuse:r.id,sourceVersion:r.version})}>Use Existing Document</button>}</article>)}
   {match.canSeparate?<button onClick={()=>send({separate:true})}>{body.op==='replace'?'Upload as New Version':'Upload as Separate Document'}</button>:<p>For a separate reference, start a new document upload.</p>} <button onClick={()=>setMatch(undefined)}>Cancel</button>
  </dialog>}
  <label onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();pick(e.dataTransfer.files[0])}}>Drop one file or choose from this device
   <input type="file" disabled={running} accept=".pdf,.docx,.xlsx,.jpg,.jpeg,.png" onChange={e=>{pick(e.target.files?.[0]);e.target.value=''}}/></label>
  <small>PDF, DOCX, XLSX, JPEG or PNG · Drive storage and quota limits apply · SHA-256 calculated by EMS</small>
  {file&&<p>{file.name} · {Math.ceil(file.size/1024)} KiB</p>}
  {error&&<p role="alert">{error}</p>}
  {running?<div className="ag-line"><progress max={100} value={progress}/><span role="status">{progress===100?'Verifying stored file…':`${progress}% hashing / upload`}</span><button onClick={()=>{active.current?.abort()}}>Stop transfer</button></div>:
   <button className="ag-primary" disabled={!file||!ready} onClick={()=>void send()}>{error?'Retry upload':'Upload and verify'}</button>}
 </div>;
}