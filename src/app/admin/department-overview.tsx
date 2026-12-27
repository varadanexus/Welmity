'use client';
import Link from 'next/link';
import {useEffect,useState} from 'react';
import useSafeRefresh from './use-safe-refresh';
import CommandIcon from './command-icons';
import {workspaceItems as departmentItems,moduleHref,type CommandActor,type Department} from './command-navigation';
import type {Snapshot} from './department-kpis';
import {authorizedKpiSources} from '../../lib/admin/kpi-authorization';
type Result={key:string;data:Snapshot[];errors:string[];loading:boolean;at:string|null};
const empty=(key:string):Result=>({key,data:[],errors:[],loading:true,at:null});
const nf=new Intl.NumberFormat('en-IN');
export default function DepartmentOverview({actor,department}:{actor:CommandActor;department:Department}){
 const items=departmentItems(actor,department.id).filter(i=>authorizedKpiSources(actor,[i.id]).length>0);
 const scope=JSON.stringify(items.map(i=>[i.id,i.label]));
 const key=JSON.stringify([actor.id??actor.email??actor.display_name,department.id,scope,actor.is_owner,actor.permissions,(actor as CommandActor & {emsRevision?:string}).emsRevision]);
 const [result,setResult]=useState<Result>(()=>empty(key));
 const current=result.key===key?result:empty(key);
 async function snapshot(signal:AbortSignal,mayApply:()=>boolean){
  const sources=JSON.parse(scope) as [string,string][];
  const data:Snapshot[]=[],errors:string[]=[];
  for(const [id,label] of sources){
   if(signal.aborted||!mayApply())return;
   try{
    const r=await fetch('/api/welmity-admin?module='+encodeURIComponent('overview:'+id),
     {credentials:'same-origin',cache:'no-store',signal});
    if(signal.aborted||!mayApply())return;
    if(r.status===401){window.location.replace('/admin?sessionExpired=1');return;}
    if(r.status===403||r.status===404)continue;
    if(!r.ok)throw Error('Overview unavailable');
    const body=await r.json();
    if(!Array.isArray(body.registers))throw Error('Invalid response');
    const entry=body.registers.find((s:Snapshot)=>s.module===id);
    if(entry)data.push({...entry,label});
   }catch{if(signal.aborted||!mayApply())return;errors.push(label);}
  }
  if(mayApply()&&!signal.aborted)setResult({key,data,errors,loading:false,at:new Date().toISOString()});
 }
 useEffect(()=>{
  const ac=new AbortController();
  setResult(empty(key));
  void snapshot(ac.signal,()=>!ac.signal.aborted);
  return()=>ac.abort();
 },[key,scope]);
 useSafeRefresh((mayApply,signal)=>snapshot(signal,mayApply),!current.loading,key,30000);
 if(!items.length||(!current.loading&&!current.data.length&&!current.errors.length))
  return <section className="wc-home wk-overview"><div className="wc-page-heading"><h1>{department.title}</h1></div></section>;
 const metricRows=current.data.flatMap(s=>s.metrics.map(metric=>({...metric,module:s.module,source:s.label})));
 const headline=metricRows.filter(m=>m.module===current.data[0]?.module).slice(0,4);
 for(const s of current.data.slice(1)){const selected=metricRows.find(m=>m.module===s.module&&m.attention&&m.value>0)??metricRows.find(m=>m.module===s.module);if(selected&&headline.length<8)headline.push(selected);}
 const attention=metricRows.filter(m=>m.attention&&m.value>0);
 return <section className="wc-home wk-overview"><div className="wc-page-heading"><div><span className="wc-kicker">WELMITY · {department.category}</span><h1>{department.title} Dashboard</h1><p>{department.description}</p></div></div>
 <div className="wk-hero"><div><span className="wc-kicker">OPERATIONAL OVERVIEW</span><h2>Performance at a glance.</h2><p>Current records, workflow status and outstanding actions.</p></div><div className="wk-hero-date"><span>{'DATA SNAPSHOT'}</span><strong>{current.loading?'Updating…':current.at?new Date(current.at).toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'}):'Unavailable'}</strong><small>{current.at?new Date(current.at).toLocaleDateString('en-IN'):'No data yet'}</small></div></div>
 <div className="wk-scope" role="status"><CommandIcon name="overview" size={18}/><span>{current.loading?'Loading authorized registers…':'Metrics cover all authorized records in each register.'}</span></div>
 {current.errors.length>0&&<p className="wa-error" role="alert">Unavailable registers: {current.errors.join(', ')}. Their metrics are omitted, not counted as zero.</p>}
 {current.loading?<div className="wk-panel" role="status">Retrieving operational metrics…</div>:current.data.length===0?null:<>
 <div className="wc-section-heading"><h2>Key performance indicators</h2><span>Current snapshot</span></div>
 <div className="wk-kpis">{headline.map(metric=><article className={'wk-kpi'+(metric.attention&&metric.value>0?' wk-attention':'')} key={metric.module+':'+metric.label}><div className="wk-kpi-top"><span>{metric.label}</span><span className="wk-icon"><CommandIcon name={metric.module} size={22}/></span></div><strong>{nf.format(metric.value)}</strong><p>{metric.detail}</p><small>{metric.source}</small></article>)}</div>
 <div className="wk-panels"><section className="wk-panel"><span className="wc-kicker">WORKFLOW PULSE</span><h2>Status breakdown</h2>{current.data.map(s=><div className="wk-breakdown" key={s.module}><h3>{s.label}<small>{s.breakdownLabel}</small></h3>{s.breakdown.length===0?<p>No records in this snapshot.</p>:s.breakdown.map(b=>{const total=s.breakdown.reduce((a,x)=>a+x.value,0);const percent=total?Math.round(b.value/total*100):0;return <div className="wk-bar-row" key={b.label}><div><span>{b.label}</span><strong>{nf.format(b.value)} <small>· {percent}%</small></strong></div><div className="wk-bar" aria-hidden="true"><span style={{width:percent+'%'}}/></div></div>})}</div>)}</section>
 <section className="wk-panel wk-action"><span className="wc-kicker">ACTION CENTRE</span><h2>Needs attention</h2><p>Current workflow flags. One record may appear in more than one category.</p>{attention.length?attention.map(a=><Link className="wk-action-row" href={moduleHref(a.module)} key={a.module+':'+a.label} prefetch={false}><span><strong>{a.label}</strong><small>{a.source}</small></span><b>{nf.format(a.value)}</b><CommandIcon name="arrow" size={16}/></Link>):<p className="wk-clear">No flagged items in the loaded registers.{current.errors.length?' Some registers are unavailable.':''}</p>}</section></div><section className="wk-panel wk-detail"><span className="wc-kicker">REGISTER PERFORMANCE</span><h2>Detailed metrics</h2><div className="wk-detail-grid">{current.data.map(s=><div key={s.module}><h3>{s.label}</h3>{s.metrics.map(m=><div key={m.label} className="wk-detail-row"><span>{m.label}<small>{m.detail}</small></span><strong>{nf.format(m.value)}</strong></div>)}</div>)}</div></section></>}
 <div className="wc-environment"><strong>Development environment</strong><p>Existing synthetic operations only. Real patient data, payments and clinical workflows are not enabled. No external analytics or message credits used.</p></div></section>;
}
