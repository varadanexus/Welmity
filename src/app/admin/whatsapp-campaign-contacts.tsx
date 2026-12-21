'use client';
import {useState} from 'react';
import {blank,filters,type Draft,type Entry,type Contact,type Summary,type Source} from '../../lib/admin/whatsapp-campaign';
import {Pages,request,Select,useData} from './whatsapp-campaign-controls';
import Icon from './command-icons';

type Directory={items:Contact[];count:number;matching:string[]};
export type Result=Directory & {summary:Summary;sourceIds:string[]};
const empty:Summary={selected:0,unique:0,duplicates:0,excluded:0,reasons:{},ids:[]};
function Totals({s,count}:{s?:Summary;count:number}){
 const metrics=[['users','Selected contacts',count],['campaign-unique','Unique recipients',s?.unique],
  ['campaign-overlap','Duplicates removed',s?.duplicates],['campaign-excluded','Preliminary exclusions',s?.excluded]] as const;
 return <div className="wcm-summary" aria-live="polite">
  {metrics.map(([icon,label,value])=><div key={icon}><Icon name={icon} size={20}/><span>{label}: <strong>{value??'—'}</strong></span></div>)}
  <small>{s?Object.entries(s.reasons).map(([k,n])=>`${k}: ${n}`).join(' · ')||'No contacts selected.':'Counts are preliminary until verified.'}</small></div>;
}
function Identity({r}:{r:Contact}){
 const initials=r.name.trim().split(/\s+/).slice(0,2).map(word=>Array.from(word)[0]).join('').toUpperCase();
 const consent=r.consent==='granted'?'good':r.consent==='not_recorded'?'caution':'blocked';
 const eligibility=r.reason==='Potentially eligible'?'good':/withdrawn|declined|unavailable|Suppressed/.test(r.reason)?'blocked':'caution';
 return <><span className="wcd-avatar" aria-hidden="true">{initials||<Icon name="contact-directory"/>}</span>
  <span className="wcm-identity"><strong>{r.name}</strong><small>{r.suffix?`•••• ${r.suffix}`:'Number unavailable'} · <span>{r.category}</span></small></span>
  <span className="wcm-badges"><span data-tone={consent}>Consent: {r.consent.replaceAll('_',' ')}</span><span data-tone={eligibility}>{r.reason}</span></span></>;
}
type Props={d:Draft;group:boolean;update:(v:Partial<Draft>)=>void;review?:boolean};
export default function Contacts({d,group,update,review=false}:Props){
 const [f,set]=useState({...filters,scope:review?'selected':''}),[page,go]=useState(0),[error,warn]=useState(''),[working,lock]=useState(false);
 const [query,find]=useState(''),[gp,move]=useState(0);
 const change=(v:Partial<typeof filters>)=>{go(0);set({...f,...v})};
 // The full directory depends on the view, never on checkbox or draft edits.
 const directory=useData<Directory>(f.scope?null:{op:'contactDirectory',group,category:d.category,filters:f,page});
 const {id,revision,category,manual,excluded,sources:groups,refresh}=d;
 const body={op:'audience',group,draft:{...blank,id,revision,category,manual,excluded,sources:groups,refresh},
  filters:f.scope?f:{...filters,scope:'selected'},page:f.scope?page:0,all:false};
 const report=useData<Result>(f.scope?body:{...body,totals:true},false,{delay:300,retainKey:JSON.stringify([id,revision,groups,groups.length&&refresh,f.scope?f:null,f.scope?page:0])});
 const data=f.scope?report.data??report.retained:directory.data;
 const sourceIds=new Set(report.retained?.sourceIds);
 const ready=!groups.length||!!report.retained;
 const library=useData<{items:Entry[];matches:number}>(group||review?null:{op:'list',group:true,status:'Current',category:'',query,start:'',end:'',sort:'Name',page:gp});
 const sources=useData<{items:Entry[]}>(d.sources.length?{op:'sources',group:false,ids:d.sources.map(s=>s.id)}:null);
 const selected=new Set([...sourceIds,...manual]);
 for(const id of excluded)selected.delete(id);
 function toggle(ids:string[],on:boolean){
  const manual=new Set(d.manual),excluded=new Set(d.excluded);
  for(const id of ids){
   if(on){if(!sourceIds.has(id))manual.add(id);excluded.delete(id)}
   else if(sourceIds.has(id))excluded.add(id);
   else manual.delete(id);
  }
  update({manual:[...manual],excluded:[...excluded]});
 }
 async function execute(job:()=>Promise<void>){lock(true);warn('');try{await job()}catch(e){warn((e as Error).message)}finally{lock(false)}}
 function all(){if(!data||f.scope&&!report.data||!window.confirm(`Select all ${data.count} matching contacts across every page?`))return;
  toggle(data.matching,true);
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
   {!review&&<details><summary><Icon name="users"/>Audience groups · {groups.length} selected</summary>
    <label>Find groups<input value={query} maxLength={100} onChange={e=>{find(e.target.value);move(0)}}/></label>{library.state}
    {library.data&&<>{library.data.items.map(r=>{
     const included=groups.some(s=>s.id===r.id);
     return <button key={r.id} className="wcm-option wcm-source" aria-pressed={included} disabled={!data||included} onClick={()=>resolve([...groups,{id:r.id,revision:r.revision}])}>
      <Icon name="users"/><span>{r.name}<small>{r.count} members</small></span>{included?<><Icon name="campaign-check"/>Selected</>:'Add group'}</button>;
    })}
    <Pages count={library.data.matches} size={15} page={gp} go={move}/></>}</details>}
   {!review&&!!d.sources.length&&<button disabled={!data} onClick={()=>resolve(d.sources)}>Refresh audience</button>}</>}
  {error&&<p role="alert">{error}</p>}<Totals s={ready&&!selected.size?empty:report.data?.summary} count={report.data?.summary.selected??selected.size}/>
  <div className="wlt-actions">{(review?['selected','excluded']:['','selected','excluded']).map(scope=><button key={scope} className={f.scope===scope?'wlt-primary':''} aria-pressed={f.scope===scope} onClick={()=>change({scope})}>{scope==='selected'?group?'Members':'Selected contacts':scope?'Exclusion review':'All contacts'}</button>)}</div>
  <div className="wcm-toolbar"><div className="wcm-fields"><label>Search contacts<span className="wcm-search"><Icon name="search"/><input placeholder="Name, number or reference" type="search" value={f.query} maxLength={100} onChange={e=>change({query:e.target.value})}/></span></label>
   <Select label="Contact category" value={f.type} options={['partner','patient','general']} change={type=>change({type})}/>
   <Select label="Consent" value={f.consent} options={['granted','not_recorded','declined','withdrawn']} change={consent=>change({consent})}/>
   <button onClick={()=>change({...filters,scope:review?'selected':''})}>Clear filters</button></div>
  <details><summary><Icon name="campaign-filter"/>Advanced filters</summary><div className="wcm-fields">
   <label>Recorded country<input value={f.country} onChange={e=>change({country:e.target.value})}/></label>
   <label>Calling code prefix<input placeholder="+91" maxLength={4} value={f.prefix} onChange={e=>change({prefix:e.target.value})}/></label>
   <label>Tag<input value={f.tag} onChange={e=>change({tag:e.target.value})}/></label>
   <Select label="Status" options={['active','inactive']} value={f.active} change={active=>change({active})}/>
   <Select label="Verified number" options={['yes','no']} value={f.verified} change={verified=>change({verified})}/></div>
   <small>Country uses saved profile data only. Verification checks protected number integrity, not reachability.</small></details></div>
  {!review&&<div className="wlt-actions wcm-bulk"><button className="wlt-primary" disabled={!ready||!data?.items.length} onClick={()=>toggle(data!.items.map(r=>r.id),true)}>Select current page</button>
    <button disabled={!ready||!data?.count||data.count>5000||!!f.scope&&!report.data} onClick={all}>Select all matching contacts ({data?.count??'…'})</button>
    <button className="wcm-danger" aria-disabled={!selected.size&&!groups.length} onClick={()=>{if((selected.size||groups.length)&&window.confirm('Clear all selections and group sources?'))update({manual:[],excluded:[],sources:[],refresh:!group})}}><Icon name="wa-close"/>Clear selection</button></div>}
  {directory.state}{report.state}{data&&<>{!data.items.length&&<p className="wlt-meta">No contacts on this page.</p>}
   {data.items.map(r=>review?<div key={r.id} className="wcm-line wcm-person"><Identity r={r}/></div>:
    <label className="wcm-line wcm-person" key={r.id}><input type="checkbox" disabled={!ready} checked={selected.has(r.id)} onChange={e=>toggle([r.id],e.target.checked)}/><Identity r={r}/></label>)}
   <Pages count={data.count} page={page} go={go}/></>}
 </fieldset>;
}