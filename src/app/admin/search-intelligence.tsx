'use client';
import {useState,useEffect} from 'react';
import {day,type Body,type Register,type Report,type Request} from '../../lib/admin/intelligence';
import {modules} from '../../lib/admin/modules';
import type {Saved} from '../../lib/admin/search-model';
import Research from './search-research';
import Performance from './search-performance';

export default function Intelligence({page,request}:{page:string;request:Request}){
 const performance=page==='search-performance';
  const [params,configure]=useState<Body>(()=>performance?{provider:'Google',channel:'CSV',from:day(-9),to:day(-3)}:{});
 const [board,set]=useState<Report|Register>(),[versions,history]=useState<Saved[]>([]),[epoch,refresh]=useState(0);
 const [busy,wait]=useState(true),[error,warn]=useState(''),[notice,tell]=useState('');
 useEffect(()=>{
  const controller=new AbortController(),signal=controller.signal;
  request('',{...params,page,action:'search',op:'list'},signal).then(value=>{if(!signal.aborted)set(value as Report|Register)}).catch(e=>{if(!signal.aborted)warn(e.message)}).finally(()=>{if(!signal.aborted)wait(false)});
  return ()=>controller.abort();
 },[page,params,request,epoch]);
 async function run(op:string,args:Body={}){
  if(busy)return;wait(true);warn('');tell('');
  try{
   if(op==='list'){configure({...params,...args});set(undefined);history([]);return;}
    const response=await request('',{...params,...args,page,action:'search',op}) as {csv:string;notice:string;versions:Saved[];preview?:{rows:number;days:number;first:string;last:string}};
   if(op==='history'){history(response.versions);wait(false);return;}
   if(op==='export'){
    const el=document.createElement('a');el.download='welmity-backlinks.csv';el.href=URL.createObjectURL(new Blob([response.csv],{type:'text/csv;charset=utf-8'}));el.click();setTimeout(()=>URL.revokeObjectURL(el.href),1000);wait(false);return;
   }
    tell(response.preview?`${response.notice} ${response.preview.rows} rows across ${response.preview.days} dates (${response.preview.first} – ${response.preview.last}).`:response.notice||'Changes saved.');set(undefined);history([]);refresh(n=>n+1);
  }catch(e){warn(e instanceof Error?e.message:'Request failed.');wait(false)}
 }
 return <section className="ws-search" aria-busy={busy}><header><div><small>SEARCH & SEO　/　PRIVATE</small><h1>{modules.find(m=>m[0]===page)?.[1]}</h1></div><button disabled={busy} onClick={()=>run('list',!board&&performance?{from:day(-9),to:day(-3)}:{})}>Refresh cache view</button></header>
  {error&&<p role="alert">{error}</p>}<div aria-live="polite">{busy?'Working…':notice}</div>
  {board&&<fieldset disabled={busy}>{'points' in board?<Performance board={board} params={params} run={run}/>:<Research back={page==='search-backlinks'} board={board} params={params} run={run} versions={versions}/>}</fieldset>}
 </section>;
}