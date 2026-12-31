'use client';
import {useEffect,useRef,useState} from 'react';
import WelmityPdfPreview from './welmity-pdf-preview';

type Row=Record<string,unknown>;
type Reply={item?:Row;error?:string;data?:string;mime?:string;filename?:string};
export function FileActions({id,revision,row,can,request}:{id:string;revision:unknown;row:Row;can:(op:string)=>boolean;request:(body:Row)=>Promise<Reply>}){
 const [src,view]=useState(''),[pending,setPending]=useState(''),[error,note]=useState('');
 const live=useRef(true);
 useEffect(()=>{live.current=true;return ()=>{live.current=false}},[]);
 useEffect(()=>()=>{if(src)URL.revokeObjectURL(src)},[src]);
 async function read(op:'preview'|'download'){
  if(pending)return;
  note('');setPending(op);
  try{
   const r=await request({op,id,revision,version:row.version});
   if(!live.current)return;
   if(!r.data||!r.filename||op==='preview'&&r.mime!=='application/pdf')throw Error('File unavailable.');
   const bytes=Uint8Array.from(atob(r.data),c=>c.charCodeAt(0));
   const url=URL.createObjectURL(new Blob([bytes],{type:op==='preview'?'application/pdf':'application/octet-stream'}));
   if(op==='preview')view(url);
   else{const link=document.createElement('a');link.href=url;link.download=r.filename;link.click();setTimeout(()=>URL.revokeObjectURL(url),30000)}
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
 const active=useRef<XMLHttpRequest|null>(null),reading=useRef<FileReader|null>(null),running=progress!==undefined;
 useEffect(()=>()=>{const x=active.current;active.current=null;reading.current?.abort();x?.abort()},[]);
 function pick(f?:File){if(running)return;note('');choose(undefined);if(!f)return;
  if(!f.size||f.size>2097152||! /\.(pdf|docx|xlsx|jpe?g|png)$/i.test(f.name)){note('Select a supported file up to 2 MiB.');return}choose(f);
 }
 async function send(){
  if(active.current||!file||!ready)return;
  if(body.legal_hold&&!confirm('Apply a legal hold that cannot be released in EMS?'))return;
  const x=new XMLHttpRequest();active.current=x;working(true);report(0);note('');
  try{
   const data=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reading.current=reader;reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onabort=()=>reject(Error('Upload cancelled.'));reader.onerror=()=>reject(Error('Cannot read file.'));reader.readAsDataURL(file)});
   if(active.current!==x)return;
   const r=await new Promise<Reply>((resolve,reject)=>{
    x.open('POST','/api/welmity-admin');x.timeout=45000;x.responseType='json';x.setRequestHeader('Content-Type','application/json');
    x.upload.onprogress=e=>{if(e.lengthComputable)report(Math.round(100*e.loaded/e.total))};
    x.onload=()=>{if(x.status===401||x.status===403){denied();reject(Error('Access unavailable.'));return}
     if(x.status!==200||!x.response?.item?.id)reject(Error(x.response?.error||'Transfer not confirmed. Check the register.'));else resolve(x.response)};
    x.onerror=x.ontimeout=x.onabort=()=>reject(Error('Transfer interrupted. Check the register before retrying.'));
    x.send(JSON.stringify({...body,action:'hospital-documents',filename:file.name,data}));
   });
   if(active.current===x&&r.item)done(r.item);
  }catch(e){note((e as Error).message)}finally{if(active.current===x){active.current=null;report(undefined);working(false)}}
 }
 return <div className="ag-upload">
  <label onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();pick(e.dataTransfer.files[0])}}>Drop one file or choose from this device
   <input type="file" disabled={running} accept=".pdf,.docx,.xlsx,.jpg,.jpeg,.png" onChange={e=>{pick(e.target.files?.[0]);e.target.value=''}}/></label>
  <small>PDF, DOCX, XLSX, JPEG or PNG · 2 MiB maximum · SHA-256 calculated by EMS</small>
  {file&&<p>{file.name} · {Math.ceil(file.size/1024)} KiB</p>}
  {error&&<p role="alert">{error}</p>}
  {running?<div className="ag-line"><progress max={100} value={progress}/><span role="status">{progress===100?'Verifying stored file…':`${progress}% transferred`}</span><button onClick={()=>{reading.current?.abort();active.current?.abort()}}>Stop transfer</button></div>:
   <button className="ag-primary" disabled={!file||!ready} onClick={()=>void send()}>{error?'Retry upload':'Upload and verify'}</button>}
 </div>;
}