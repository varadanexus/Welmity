'use client';
import {useResumeRead} from './use-safe-refresh';
import {useEffect,useRef,useState} from 'react';
import Icon from './command-icons';
import {DraftRow} from './whatsapp-template-table';
import Editor,{Preview,WriteNotice,type Change,type Gate} from './whatsapp-template-editor';
import {blank,diagnosticText,editable,fieldsForBody,fixedUtility,issues,languages,workflow,type Draft,type Form} from '../../lib/admin/whatsapp-template-builder';
import './whatsapp-live-templates.css';
import {fieldTypes,type Choice,type InputField} from '../../lib/admin/whatsapp-template-messaging';
import {CampaignGrant} from './whatsapp-campaign-preferences';

type Component={kind:string;supported:boolean;header:string;body:string;footer:string;media:number;mediaKind?:string;buttons:{title:string;type:string}[]};
type Utility=Pick<Choice,'id'|'name'|'body'|'fields'|'revision'|'version'|'enabled'|'reason'>;
type Template={utility?:Utility;messaging?:Choice;id:string;sid:string;name:string;whatsappName:string;status:string;category:string;language:string;kinds:string[];purpose:string|null;seen:string;revision:number;missing:boolean;
 mediaKind?:string;detail:{variables:string[];components:Component[];reason:string;approvedType:string;created:string;updated:string}|null};
type Catalogue={items:Template[];success:string|null;events:{outcome:string;started:string;finished:string;records:number|null}[];history:{revision:number;recorded:string;status:string;category:string}[]};
const endpoint='/api/welmity-whatsapp-templates';
const date=(s:string|null)=>s?new Date(s).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'}):'Never';
const label=(s:string)=>s.replaceAll('_',' ');
const stale=(s:string|null)=>!s||!Number.isFinite(Date.parse(s))||Date.now()-Date.parse(s)>86400000;
const outcomes:Record<string,string>={success:'Sync complete',running:'Sync in progress',rate_limited:'Twilio rate limit reached. Try again later.',duplicate:'Duplicate Content SID. Sync stopped.',unauthorized:'Twilio access denied.',invalid_response:'Incomplete or invalid provider data.',account_mismatch:'Provider account mismatch.',expired:'Sync interrupted.',limit:'Catalogue exceeds the safe page limit.',owner_required:'Active owner session required.',unavailable:'Catalogue or provider unavailable.'};
const state=(s:string)=>outcomes[s]||'Sync failed. Refresh before retrying.';
const sample=(s:string)=>s.replace(/\{\{\s*([\w.-]+)\s*\}\}/g,(_,key)=>`Sample ${key}`);
async function read(signal:AbortSignal,id=''):Promise<Catalogue>{
 const r=await fetch(endpoint+(id?'?id='+encodeURIComponent(id):'?drafts=1'),{cache:'no-store',signal});
 if([401,403].includes(r.status))window.dispatchEvent(new Event('ems:denied'));
 if(!r.ok)throw Object.assign(Error(r.status===403?state('owner_required'):'Could not load templates. Check the catalogue connection.'),{status:r.status});
 return r.json();
}
function Status({value}:{value:string}){return <span className="wlt-status" data-status={value}>{label(value)}</span>}

