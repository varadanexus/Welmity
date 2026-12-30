'use client';
import {useEffect,useRef,useState} from 'react';
export type MayApply=()=>boolean;
// Only opt-in read callbacks. Never reload the document, send messages, or extend sessions.
export default function useSafeRefresh(read:(mayApply:MayApply,signal:AbortSignal)=>Promise<void>,enabled:boolean,scope:string,interval=30000){
 const latest=useRef({read,enabled,scope});latest.current={read,enabled,scope};
 const [status,setStatus]=useState<'idle'|'synced'|'stale'>('idle');
 useEffect(()=>{
  if(!enabled)return;
  let alive=true,running=false,revision=0,last=Date.now(),failures=0,next=Date.now()+interval;
  let active:AbortController|null=null;
  const activity=()=>{revision++;active?.abort();};
  const events=['pointerdown','keydown','input','change','submit','focusin','focusout'];
  for(const event of events)document.addEventListener(event,activity,true);
  window.addEventListener('blur',activity);window.addEventListener('offline',activity);document.addEventListener('visibilitychange',activity);
  const safe=()=>{
   const focused=document.activeElement;
   return alive&&latest.current.enabled&&latest.current.scope===scope&&document.visibilityState==='visible'&&document.hasFocus()&&navigator.onLine!==false&&!document.querySelector('dialog[open],[aria-modal="true"],[data-welmity-editing="true"]')&&!(focused instanceof Element&&focused.closest('input,textarea,select,[contenteditable="true"]'));
  };
  async function tick(){
   if(running||!safe()||Date.now()<next)return;
   running=true;last=Date.now();const started=revision;const ac=new AbortController();active=ac;
   const mayApply=()=>safe()&&started===revision&&!ac.signal.aborted;
   try{await latest.current.read(mayApply,ac.signal);if(mayApply()){failures=0;setStatus('synced');}}
   catch{if(mayApply()){failures++;setStatus('stale');}}
   finally{active=null;running=false;next=Math.max(last+interval,Date.now()+Math.min(120000,interval*Math.pow(2,failures)));}
  }
  const resume=(event:Event)=>{if(event.type==='online'||event.type==='ems:changed'||Date.now()-last>=interval){next=Date.now();void tick();}};
  window.addEventListener('ems:changed',resume);
  const timer=window.setInterval(()=>void tick(),3000);
  window.addEventListener('focus',resume);window.addEventListener('online',resume);document.addEventListener('visibilitychange',resume);
  return()=>{alive=false;active?.abort();window.removeEventListener('ems:changed',resume);window.removeEventListener('blur',activity);window.removeEventListener('offline',activity);document.removeEventListener('visibilitychange',activity);window.clearInterval(timer);for(const event of events)document.removeEventListener(event,activity,true);window.removeEventListener('focus',resume);window.removeEventListener('online',resume);document.removeEventListener('visibilitychange',resume);};
 },[enabled,scope,interval]);
 return status;
}

// Invalidation carries no record data. Only mounted, opted-in local reads run.
export function changed(scope:string){
 window.dispatchEvent(new CustomEvent('ems:changed',{detail:scope}));
 if(typeof BroadcastChannel!=='undefined'){
  const channel=new BroadcastChannel('welmity-ems-invalidated');
  channel.postMessage(scope);channel.close();
 }
}

// Existing local GET effects retain their validation and AbortController cleanup.
// A background generation never changes the query, selection or initial loading UI.
export function useSnapshotRead(effect:(background:boolean)=>()=>void,keys:readonly unknown[],scope:string){
 const [generation,bump]=useState(0);
 const previous=useRef<{generation:number;keys:readonly unknown[]} | null>(null);
 useResumeRead(()=>bump(n=>n+1),true,scope);
 useEffect(()=>{
  const old=previous.current;
  previous.current={keys,generation};
  return effect(!!old&&old.generation!==generation&&keys.every((k,i)=>Object.is(k,old.keys[i])));
 },[generation,...keys]);
}

export function useResumeRead(read:(signal:AbortSignal)=>void|Promise<void>,enabled=true,scope=''){
 const current=useRef(read);current.current=read;
 useEffect(()=>{
  if(!enabled)return;
  let last=Date.now(),timer=0,controller:AbortController|undefined;
  const cancel=()=>{clearTimeout(timer);controller?.abort()};
  const resume=(event:Event)=>{
   if(document.hidden||!navigator.onLine){cancel();return}
   if(event.type==='ems:changed'){
    const topic=(event as CustomEvent<string>).detail;
    if(scope&&topic&&topic!==scope&&topic!=='access')return;
    controller?.abort();
   }else if(event.type!=='online'&&Date.now()-last<15000)return;
   clearTimeout(timer);
   timer=window.setTimeout(async()=>{
    if(document.hidden||!navigator.onLine||document.querySelector('dialog[open],[aria-modal="true"],[data-welmity-editing="true"],input:focus,textarea:focus,select:focus,[contenteditable=true]:focus'))return;
    controller?.abort();controller=new AbortController();last=Date.now();
    try{await current.current(controller.signal)}catch{/* retain authorized snapshot on transient failure */}
   },300);
  };
  const events=['focus','online','offline','pageshow','ems:changed'];
  for(const e of events)window.addEventListener(e,resume);
  document.addEventListener('visibilitychange',resume);
  return()=>{cancel();for(const e of events)window.removeEventListener(e,resume);document.removeEventListener('visibilitychange',resume)};
 },[enabled,scope]);
}
