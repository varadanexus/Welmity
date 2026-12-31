'use client';
import {useEffect,useState} from 'react';
import {moduleHref} from './command-navigation';
import {useResumeRead} from './use-safe-refresh';
import {page} from '../../lib/admin/partnership';

type Entry={id:string;name:string;stage:string;follow_up?:string;prepared:boolean;commercial_summary?:string;provenance:string};
export default function PartnershipSummary({site,request}:{site:string;request:(path?:string,body?:Record<string,unknown>,signal?:AbortSignal)=>Promise<unknown>}){
 const [version,retry]=useState(0),[result,set]=useState<{rows:Entry[];more:boolean}>(),[error,note]=useState('');
 const href=moduleHref(page)+'&hospital='+encodeURIComponent(site);
 useResumeRead(()=>retry(x=>x+1),true,page);
 useEffect(()=>{const ac=new AbortController();note('');
  void request('',{action:page,op:'list',site,all:true},AbortSignal.any([ac.signal,AbortSignal.timeout(20000)])).then(v=>{if(!ac.signal.aborted)set(v as {rows:Entry[];more:boolean})}).catch(e=>{if(!ac.signal.aborted){set(undefined);note(e.message||'Summary unavailable')}});
  return ()=>ac.abort();
 },[version,site,request]);
 const rows=result?.rows.filter(r=>r.id);
 return <section><h3>Linked relationships</h3>{error?<p role="alert">{error} <button onClick={()=>retry(x=>x+1)}>Retry summary</button></p>:!rows?'Loading relationships…':!rows.length?'No linked scopes visible.':rows.map(r=><section key={r.id}><h4><a target="_blank" rel="noopener" href={href+'&partnership='+r.id}>WLM-PT-{r.id.padStart(6,'0')} · {r.name} ↗</a></h4><p>{r.stage} · {r.provenance} · Follow-up: {r.follow_up||'Not scheduled'}</p><p>{r.commercial_summary&&r.commercial_summary+' · '}Preparation {r.prepared?'recorded':'incomplete'} · execution locked</p></section>)}<p><a target="_blank" rel="noopener" href={href}>{result?.more?'View all relationships':'Open guided partnership workspace'} →</a></p></section>;
}