const title=(s:string)=>label(s.replace(/^welmity_/i,'')).replace(/\b\w/g,c=>c.toUpperCase());
const nameOf=(t:Template)=>t.whatsappName||t.name.replace(/_w[a-f0-9]{32}$/,'');
function headline(d:Draft,linked?:Template){
 if(d.state!=='submitted')return workflow[d.state];
 const status=linked&&!linked.missing&&Date.parse(linked.seen)>Date.parse(d.updated)&&!['unknown','unsubmitted'].includes(linked.status)?linked.status:d.diagnostic?.status??d.history?.[0]?.diagnostic?.status;
 return !status?workflow.submitted:['pending','received'].includes(status)?'Awaiting WhatsApp approval':title(status);
}
function History({draft:d}:{draft:Draft}){
 return <details className="wlt-history"><summary>View submission history</summary>{d.history?.map(e=>{
  const x=e.diagnostic;
  return <section key={e.revision}><strong>v{e.revision} · {workflow[e.state]}</strong><small>{date(e.at)}</small>
   {x?<><span>{title(x.stage)} · {diagnosticText[x.kind]} {x.status&&title(x.status)}</span>
    <small>{[x.http&&`HTTP ${x.http}`,x.code&&`Twilio ${x.code}`,x.request].filter(Boolean).join(' · ')}</small></>:<small>{label(e.outcome)}</small>}</section>
 })}</details>;
}
const language=(code:string)=>Object.hasOwn(languages,code)?languages[code as keyof typeof languages]:code;
function duplicate(t:Template):Form{
 const c=t.detail?.components.find(v=>v.supported)??t.detail?.components[0],body=c?.body.slice(0,1024)||'';
 const buttons=(c?.buttons??[]).slice(0,3).map(b=>({type:b.type==='URL'?'URL' as const:b.type.startsWith('PHONE')?'PHONE' as const:'QUICK_REPLY' as const,title:b.title.slice(0,20),target:''}));
 return {...blank(),name:nameOf(t).slice(0,58)+'_copy',body,language:Object.hasOwn(languages,t.language)?t.language:'en',category:t.category.toLowerCase()==='marketing'?'MARKETING':'UTILITY',
  fields:fieldsForBody(body,[]),
  ...(c&&(buttons.length||c.header||c.footer)?{kind:'whatsapp/card',header:c.header.slice(0,60),footer:c.footer.slice(0,60),buttons}:{})};
}
function Copy({sid}:{sid:string}){
 const [msg,say]=useState('Copy Content SID');
 return <button onClick={async()=>{try{await navigator.clipboard.writeText(sid);say('Copied')}catch{say(sid)}}}>{msg}</button>;
}
function Availability({item,done,controls}:{item:Utility&{reason?:string};done:()=>void;controls?:React.ReactNode}){
 const [fields,set]=useState(item.fields),[busy,lock]=useState(false),[error,fail]=useState('');
 function change(i:number,v:Partial<InputField>){set(fields.map((f,j)=>i===j?{...f,...v}:f))}
 async function save(enabled:boolean){
  if(controls!==undefined)return;
  if(enabled&&!confirm(`Enable ${item.name} revision ${item.revision} for individual Inbox messaging with these fields? This does not send a message.`))return;
  lock(true);fail('');
  try{
   const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json','X-Welmity-Action':'messaging'},body:JSON.stringify({id:item.id,revision:item.revision,version:item.version,enabled,confirm:enabled,fields})});
   if(!response.ok)throw Error((await response.json()).error);done();
  }catch(e){fail((e as Error).message);lock(false)}
 }
 return <section className="wlt-availability"><h3>{item.enabled?'Enabled':'Disabled'} for messaging</h3>
  <p>{item.reason||'Local Inbox permission only. Operational mappings and provider approval are separate.'}</p>
  {!item.reason&&fields.map((f,i)=><fieldset key={f.key} disabled={busy||controls!==undefined}><legend>{`{{${f.key}}}`}</legend>
   <label>Field label<input value={f.label} maxLength={80} onChange={e=>change(i,{label:e.target.value})}/></label>
   <label>Input type<select value={f.type} onChange={e=>change(i,{type:e.target.value as InputField['type']})}>{Object.entries(fieldTypes).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label></fieldset>)}
  {error&&<p role="alert">{error}</p>}
  <div className="wlt-actions">{controls!==undefined?controls:<>{!item.reason&&<button disabled={busy||fields.some(f=>!f.label.trim())} onClick={()=>save(true)}>{item.enabled?'Confirm field changes':'Enable for messaging'}</button>}
  {item.enabled&&<button disabled={busy} onClick={()=>save(false)}>Disable for messaging</button>}</>}</div></section>;
}
function Details({id,close,start,edit,projection,availability}:{id:string;close:()=>void;start:string;edit:(f:Form)=>void;projection?:Template;availability?:React.ReactNode}){
 const [tab,select]=useState(start);
 const dialog=useRef<HTMLDialogElement>(null);
 const [data,set]=useState<Catalogue>(),[error,fail]=useState('');
 useEffect(()=>{
  const ac=new AbortController(),el=dialog.current!;el.showModal();
  if(!projection)read(ac.signal,id).then(set).catch(e=>{if(!ac.signal.aborted)fail(e.message)});
  return ()=>{ac.abort();el.close()};
 },[id,!!projection]);
 const item=projection??data?.items[0],detail=item?.detail;
 return <dialog ref={dialog} className="wlt-drawer" aria-label="Template details" onCancel={close}>
  <header><strong>Template details</strong><button aria-label="Close" onClick={close}><Icon name="wa-close"/></button></header>
  {error?<p role="alert">{error}</p>:!item||!detail?<p role="status">Loading details…</p>:<>
   <h2>{title(nameOf(item))}</h2><p>{nameOf(item)}</p><Status value={item.status}/> · {item.category}{item.language&&' · '+language(item.language)} · Revision {item.revision}
   {!projection&&<div className="wlt-actions"><Copy sid={item.sid}/><button onClick={()=>edit(duplicate(item))}>Duplicate as draft</button></div>}
   {(item.missing||stale(item.seen)||(!projection&&data?.events[0]?.outcome!=='success'))&&<p className="wlt-warning">Historical evidence only. Refresh before relying on this status.</p>}
   <div className="wlt-tabs">{['Overview','Preview','Variables','Approval',...(!projection?['History']:[]),...(item.messaging||projection?['Messaging']:[])].map(v=><button key={v} aria-pressed={tab===v} onClick={()=>select(v)}>{v}</button>)}</div>
   {tab==='Messaging'&&availability}
   {tab==='Messaging'&&item.messaging&&<Availability item={item.messaging} done={close}/>}
    {tab==='Messaging'&&item.messaging&&<CampaignGrant key={item.id} id={item.id} revision={item.revision}/>}
   {tab==='Overview'&&<dl>{Object.entries(projection?{'Friendly name':item.name,'WhatsApp name':item.whatsappName,'Operational mapping':item.purpose?label(item.purpose):'None','Last observed':date(item.seen),Components:item.kinds.join(', ')}:{'Friendly name':item.name,'Content SID':item.sid,'WhatsApp name':item.whatsappName||'Not submitted',
    'Operational mapping':item.purpose?label(item.purpose):'None','Provider created':item.detail?.created?date(detail.created):'Unavailable','Provider updated':detail.updated?date(detail.updated):'Unavailable','Last observed':date(item.seen),
    Components:item.kinds.join(', ')}).map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
   {tab==='Approval'&&<><p>{detail.approvedType||'Type not supplied'} · {item.status}</p><p>Provider reason: {detail.reason||'None supplied'}</p><p>Approval does not authorize sending.</p></>}
   {tab==='Variables'&&<p>{detail.variables.map(v=>`{{${v}}} → Sample ${v}`).join(' · ')||'None'}</p>}
   {tab==='Preview'&&<>
   {detail.components.map(c=><section key={c.kind}><h4>{c.kind} · {c.supported?'Preview supported':'Unsupported component'}</h4>
    <Preview header={sample(c.header)} body={sample(c.body)} footer={sample(c.footer)} buttons={c.buttons.map(b=>({...b,title:sample(b.title)}))} media={c.media?c.mediaKind||'Media':''}/></section>)}</>}
   {tab==='History'&&<><h3>Revision history</h3>{data?.history.map(h=><p key={h.revision}>v{h.revision} · {h.category} · {h.status} · {date(h.recorded)}</p>)}
   <h3>Recent account syncs</h3>{data?.events.map(e=><p key={e.started}>{date(e.started)} · {state(e.outcome)}</p>)}
   </>}
  </>}
 </dialog>;
}

import type {CommandActor} from './command-navigation';
import {permitsCommunication,type CommunicationAction} from '../../lib/admin/communication-access';
import {TemplateTable,TemplatePages} from './whatsapp-template-table';
export default function WhatsAppLiveTemplates({staff}:{staff?:CommandActor}){
 return <TemplateManager key={staff?JSON.stringify([staff.id,staff.permissions]):'owner'} staff={staff}/>;
}
function TemplateManager({staff}:{staff?:CommandActor}){
 const can=(key:CommunicationAction)=>!staff||permitsCommunication(staff,key);
 const author=can('whatsapp-live-templates.author'),submitDraft=can('whatsapp-live-templates.submit');
 const write=useRef<AbortController|null>(null);
 useEffect(()=>()=>write.current?.abort(),[]);
 async function assigned(key:CommunicationAction,signal:AbortSignal,body:object={}){
  if(!staff||!can(key))throw Error();
  const r=await fetch('/api/welmity-whatsapp-assigned',{method:'POST',cache:'no-store',credentials:'same-origin',headers:{'Content-Type':'application/json'},signal,body:JSON.stringify({...body,key})});
  if(!r.ok){const v=await r.json().catch(()=>null);throw Error(v?.error||'Catalogue access unavailable.')}return r.json();
 }
 const [data,set]=useState<Catalogue&Gate&{drafts?:Draft[]}>(),[error,fail]=useState(''),[busy,syncing]=useState(false),[refresh,reload]=useState(0);

 const [editor,edit]=useState<{initial:Form;draft?:Draft;copy?:boolean;localCopy?:boolean}>(),[tab,switchTo]=useState('total'),[start,section]=useState('Overview');
 const [sort,order]=useState('Default'),[more,expand]=useState(false),[note,notify]=useState('');
 const [selected,open]=useState(''),[page,go]=useState(0),[query,search]=useState(''),[filters,filter]=useState<Record<string,string>>({});
 useResumeRead(()=>reload(n=>n+1),!busy&&!editor&&!selected,'whatsapp');
 const latest=data?.events[0],running=latest?.outcome==='running';
 useEffect(()=>{
  const ac=new AbortController();
  if(staff){
   const drafts=tab==='drafts'&&(author||submitDraft);
   fail('');
   assigned(drafts?(author?'whatsapp-live-templates.author':'whatsapp-live-templates.submit'):'whatsapp-live-templates.view',ac.signal,drafts?{action:'list'}:{}).then(rows=>{
    if(ac.signal.aborted)return;if(!Array.isArray(rows))throw Error();
    if(!drafts&&rows.some(t=>!t.detail||!t.utility||!Array.isArray(t.kinds)))throw Error('Invalid catalogue response.');
    set({success:null,events:[],history:[],items:drafts?[]:rows,drafts:drafts?rows.filter(d=>fixedUtility(d.form)).map(d=>({id:d.id,form:d.form,revision:d.revision,state:d.state,outcome:d.outcome,created:'',updated:'',sid:null,provider:null,reason:null})):[]});
   }).catch(e=>{if(!ac.signal.aborted){edit(undefined);fail(e.message||'Catalogue unavailable. Check access and refresh.')}});
   return ()=>ac.abort();
  }
  read(ac.signal).then(value=>{if(!ac.signal.aborted){set(value);fail('')}}).catch(e=>{if(!ac.signal.aborted&&(!data||[401,403].includes(e.status))){set(undefined);fail(e.message)}});
  return ()=>ac.abort();
  },[refresh,staff,staff&&tab==='drafts']);
 useEffect(()=>{const timer=setInterval(()=>{if(!document.hidden&&!busy&&!editor&&!selected)reload(n=>n+1)},running?5000:60000);return ()=>clearInterval(timer)},[running,busy,editor,selected]);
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
 const pending=(s:string)=>['pending','received'].includes(s);
 const missing=items.filter(t=>t.missing).length;
 const recent=items.filter(t=>!t.missing&&!stale(t.seen));
 const matches=(t:Template,s:string)=>s==='pending'?pending(t.status):t.status===s||(s==='paused'&&t.status==='suspended');
 const local=tab==='drafts',term=query.trim().toLowerCase();
 const results=(tab==='total'?items:recent.filter(t=>matches(t,tab))).filter(t=>[title(nameOf(t)),t.name,t.whatsappName,t.sid,t.purpose,t.utility?.body].join(' ').toLowerCase().includes(term)&&keys.every(k=>!filters[k]||[t[k]].flat().includes(filters[k]))&&(!filters.live||filters.live===(t.utility?.enabled?'Enabled':'Disabled')));
 if(sort!=='Default')results.sort((a,b)=>sort==='Latest'?Date.parse(b.seen)-Date.parse(a.seen):sort==='Status'?a.status.localeCompare(b.status):nameOf(a).localeCompare(nameOf(b))*(sort==='Name A–Z'?1:-1));
 const list=(data?.drafts??[]).filter(d=>[d.form.name,d.sid,d.state].join(' ').toLowerCase().includes(term));
 const count=local?list.length:results.length,pages=Math.max(1,Math.ceil(count/10)),current=Math.min(page,pages-1),offset=current*10;
 function choose(s:string){switchTo(s);go(0);search('');filter({});expand(false)}
 async function scopedChange(body:Record<string,unknown>):Promise<Draft|null>{
  if(write.current||!(body.action==='submit'?submitDraft:author)||!['submit','save'].includes(String(body.action)))throw Error('Action unavailable.');
  const ac=new AbortController();write.current=ac;const submit=body.action==='submit';
  try{
   const v=await assigned(submit?'whatsapp-live-templates.submit':'whatsapp-live-templates.author',ac.signal,body);
   if(!v.ok||ac.signal.aborted)throw Error();
   choose('drafts');reload(n=>n+1);
   if(submit||v.reopen){notify(submit?'Submission request processed. Check Drafts for the outcome before retrying.':'Draft saved. Reopen the saved revision to review it.');return null}
   if(!v.draft?.id||!Number.isInteger(v.draft.revision))throw Error();return v.draft;
  }catch{throw Error('Change not confirmed. Check Drafts before retrying.')}finally{write.current=null}
 }
 function messaging(t:Utility){
  const key=t.enabled?'whatsapp-live-templates.disable':'whatsapp-live-templates.enable';
  const label=t.enabled?'Disable':'Enable';
  async function apply(){
   if(write.current||!confirm(`${label} ${t.name} for messaging? No message will be sent.`))return;
   const ac=new AbortController();write.current=ac;syncing(true);
   try{await assigned(key,ac.signal,{id:t.id,revision:t.revision,version:t.version,confirm:true});notify('Messaging availability updated.')}
   catch{notify('Change not confirmed. Check availability before retrying.')}
   finally{write.current=null;syncing(false);open('');reload(n=>n+1)}
  }
  return <Availability item={t} done={()=>open('')} controls={can(key)&&!t.reason&&<button disabled={busy} onClick={apply}>{label} for messaging</button>}/>;
 }
 const change:Change=async body=>{
  if(staff)throw Error('Action unavailable.');
  const messages:Record<string,string>={owner_required:'Active owner session required.',disabled:'Provider writes are disabled.',conflict:'Revision changed. Close and reopen the draft.',duplicate:'Name or SID already reserved. Sync and review existing content.',identity:'Could not verify the configured account.',busy:'Please wait 90 seconds before reconciling.',unresolved:'Not confirmed. Sync and reconcile again. Do not recreate content.',locked:'Locked. Check the latest workflow state.',invalid:'Invalid draft. Check the fields.'};
  messages.contradiction='Prior submission evidence conflicts with the provider. Do not retry. Verify the SID with Twilio support.';
  messages.unresolved='Could not verify account, content, samples or approval status. Sync and check again. Do not recreate content.';
  const unknown='Outcome unavailable. Refresh Drafts before taking any further action.';
  try{
   const r=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json','X-Welmity-Action':'draft'},body:JSON.stringify(body),signal:AbortSignal.timeout(28000)});
   const result=await r.json();if(!r.ok)throw Error(messages[result.error]||unknown);
   const d:Draft=result.draft;choose('drafts');notify([headline(d),d.diagnostic&&diagnosticText[d.diagnostic.kind],d.state==='submitted'?'Sync for updates.':''].filter(Boolean).join(' · '));return d;
  }catch(e){throw Error(e instanceof Error&&Object.values(messages).includes(e.message)?e.message:unknown)}finally{reload(n=>n+1)}
 };
 function view(t:Template,s='Overview'){section(s);open(t.id)}
 function asCopy(initial:Form,localCopy=false){open('');edit({initial,copy:true,localCopy})}
 function facet(k:keyof typeof fields){
  return <select key={k} aria-label={fields[k]} value={filters[k]||''} onChange={e=>{if(k==='status')switchTo('total');filter({...filters,[k]:e.target.value});go(0)}}>
   <option value="">{k==='status'?'Approval status':'All '+fields[k]}</option>
   {[...new Set(items.flatMap(t=>t[k]))].sort().map(v=><option key={v} value={v}>{k==='language'?language(v):title(v)}</option>)}
  </select>;
 }
 const active=Object.values(filters).filter(Boolean);
 return <section className="wc-home wlt">
  <header><div><small><Icon name="whatsapp" size={17}/> WELMITY · WHATSAPP CONTENT</small><h1>Templates</h1><p>Manage WhatsApp templates, drafts and approvals.</p></div>
   <div className="wlt-actions">{!staff&&<button disabled={busy||running||!staff&&!data} onClick={synchronize}><Icon name="refresh" size={16}/>{busy||running?'Synchronizing…':'Sync with Twilio'}</button>}
   {author&&<button className="wlt-primary" disabled={!data||busy} onClick={()=>edit({initial:blank()})}><Icon name="wa-new" size={16}/>Create Template</button>}</div></header>
  {note&&<p role="status" className="wlt-meta">{note} <button onClick={()=>notify('')} aria-label="Dismiss"><Icon name="wa-close" size={14}/></button></p>}
  {error&&<p role="alert" className="wlt-warning">{error} </p>}
  {!data?!error&&<p role="status">Loading catalogue…</p>:<>
   {!staff&&<>
   <div className="wlt-meta" role="status"><Icon name="schedules" size={15}/> Last successful sync: {date(data.success)} <span>{busy?'Sync in progress':latest?.outcome==='success'?'Twilio reachable at last sync':latest?state(latest.outcome):'Not synchronized'}</span></div>
   {((latest&&!running&&latest.outcome!=='success')||(data.success&&stale(data.success))||missing>0)&&<p className="wlt-warning">Stored approval evidence may be stale. {missing>0&&`${missing} not seen in the last successful sync. `}Records retained; no dispatch changes.</p>}
   {recent.length<items.length&&<small>Total includes retained records. Status counts only include templates observed in the last successful sync within 24 hours.</small>}
   <WriteNotice enabled={data.enabled} infrastructure={data.infrastructure}/>
   </>}
   {(!staff||!local)&&<div className="wlt-metrics">{['total','approved','pending','rejected','paused','disabled'].filter(s=>!staff||s==='total'||recent.some(t=>matches(t,s))).map((s,i)=><button key={s} data-status={s} aria-pressed={tab===s} onClick={()=>choose(s)}><Icon name={['cms','wa-select','schedules','wa-close','wa-muted','wa-stop'][i]} size={17}/><span>{title(s)}</span><strong>{s==='total'?items.length:recent.filter(t=>matches(t,s)).length}</strong></button>)}</div>}
   <div className="wlt-panel"><div className="wlt-tabs">{['total',...(author||submitDraft?['drafts']:[]),...['approved','pending','rejected'].filter(s=>!staff||recent.some(t=>matches(t,s)))].map(s=><button key={s} aria-pressed={tab===s} onClick={()=>choose(s)}>{s==='total'?'All Templates':title(s)}</button>)}</div>
    <div className="wlt-filters"><label><Icon name="search" size={16}/><input type="search" placeholder={local?'Search drafts':'Search templates'} aria-label="Search templates" value={query} onChange={e=>{search(e.target.value);go(0)}}/></label>
    {!local&&<>
     {staff&&<select aria-label="Messaging availability" value={filters.live??''} onChange={e=>{filter({...filters,live:e.target.value});go(0)}}><option value="">All availability</option><option>Enabled</option><option>Disabled</option></select>}{(['category','status'] as const).map(facet)}
     <button className="wlt-expand" aria-expanded={more} aria-controls="wlt-extra" onClick={()=>expand(!more)}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M3 7h5m4 0h9M3 17h10m4 0h4"/><circle cx="10" cy="7" r="2"/><circle cx="15" cy="17" r="2"/></svg>Filters ({active.length})</button>
     <div hidden={!more} id="wlt-extra" onKeyDown={e=>{if(e.key==='Escape'){expand(false);document.querySelector<HTMLButtonElement>('.wlt-expand')?.focus()}}}>{(!staff||items.some(t=>t.language))&&facet('language')}{facet('kinds')}</div>
     <select aria-label="Sort by" value={sort} onChange={e=>{order(e.target.value);go(0)}}>{['Default','Name A–Z','Name Z–A',...(!staff?['Latest']:[]),'Status'].map(v=><option key={v} value={v}>{v==='Default'?'Sort: Default':v}</option>)}</select>
    </>}
    </div>
    {(active.length>0||query||(!local&&tab!=='total'))&&<div className="wlt-meta">{[...active,...(!local&&tab!=='total'?[tab]:[])].join(' · ')} <button onClick={()=>choose(local?'drafts':'total')}>Clear filters</button></div>}
    {!count?<div className="wlt-empty"><Icon name="cms" size={32}/><h3>{local?'No matching drafts':items.length||staff?'No matching templates':'No business templates yet'}</h3>{!staff&&!items.length&&!local&&'Sync with Twilio. Authentication templates are excluded.'}</div>:<>
     {local?<><p className="wlt-meta">Local drafts & submission history</p>{list.slice(offset,offset+10).map(d=>{
      const linked=!staff&&d.sid?items.find(t=>t.sid===d.sid):undefined;
      const x=d.history?.[0]?.diagnostic;
      return <DraftRow key={d.id} draft={d} name={title(d.form.name)} status={headline(d,linked)} meta={!staff&&<><small>Created {date(d.created)} · Updated {date(d.updated)}</small><small>{d.sid}</small>{d.history&&<History draft={d}/>}</>} diagnostic={!staff&&<>{!editable(d)&&<small>{d.state==='submitted'?'Sync to refresh WhatsApp status.':d.retryEligible?'Verified. Review the existing SID before submitting.':d.state==='approval_unknown'&&d.outcome==='reconciled'?'First check complete. Check again after 90 seconds.':'Check provider status before proceeding.'}</small>}{x&&x.kind!=='confirmed'&&<small>{diagnosticText[x.kind]}</small>}</>}>
       <details><summary>Preview</summary><Preview {...d.form}/></details>
       {(editable(d)||(d.retryEligible&&data?.enabled))&&<button onClick={()=>edit({draft:d,initial:d.form})}>{editable(d)?author?'Edit draft':'Review for submission':'Retry approval'}</button>}
       {linked&&<button onClick={()=>view(linked)}>Open template details</button>}
       {!staff&&(editable(d)?<button onClick={()=>{if(confirm('Delete this unpublished local draft? No provider content will change.'))change({action:'delete',id:d.id,revision:d.revision,confirm:true}).catch(e=>notify(e.message))}}>Delete</button>:d.state!=='submitted'&&<button onClick={()=>change({action:'reconcile',id:d.id,revision:d.revision}).catch(e=>notify(e.message))}>Check provider status</button>)}
       {author&&(editable(d)||d.state==='submitted')&&<button onClick={()=>asCopy({...d.form,name:d.form.name.slice(0,58)+'_copy'},true)}>Duplicate as draft</button>}</DraftRow>})}</>:
     <TemplateTable scoped={!!staff}>{results.slice(offset,offset+10).map(t=>{
      const kind=t.mediaKind||t.kinds.map(v=>v.split('/').pop()).join(', ');
      const availability=t.utility??t.messaging;
      return <tr key={t.id}><td><button className="wlt-row" onClick={()=>view(t)}><b>{title(nameOf(t))}</b><small>{nameOf(t)}</small></button></td><td><span className="wlt-category">{title(t.category.toLowerCase())}</span></td>{!staff&&<td>{language(t.language)}</td>}
       <td><Icon name={/video/.test(kind)?'meetings':/media|image/.test(kind)?'media':/document/.test(kind)?'documents':/reply|card|action/.test(kind)?'wa-reply':'communications'} size={15}/> {kind}</td>
       <td><Status value={t.status}/>{(t.missing||stale(t.seen))&&<small>Stale evidence</small>}{availability&&<button className="wlt-row" onClick={()=>view(t,'Messaging')}><small>{availability.enabled?'Enabled':'Disabled'} for messaging</small><small>{availability.reason}</small></button>}</td>{!staff&&<><td>{t.purpose?title(t.purpose):'Unmapped'}</td><td>{date(t.seen)}</td></>}
       <td><button popoverTarget={'menu'+t.id} aria-label={'Actions for '+nameOf(t)} onClick={e=>{const box=e.currentTarget.getBoundingClientRect(),menu=document.getElementById('menu'+t.id)!;menu.style.top=Math.max(4,Math.min(innerHeight-228,box.bottom))+'px';menu.style.right=Math.max(4,innerWidth-box.right)+'px'}}><Icon name="wa-more" size={16}/></button>
        <div popover="auto" className="wlt-menu" id={'menu'+t.id} onClick={e=>e.currentTarget.hidePopover()}>{['Overview','Preview',staff?'Messaging':'History'].map(s=><button key={s} onClick={()=>view(t,s)}>{s==='Overview'?'View details':s==='History'?'View revision history':s}</button>)}{!staff&&<Copy sid={t.sid}/>}{author&&(!staff||t.utility?.fields.length===0)&&<button onClick={async()=>{if(staff){asCopy(duplicate(t),true);return}try{asCopy(duplicate((await read(AbortSignal.timeout(8000),t.id)).items[0]))}catch{notify('Unable to load content. Refresh and retry.')}}}>Duplicate as draft</button>}</div></td></tr>})}</TemplateTable>}
     <TemplatePages count={count} current={current} pages={pages} go={go}/></>}
   </div>{items.filter(t=>t.id===selected).map(t=><Details key={selected+data.success+latest?.outcome} start={start} edit={asCopy} id={selected} projection={staff?t:undefined} availability={t.utility&&messaging(t.utility)} close={()=>{open('');reload(n=>n+1)}}/>)}
  </>}
  {editor&&(author||submitDraft)&&<Editor {...editor} utilityOnly={!!staff} enabled={staff?can('whatsapp-live-templates.submit'):data?.enabled===true&&data.infrastructure===true} infrastructure={staff?true:data?.infrastructure} change={staff?scopedChange:change} close={()=>edit(undefined)}/>}
 </section>;
}