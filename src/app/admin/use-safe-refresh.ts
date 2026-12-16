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
  const resume=()=>{if(Date.now()-last>=interval){next=Math.min(next,Date.now());void tick();}};
  const timer=window.setInterval(()=>void tick(),3000);
  window.addEventListener('focus',resume);window.addEventListener('online',resume);document.addEventListener('visibilitychange',resume);
  return()=>{alive=false;active?.abort();window.removeEventListener('blur',activity);window.removeEventListener('offline',activity);document.removeEventListener('visibilitychange',activity);window.clearInterval(timer);for(const event of events)document.removeEventListener(event,activity,true);window.removeEventListener('focus',resume);window.removeEventListener('online',resume);document.removeEventListener('visibilitychange',resume);};
 },[enabled,scope,interval]);
 return status;
}
