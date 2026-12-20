'use client';
import {useEffect,useRef,useState} from 'react';
import Icon from './command-icons';
import './whatsapp-live-templates.css';

type Component={kind:string;supported:boolean;header:string;body:string;footer:string;media:number;buttons:{title:string;type:string}[]};
type Template={id:string;sid:string;name:string;whatsappName:string;status:string;category:string;language:string;kinds:string[];purpose:string|null;seen:string;revision:number;missing:boolean;
 detail:{variables:string[];components:Component[];reason:string;approvedType:string;created:string;updated:string}|null};
type Catalogue={items:Template[];success:string|null;events:{outcome:string;started:string;finished:string;records:number|null}[];history:{revision:number;recorded:string;status:string;category:string}[]};
const endpoint='/api/welmity-whatsapp-templates';
const date=(s:string|null)=>s?new Date(s).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'}):'Never';
const label=(s:string)=>s.replaceAll('_',' ');
const stale=(s:string|null)=>!s||!Number.isFinite(Date.parse(s))||Date.now()-Date.parse(s)>86400000;
const outcomes:Record<string,string>={success:'Sync complete',running:'Sync in progress',rate_limited:'Twilio rate limit reached. Try again later.',duplicate:'Duplicate Content SID. Sync stopped.',unauthorized:'Twilio access denied.',invalid_response:'Incomplete or invalid provider data.',account_mismatch:'Provider account mismatch.',expired:'Sync interrupted.',limit:'Catalogue exceeds the safe page limit.',owner_required:'Active owner session required.',unavailable:'Catalogue or provider unavailable.'};
const state=(s:string)=>outcomes[s]||'Sync failed. Refresh before retrying.';
const sample=(s:string)=>s.replace(/\{\{\s*([\w.-]+)\s*\}\}/g,(_,key)=>`Sample ${key}`);
async function read(signal:AbortSignal,id=''):Promise<Catalogue>{
 const r=await fetch(endpoint+(id?'?id='+encodeURIComponent(id):''),{cache:'no-store',signal});
 if(!r.ok)throw Error(r.status===403?state('owner_required'):'Could not load templates. Check the catalogue connection.');
 return r.json();
}
function Status({value}:{value:string}){return <span className="wlt-status" data-status={value}>{label(value)}</span>}

