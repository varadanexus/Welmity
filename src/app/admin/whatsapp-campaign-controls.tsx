'use client';
import {useEffect,useRef,useState,type ReactNode} from 'react';
import Icon from './command-icons';

export async function request<T>(body:object,signal?:AbortSignal):Promise<T>{
 const response=await fetch('/api/welmity-whatsapp-campaigns',{method:'POST',cache:'no-store',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal});
 const data=await response.json();if(!response.ok)throw Error(data.error||'Unable to load campaigns.');return data;
}
export function useData<T>(body:object|null,poll=false){
 const key=JSON.stringify(body),[retry,reload]=useState(0);
 useEffect(()=>{
  if(!poll)return;
  const timer=setInterval(()=>{if(!document.hidden)reload(n=>n+1)},30000);
  return ()=>clearInterval(timer);
 },[poll]);
 const [result,set]=useState<{key:string;data?:T;error?:string}>();
 useEffect(()=>{
  if(key==='null')return;
  const controller=new AbortController();
  const timer=setTimeout(()=>request<T>(JSON.parse(key),controller.signal).then(data=>{if(!controller.signal.aborted)set({key,data})}).catch(e=>{if(!controller.signal.aborted)set({key,error:e.message})}),180);
  return ()=>{clearTimeout(timer);controller.abort()};
 },[key,retry]);
 const current=result?.key===key?result:undefined;
 return {data:current?.data,reload:()=>{set(undefined);reload(n=>n+1)},state:key==='null'||current?.data?null:current?.error?<p role="alert">{current.error} <button onClick={()=>{set(undefined);reload(n=>n+1)}}>Retry</button></p>:<p className="wlt-meta" role="status">Loading…</p>};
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