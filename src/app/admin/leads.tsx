'use client';
import Link from 'next/link';
import {useEffect,useMemo,useState} from 'react';
import {transitions,type LiveStage} from '../../lib/amity-live';
import './leads.css';
import {useHandoff} from './lead-handoff';
type CaseData={case_stage:string;case_owner:string;next_action:string|null;case_due:string|null;case_closed:string|null;review_at:string|null;policy_version:number|null;consent_at:string|null};
type Policy={version:number;effective:string;review_days:number;closed_days:number;applicable:boolean;actor:string;recorded_at:string};
type Settings={history:Policy[];queue:{id:string;stage:string;policy_version:number|null;review_at:string|null;remove_at:string|null}[]};

type Lead=CaseData&{reference:string;code:string;name:string;country:string;phone:string|null;email:string|null;category:string;channel:string;page:string|null;status:LiveStage;priority:string;coordinator:string|null;assigned_to:string|null;created_at:string;updated_at:string;due:string|null;case_id:string|null;proposal_at:string|null;archived_at:string|null;revision:number};
type Directory={rows:Lead[];metrics:Record<string,number>;total:number;owners:{id:string;display_name:string}[];terms?:Pick<Policy,'version'|'review_days'|'closed_days'>};
const columns=['reference','contact','country','enquiry','assignee','status','activity','followup'];
function savedColumns(key:string){
 try{
  const saved:unknown=JSON.parse(localStorage.getItem(key)??'null');
  if(Array.isArray(saved)&&saved.includes('reference'))return columns.filter(c=>saved.includes(c));
 }catch{/* Storage may be disabled. */}
 return columns;
}
type WorkspaceData={metrics?:Record<string,number>;pipeline?:{status:string;count:number}[];sources?:{channel:string;count:number}[];countries?:{country:string;count:number}[];recent?:Lead[];workload?:{id:string;display_name:string;active:number;overdue:number}[];queue?:Lead[];funnel?:{status:string;count:number}[];followups?:Record<string,number>;employees?:{display_name:string;assigned:number;qualified:number;closed:number}[];rows?:Record<string,unknown>[];audit?:Record<string,unknown>[]};
type Detail={lead:Lead&{consent_version:string;language:string;method:string;relationship:string;expires_at:string;website_details:{department:string;relationship:string;preferences:Record<string,string[]>}|null};activity:{action:string;created_at:string;display_name:string;detail:string}[];assignments:{created_at:string;display_name:string;previous_name:string|null;new_name:string|null;reason:string}[];caseAssignments:{created_at:string;display_name:string;previous_name:string|null;new_name:string|null;reason:string}[]};
const date=(v:string|null)=>v?new Date(v).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'}):'—';
const stage=(r:Lead)=>r.archived_at?'Archived':r.case_id?'Converted':r.status==='closed'?'Closed':r.proposal_at&&r.status==='qualified'?'Proposal sent':r.status==='new'&&r.assigned_to?'Assigned':r.status;
async function api<T>(body:object,signal?:AbortSignal):Promise<T>{
 const response=await fetch('/api/welmity-admin',{signal,method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'leads',...body})});
 if(response.status===401||response.status===403){window.location.replace('/admin');throw Error('Access changed.');}
 const data=await response.json();if(!response.ok)throw Error(data.error||'Request unavailable.');return data;
}
export default function Leads({cases=false,page='leads-all',userId}:{cases?:boolean;page?:string;userId:string}){
 const {transfer}=useHandoff();
 const [settings,setSettings]=useState<Settings>();
 const preferenceKey='welmity:leads:columns:v1:'+userId;

 function consent(op:'convert'|'adopt',coordinator?:string){
  if(policy&&confirm(`Verify identity and separate patient or authorised representative agreement to non-clinical coordination under v${policy.version}. Have you explained review every ${policy.review_days} days and removal eligibility ${policy.closed_days} days after completion or cancellation, and obtained agreement? This records your attestation.`))save(op,'verified-patient',{version:policy.version,consent:true,confirm:true,coordinator});
 }
  const initialView=cases?'converted':page==='leads-new'?'new':page==='leads-mine'?'mine':page==='leads-followups'?'followups':page==='leads-closed'?'closed':'all';
  const [filters,setFilters]=useState<Record<string,string>>({view:initialView,sort:'recent'}),[offset,setOffset]=useState(0),[reload,setReload]=useState(0);
 const [list,setList]=useState<Directory>(),[detail,setDetail]=useState<Detail>(),[workspaceData,setWorkspaceData]=useState<WorkspaceData>(),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const [selected,setSelected]=useState<string[]>([]),[visibleColumns,setVisibleColumns]=useState(['reference','contact','country','enquiry','assignee','status','activity','followup']),[columnMenu,setColumnMenu]=useState(false),[displayMode,setDisplayMode]=useState<'list'|'calendar'|'kanban'>(page==='leads-pipeline'?'kanban':page==='leads-followups'?'calendar':'list');
 const policy=settings?.history.find(v=>v.applicable)??list?.terms;
 useEffect(()=>setVisibleColumns(savedColumns(preferenceKey)),[preferenceKey]);
 function toggleColumn(column:string){
  const next=columns.filter(c=>c==='reference'||(c===column?!visibleColumns.includes(c):visibleColumns.includes(c)));
  setVisibleColumns(next);
  try{localStorage.setItem(preferenceKey,JSON.stringify(next))}catch{setError('Column preferences could not be saved in this browser.')}
 }
 const selectedPage=useMemo(()=>list?.rows.map(x=>x.reference).filter(x=>selected.includes(x))??[],[list,selected]);
 useEffect(()=>{
  const ac=new AbortController();setList(undefined);setError('');
  api<Directory>({op:'list',filters,offset},ac.signal).then(data=>{if(!ac.signal.aborted)setList(data)}).catch(e=>{if(!ac.signal.aborted)setError(e.message)});
  return ()=>ac.abort();
 },[filters,offset,reload]);
  useEffect(()=>setSelected([]),[filters,offset,page]);
  useEffect(()=>{if(!['leads-overview','leads-assignments','leads-reports','leads-activity'].includes(page))return;const ac=new AbortController();setWorkspaceData(undefined);api<WorkspaceData>({op:page==='leads-overview'?'overview':page==='leads-assignments'?'assignments':page==='leads-reports'?'reports':'activity',filters:{}},ac.signal).then(setWorkspaceData).catch(e=>{if(!ac.signal.aborted)setError(e.message)});return()=>ac.abort()},[page,reload]);
 async function run(fn:()=>Promise<void>){if(busy)return;setBusy(true);setError('');try{await fn()}catch(e){setError((e as Error).message)}finally{setBusy(false)}}
 useEffect(()=>{if(page!=='leads-retention')return;const ac=new AbortController();api<Settings>({op:'policy'},ac.signal).then(setSettings).catch(e=>{if(!ac.signal.aborted&&page==='leads-retention')setError(e.message)});return ()=>ac.abort()},[cases,page,reload]);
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
  async function moveLead(lead:Lead,next:LiveStage){
   await run(async()=>{await api({op:'status',id:lead.reference,revision:lead.revision,value:next});setReload(n=>n+1)});
  }
  async function bulkAssign(){const assignee=prompt('Eligible employee UUID, or leave blank to unassign');if(assignee===null)return;const reason=prompt('Reason for this bulk assignment');if(!reason?.trim())return;await run(async()=>{await api({op:'bulk-assign',ids:selectedPage,assignee:assignee.trim(),reason:reason.trim()});setSelected([]);setReload(n=>n+1)})}
 return <main className="wc-home lead-desk">
  <nav aria-label="Breadcrumb"><Link href="/admin">Command Centre</Link> / {cases?'Patient Operations':'Leads'} {r&&<> / {r.code}</>}</nav>
   <h1>{r?r.name:cases?'Patient coordination cases':page==='leads-overview'?'Overview':page==='leads-new'?'New & Unassigned':page==='leads-mine'?'My Leads':page==='leads-followups'?'Follow-ups':page==='leads-pipeline'?'Pipeline':page==='leads-closed'?'Closed & Archived':page==='leads-assignments'?'Assignments':page==='leads-reports'?'Reports':page==='leads-retention'?'Retention Policy':page==='leads-activity'?'Activity & Audit':page==='leads-settings'?'Settings':'All Leads'}</h1>
  <p>Times shown in {Intl.DateTimeFormat().resolvedOptions().timeZone}. Priority is for coordination, not medical triage.</p>
  {settings&&page==='leads-retention'&&<details open><summary>Case retention · {policy?`v${policy.version}`:'Not configured — conversion disabled'}</summary>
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
  {page==='leads-overview'&&workspaceData&&<section className="lead-special"><div className="lead-grid">{Object.entries(workspaceData.metrics??{}).map(([k,v])=><article key={k} className="wa-panel"><span>{k.replaceAll('_',' ')}</span><strong>{v}</strong></article>)}</div><div className="lead-columns"><section className="wa-panel"><h2>Pipeline</h2>{workspaceData.pipeline?.map(x=><p key={x.status}><b>{x.status}</b> <span>{x.count}</span></p>)}</section><section className="wa-panel"><h2>Sources</h2>{workspaceData.sources?.map(x=><p key={x.channel}>{x.channel} · {x.count}</p>)}</section><section className="wa-panel"><h2>Countries</h2>{workspaceData.countries?.map(x=><p key={x.country}>{x.country} · {x.count}</p>)}</section></div><section className="wa-panel"><h2>Recent enquiries</h2>{workspaceData.recent?.map(x=><p key={x.reference}><button onClick={()=>void run(()=>open(x.reference))}>{x.code}</button> · {x.name} · {stage(x)}</p>)}</section></section>}
  {page==='leads-assignments'&&workspaceData&&<section className="lead-special"><section className="wa-panel"><h2>Authorised workload</h2><div className="wa-table-scroll"><table><thead><tr><th>Employee</th><th>Active</th><th>Overdue</th></tr></thead><tbody>{workspaceData.workload?.map(x=><tr key={x.id}><td>{x.display_name}</td><td>{x.active}</td><td>{x.overdue}</td></tr>)}</tbody></table></div></section><section className="wa-panel"><h2>Assigned queue</h2>{workspaceData.queue?.map(x=><p key={x.reference}><button onClick={()=>void run(()=>open(x.reference))}>{x.code}</button> · {x.name} · {date(x.due)}</p>)}</section></section>}
  {page==='leads-reports'&&workspaceData&&<section className="lead-special"><div className="lead-columns"><section className="wa-panel"><h2>Conversion funnel</h2>{workspaceData.funnel?.map(x=><p key={x.status}>{x.status} · {x.count}</p>)}</section><section className="wa-panel"><h2>Follow-up performance</h2>{Object.entries(workspaceData.followups??{}).map(([k,v])=><p key={k}>{k} · {v}</p>)}</section></div><section className="wa-panel"><h2>Employee performance</h2><div className="wa-table-scroll"><table><thead><tr><th>Employee</th><th>Assigned</th><th>Qualified</th><th>Closed</th></tr></thead><tbody>{workspaceData.employees?.map(x=><tr key={x.display_name}><td>{x.display_name}</td><td>{x.assigned}</td><td>{x.qualified}</td><td>{x.closed}</td></tr>)}</tbody></table></div></section></section>}
  {page==='leads-activity'&&workspaceData&&<section className="wa-panel"><h2>Lead activity and audit</h2>{[...(workspaceData.rows??[]),...(workspaceData.audit??[])].map((x,i)=><p key={i}>{String(x.created_at??'')} · {String(x.display_name??x.action??'')} · {String(x.detail??x.target??'')}</p>)}</section>}
  <fieldset disabled={busy} hidden={!!r}>
   <div className="lead-grid">{Object.entries(list?.metrics??{}).map(([k,v])=><article key={k} className="wa-panel">{k}<strong>{v}</strong></article>)}</div>
    {page!=='leads-overview'&&page!=='leads-assignments'&&page!=='leads-reports'&&page!=='leads-activity'&&page!=='leads-settings'&&page!=='leads-retention'&&<div className="lead-controls">{(cases?['converted']:['all','new','unassigned','mine','followups','qualified','converted','closed','archived']).map(view=><button key={view} aria-pressed={view===filters.view} onClick={()=>{setOffset(0);setFilters({...filters,view})}}>{view==='mine'?'My leads':view==='followups'?'Follow-ups due':view}</button>)}</div>}
    <form className="lead-controls" onSubmit={e=>{e.preventDefault();setOffset(0);setFilters({...Object.fromEntries(new FormData(e.currentTarget)) as Record<string,string>,view:filters.view})}}>
    <label>Search leads<input name="search" placeholder="Reference, name, contact or category" maxLength={254}/></label>
    {['country','category','page'].map(k=><label key={k}>{k}<input name={k} maxLength={254}/></label>)}
    {Object.entries({status:['new','contacted','qualified','closed'],priority:['normal','high','urgent'],channel:['Website','Contact','AMITY AI'],sort:['recent','oldest','activity','priority','status','followup']}).map(([k,choices])=><label key={k}>{k}<select name={k}>{k!=='sort'&&<option value="">Any</option>}{choices.map(v=><option key={v}>{v}</option>)}</select></label>)}
    <label>Coordinator<select name="assigned_to"><option value="">Any</option>{list?.owners.map(o=><option key={o.id} value={o.id}>{o.display_name}</option>)}</select></label>
    {['from','to'].map(k=><label key={k}>{k} (UTC)<input type="date" name={k}/></label>)}
    <button>Apply filters</button><button type="button" onClick={()=>setReload(n=>n+1)}>Refresh</button>
    <button type="button" disabled={!list?.total} onClick={()=>void run(download)}>Export applied results · workflow only</button>
    {!cases&&<div className="lead-view-switch" role="group" aria-label="Lead presentation"><span>View</span>{(['list','calendar','kanban'] as const).map(v=><button type="button" key={v} aria-pressed={displayMode===v} onClick={()=>setDisplayMode(v)}>{v}</button>)}</div>}
    {!cases&&['leads-all','leads-new'].includes(page)&&<><button type="button" onClick={()=>setColumnMenu(v=>!v)} aria-expanded={columnMenu}>Columns</button>{columnMenu&&<span className="column-menu">{['reference','contact','country','enquiry','assignee','status','activity','followup'].map(c=><label key={c}><input type="checkbox" checked={visibleColumns.includes(c)} disabled={c==='reference'} onChange={()=>toggleColumn(c)}/>{c}</label>)}</span>}{selectedPage.length>0&&<><button type="button" onClick={()=>void bulkAssign()}>Bulk assign ({selectedPage.length})</button><button type="button" onClick={()=>setSelected([])}>Clear selection</button></>}</>}
   </form>
    {!list?!error&&<p role="status">Loading leads…</p>:displayMode==='kanban'?<section className="lead-kanban" aria-label="Lead pipeline board">{(['new','contacted','qualified','closed'] as LiveStage[]).map(column=><section className="wa-panel lead-kanban-column" key={column} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();const id=e.dataTransfer.getData('text/plain'),lead=list.rows.find(x=>x.reference===id);if(lead&&lead.status!==column)void moveLead(lead,column)}}><h2>{column} <span>({list.rows.filter(x=>x.status===column).length})</span></h2>{list.rows.filter(x=>x.status===column).map(x=><article className="lead-kanban-card" key={x.reference} draggable onDragStart={e=>e.dataTransfer.setData('text/plain',x.reference)}><button onClick={()=>void run(()=>open(x.reference))}>{x.code}</button><strong>{x.name}</strong><small>{x.country} · {x.priority}</small><small>{date(x.due)}</small><div className="lead-kanban-actions" aria-label={`Move ${x.code}`}>{(['new','contacted','qualified','closed'] as LiveStage[]).filter(v=>v!==x.status).map(v=><button type="button" key={v} onClick={()=>void moveLead(x,v)}>Move to {v}</button>)}</div></article>)}</section>)}</section>:displayMode==='calendar'?<section className="wa-panel lead-calendar" aria-label="Follow-up calendar"><h2>Follow-ups</h2>{Object.entries(list.rows.filter(x=>x.due).reduce<Record<string,Lead[]>>((groups,x)=>{const key=new Date(x.due!).toISOString().slice(0,10);(groups[key]??=[]).push(x);return groups},{})).sort(([a],[b])=>a.localeCompare(b)).map(([day,rows])=><section key={day}><h3>{new Date(`${day}T00:00:00Z`).toLocaleDateString(undefined,{dateStyle:'full',timeZone:'UTC'})}</h3>{rows.map(x=><p key={x.reference}><button onClick={()=>void run(()=>open(x.reference))}>{x.code}</button> · {x.name} · {date(x.due)}</p>)}</section>)}{!list.rows.some(x=>x.due)&&<p>No scheduled follow-ups on this page.</p>}</section>:<section className="wa-panel">
    <div className="wa-table-scroll" tabIndex={0} role="region" aria-label="Lead directory"><table><thead><tr><th><input type="checkbox" aria-label="Select current page" checked={list.rows.length>0&&selectedPage.length===list.rows.length} onChange={e=>setSelected(e.target.checked?[...new Set([...selected,...list.rows.map(x=>x.reference)])]:selected.filter(x=>!list.rows.some(y=>y.reference===x)))}/></th>{visibleColumns.map(c=><th key={c}>{c.replaceAll('_',' ')}</th>)}</tr></thead>
    <tbody>{list.rows.map(x=><tr key={x.reference}><td><input type="checkbox" aria-label={`Select ${x.code}`} checked={selected.includes(x.reference)} onChange={e=>setSelected(v=>e.target.checked?[...v,x.reference]:v.filter(id=>id!==x.reference))}/></td>{visibleColumns.map(c=><td key={c}>{c==='reference'?<><button onClick={()=>void run(()=>open(x.reference))}>{x.code}</button><br/>{date(x.created_at)}</>:c==='contact'?<>{x.name}<br/>{x.email}<br/>{x.phone}</>:c==='country'?x.country:c==='enquiry'?<>{x.category}<br/>{x.channel}</>:c==='assignee'?(x.case_owner?list.owners.find(o=>o.id===x.case_owner)?.display_name||'Reassign':x.coordinator||'Unassigned'):c==='status'?`${x.priority} · ${x.case_stage||stage(x)}`:c==='activity'?date(x.updated_at):<>{date(x.case_due??x.due)}{x.due&&Date.parse(x.due)<Date.now()&&!x.archived_at&&x.status!=='closed'&&<strong> Overdue</strong>}</>}</td>)}</tr>)}</tbody></table></div>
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
      const coordinator=f.get('owner')||r.case_owner;
      const reason=coordinator===r.case_owner?'':prompt('Reason for case reassignment')?.trim();
      if(coordinator!==r.case_owner&&!reason)return;
      save('case',state,{coordinator,reason,next:f.get('next'),due:time?new Date(time).toISOString():null});
     }}><label>Case stage<select name="stage" defaultValue={r.case_stage}>{['planning','coordination','follow_up','completed','cancelled'].filter(x=>r.case_stage==='planning'?['planning','coordination','cancelled'].includes(x):x!=='planning').map(x=><option key={x}>{x}</option>)}</select></label>
     <label>Case coordinator<select name="owner" required disabled={!list?.owners.length} defaultValue={r.case_owner}>{!list?.owners.some(o=>o.id===r.case_owner)&&<option value={r.case_owner}>Current coordinator</option>}{list?.owners.map(o=><option key={o.id} value={o.id}>{o.display_name}</option>)}</select></label>
     <label>Next action · no clinical details<input name="next" maxLength={300} defaultValue={r.next_action??''}/></label>
     <label>Due locally<input type="datetime-local" name="due" defaultValue={r.case_due?new Date(Date.parse(r.case_due)-new Date(r.case_due).getTimezoneOffset()*60000).toISOString().slice(0,16):''}/></label><button>Update case</button></form>}
    </section>}
    {!r.archived_at&&r.status!=='closed'&&<>
     <div className="lead-controls">{list?.owners.map(o=><button key={o.id} disabled={r.assigned_to===o.id} onClick={()=>{const reason=prompt('Reason for assignment or reassignment');if(reason?.trim())save('assign',o.id,{reason:reason.trim()})}}>Assign to {o.display_name}</button>)}{r.assigned_to&&<button onClick={()=>{const reason=prompt('Reason for unassignment');if(reason?.trim())save('assign','',{reason:reason.trim()})}}>Unassign</button>}
     {['normal','high','urgent'].map(v=><button key={v} disabled={v===r.priority} onClick={()=>save('priority',v)}>Priority: {v}</button>)}</div>
     <div className="lead-controls">{transitions[r.status].filter(v=>v!==r.status).map(v=><button key={v} onClick={()=>{if(v!=='closed'||confirm('Close this lead and clear follow-up?'))save('status',v)}}>Mark {v}</button>)}
     {r.status==='qualified'&&<>{!r.proposal_at&&<button onClick={()=>save('proposal')}>Record proposal already sent</button>}<form onSubmit={e=>{e.preventDefault();consent('convert',String(new FormData(e.currentTarget).get('coordinator')||userId))}}>
      {!!list?.owners.length&&<label>Initial case coordinator<select name="coordinator" required defaultValue={r.assigned_to??userId}><option value="">Select coordinator</option>{list.owners.map(o=><option key={o.id} value={o.id}>{o.display_name}</option>)}</select></label>}
      <button disabled={!policy}>Convert to patient case</button></form></>}</div>
     <form className="lead-controls" onSubmit={e=>{e.preventDefault();save('schedule',new Date(String(new FormData(e.currentTarget).get('time'))).toISOString())}}><label>Next follow-up<input type="datetime-local" name="time" required/></label><button>Schedule</button>{r.due&&<button type="button" onClick={()=>save('complete')}>Complete follow-up</button>}</form>
    </>}
    {!r.archived_at&&<form className="lead-controls" onSubmit={e=>{e.preventDefault();save('note',String(new FormData(e.currentTarget).get('note')))}}><label>Internal operational note · no clinical details<textarea name="note" required maxLength={2000}/></label><button>Add note</button></form>}
    <button onClick={()=>save(r.archived_at?'restore':'archive')}>{r.archived_at?'Restore':'Archive'}</button>
   </section>
    <section className="wa-panel"><h2>Recent activity</h2>{detail.activity.map((x,i)=><p key={i}>{date(x.created_at)} · {x.display_name} · {x.action}: {x.detail}</p>)}<p>{date(r.created_at)} · {r.channel} · Request received</p>{detail.assignments.length>0&&<><h3>Assignment history</h3>{detail.assignments.map((x,i)=><p key={i}>{date(x.created_at)} · {x.display_name} · {x.previous_name??'Unassigned'} → {x.new_name??'Unassigned'} · {x.reason}</p>)}</>}{detail.caseAssignments.length>0&&<><h3>Case assignment history</h3>{detail.caseAssignments.map((x,i)=><p key={i}>{date(x.created_at)} · {x.display_name} · {x.previous_name??'Unassigned'} → {x.new_name??'Unassigned'} · {x.reason}</p>)}</>}</section>
  </fieldset>}
 </main>;
}