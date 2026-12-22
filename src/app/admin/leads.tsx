'use client';
import Link from 'next/link';
import {useEffect,useState} from 'react';
import {transitions,type LiveStage} from '../../lib/amity-live';
import './leads.css';
import {useHandoff} from './lead-handoff';
type CaseData={case_stage:string;case_owner:string;next_action:string|null;case_due:string|null;case_closed:string|null;review_at:string|null;policy_version:number|null;consent_at:string|null};
type Policy={version:number;effective:string;review_days:number;closed_days:number;applicable:boolean;actor:string;recorded_at:string};
type Settings={history:Policy[];queue:{id:string;stage:string;policy_version:number|null;review_at:string|null;remove_at:string|null}[]};

type Lead=CaseData&{reference:string;code:string;name:string;country:string;phone:string|null;email:string|null;category:string;channel:string;page:string|null;status:LiveStage;priority:string;coordinator:string|null;assigned_to:string|null;created_at:string;updated_at:string;due:string|null;case_id:string|null;proposal_at:string|null;archived_at:string|null;revision:number};
type Directory={rows:Lead[];metrics:Record<string,number>;total:number;owners:{id:string;display_name:string}[]};
type Detail={lead:Lead&{consent_version:string;language:string;method:string;relationship:string;expires_at:string;website_details:{department:string;relationship:string;preferences:Record<string,string[]>}|null};activity:{action:string;created_at:string;display_name:string;detail:string}[]};
const date=(v:string|null)=>v?new Date(v).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'}):'—';
const stage=(r:Lead)=>r.archived_at?'Archived':r.case_id?'Converted':r.status==='closed'?'Closed':r.proposal_at&&r.status==='qualified'?'Proposal sent':r.status==='new'&&r.assigned_to?'Assigned':r.status;
async function api<T>(body:object,signal?:AbortSignal):Promise<T>{
 const response=await fetch('/api/welmity-admin',{signal,method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'leads',...body})});
 if(response.status===401||response.status===403){window.location.replace('/admin');throw Error('Access changed.');}
 const data=await response.json();if(!response.ok)throw Error(data.error||'Request unavailable.');return data;
}
export default function Leads({cases=false}:{cases?:boolean}){
 const {transfer}=useHandoff();
 const [settings,setSettings]=useState<Settings>();
 const policy=settings?.history.find(v=>v.applicable);

 function consent(op:'convert'|'adopt'){
  if(policy&&confirm(`Verify identity and separate patient or authorised representative agreement to non-clinical coordination under v${policy.version}. Have you explained review every ${policy.review_days} days and removal eligibility ${policy.closed_days} days after completion or cancellation, and obtained agreement? This records your attestation.`))save(op,'verified-patient',{version:policy.version,consent:true,confirm:true});
 }
 const [filters,setFilters]=useState<Record<string,string>>({view:cases?'converted':'all',sort:'recent'}),[offset,setOffset]=useState(0),[reload,setReload]=useState(0);
 const [list,setList]=useState<Directory>(),[detail,setDetail]=useState<Detail>(),[busy,setBusy]=useState(false),[error,setError]=useState('');
 useEffect(()=>{
  const ac=new AbortController();setList(undefined);setError('');
  api<Directory>({op:'list',filters,offset},ac.signal).then(data=>{if(!ac.signal.aborted)setList(data)}).catch(e=>{if(!ac.signal.aborted)setError(e.message)});
  return ()=>ac.abort();
 },[filters,offset,reload]);
 async function run(fn:()=>Promise<void>){if(busy)return;setBusy(true);setError('');try{await fn()}catch(e){setError((e as Error).message)}finally{setBusy(false)}}
 useEffect(()=>{const ac=new AbortController();api<Settings>({op:'policy'},ac.signal).then(setSettings).catch(e=>{if(!ac.signal.aborted)setError(e.message)});return ()=>ac.abort()},[reload]);
 const open=async(id:string)=>setDetail(await api<Detail>({op:'detail',id}));
 const r=detail?.lead;
 function save(op:string,value='',extra:Record<string,unknown>={}){
  if(!r)return;
  void run(async()=>{await api({...extra,op,id:r.reference,revision:r.revision,value});setDetail(undefined);setReload(n=>n+1);await open(r.reference)});
 }
 async function download(){
  const {csv}=await api<{csv:string}>({op:'export',filters,offset:0});
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));a.download='lead-workflow.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
 }
 return <main className="wc-home lead-desk">
  <nav aria-label="Breadcrumb"><Link href="/admin">Command Centre</Link> / {cases?'Patient Operations':'Leads'} {r&&<> / {r.code}</>}</nav>
  <h1>{r?r.name:cases?'Patient coordination cases':'Leads'}</h1>
  <p>Times shown in {Intl.DateTimeFormat().resolvedOptions().timeZone}. Priority is for coordination, not medical triage.</p>
  {settings&&<details><summary>Case retention · {policy?`v${policy.version}`:'Not configured — conversion disabled'}</summary>
   <p>Prospective only. Review continued need or close. Completed and cancelled cases become inaccessible at the deadline and are deleted with their enquiry and timeline on subsequent cleanup. Archive does not pause deletion.</p>
   <form className="lead-controls" onSubmit={e=>{
    e.preventDefault();const f=new FormData(e.currentTarget),review=Number(f.get('review')),closed=Number(f.get('closed')),effective=String(f.get('effective')),previous=settings.history[0]?.version??0;
    if(confirm(`Publish immutable v${previous+1} effective ${effective} UTC? New cases: review every ${review} days; expiry ${closed} days after completion or cancellation. Existing terms unchanged. No immediate deletion.`))void run(async()=>{await api({op:'publish-policy',previous,review,closed,effective,confirm:true});setReload(n=>n+1)});
   }}>
   <label>Active review days<input name="review" type="number" required min={1} max={365}/></label>
   <label>Days after closure<input name="closed" type="number" required min={1} max={3650}/></label>
   <label>Effective UTC<input name="effective" type="date" required min={new Date().toISOString().slice(0,10)}/></label><button disabled={busy}>Preview policy</button></form>
   <h2>Policy history</h2>{settings.history.map(v=><p key={v.version}>v{v.version} from {v.effective} UTC · review {v.review_days} days · closed {v.closed_days} days · {v.actor} at {date(v.recorded_at)}</p>)}
   <h2>Upcoming actions (first 100)</h2>{settings.queue.map(c=><p key={c.id}>{c.id} · {c.stage} · {!c.policy_version?'Needs individual review':c.remove_at?'Removal '+date(c.remove_at):'Review '+date(c.review_at)}</p>)}
  </details>}
  {error&&<p className="wa-error" role="alert">{error}</p>}
  {busy&&<p role="status">Working…</p>}
  <fieldset disabled={busy} hidden={!!r}>
   <div className="lead-grid">{Object.entries(list?.metrics??{}).map(([k,v])=><article key={k} className="wa-panel">{k}<strong>{v}</strong></article>)}</div>
   <div className="lead-controls">{(cases?['converted']:['all','new','unassigned','mine','followups','qualified','converted','closed','archived']).map(view=><button key={view} aria-pressed={view===filters.view} onClick={()=>{setOffset(0);setFilters({...filters,view})}}>{view==='mine'?'My leads':view==='followups'?'Follow-ups due':view}</button>)}</div>
   <form className="lead-controls" onSubmit={e=>{e.preventDefault();setOffset(0);setFilters({...Object.fromEntries(new FormData(e.currentTarget)) as Record<string,string>,view:filters.view})}}>
    <label>Search leads<input name="search" placeholder="Reference, name, contact or category" maxLength={254}/></label>
    {['country','category','page'].map(k=><label key={k}>{k}<input name={k} maxLength={254}/></label>)}
    {Object.entries({status:['new','contacted','qualified','closed'],priority:['normal','high','urgent'],channel:['Website','Contact','AMITY AI'],sort:['recent','oldest','activity','priority','status','followup']}).map(([k,choices])=><label key={k}>{k}<select name={k}>{k!=='sort'&&<option value="">Any</option>}{choices.map(v=><option key={v}>{v}</option>)}</select></label>)}
    <label>Coordinator<select name="assigned_to"><option value="">Any</option>{list?.owners.map(o=><option key={o.id} value={o.id}>{o.display_name}</option>)}</select></label>
    {['from','to'].map(k=><label key={k}>{k} (UTC)<input type="date" name={k}/></label>)}
    <button>Apply filters</button><button type="button" onClick={()=>setReload(n=>n+1)}>Refresh</button>
    <button type="button" disabled={!list?.total} onClick={()=>void run(download)}>Export applied results · workflow only</button>
   </form>
   {!list?!error&&<p role="status">Loading leads…</p>:<section className="wa-panel">
    <div className="wa-table-scroll" tabIndex={0} role="region" aria-label="Lead directory"><table><thead><tr>{['Reference / received','Contact','Country / phone','Enquiry / source','Coordinator','Priority / status','Last activity','Follow-up'].map(h=><th key={h}>{h}</th>)}</tr></thead>
    <tbody>{list.rows.map(x=><tr key={x.reference}><td><button onClick={()=>void run(()=>open(x.reference))}>{x.code}</button><br/>{date(x.created_at)}</td><td>{x.name}<br/>{x.email}</td><td>{x.country}<br/>{x.phone}</td><td>{x.category}<br/>{x.channel} {x.page}</td><td>{x.case_owner?list.owners.find(o=>o.id===x.case_owner)?.display_name||'Reassign':x.coordinator||'Unassigned'}</td><td>{x.priority} · {x.case_stage||stage(x)}</td><td>{date(x.updated_at)}</td><td>{date(x.case_due??x.due)}{x.due&&Date.parse(x.due)<Date.now()&&!x.archived_at&&x.status!=='closed'&&<strong> Overdue</strong>}</td></tr>)}</tbody></table></div>
    {!list.rows.length&&<p>No matching leads on this page.</p>}
    <div className="lead-controls"><button disabled={!offset} onClick={()=>setOffset(offset-25)}>Previous</button> Page {offset/25+1} · {list.total} results <button disabled={offset+25>=list.total} onClick={()=>setOffset(offset+25)}>Next</button></div>
   </section>}
  </fieldset>
  {r&&detail&&<fieldset disabled={busy} key={r.reference+':'+r.revision}>
   <button onClick={()=>{setDetail(undefined);setError('')}}>← Directory</button>
   <section className="wa-panel"><h2>{r.category} · {stage(r)}</h2>
    <p>{r.country} · {r.phone} {r.email} · {r.language} · {r.website_details?.relationship??r.relationship} · {r.method}</p>
    <p>{r.channel} {r.page} · {r.website_details?.department} · Consent {r.consent_version} recorded at submission {date(r.created_at)} · Expires {date(r.expires_at)}</p>
    <dl>{Object.entries(r.website_details?.preferences??{}).map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v.join(', ')}</dd></div>)}</dl>
    <p>Confirm identity and channel permission separately. No marketing consent is inferred.</p>
    {!r.archived_at&&<div className="lead-controls">{([['contact-directory','Enquiry contacts'],['whatsapp','WhatsApp inbox'],['email','Email composer'],['call-management','Call management']] as const).map(([channel,label])=><button key={channel} disabled={channel==='email'?!r.email:channel!=='contact-directory'&&!r.phone} onClick={()=>void run(async()=>{
     await api({op:'handoff',id:r.reference,revision:r.revision,value:channel});transfer?.(channel,r.reference);
    })}>{label}</button>)}</div>}
   </section>
   <section className="wa-panel"><h2>Coordination</h2><p>{r.coordinator||'Unassigned'} · {r.priority} · Follow-up: {date(r.due)}</p>
    {r.case_id&&<section><h3>Patient case · {r.case_stage}</h3><p>{r.case_id} · {r.next_action} · {date(r.case_due)}</p>
     <p>Policy {r.policy_version??'not set'} · Agreement attested {date(r.consent_at)} · Review {date(r.review_at)}</p>
     {!r.case_closed&&(r.policy_version?<button onClick={()=>{if(confirm('Continued coordination is necessary and authorised?'))save('review','',{confirm:true})}}>Record necessity review</button>:<button disabled={!policy} onClick={()=>consent('adopt')}>Confirm coordination agreement</button>)}
     {!r.case_closed&&!r.archived_at&&<form className="lead-controls" onSubmit={e=>{
      e.preventDefault();const f=new FormData(e.currentTarget),state=String(f.get('stage')),time=String(f.get('due'));
      if(['completed','cancelled'].includes(state)&&!confirm('Close this coordination case?'))return;
      save('case',state,{coordinator:f.get('owner'),next:f.get('next'),due:time?new Date(time).toISOString():null});
     }}><label>Case stage<select name="stage" defaultValue={r.case_stage}>{['planning','coordination','follow_up','completed','cancelled'].filter(x=>r.case_stage==='planning'?['planning','coordination','cancelled'].includes(x):x!=='planning').map(x=><option key={x}>{x}</option>)}</select></label>
     <label>Case coordinator<select name="owner" required defaultValue={r.case_owner}>{list?.owners.map(o=><option key={o.id} value={o.id}>{o.display_name}</option>)}</select></label>
     <label>Next action · no clinical details<input name="next" maxLength={300} defaultValue={r.next_action??''}/></label>
     <label>Due locally<input type="datetime-local" name="due" defaultValue={r.case_due?new Date(Date.parse(r.case_due)-new Date(r.case_due).getTimezoneOffset()*60000).toISOString().slice(0,16):''}/></label><button>Update case</button></form>}
    </section>}
    {!r.archived_at&&r.status!=='closed'&&<>
     <div className="lead-controls">{list?.owners.map(o=><button key={o.id} disabled={r.assigned_to===o.id} onClick={()=>save('assign',o.id)}>Assign to {o.display_name}</button>)}{r.assigned_to&&<button onClick={()=>save('assign')}>Unassign</button>}
     {['normal','high','urgent'].map(v=><button key={v} disabled={v===r.priority} onClick={()=>save('priority',v)}>Priority: {v}</button>)}</div>
     <div className="lead-controls">{transitions[r.status].filter(v=>v!==r.status).map(v=><button key={v} onClick={()=>{if(v!=='closed'||confirm('Close this lead and clear follow-up?'))save('status',v)}}>Mark {v}</button>)}
     {r.status==='qualified'&&<>{!r.proposal_at&&<button onClick={()=>save('proposal')}>Record proposal already sent</button>}<button disabled={!policy} onClick={()=>consent('convert')}>Convert to patient case</button></>}</div>
     <form className="lead-controls" onSubmit={e=>{e.preventDefault();save('schedule',new Date(String(new FormData(e.currentTarget).get('time'))).toISOString())}}><label>Next follow-up<input type="datetime-local" name="time" required/></label><button>Schedule</button>{r.due&&<button type="button" onClick={()=>save('complete')}>Complete follow-up</button>}</form>
    </>}
    {!r.archived_at&&<form className="lead-controls" onSubmit={e=>{e.preventDefault();save('note',String(new FormData(e.currentTarget).get('note')))}}><label>Internal operational note · no clinical details<textarea name="note" required maxLength={2000}/></label><button>Add note</button></form>}
    <button onClick={()=>save(r.archived_at?'restore':'archive')}>{r.archived_at?'Restore':'Archive'}</button>
   </section>
   <section className="wa-panel"><h2>Recent activity</h2>{detail.activity.map((x,i)=><p key={i}>{date(x.created_at)} · {x.display_name} · {x.action}: {x.detail}</p>)}<p>{date(r.created_at)} · {r.channel} · Request received</p></section>
  </fieldset>}
 </main>;
}