function Details({id,close}:{id:string;close:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null);
 const [data,set]=useState<Catalogue>(),[error,fail]=useState('');
 useEffect(()=>{
  const ac=new AbortController(),el=dialog.current!;el.showModal();
  read(ac.signal,id).then(set).catch(e=>{if(!ac.signal.aborted)fail(e.message)});
  return ()=>{ac.abort();el.close()};
 },[id]);
 const item=data?.items[0],detail=item?.detail;
 return <dialog ref={dialog} className="wlt-drawer" aria-label="Template details" onCancel={close}>
  <header><strong>Template details</strong><button onClick={close}>Close</button></header>
  {error?<p role="alert">{error}</p>:!item||!detail?<p role="status">Loading details…</p>:<>
   <h2>{item.whatsappName||item.name}</h2><Status value={item.status}/> · {item.category} · {item.language} · Revision {item.revision}
   {(item.missing||stale(item.seen)||data?.events[0]?.outcome!=='success')&&<p className="wlt-warning">Historical evidence only. Refresh before relying on this status.</p>}
   <dl>{Object.entries({'Friendly name':item.name,'Content SID':item.sid,'WhatsApp name':item.whatsappName||'Not submitted','Approval type':detail.approvedType||'Not specified','Provider reason':detail.reason||'None supplied',
    'Operational mapping':item.purpose?label(item.purpose):'None','Provider created':item.detail?.created?date(detail.created):'Unavailable','Provider updated':detail.updated?date(detail.updated):'Unavailable','Last observed':date(item.seen),
    Variables:detail.variables.map(v=>`{{${v}}} → Sample ${v}`).join(' · ')||'None'}).map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
   <h3>WhatsApp preview</h3><p>Read-only · Sample values only. Approval does not authorize sending.</p>
   {detail.components.map(c=><section key={c.kind}><h4>{c.kind} · {c.supported?'Preview supported':'Unsupported component'}</h4>
    <div className="wlt-chat"><article>{c.media>0&&<small>Media required · {c.media} attachment(s)</small>}
     {c.header&&<b>{sample(c.header)}</b>}<p>{sample(c.body)||'No text body'}</p>{c.footer&&<small>{sample(c.footer)}</small>}
     {c.buttons.map((b,i)=><div key={i}>{sample(b.title)} · {b.type||'Button'}</div>)}</article></div>
    <small>Header: {sample(c.header)||'None'} · Footer: {sample(c.footer)||'None'} · Media: {c.media||'None'} · Buttons: {c.buttons.length}</small></section>)}
   <h3>Revision history</h3>{data?.history.map(h=><p key={h.revision}>v{h.revision} · {h.category} · {h.status} · {date(h.recorded)}</p>)}
   <h3>Recent account syncs</h3>{data?.events.map(e=><p key={e.started}>{date(e.started)} · {state(e.outcome)}</p>)}
  </>}
 </dialog>;
}

export default function WhatsAppLiveTemplates(){
 const [data,set]=useState<Catalogue>(),[error,fail]=useState(''),[busy,syncing]=useState(false),[refresh,reload]=useState(0);
 const [selected,open]=useState(''),[page,go]=useState(0),[query,search]=useState(''),[filters,filter]=useState<Record<string,string>>({});
 const latest=data?.events[0],running=latest?.outcome==='running';
 useEffect(()=>{
  const ac=new AbortController();
  read(ac.signal).then(value=>{set(value);fail('')}).catch(e=>{if(!ac.signal.aborted){set(undefined);fail(e.message)}});
  return ()=>ac.abort();
 },[refresh]);
 useEffect(()=>{const timer=setInterval(()=>reload(n=>n+1),running?5000:60000);return ()=>clearInterval(timer)},[running]);
 async function synchronize(){
  syncing(true);fail('');
  try{
   const r=await fetch(endpoint,{method:'POST',headers:{'X-Welmity-Action':'sync'}});
   if(!r.ok){const value=await r.json();fail(state(value.error));if(r.status===403)set(undefined)}
   if(r.ok||r.status===409||r.status===429||r.status===502)reload(n=>n+1);
  }catch{fail('Connection interrupted. Refresh to check the outcome.')}finally{syncing(false)}
 }
 const items=data?.items??[],fields={category:'categories',language:'languages',status:'statuses',kinds:'content types'};
 const keys=Object.keys(fields) as (keyof typeof fields)[];
 const results=items.filter(t=>[t.name,t.whatsappName,t.sid,t.purpose].join(' ').toLowerCase().includes(query.trim().toLowerCase())&&keys.every(k=>!filters[k]||[t[k]].flat().includes(filters[k])));
 const pages=Math.max(1,Math.ceil(results.length/10)),current=Math.min(page,pages-1);
 const pending=(s:string)=>['pending','received'].includes(s);
 const missing=items.filter(t=>t.missing).length;
 const recent=items.filter(t=>!t.missing&&!stale(t.seen));
 return <section className="wlt">
  <header><div><small>WHATSAPP / CONTENT</small><h1>Templates</h1><p>Provider approval is separate from live dispatch authorization.</p></div>
   <button className="wlt-sync" disabled={!data||busy||running} onClick={synchronize}><Icon name="refresh" size={17}/>{busy||running?'Synchronizing…':'Sync with Twilio'}</button></header>
  {error&&<p role="alert" className="wlt-warning">{error} <button onClick={()=>reload(n=>n+1)}>Refresh</button></p>}
  {!data?!error&&<p role="status">Loading catalogue…</p>:<>
   <div className="wlt-meta" role="status">Last successful sync: {date(data.success)} · {busy?'Sync in progress':latest?state(latest.outcome):'Not synchronized'}</div>
   {((latest&&!running&&latest.outcome!=='success')||(data.success&&stale(data.success))||missing>0)&&<p className="wlt-warning">Stored approval evidence may be stale. {missing>0&&`${missing} not seen in the last successful sync. `}Records retained; no dispatch changes.</p>}
   {recent.length<items.length&&<small>Total includes retained records. Status counts only include templates observed in the last successful sync within 24 hours.</small>}
   <div className="wlt-metrics">{['total','approved','pending','rejected','paused','disabled'].map(s=><div key={s}>{s}<strong>{s==='total'?items.length:recent.filter(t=>s==='pending'?pending(t.status):t.status===s||(s==='paused'&&t.status==='suspended')).length}</strong></div>)}</div>
   <div className="wlt-panel"><div className="wlt-filters"><input type="search" placeholder="Search name, SID or mapping" aria-label="Search templates" value={query} onChange={e=>{search(e.target.value);go(0)}}/>
    {keys.map(k=><select key={k} aria-label={fields[k]} value={filters[k]||''} onChange={e=>{filter({...filters,[k]:e.target.value});go(0)}}><option value="">All {fields[k]}</option>
     {[...new Set(items.flatMap(t=>t[k]))].sort().map(v=><option key={v} value={v}>{label(v)}</option>)}</select>)}</div>
    {!results.length?<div className="wlt-empty"><Icon name="cms" size={34}/><h3>{items.length?'No matching templates':'No business templates yet'}</h3>
     {items.length?<button onClick={()=>{filter({});search('');go(0)}}>Clear filters</button>:'Sync with Twilio to review available content. Authentication templates are excluded.'}</div>:<>
     {results.slice(current*10,current*10+10).map(t=><button className="wlt-row" key={t.id} onClick={()=>open(t.id)}><span><b>{t.whatsappName||t.name}</b><small>{t.kinds.join(' · ')}</small></span>
      <span>{t.category} · {t.language}<small>{t.purpose?label(t.purpose):'No operational mapping'}</small></span><span><Status value={t.status}/>{(t.missing||stale(t.seen))&&<small>Stale evidence</small>}</span><span>View ›</span></button>)}
     <footer><small>{results.length} results · Page {current+1} of {pages}</small><button disabled={!current} onClick={()=>go(current-1)}>Previous</button><button disabled={current+1>=pages} onClick={()=>go(current+1)}>Next</button></footer></>}
   </div>{selected&&items.some(t=>t.id===selected)&&<Details key={selected+data.success+latest?.outcome} id={selected} close={()=>open('')}/>}
  </>}
 </section>;
}