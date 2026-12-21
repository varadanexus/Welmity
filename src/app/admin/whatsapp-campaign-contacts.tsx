'use client';
import {useState} from 'react';
import {filters,type Draft,type Entry,type Contact,type Summary,type Source} from '../../lib/admin/whatsapp-campaign';
import {Pages,request,Select,useData} from './whatsapp-campaign-controls';

export type Result={items:Contact[];summary:Summary;count:number;matching:string[]};
export function Totals({s}:{s:Summary}){
 return <div className="wcm-summary" aria-live="polite"><b>Selected contacts: {s.selected}</b><b>Unique recipients: {s.unique}</b><span>Duplicates removed: {s.duplicates}</span><span>Preliminary exclusions: {s.excluded}</span>
  <small>{Object.entries(s.reasons).map(([k,n])=>`${k}: ${n}`).join(' · ')||'No contacts selected.'}</small></div>;
}
type Props={d:Draft;group:boolean;update:(v:Partial<Draft>)=>void;review?:boolean};
export default function Contacts({d,group,update,review=false}:Props){
 const [f,set]=useState({...filters,scope:review?'selected':''}),[page,go]=useState(0),[error,warn]=useState(''),[working,lock]=useState(false);
 const [query,find]=useState(''),[gp,move]=useState(0);
 const change=(v:Partial<typeof filters>)=>{go(0);set({...f,...v})};
 const body={op:'audience',group,draft:d,filters:f,page,all:false};
 const {data,state}=useData<Result>(body);
 const library=useData<{items:Entry[];matches:number}>(group||review?null:{op:'list',group:true,status:'Current',category:'',query,start:'',end:'',sort:'Name',page:gp});
 const sources=useData<{items:Entry[]}>(d.sources.length?{op:'sources',group:false,ids:d.sources.map(s=>s.id)}:null);
 const selected=new Set(data?.summary.ids);
 function toggle(ids:string[],on:boolean){
  const manual=new Set(d.manual),excluded=new Set(d.excluded);
  for(const id of ids){
   if(on){if(!selected.has(id)&&!excluded.has(id))manual.add(id);excluded.delete(id)}
   else if(d.sources.length)excluded.add(id);
   else manual.delete(id);
  }
  update({manual:[...manual],excluded:[...excluded]});
 }
 async function execute(job:()=>Promise<void>){lock(true);warn('');try{await job()}catch(e){warn((e as Error).message)}finally{lock(false)}}
 function all(){if(!data||!window.confirm(`Select all ${data.count} matching contacts across every page?`))return;
  void execute(async()=>{const result=await request<Result>({...body,all:true,expected:data.count});toggle(result.matching,true)});
 }
 function resolve(next:Source[]){
  if(!data)return;
  void execute(async()=>{
   const latest=await request<{items:Entry[]}>({op:'sources',group:false,ids:next.map(s=>s.id)});
   if(latest.items.length!==next.length||latest.items.some(s=>s.archived))throw Error('Remove archived sources before refreshing. The saved snapshot remains intact.');
   const patch={refresh:true,sources:latest.items.map(({id,revision})=>({id,revision})),
    manual:d.manual.filter(id=>!d.excluded.includes(id)),excluded:next.length?d.excluded:[]};
   const result=await request<Result>({...body,draft:{...d,...patch},filters:{...filters,scope:'selected'},page:0});
   const ids=new Set(result.summary.ids);
   if(window.confirm(`Refresh all source groups? ${[...ids].filter(id=>!selected.has(id)).length} added, ${[...selected].filter(id=>!ids.has(id)).length} removed. ${ids.size} unique recipients. Save to replace the snapshot.`))update(patch);
  });
 }
 return <fieldset className="wcm-contacts" disabled={working}>
  {!group&&<><h3>Audience sources</h3><small>Manual contacts and static group snapshots. Changes to groups require an explicit refresh.</small>
   {sources.state}{sources.data?.items.map(r=><div className="wcm-line" key={r.id}><span>{r.name} · {r.archived?'Archived':d.sources.some(s=>s.id===r.id&&s.revision===r.revision)?'Snapshot':'Changes available'}</span>
    {!review&&<button disabled={!data} onClick={()=>resolve(d.sources.filter(s=>s.id!==r.id))}>Remove source</button>}</div>)}
   {!review&&<details><summary>Choose audience groups ({d.sources.length})</summary>
    <label>Find groups<input value={query} maxLength={100} onChange={e=>{find(e.target.value);move(0)}}/></label>{library.state}
    {library.data&&<>{library.data.items.map(r=><button key={r.id} className="wcm-option" disabled={!data||d.sources.some(s=>s.id===r.id)} onClick={()=>resolve([...d.sources,{id:r.id,revision:r.revision}])}>{r.name} · {r.count} members</button>)}
    <Pages count={library.data.matches} size={15} page={gp} go={move}/></>}</details>}
   {!review&&!!d.sources.length&&<button disabled={!data} onClick={()=>resolve(d.sources)}>Refresh audience</button>}</>}
  {error&&<p role="alert">{error}</p>}{data&&<Totals s={data.summary}/>}
  <div className="wlt-actions">{(review?['selected','excluded']:['','selected','excluded']).map(scope=><button key={scope} className={f.scope===scope?'wlt-primary':''} aria-pressed={f.scope===scope} onClick={()=>change({scope})}>{scope==='selected'?group?'Members':'Selected contacts':scope?'Exclusion review':'All contacts'}</button>)}</div>
  <div className="wcm-fields"><label>Search contacts<input type="search" value={f.query} maxLength={100} onChange={e=>change({query:e.target.value})}/></label>
   <Select label="Contact category" value={f.type} options={['partner','patient','general']} change={type=>change({type})}/>
   <Select label="Consent" value={f.consent} options={['granted','not_recorded','declined','withdrawn']} change={consent=>change({consent})}/></div>
  <details><summary>More filters · country, calling code, tags and status</summary><div className="wcm-fields">
   <label>Recorded country<input value={f.country} onChange={e=>change({country:e.target.value})}/></label>
   <label>Calling code prefix<input placeholder="+91" maxLength={4} value={f.prefix} onChange={e=>change({prefix:e.target.value})}/></label>
   <label>Tag<input value={f.tag} onChange={e=>change({tag:e.target.value})}/></label>
   <Select label="Status" options={['active','inactive']} value={f.active} change={active=>change({active})}/>
   <Select label="Verified number" options={['yes','no']} value={f.verified} change={verified=>change({verified})}/></div>
   <small>Country uses saved profile data only. Verification checks protected number integrity, not reachability.</small></details>
  <div className="wlt-actions"><button onClick={()=>change({...filters,scope:review?'selected':''})}>Clear filters</button>
   {!review&&<><button disabled={!data?.items.length} onClick={()=>toggle(data!.items.map(r=>r.id),true)}>Select current page</button>
   <button disabled={!data?.count||data.count>5000} onClick={all}>Select all matching contacts ({data?.count??'…'})</button>
   <button disabled={!data?.summary.unique&&!d.sources.length} onClick={()=>{if(window.confirm('Clear all selections and group sources?')){update({manual:[],excluded:[],sources:[],refresh:!group});go(0)}}}>Clear selection</button></>}</div>
  {state}{data&&<>{!data.items.length&&<p className="wlt-meta">No contacts on this page.</p>}
   {data.items.map(r=><label className="wcm-line" key={r.id}>{!review&&<input type="checkbox" checked={selected.has(r.id)} onChange={e=>toggle([r.id],e.target.checked)}/>}
    <span>{r.name} {r.suffix&&`· •••• ${r.suffix}`}<small>{r.category} · Consent: {r.consent.replaceAll('_',' ')}</small></span><small>{r.reason}</small></label>)}
   <Pages count={data.count} page={page} go={go}/></>}
 </fieldset>;
}