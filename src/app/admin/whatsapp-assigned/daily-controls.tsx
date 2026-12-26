'use client';
import {useEffect,useRef,useState} from 'react';
import type {CommandActor} from '../command-navigation';
import {AttachmentCards} from '../whatsapp-attachment-cards';
import {permitsCommunication,type CommunicationAction} from '../../../lib/admin/communication-access';
type Thread={id:string;reference:string;assigned?:boolean;revision?:number;media:boolean;manage:boolean;wide:boolean};
export function DailyControls({staff,thread,changed}:{staff:CommandActor;page:'whatsapp-inbox';thread:Thread;changed?:()=>void}){
 const can=(key:CommunicationAction)=>permitsCommunication(staff,key);
 const [query,search]=useState(''),[busy,wait]=useState(false),[notice,note]=useState('');
 const [media,files]=useState<{id:string;mime:string;size:number}[]>([]),[people,users]=useState<{id:string;display_name:string}[]>([]);
 const running=useRef<AbortController|null>(null);
 useEffect(()=>()=>running.current?.abort(),[]);
 const assignment=thread.assigned?'whatsapp-inbox.reassign':'whatsapp-inbox.assign';
 async function run(key:typeof assignment|'whatsapp-inbox.media'|'whatsapp-inbox.download',extra:{attachment?:string;dest?:string}={}){
  if(running.current||!can(key)||extra.dest&&!confirm('Confirm this conversation assignment?'))return;
  const ac=new AbortController();running.current=ac;wait(true);note('');
  try{
   const r=await fetch('/api/welmity-whatsapp-assigned',{method:'POST',credentials:'same-origin',cache:'no-store',signal:ac.signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({id:thread.id,revision:thread.revision,confirm:!!extra.dest,query,...extra,key,all:thread.wide&&can('whatsapp-inbox.all')})});
   if(!r.ok)throw Error();
   if(key==='whatsapp-inbox.download'){
    const blob=await r.blob();if(ac.signal.aborted||document.hidden)return;
    const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download='WhatsApp-attachment';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);return;
   }
   const result=await r.json();if(ac.signal.aborted)return;
   if(extra.dest){users([]);changed?.();return}
   if(!Array.isArray(result))throw Error();
   if(key==='whatsapp-inbox.media')files(result);else users(result);
   if(!result.length)note('No eligible records.');
  }catch{if(!ac.signal.aborted){users([]);files([]);note('Unavailable. Refresh to check access and conversation status.')}}
  finally{running.current=null;if(!ac.signal.aborted)wait(false)}
 }
 return <article className="wk-panel"><h2>Conversation actions</h2>{notice&&<p role="status">{notice}</p>}<fieldset disabled={busy}>
  {thread.manage&&thread.revision!==undefined&&can(assignment)&&<><input type="search" placeholder="Find eligible staff" maxLength={120} value={query} onChange={e=>{search(e.target.value);users([])}}/><button className="wa-secondary" type="button" onClick={()=>void run(assignment)}>{thread.assigned?'Reassign':'Assign'}</button>
   {!!people.length&&<form onSubmit={e=>{e.preventDefault();void run(assignment,{dest:String(new FormData(e.currentTarget).get('dest'))})}}><select name="dest" aria-label="Eligible staff" required><option value="">Select staff</option>{people.map(p=><option key={p.id} value={p.id}>{p.display_name}</option>)}</select><button>Confirm assignment</button></form>}</>}
  {thread.media&&can('whatsapp-inbox.media')&&<><button className="wa-secondary" type="button" onClick={()=>void run('whatsapp-inbox.media')}>List attachments</button><AttachmentCards disabled={busy} items={media.map(m=>({...m,state:'ready',retryable:false}))} scoped={{download:can('whatsapp-inbox.download')?attachment=>void run('whatsapp-inbox.download',{attachment}):undefined}}/></>}
 </fieldset></article>;
}