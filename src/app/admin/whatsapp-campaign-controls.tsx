'use client';
import {createContext,useContext,useEffect,useRef,useState,type ReactNode} from 'react';
export const CampaignRights=createContext<(action:string)=>boolean>(()=>true);
export const useCampaignRights=()=>useContext(CampaignRights);
import Icon from './command-icons';

export async function request<T>(body:object,signal?:AbortSignal):Promise<T>{
 const response=await fetch('/api/welmity-whatsapp-campaigns',{method:'POST',cache:'no-store',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal});
 if([401,403].includes(response.status))window.dispatchEvent(new Event('ems:denied'));
 const data=await response.json();if(!response.ok)throw Object.assign(Error(data.error||'Unable to load campaigns.'),{status:response.status});const b=body as {op?:string;confirm?:boolean;reviewToken?:string};if(b.confirm||b.reviewToken||['save','emergency','archive','restore'].includes(b.op??''))changed('whatsapp');return data;
}
import {changed,useSnapshotRead} from './use-safe-refresh';
export function useData<T>(body:object|null,poll=false,background?:{retainKey:string;delay:number}){
 const key=JSON.stringify(body),[retry,reload]=useState(0);
 const retainKey=background?.retainKey,delay=background?.delay??180;
 useEffect(()=>{
  if(!poll)return;
  const timer=setInterval(()=>{if(!document.hidden)reload(n=>n+1)},30000);
  return ()=>clearInterval(timer);
 },[poll]);
 const [result,set]=useState<{key:string;retainKey?:string;data?:T;error?:string}>();
 useSnapshotRead(silent=>{
  if(key==='null')return;
  const controller=new AbortController();
  const timer=setTimeout(()=>request<T>(JSON.parse(key),controller.signal).then(data=>{
   if(!controller.signal.aborted)set({key,retainKey,data});
  }).catch(e=>{
   if(!controller.signal.aborted)set(prev=>silent&&prev?.key===key&&prev.data&&![401,403,404].includes(e.status)?prev:{key,retainKey,error:e.message});
  }),delay);
  return ()=>{clearTimeout(timer);controller.abort()};
 },[key,retry,retainKey,delay],'whatsapp');
 const current=result?.key===key?result:undefined;
 // Retained rows are presentation only. Never return them as current validation data.
 const retained=key!=='null'&&retainKey!==undefined&&result?.retainKey===retainKey?result.data:undefined;
 const refresh=()=>{if(!background)set(undefined);reload(n=>n+1)};
 return {data:current?.error?undefined:current?.data,retained,reload:refresh,state:key==='null'?null:current?.error?<p role="alert">{current.error} <button onClick={refresh}>Retry</button></p>:current?.data||background?null:<p className="wlt-meta" role="status">Loading…</p>};
}
export function Modal({editor,title,close,children}:{editor?:boolean;title:string;close:()=>void;children:ReactNode}){
 const ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const node=ref.current!;node.showModal();return()=>node.close()},[]);
 return <dialog aria-label={title} className={editor?'wlt-editor wcm-editor':'wlt-drawer wcm-drawer'} ref={ref} onCancel={e=>{e.preventDefault();close()}}>
  <header><h2>{title}</h2><button onClick={close} aria-label="Close"><Icon name="wa-close"/> Close</button></header>{children}</dialog>;
}
export function Pages({count,page,go,size=20}:{count:number;page:number;go:(i:number)=>void;size?:number}){
 return <footer><small>{count} results · Page {page+1} of {Math.max(1,Math.ceil(count/size))}</small>
  <button disabled={!page} onClick={()=>go(page-1)}>Previous page</button><button disabled={(page+1)*size>=count} onClick={()=>go(page+1)}>Next page</button></footer>;
}
export function Select({label,value,options,change,required}:{label:string;value:string;options:readonly string[];change:(v:string)=>void;required?:boolean}){
 return <label>{label}<select value={value} onChange={e=>change(e.target.value)}>{!required&&<option value="">All</option>}{options.map(o=><option key={o} value={o}>{o.replaceAll('_',' ')}</option>)}</select></label>;
}