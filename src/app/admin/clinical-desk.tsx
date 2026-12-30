'use client';
import {useResumeRead} from './use-safe-refresh';
import {useEffect,useState} from 'react';
import {fields,states,type Card,type Copy,type Entry,type EventRow,type Register} from '../../lib/clinical';
import BulkPanel from './clinical-bulk-panel';
import type {BulkRow} from '../../lib/clinical-bulk';
import ClinicalCopy from '../../components/clinical-copy';
import './clinical-desk.css';

type Payload=Record<string,unknown>;
type Props={request:(path:string,body:Payload,signal?:AbortSignal)=>Promise<unknown>};
const labels:Record<string,string>={inform:'Publish as information',edit:'Save clinical revision',reconcile:'Replace with current source',submit:'Submit for review',start:'Begin review',correct:'Request corrections',approve:'Approve exact revision',publish:'Publish reviewed edition',withdraw:'Withdraw',archive:'Archive',reopen:'Reopen as draft',suspend:'Emergency suspension',note:'Add note',verify:'Verify signed evidence'};
const keyOf=({path,source,version}:Card)=>({path,source,version});
const keys=Object.keys(fields) as (keyof Copy)[];
const size=12;
export default function ClinicalDesk({request}:Props){
 const [data,set]=useState<Register>(),[entry,open]=useState<Entry>(),[busy,wait]=useState(true),[msg,tell]=useState('');
 const [history,events]=useState<EventRow[]>([]),[picked,pick]=useState<string[]>([]),[page,go]=useState(0);
 const [query,find]=useState(''),[family,filter]=useState(''),[status,stage]=useState(''),[category,group]=useState(''),[mine,only]=useState(false);
 const [draft,edit]=useState<Copy>(),[note,annotate]=useState(''),[compare,choose]=useState(-1);
 const [bulk,report]=useState<BulkRow[]>();
 const call=(op:string,args:Payload={},signal?:AbortSignal)=>request('',{...args,action:'clinical-editorial',op},signal);
 function error(e:unknown){
  if([401,403].includes((e as {status?:number}).status??0)){report(undefined);set(undefined);open(undefined);events([]);edit(undefined)}
  tell(e instanceof Error?e.message:'Request failed. Refresh the register.');
 }
 useEffect(()=>{
  const controller=new AbortController();
  request('',{action:'clinical-editorial',op:'list'},controller.signal).then(r=>{if(!controller.signal.aborted)set(r as Register)}).catch(e=>{if(!controller.signal.aborted)error(e)}).finally(()=>{if(!controller.signal.aborted)wait(false)});
  return ()=>controller.abort();
 },[request]);
 const dirty=!!entry&&keys.some(k=>entry.copy[k]!==draft?.[k]);
 useResumeRead(async signal=>{
  try{const next=await call('list',{},signal);if(!signal.aborted)set(next as Register)}
  catch(e){if(!signal.aborted&&[401,403].includes((e as {status?:number}).status??0))error(e)}
 },!busy&&!entry&&!picked.length,'clinical-editorial');
 async function load(path='',refresh=false){
  if(refresh){report(undefined);set(await call('list') as Register);pick([]);go(0)}
  if(path){report(undefined);
   const item=await call('open',{path}) as Entry;
   const revisions=await call('history',{path}) as EventRow[];
   open(item);edit(item.copy);events(revisions);choose(-1);annotate('');
  }else{open(undefined);edit(undefined);events([])}
 }
 async function task(fn:()=>Promise<void>){if(busy)return;wait(true);tell('');try{await fn()}catch(e){error(e)}finally{wait(false)}}
 function navigate(path='',refresh=false){if(!dirty||confirm('Discard unsaved text?'))void task(()=>load(path,refresh))}
 function act(op:string,extra:Payload={}){
  if(!data)return;
  const selection=data.rows.filter(row=>picked.includes(row.path)).map(keyOf);
  if(!['note','start','submit','category'].includes(op)&&!confirm(`${labels[op]??'Assign team'} · ${entry?.path??selection.length+' resources'}? Clinical edits and reassignment cancel approval and remove managed editions from public display.`))return;
  void task(async()=>{
   if(op==='verify'){
    const file=extra.evidence;
    if(!(file instanceof File)||!file.size||file.size>2097152)throw Error('Choose the registered file, up to 2 MiB.');
    const bytes=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());
    extra={attest:true,proof:Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('')};
   }
    await call(op,{...(entry?{...keyOf(entry),revision:entry.revision}:{items:selection}),note:entry?note:'',...extra});
    const path=entry?.path;open(undefined);edit(undefined);pick([]);
    tell('Saved. Refreshing…');await load(path,true);tell('Change recorded in revision history.');
   });
  }
 const rows=data?.rows??[],selected=entry?[entry]:rows.filter(r=>picked.includes(r.path));
 function select(paths:string[]){
  if(paths.length>130){tell('Narrow the selection to 130 resources or fewer.');return}
  report(undefined);pick(paths);tell('');
 }
 async function readiness(){
  report(undefined);
  report(await call('bulk-readiness',{items:picked.map(path=>({path}))}) as BulkRow[]);
 }
 async function saveBatch(op:string,payload:Payload){
  const result=await call(op,payload) as {processed:number};
  report(undefined);
  const message=`Saved ${result.processed} records. `;
  try{set(await call('list') as Register);await readiness();tell(message+'Readiness refreshed.')}
  catch(e){error(e);tell(message+'Refresh the register before continuing.')}
 }
 const filtered=rows.filter(r=>(!status||r.status===status)&&(!family||r.path.split('/')[1]===family)&&(!category||r.category===category)&&(!mine||r.author===data?.me||r.reviewer===data?.me)&&[r.title,r.path,r.match,r.category].join(' ').toLowerCase().includes(query.toLowerCase())).sort((a,b)=>a.category.localeCompare(b.category)||a.title.localeCompare(b.title));
 const shown=filtered.slice(page*size,page*size+size),total=Math.max(1,Math.ceil(filtered.length/size));
 const allow=(op:string)=>entry?.allowed.includes(op);
 const compareTo=history.find(h=>h.version===compare)?.copy??entry?.baseline;
 const assignments=data?.rights.includes('assign')&&selected.length>0&&(!entry||allow('assign'))&&<details className="ce-panel" key={entry?.version??picked.join('|')}><summary>Team & category · {selected.length} selected</summary>
  <form onSubmit={e=>{e.preventDefault();act('category',Object.fromEntries(new FormData(e.currentTarget)))}}><label>Internal category<input required maxLength={80} name="category" defaultValue={entry?.category}/></label><button>Set category</button></form>
  <form onSubmit={e=>{e.preventDefault();act('assign',Object.fromEntries(new FormData(e.currentTarget)))}}>
   {(['author','reviewer'] as const).map(role=><label key={role}>{role==='author'?'Author':'Medical reviewer'}<select required name={role} defaultValue={entry?.[role]??''}><option value="">Select employee</option>{data.people.map(p=><option key={p.id} value={p.id}>{p.name} · {p.id.slice(-6)}</option>)}</select></label>)}
   <label>Qualification<input required name="qualification" maxLength={180} defaultValue={entry?.credit.qualification}/></label>
   <label>Speciality<input required name="speciality" maxLength={120} defaultValue={entry?.credit.speciality}/></label><button>Assign team</button>
  </form></details>;
 return <main className="wa-main"><div className="wa-content ce" aria-busy={busy}>
  <header><div><small>WEBSITE MANAGEMENT / CLINICAL GOVERNANCE</small><h1>Clinical editorial</h1><p>English guides · Owner publication does not require review, evidence or expiry. Clinical review is optional.</p></div>
   </header>
  <p role="status">{busy?'Retrieving secure records…':msg}</p>
  <fieldset disabled={busy}>
  {data&&!entry&&<>
   <div className="ce-stats">{['','Awaiting Review','Under Review','Corrections Required','Approved','Published','Expired','Suspended'].map(s=><button key={s} aria-pressed={status===s} onClick={()=>{stage(s);go(0)}}><strong>{rows.filter(r=>!s||r.status===s).length}</strong>{s||'All resources'}</button>)}</div>
   <div className="ce-panel"><div className="ce-bar"><label>Find a guide<input type="search" placeholder="Title, path or source" value={query} onChange={e=>{find(e.target.value);go(0)}}/></label>
    {([['Family',family,filter,['knowledge','treatments','specialities']],['Status',status,stage,states],['Category',category,group,[...new Set(rows.map(r=>r.category))].sort()]] as const).map(([name,value,update,options])=><label key={name}>{name}<select value={value} onChange={e=>{update(e.target.value);go(0)}}><option value="">All</option>{options.map(x=><option key={x}>{x}</option>)}</select></label>)}
    <label><input type="checkbox" checked={mine} onChange={e=>{only(e.target.checked);go(0)}}/> My assignments</label>
    </div><p>{filtered.length} results · {picked.length}/130 selected across all pages</p>
    <button onClick={()=>select(filtered.map(r=>r.path))}>Select filtered</button>
    <button onClick={()=>select(rows.filter(r=>(data.owner||!r.urgent)&&r.source&&r.match!=='Reconcile'&&!['Published','Suspended','Withdrawn','Archived'].includes(r.status)).map(r=>r.path))}>Select all eligible candidates</button>
    {picked.length>0&&<><button onClick={()=>select([])}>Clear selection</button><button onClick={()=>void task(readiness)}>Review selected readiness</button></>}
    {bulk&&data&&<BulkPanel key={bulk.map(r=>r.path+':'+r.version).join('|')} rows={bulk} data={data} task={task} save={saveBatch}/>}
    {shown.map((r,i)=><div key={r.path}>{shown[i-1]?.category!==r.category&&<h3>{r.category} <button onClick={()=>select(rows.filter(x=>x.category===r.category&&x.path.split('/')[1]===r.path.split('/')[1]).map(x=>x.path))}>Select entire group · {r.path.split('/')[1]}</button></h3>}
     <div className="ce-row"><input aria-label={'Select '+r.title} type="checkbox" checked={picked.includes(r.path)} disabled={!picked.includes(r.path)&&picked.length>=130} onChange={e=>select(e.target.checked?[...picked,r.path]:picked.filter(p=>p!==r.path))}/>
     <button onClick={()=>navigate(r.path)}>{r.title}<small>{r.path}</small></button><span>{r.urgent?'Emergency only':r.match}</span><b data-state={r.status}>{r.status}</b><span>{r.expires||'—'}</span>
    </div></div>)}
   <div className="ce-bar"><button disabled={!page} onClick={()=>go(page-1)}>Previous</button> Page {page+1} / {total} <button disabled={page+1>=total} onClick={()=>go(page+1)}>Next</button></div></div>
  </>}
  {entry&&draft&&<div key={entry.path+':'+entry.version}>
   <button onClick={()=>navigate()}>← Register</button><h2>{entry.title}</h2><p>{entry.path} · v{entry.version} · {entry.match} · <b>{entry.status}</b></p>
   {entry.urgent&&<p>Only the fixed emergency warning and safety information can be published. No appointments or referrals.</p>}
   <div className="ce-grid"><section className="ce-panel"><h3>Guide</h3>
    {allow('inform')&&<><p>Publish the original page or the saved headline, summary and body if edited. No review fields or credits will be displayed.</p><button disabled={dirty} onClick={()=>act('inform',{attest:true})}>Publish as information</button></>}
    {keys.map(k=><label key={k}>{fields[k]}<textarea readOnly={!allow('edit')} rows={k==='body'?12:k==='title'?2:4} maxLength={({title:160,body:10000,summary:480,sources:3000,scope:500,disclosure:500})[k]} value={draft[k]} onChange={e=>edit({...draft,[k]:e.target.value})}/></label>)}
    {allow('edit')&&<button disabled={!dirty} onClick={()=>act('edit',{copy:draft})}>Save clinical revision</button>}
    <details><summary>Preview {dirty?'· unsaved':''}</summary><ClinicalCopy copy={draft} restricted={entry.restricted}/></details>
   </section><aside><section className="ce-panel"><h3>Optional review record</h3>
    <p>Author · {entry.credit.author||'Unassigned'}</p><p>Reviewer · {entry.credit.reviewer||'Unassigned'}<br/>{entry.credit.qualification} {entry.credit.speciality}</p>
    <p>{entry.verified?'Evidence bound':'No evidence bound'} · Reviewed {entry.reviewedOn||'—'} · Due {entry.expires||'—'}</p>
    <small>{dirty?'Save to calculate the new SHA-256':entry.revision||'Source unavailable'}</small>
    <label>Private note / correction reason<textarea rows={4} maxLength={1200} value={note} placeholder="No patient data" onChange={e=>annotate(e.target.value)}/></label>
    <fieldset disabled={dirty}>{assignments}
    {entry.allowed.filter(op=>!['inform','category','assign','edit','verify','approve','publish'].includes(op)).map(op=><button key={op} data-state={op==='suspend'?'Suspended':''} onClick={()=>act(op)}>{labels[op]}</button>)}
    {['verify','approve','publish'].filter(allow).map(op=><form key={op} onSubmit={e=>{e.preventDefault();act(op,{...Object.fromEntries(new FormData(e.currentTarget)),attest:true})}}>
     {op==='verify'&&<label>Signed evidence · select the current registered file<input required name="evidence" type="file" accept="application/pdf,image/png,image/jpeg"/><small>Only its SHA-256 is sent. Use an authorized, non-confidential attestation. Never select patient records.</small></label>}
     {op==='approve'&&<label>Review expires (UTC)<input required type="date" name="expires"/></label>}
     {op==='publish'&&<label>Original publication date<input required readOnly={!!entry.publishedOn} type="date" name="publishedOn" defaultValue={entry.publishedOn}/></label>}
     <label><input required type="checkbox"/>{op==='verify'?'I verified identity, authorship, consent, reviewer credentials and competence for this exact scope and revision.':op==='approve'?'I personally reviewed this exact edition and references within my professional competence.':'I authorize public release of this reviewed edition and credits.'}</label>
     <button>{labels[op]}</button></form>)}
    </fieldset></section></aside></div>
   <section className="ce-panel"><h3>Revision history & comparison</h3>
    <select aria-label="Compare with" value={compare} onChange={e=>choose(Number(e.target.value))}><option value={-1}>Authoritative baseline</option>{history.map(h=><option key={h.version} value={h.version}>v{h.version} · {h.operation}</option>)}</select>
    {compareTo&&keys.map(k=>compareTo[k]!==draft[k]&&<div key={k}><h4>{fields[k]}</h4><div className="ce-grid"><del>{compareTo[k]||'—'}</del><ins>{draft[k]||'—'}</ins></div></div>)}
    {history.map(h=><details key={h.version}><summary>v{h.version} · {h.status} / {h.operation} · {h.actor} · {new Date(h.occurred).toLocaleString()}</summary><p>{h.note}</p><small>{h.revision}</small></details>)}
    {history.length>0&&history[history.length-1].version>1&&<button onClick={()=>void task(async()=>events([...history,...await call('history',{path:entry.path,before:history[history.length-1].version}) as EventRow[]]))}>Earlier revisions</button>}
   </section></div>}
  </fieldset></div></main>;
}