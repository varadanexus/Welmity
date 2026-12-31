'use client';
import {useEffect,useRef,useState} from 'react';
import {Modal,Icon,stamp} from './ui';
import type {SupportFile} from '@/lib/support-types';
import './support.css';
export type Payload=Record<string,any>;
export type Send=(b:Payload,signal?:AbortSignal)=>Promise<Payload>;
export const externalFiles=(data:Payload):Send=>async(b,signal)=>{
 const r=await fetch('/api/partner-connect',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json','X-Support-File':'1'},body:JSON.stringify(fileBody(data,b)),signal});
 if(!r.ok)throw Error('File request unavailable. Check access and refresh.');return r.json();
};
export const fileBody=(data:Payload,b:Payload)=>({...b,op:'supportFile',page:'contact',binding:data.binding,membership:data.scope.id});
export function FileInfo({file:f,send,ticket,rev}:{file:SupportFile;send:Send;ticket:string;rev:number}){
 const [url,set]=useState(''),[text,show]=useState(''),[busy,wait]=useState(false),[error,note]=useState('');
 const ac=useRef<AbortController|null>(null);
 useEffect(()=>()=>{ac.current?.abort();if(url)URL.revokeObjectURL(url)},[url]);
 async function open(task:string){
  if(busy)return;wait(true);note('');const controller=new AbortController();ac.current=controller;
  try{
   const r=await send({task,ticket,rev,file:f.id},controller.signal);if(controller.signal.aborted)return;
   if(r.text){show(r.text);return}
   const bytes=Uint8Array.from(atob(r.data),s=>s.charCodeAt(0));
   const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
   if(hash!==f.digest||controller.signal.aborted)throw Error();
   const link=URL.createObjectURL(new Blob([bytes],{type:task==='download'?'application/octet-stream':f.mime}));
   if(task==='preview'){set(link);return}
   const a=document.createElement('a');a.download=f.name;a.href=link;a.click();setTimeout(()=>URL.revokeObjectURL(link),30000);
  }catch{if(!controller.signal.aborted)note('Unable to retrieve this version. Please retry.')}finally{wait(false)}
 }
 return <div className="sf-line"><Icon name="file"/><div><strong>{f.name}</strong><small>{f.name.split('.').pop()?.toUpperCase()} · {(f.bytes/1024).toFixed(1)} KiB · {f.author} · {f.uploaded?stamp(f.uploaded):'Upload incomplete'}</small></div>
 {f.uploaded&&<><button type="button" disabled={busy} onClick={()=>open('preview')}>Preview</button><button type="button" disabled={busy} onClick={()=>open('download')}>Download</button></>}{error&&<small role="alert">{error}</small>}
 {(url||text)&&<Modal title={f.name} close={()=>{show('');set('')}}>{text?<><strong>Text extract only · formatting and formulas not shown</strong><pre>{text}</pre></>:f.mime.startsWith('image/')?<img className="sf-preview" alt={f.name} src={url}/>:<iframe className="sf-preview" title={f.name} src={url} referrerPolicy="no-referrer"/>}</Modal>}</div>;
}
export function Evidence({send,ticket,rev}:{send:Send;ticket:string;rev:number}){
 const [rows,set]=useState<SupportFile[]>(),[message,note]=useState('');const ac=useRef<AbortController|null>(null);
 useEffect(()=>{set(undefined);note('');return()=>ac.current?.abort()},[ticket,rev]);
 async function list(){
  const ctl=new AbortController();ac.current=ctl;note('Loading…');
  try{const r=await send({task:'list',ticket,rev},ctl.signal);if(!Array.isArray(r.files))throw Error();if(!ctl.signal.aborted){set(r.files);note('')}}catch{if(!ctl.signal.aborted)note('Unavailable · retry')}
 }
 return <div className="sf-files">{!rows?<button type="button" disabled={message==='Loading…'} onClick={list}>{message||'View attachments'}</button>:!rows.length?<small>No attachments for this version.</small>:rows.map(f=><FileInfo key={ticket+rev+f.id} file={f} ticket={ticket} rev={rev} send={send}/>)}</div>;
}