'use client';
import {useSnapshotRead} from './use-safe-refresh';
import {useState,useEffect,useRef} from 'react';
import {Loading} from './search-kit';
import type {Body,Register,Request} from '../../lib/admin/intelligence';
import {modules} from '../../lib/admin/modules';
import type {Saved} from '../../lib/admin/search-model';
import Research from './search-research';
import Performance from './search-performance';

export default function Intelligence({page,request}:{page:string;request:Request}){
 return page==='search-performance'?<Performance request={request}/>:<ResearchDesk page={page} request={request}/>;
}
function ResearchDesk({page,request}:{page:string;request:Request}){
 const [params,configure]=useState<Body>({}),lock=useRef(false),background=useRef<AbortController|null>(null);
 const [board,set]=useState<Register>(),[versions,history]=useState<Saved[]>([]),[epoch,refresh]=useState(0);
 const [busy,wait]=useState(true),[error,warn]=useState(''),[notice,tell]=useState('');
 useSnapshotRead(silent=>{
  const controller=new AbortController(),signal=controller.signal;background.current=controller;
  if(!lock.current)request('',{...params,page,action:'search',op:'list'},signal).then(value=>{if(!signal.aborted){set(value as Register);warn('')}}).catch(e=>{if(silent)return;if(!signal.aborted)warn(e.message)}).finally(()=>{if(!signal.aborted)wait(false)});
  return ()=>controller.abort();
 },[page,request],'search',true);
 async function run(op:string,args:Body={}){
  if(busy||lock.current)return;lock.current=true;background.current?.abort();wait(true);warn('');tell('');
  let saved=false;
  try{
   if(op==='destinations'){
    const {paths}=await request('',{page,action:'search',op:'list',slice:'destinations'}) as {paths:string[]};
    set(prev=>prev&&{...prev,paths});return;
   }
   if(op!=='list'){
    const response=await request('',{...params,...args,page,action:'search',op}) as {csv:string;notice:string;versions:Saved[];preview?:{rows:number;days:number;first:string;last:string}};
   if(op==='history'){history(response.versions);wait(false);return;}
   if(op==='export'){
    const el=document.createElement('a');el.download='welmity-backlinks.csv';el.href=URL.createObjectURL(new Blob([response.csv],{type:'text/csv;charset=utf-8'}));el.click();setTimeout(()=>URL.revokeObjectURL(el.href),1000);wait(false);return;
   }
    saved=true;tell(response.notice||'Changes saved.');history([]);refresh(n=>n+1);
   }
   const next=op==='list'?{...params,...args}:params;
   const result=await request('',{...next,page,action:'search',op:'list',fresh:saved||!Object.keys(args).length}) as Register;
   configure(next);set(result);
  }catch(e){if(saved||[401,403].includes((e as {status:number}).status))set(undefined);warn((saved?'Saved. Refresh before continuing. ':'')+(e instanceof Error?e.message:'Request failed.'))}finally{lock.current=false;wait(false)}
 }
 return <section className="ws-search si" aria-busy={busy}><header><div><small>SEARCH & SEO　/　PRIVATE</small><h1>{modules.find(m=>m[0]===page)?.[1]}</h1></div></header>
  {error&&<p role="alert">{error}</p>}<div aria-live="polite">{busy?'Working…':notice}</div>
  {busy&&!board&&<Loading/>}{board&&<fieldset disabled={busy}><Research key={epoch} back={page==='search-backlinks'} board={board} params={params} run={run} versions={versions}/></fieldset>}
 </section>;
}