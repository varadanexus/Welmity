'use client';
import {useEffect,useRef,useState} from 'react';
import {useResumeRead,changed} from './use-safe-refresh';
import {columns,fields,type Profile} from '../../lib/admin/doctor-intake';
import {parseFile} from './outreach-file';
import {useRegisterActions} from './register-authority';
import RecordModal from './record-modal';
import DoctorProfile from './doctor-profile';
import DoctorAdministration from './doctor-administration';
import './doctor-desk.css';
import {RegisterRow,SelectionTools,useSelectionMode} from './responsive-register';
export type Result=Record<string,any>;
export type Call=(body:Result,signal?:AbortSignal)=>Promise<Result>;
const metrics:Profile={total:'Doctor identities',registered:'Registered',drafts:'Registration drafts',pending:'Pending verification',verified:'Verified doctors',affiliations:'Active hospital affiliations',independent:'Awaiting affiliation',partners:'Partners',nonpartners:'Non-partners',unknown:'Partnership unknown',expiring:'Credentials expiring · 90 days',published:'Published profiles',assigned:'With managers',unassigned:'Manager required'};
const csv=(x:unknown)=>'"'+String(x??'').replace(/^(?=\s*[=+@\-\t\r])/ ,"'").replaceAll('"','""')+'"';
function Overview({data}:{data:Result}){
 const m=data.metrics;
 return <><div className="dr-grid">{Object.entries(metrics).map(([k,label])=><article key={k}><small>{label}</small><strong>{m[k]??'Unavailable'}</strong></article>)}</div>
 <div className="dr-panels">{['geography','specialties','managers'].map((k,i)=><article key={k}><h3>{['Geographic distribution','Primary specialties','Manager assignments'][i]}</h3>{m[k]?.map((r:Result,n:number)=><p key={n}>{[r.city,r.country,r.specialty,r.manager].filter(Boolean).join(' · ')||'Unspecified'} <b>{r.n}</b></p>)??'No records'}</article>)}
 <article><h3>Outstanding actions</h3>{['drafts','pending','unassigned','independent','expiring'].map(k=><p key={k}>{metrics[k]} · {m[k]??'Unavailable'}</p>)}</article>
 <article><h3>Recent activity</h3>{data.activity?.length?data.activity.map((r:Result,i:number)=><p key={i}>{r.name} · {r.event} · {r.employee} · {new Date(r.created_at).toLocaleString()}</p>):data.activity?'No recorded activity':'Unavailable'}</article></div></>;
}
export default function DoctorDesk({overview,request}:{overview:boolean;request:(path:string,body:Result,signal?:AbortSignal)=>Promise<Result>}){
 const can=useRegisterActions('doctors'),[data,set]=useState<Result>(),[error,warn]=useState(''),[busy,lock]=useState(false),[notice,say]=useState('');
 const [form,open]=useState<Result>(),[importing,show]=useState(false),[selected,pick]=useState<Result[]>([]),[manager,assign]=useState(''),[staff,list]=useState<Result[]>([]);
 const [query,filter]=useState({search:'',sort:'updated',desc:true,page:0,filter:'registration',value:''}),[visible,choose]=useState(Object.keys(columns));
 const flight=useRef<AbortController|null>(null);
 const call:Call=(body,signal)=>request('',{action:'doctor-desk',...body,...(body.op==='bulk'?{selected:selected.map(({slug,version})=>({slug,version}))}:{})},signal);
 async function refresh(){
  flight.current?.abort();const ac=new AbortController();flight.current=ac;
  try{const next=await call({...query,op:overview?'overview':'list'},ac.signal);if(!ac.signal.aborted){set(next);warn('')}}catch(e){if(!ac.signal.aborted){if([401,403].includes((e as Result).status)){set(undefined);pick([]);open(undefined)}warn((e as Error).message)}}
 }
 useEffect(()=>{const t=setTimeout(()=>void refresh(),240);return()=>{clearTimeout(t);flight.current?.abort()}},[query,overview]);
 useResumeRead(refresh,!form&&!busy&&!importing&&!selected.length,'doctors');
 function change(v:Partial<typeof query>){filter({...query,page:0,...v});pick([]);set(undefined)}
 async function run(fn:()=>Promise<void>){if(busy)return;lock(true);warn('');say('');try{await fn()}catch(e){warn((e as Error).message)}finally{lock(false)}}
 function saved(text:string){open(undefined);show(false);pick([]);say(text);changed('doctors');void refresh()}
 async function download(){
  const r=await call({...query,op:'export',selected:selected.map(x=>x.slug)});
  const text=[columns,...r.rows].map(x=>visible.map(k=>csv(x[k])).join(',')).join('\r\n');
  const link=document.createElement('a');link.href=URL.createObjectURL(new Blob(['\ufeff',text],{type:'text/csv'}));link.download='doctor-register.csv';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),2000);
 }
 const bulk=can('bulk')&&can('edit')&&can('assign');
 const mode=useSelectionMode(()=>{pick([]);assign('')});
 return <section className="dr-desk"><header><small>WELMITY / HEALTHCARE NETWORK</small><h1>{overview?'Doctor Management Overview':'Doctor Register'}</h1><span>{overview?'Authorized network snapshot · distributions show up to 12 groups':'One clinician · multiple hospital affiliations'}</span></header>
 {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
  {!overview&&<DoctorAdministration call={call}/>}
  {overview?data?.metrics?<Overview data={data}/>:!error&&'Loading overview…':<>
 <fieldset disabled={busy} className="dr-tools"><input placeholder="Search ID, doctor, city, specialty" value={query.search} onChange={e=>change({search:e.target.value})}/>
 <select aria-label="Filter" value={query.filter} onChange={e=>change({filter:e.target.value,value:''})}>{['registration','verification','affiliation','partnership','portal','publication','city','country','primary'].map(k=><option key={k} value={k}>{columns[k]}</option>)}</select><input placeholder="Exact filter value" value={query.value} onChange={e=>change({value:e.target.value})}/>
 <select aria-label="Sort" value={query.sort} onChange={e=>change({sort:e.target.value})}>{['updated','reference','name','city','registration','verification'].map(k=><option value={k} key={k}>{columns[k]}</option>)}</select><button onClick={()=>change({desc:!query.desc})}>{query.desc?'Descending ↓':'Ascending ↑'}</button>
 {can('create')&&<button onClick={()=>open({})}>+ Register doctor</button>}{can('import')&&can('create')&&<button onClick={()=>show(true)}>Import Excel / CSV</button>}{can('export')&&<button disabled={!data?.rows?.length} onClick={()=>void run(download)}>Export {selected.length?'selection':'page'}</button>}</fieldset>
 <details><summary>Configure columns</summary>{Object.keys(columns).map(k=><label key={k}><input type="checkbox" disabled={k==='reference'} checked={visible.includes(k)} onChange={e=>choose(e.target.checked?[...visible,k]:visible.filter(v=>v!==k))}/>{columns[k]}</label>)}</details>
 {selected.length>0&&bulk&&<div className="dr-tools"><button onClick={()=>void run(async()=>list((await call({op:'options'})).employees))}>Load managers</button><select aria-label="Primary manager" value={manager} onChange={e=>assign(e.target.value)}><option value="">Primary manager</option>{staff.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select><button disabled={!manager||busy} onClick={()=>confirm(`Replace primary manager on ${selected.length} drafts?`)&&void run(async()=>{await call({op:'bulk',selected,managers:[manager],confirm:true});saved('Primary manager assigned.')})}>Assign to {selected.length} drafts</button></div>}
 {(bulk||can('export'))&&<SelectionTools mode={mode} busy={busy} count={selected.length} page={!!selected.length&&selected.length===data?.rows?.length} onPage={on=>pick(on?data?.rows??[]:[])}/>}
 <div className="er-list" role="list" aria-label="Doctors">{data?.rows?.map((r:Result)=><RegisterRow key={r.slug} kind="doctor" name={visible.includes('name')?r.name:''} reference={r.reference}
  columns={visible.filter(k=>k!=='name'&&k!=='reference')} label={k=>columns[k]} disabled={busy}
  open={()=>void run(async()=>open({...await call({op:'detail',slug:r.slug}),reference:r.reference}))}
  choice={mode.active&&(bulk||can('export'))?{disabled:busy,checked:selected.some(x=>x.slug===r.slug),change:on=>pick(on?[...selected,r]:selected.filter(x=>x.slug!==r.slug))}:undefined}
  render={k=>k==='updated'?new Date(r[k]).toLocaleString():r[k]??'—'}/>)}</div>
 {!data?.rows?.length&&<p>{data?'No matching doctors':!error&&'Loading…'}</p>}<button disabled={!query.page} onClick={()=>change({page:query.page-1})}>Previous</button> Page {query.page+1} <button disabled={!data?.more} onClick={()=>change({page:query.page+1})}>Next</button></>}
 {form&&<DoctorProfile record={form} call={call} close={()=>open(undefined)} saved={saved}/>}
 {importing&&<Import call={call} close={()=>show(false)} saved={saved}/>}</section>;
}
function Import({call,close,saved}:{call:Call;close:()=>void;saved:(s:string)=>void}){
 const [sheet,set]=useState<Awaited<ReturnType<typeof parseFile>>>(),[map,bind]=useState<string[]>([]),[review,show]=useState<Result>(),[busy,lock]=useState(false),[error,warn]=useState('');
 const rows=sheet?.rows.map(r=>Object.fromEntries(map.flatMap((k,i)=>k?[[k,r.cells[i]||''] as const]:[])) as Profile);
 async function run(file?:File){lock(true);warn('');try{
  if(file){set(undefined);show(undefined);const v=await parseFile(file,true);if(v.rows.length>50)throw Error('Split into batches of 50.');set(v);bind(Array.from(v.header.cells,h=>Object.keys(fields).find(k=>[k,fields[k]].some(s=>s.toLowerCase()===h?.toLowerCase()))||''));return}
  if(!map.includes('name')||new Set(map.filter(Boolean)).size!==map.filter(Boolean).length)throw Error('Map full name and choose each field once.');
  if(!review)show(await call({op:'preview',rows}));else{const r=await call({op:'import',rows,digest:review.digest,confirm:true});saved(`${r.count} drafts imported.`)}
 }catch(e){warn((e as Error).message)}finally{lock(false)}}
 return <RecordModal title="Import registration drafts" eyebrow="First sheet · first row headers · ISO dates · 50 rows" busy={busy} close={close} write={false} saveLabel="" error={error}><fieldset disabled={busy}><input type="file" accept=".csv,.xlsx" onChange={e=>{const f=e.target.files?.[0];if(f)void run(f)}}/>{sheet&&<>{map.map((key,i)=><label key={i}>{sheet.header.cells[i]}<select value={key} onChange={e=>{show(undefined);bind(map.map((v,j)=>j===i?e.target.value:v))}}><option value="">Ignore</option>{Object.entries(fields).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>)}{review&&rows?.map((r,i)=><p key={i}>{review.duplicates.includes(i+1)&&<b>Possible duplicate · </b>}{i+1} · {Object.entries(r).map(([k,v])=>`${fields[k]}: ${v}`).join(' · ')}</p>)}<button disabled={!!review?.duplicates.length} onClick={()=>void run()}>{review?'Confirm reviewed import':'Validate & review'}</button></>}</fieldset></RecordModal>;
}