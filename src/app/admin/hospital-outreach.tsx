'use client';
import {useCallback,useEffect,useRef,useState,type ReactNode} from 'react';
import dynamic from 'next/dynamic';
import {labels,page,stages,type Fields} from '../../lib/admin/outreach-fields';
import {RegisterRow,SelectionTools,useSelectionMode} from './responsive-register';
import {canRead,type CommandActor} from './command-navigation';
import {changed,useResumeRead} from './use-safe-refresh';
import {useRegisterActions} from './register-authority';
import {useOutreachTransfer} from './outreach-transfer';
import './hospital-desk.css';
import './outreach.css';
const Importer=dynamic(()=>import('./outreach-import'));
const Profile=dynamic(()=>import('./outreach-profile'));
export type Prospect={id:string;fields:Fields;revision:number;employee?:string;hospital?:string;archived:boolean};
export type Result={rows:Prospect[];item:Prospect;contact?:Fields;directory:boolean;events:{event:string;actor:string;revision:number;fields:Fields;note:string;happened:string}[];total:number;today:string;due:number;late:number;desk:number;evidence:number;groups?:{k:string;label:string;n:number;won:number;interested:number}[];emails:string[];hospital?:string};
type Row=Record<string,unknown>;
export type Call=(body:Row)=>Promise<Result>;
const columns:Fields={id:'Prospect',employee:'Relationship manager',...labels};
const value=(r:Prospect,k:string)=>k==='id'?'WLM-PR-'+r.id:k==='employee'?r.employee:r.fields[k];
function download(rows:Prospect[]){
 const keys=Object.keys(columns);const csv=[Object.values(columns),...rows.map(r=>keys.map(k=>value(r,k)||''))].map(row=>row.map(s=>'"'+s.replace(/^([\s]*[=+@-])/,"'$1").replaceAll('"','""')+'"').join(',')).join('\r\n');
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff',csv],{type:'text/csv'}));a.download='outreach.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
function Modal({children,title,close,busy}:{children:ReactNode;title:string;close:()=>void;busy:boolean}){
 const ref=useRef<HTMLDialogElement>(null);useEffect(()=>{const el=ref.current!;el.showModal();return()=>el.close()},[]);
 return <dialog className="op-modal" ref={ref} aria-label={title} onCancel={e=>{e.preventDefault();if(!busy)close()}}><header><div><small>WELMITY / HOSPITAL OUTREACH</small><h2>{title}</h2></div><button disabled={busy} onClick={close} aria-label="Close">×</button></header><article>{children}</article></dialog>;
}
const initial={q:'',priority:'',status:'',due:'',archived:false,sort:'id',asc:false,offset:0};
export default function Outreach({actor,request,denied}:{actor:CommandActor;request:(path?:string,body?:Row,signal?:AbortSignal)=>Promise<unknown>;denied:()=>void}){
 const can=useRegisterActions(page),[filter,set]=useState(initial),[view,tab]=useState('Overview'),[selected,select]=useState<string[]>([]),[modal,open]=useState(''),[busy,lock]=useState(false),[message,say]=useState('');
 const [cols,columnsSet]=useState(['id','name','city','state','status','priority','employee','next']),[version,bump]=useState(0),[stats,summary]=useState<Result>(),[data,list]=useState<Result>();
 const pending=useRef(new Map<string,Promise<Result>>()),cache=useRef(new Map<string,{until:number;data:Result}>());
 const call:Call=useCallback((body:Row)=>{
  const read=['summary','list','lookup','detail','history'].includes(String(body.op)),key=JSON.stringify(body),flight=pending.current.get(key),hit=cache.current.get(key);
  if(read&&flight)return flight;if(read&&hit&&hit.until>Date.now())return Promise.resolve(hit.data);
  const job:Promise<Result>=(request('',{action:page,...body},read?AbortSignal.timeout(20000):undefined) as Promise<Result>).then(value=>{if(read&&pending.current.get(key)===job){if(cache.current.size>=8)cache.current.clear();cache.current.set(key,{data:value,until:Date.now()+12000})}return value}).catch(e=>{if([401,403].includes(e.status)){cache.current.clear();pending.current.clear();list(undefined);summary(undefined);open('');denied()}if(e.name==='TimeoutError')throw Error('Outreach took too long to respond.');throw e}).finally(()=>{if(pending.current.get(key)===job)pending.current.delete(key)});
  if(read)pending.current.set(key,job);return job;
 },[request,denied]);
 const read=useRef(call);read.current=call;
 useEffect(()=>{const id=new URLSearchParams(window.location.search).get('prospect');if(id&&/^\d{1,17}$/.test(id))open(id)},[]);
 function reload(){cache.current.clear();pending.current.clear();bump(n=>n+1)}
 function complete(note?:string){reload();select([]);changed(page);if(note){say(note);open('')}}
 const handoff=useOutreachTransfer(actor);
 useResumeRead(()=>reload(),!modal&&!busy,page);
 const overview=view==='Overview';
 const [overviewError,failSummary]=useState(''),[listError,failList]=useState('');
 const problem=overview?overviewError:listError;
 useEffect(()=>{
  if(!overview)return;
  let live=true;
  void read.current({op:'summary'}).then(v=>{if(live){summary(v);failSummary('')}},()=>{if(live)failSummary('Could not load the outreach overview.')});
  return()=>{live=false};
 },[version,overview]);
 useEffect(()=>{
  if(overview)return;
  let live=true;
  const timer=setTimeout(()=>void read.current({op:'list',...filter}).then(v=>{
   if(!live)return;
   failList('');
   if(filter.offset&&filter.offset>=v.total)set({...filter,offset:0});else list(v);
  },()=>{if(live)failList('Could not load prospects.')}),filter.q?240:0);
  return()=>{live=false;clearTimeout(timer)};
 },[version,filter,overview]);
 function retry(){if(overview)failSummary('');else failList('');reload()}
 const update=(patch:Partial<typeof initial>)=>{list(undefined);failList('');set({...filter,offset:0,...patch});if(patch.offset===undefined||patch.q!==undefined)select([])};
 const rows=data?.rows||[],groups=stats?.groups||[],won=groups.find(x=>x.label==='Converted'&&x.k==='Stage')?.n||0;
 const toggle=(ids:string[],on:boolean)=>select(on?[...new Set([...selected,...ids])].slice(0,100):selected.filter(id=>!ids.includes(id)));
 const mode=useSelectionMode(()=>select([]));
 const selectable=can('export')||(can('communicate')&&canRead(actor,'email-campaign-create'));
 const show=(patch:Partial<typeof initial>)=>{update({...initial,...patch});tab('Register')};
 const button=(r:Prospect)=><button className="op-link" onClick={()=>open(r.id)}>{r.fields.name}</button>;
 async function transfer(op:string){lock(true);try{const res=await call({op,ids:selected});if(op==='export')download(res.rows);else{if(!res.emails.length||res.emails.length>100)throw Error('Select between 1 and 100 general email addresses.');handoff('email-campaign-create',{emails:res.emails})}}catch(e){say((e as Error).message)}finally{lock(false)}}
 return <div className="hd op"><header><div><small>HEALTHCARE NETWORK / ACQUISITION</small><h1>Hospital Outreach</h1><p>Campus prospects · Private partnership pipeline</p></div><div>{can('import')&&<button onClick={()=>open('Import')}>Import</button>}{can('create')&&<button className="hd-primary" onClick={()=>open('New')}>＋ Prospect</button>}</div></header>
 <nav>{['Overview','Register','Pipeline'].map(k=><button key={k} aria-pressed={view===k} onClick={()=>tab(k)}>{k}</button>)}</nav><p role="status">{message}</p>
 {problem&&<p role="alert">{problem} {(overview?stats:data)&&'Showing the last available results. '}<button onClick={retry}>Retry</button></p>}
 {view==='Overview'?stats?<><p>Non-archived prospects · {stats.today} · evidence is not verification</p><div className="op-tiles">
 <button onClick={()=>show({})}>Total prospects<b>{stats.total}</b></button>{stages.map(s=><button key={s} onClick={()=>show({status:s})}>{s}<b>{groups.find(g=>g.k==='Stage'&&g.label===s)?.n||0}</b></button>)}
 <button onClick={()=>show({due:'today'})}>Due today<b>{stats.due}</b></button><button onClick={()=>show({due:'late'})}>Overdue<b>{stats.late}</b></button>
 <div>Conversion rate<b>{stats.total?(won*100/stats.total).toFixed(1)+'%':'—'}</b></div><div>Accreditation evidence<b>{stats.evidence} / {stats.total}</b></div><div>Desk phone or email<b>{stats.desk} / {stats.total}</b></div></div>
 <div className="op-grid">{['City','State','Employee'].map(k=><section key={k}><h3>{k} performance</h3><div className="op-scroll"><table><thead><tr><th>{k}</th><th>Total</th><th>Interested</th><th>Won</th></tr></thead><tbody>{groups.filter(g=>g.k===k).map(g=><tr key={g.label}><td>{g.label}</td><td>{g.n}</td><td>{g.interested}</td><td>{g.won}</td></tr>)}</tbody></table></div></section>)}</div></>:overviewError?null:<p>Loading overview…</p>:<>
 <div className="op-tools"><input type="search" placeholder="Find campus, city, contact…" value={filter.q} onChange={e=>update({q:e.target.value})}/><select aria-label="Status" value={filter.status} onChange={e=>update({status:e.target.value})}><option value="">All stages</option>{stages.map(s=><option key={s}>{s}</option>)}</select><input aria-label="Priority" placeholder="Priority or wave" value={filter.priority} onChange={e=>update({priority:e.target.value})}/><select aria-label="Reminders" value={filter.due} onChange={e=>update({due:e.target.value})}><option value="">All follow-ups</option><option value="today">Due today</option><option value="late">Overdue</option></select><label><input type="checkbox" checked={filter.archived} onChange={e=>update({archived:e.target.checked})}/> Archived</label></div>
 {view==='Register'&&<><details><summary>Visible columns</summary><div className="op-grid">{Object.entries(columns).map(([k,v])=><label key={k}><input type="checkbox" disabled={k==='name'} checked={cols.includes(k)} onChange={e=>columnsSet(e.target.checked?[...cols,k]:cols.filter(x=>x!==k))}/>{v}</label>)}</div></details>
 {selectable&&<SelectionTools mode={mode} count={selected.length} limit={100} busy={busy} page={!!rows.length&&rows.every(r=>selected.includes(r.id))} onPage={on=>toggle(rows.map(r=>r.id),on)}>
 {can('export')&&<button disabled={busy} onClick={()=>void transfer('export')}>Export selected</button>}{can('communicate')&&canRead(actor,'email-campaign-create')&&<button disabled={busy} onClick={()=>void transfer('recipients')}>Review in Campaigns</button>}</SelectionTools>}</>}
 {!data?listError?null:<p>Loading prospects…</p>:!rows.length?<p>No matching prospects.</p>:view==='Register'?<div className="op-scroll">
 <div className="op-tools">
 <select aria-label="Sort prospects by" value={filter.sort} onChange={e=>update({sort:e.target.value,asc:true})}>{!cols.includes(filter.sort)&&<option value={filter.sort}>{columns[filter.sort]||'Current order'}</option>}{cols.map(k=><option key={k} value={k}>{columns[k]}</option>)}</select>
 <button onClick={()=>update({sort:filter.sort,asc:!filter.asc})}>{filter.asc?'Ascending ↑':'Descending ↓'}</button></div>
 <div className="er-list" role="list" aria-label="Prospects">{rows.map(r=><RegisterRow key={r.id} kind="prospect" name={r.fields.name} reference={cols.includes('id')?'WLM-PR-'+r.id:undefined} open={()=>open(r.id)} columns={[...cols.filter(k=>k!=='name'&&k!=='id'),'revision']} label={k=>k==='revision'?'Revision':columns[k]}
 choice={selectable&&mode.active?{checked:selected.includes(r.id),disabled:busy||(!selected.includes(r.id)&&selected.length>=100),change:on=>toggle([r.id],on)}:undefined}
 render={k=>k==='revision'?r.revision:value(r,k)||'—'}/>)}</div></div>:<div className="op-board">{stages.map(s=><section key={s}><h3>{s}</h3>{rows.filter(r=>r.fields.status===s).map(r=><article key={r.id}>{button(r)}<p>WLM-PR-{r.id} · {r.fields.city}</p>{r.employee||'Unassigned'}<p>{r.fields.next&&'Follow up '+r.fields.next}</p></article>)}</section>)}</div>}
 {data&&<div className="op-tools"><button disabled={!filter.offset} onClick={()=>update({offset:filter.offset-25})}>Previous</button>Page {1+filter.offset/25} · {data.total} matches · 25 per page<button disabled={filter.offset+25>=data.total} onClick={()=>update({offset:filter.offset+25})}>Next</button></div>}</>}
 {modal&&<Modal title={modal==='Import'?'Import campuses':modal==='New'?'New prospect':'WLM-PR-'+modal} close={()=>open('')} busy={busy}>{modal==='Import'?<Importer call={call} lock={lock} done={()=>complete()}/>:<Profile id={modal} actor={actor} call={call} lock={lock} busy={busy} done={complete}/>}</Modal>}
 </div>;
}