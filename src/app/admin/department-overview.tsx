'use client';
import Link from 'next/link';
import {useEffect,useState} from 'react';
import useSafeRefresh from './use-safe-refresh';
import CommandIcon from './command-icons';
import {workspaceItems as departmentItems,moduleHref,type CommandActor,type Department} from './command-navigation';
import {summarizeRegister,type Snapshot,type Row} from './department-kpis';
type Result={key:string;data:Snapshot[];errors:string[];stale:string[];loading:boolean;at:string|null};
const empty=(key:string):Result=>({key,data:[],errors:[],stale:[],loading:true,at:null});
const nf=new Intl.NumberFormat('en-IN');
function indiaDate(now:Date){const p=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);return ['year','month','day'].map(k=>p.find(x=>x.type===k)?.value??'').join('-');}
export default function DepartmentOverview({actor,department}:{actor:CommandActor;department:Department}){
 const items=departmentItems(actor,department.id);
 const scope=JSON.stringify(items.map(i=>[i.id,i.label]));
 const key=JSON.stringify([actor.id??actor.email??actor.display_name,department.id,scope]);
 const [result,setResult]=useState<Result>(()=>empty(key));
 const current=result.key===key?result:empty(key);
 // Only aggregate authorized reads; the current snapshot stays mounted during background updates.
 async function snapshot(signal:AbortSignal,mayApply:()=>boolean,previous:Result){
  const sources=JSON.parse(scope) as [string,string][];
  const data:Snapshot[]=[],errors:string[]=[],stale:string[]=[];const today=indiaDate(new Date());
  for(const [id,label] of sources){if(signal.aborted||!mayApply())return;
   let denied=false;
   try{const r=await fetch('/api/welmity-admin?module='+encodeURIComponent(id),{credentials:'same-origin',cache:'no-store',signal});
    if(signal.aborted||!mayApply())return;
    if(r.status===401){window.location.replace('/admin?sessionExpired=1');return;}
    denied=r.status===403||r.status===404;
    if(!r.ok)throw Error('Register unavailable');const body=await r.json();if(!Array.isArray(body.rows))throw Error('Invalid register snapshot');
    if(signal.aborted||!mayApply())return;data.push(summarizeRegister(id,label,body.rows as Row[],today));
   }catch{if(signal.aborted||!mayApply())return;const old=previous.key===key&&!denied?previous.data.find(x=>x.module===id):undefined;if(old){data.push(old);stale.push(label);}else errors.push(label);}
  }
  if(mayApply()&&!signal.aborted)setResult({key,data,errors,stale,loading:false,at:stale.length?previous.at:new Date().toISOString()});
 }
 useEffect(()=>{const ac=new AbortController();setResult(old=>old.key===key?{...old,loading:true}:empty(key));
  void snapshot(ac.signal,()=>!ac.signal.aborted,current);return()=>ac.abort();
 },[key,scope]);
 useSafeRefresh(async(mayApply,signal)=>{await snapshot(signal,mayApply,current);},!current.loading,key,30000);
 const metricRows=current.data.flatMap(s=>s.metrics.map(metric=>({...metric,module:s.module,source:s.label})));
 const headline=metricRows.filter(m=>m.module===current.data[0]?.module).slice(0,4);
 for(const s of current.data.slice(1)){const selected=metricRows.find(m=>m.module===s.module&&m.attention&&m.value>0)??metricRows.find(m=>m.module===s.module);if(selected&&headline.length<8)headline.push(selected);}
 const attention=metricRows.filter(m=>m.attention&&m.value>0);
 const sample=current.data.some(s=>s.sampleSize>=500);
 return <section className="wc-home wk-overview"><div className="wc-page-heading"><div><span className="wc-kicker">WELMITY · {department.category}</span><h1>{department.title} Dashboard</h1><p>{department.description}</p></div></div>
 <div className="wk-hero"><div><span className="wc-kicker">OPERATIONAL OVERVIEW</span><h2>Performance at a glance.</h2><p>Current records, workflow status and outstanding actions.</p></div><div className="wk-hero-date"><span>{current.stale.length?'LAST COMPLETE SNAPSHOT':'DATA SNAPSHOT'}</span><strong>{current.loading?'Updating…':current.at?new Date(current.at).toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'}):'Unavailable'}</strong><small>{current.at?new Date(current.at).toLocaleDateString('en-IN'):'No data yet'}</small></div></div>
 <div className="wk-scope" role="status"><CommandIcon name="overview" size={18}/><span>{current.loading?'Loading authorized registers…':sample?'Snapshot limit reached in at least one register. KPIs are based on returned records, not full database totals.':'KPIs reflect the authorized register snapshots.'} Up to 500 records per register; audit uses recent entries. No historical trend estimates.</span></div>
 {current.stale.length>0&&<p className="wa-small" role="status">Showing last available values for {current.stale.join(', ')}. Automatic synchronization will retry.</p>}
 {current.errors.length>0&&<p className="wa-error" role="alert">Unavailable registers: {current.errors.join(', ')}. Their metrics are omitted, not counted as zero.</p>}
 {current.loading?<div className="wk-panel" role="status">Retrieving operational metrics…</div>:current.data.length===0?<div className="wk-panel"><h2>KPIs unavailable</h2><p>No readable register snapshot was returned. Automatic synchronization will retry when the page is active. Check access with your administrator if this continues.</p></div>:<>
 <div className="wc-section-heading"><h2>Key performance indicators</h2><span>Current snapshot</span></div>
 <div className="wk-kpis">{headline.map(metric=><article className={'wk-kpi'+(metric.attention&&metric.value>0?' wk-attention':'')} key={metric.module+':'+metric.label}><div className="wk-kpi-top"><span>{metric.label}</span><span className="wk-icon"><CommandIcon name={metric.module} size={22}/></span></div><strong>{nf.format(metric.value)}</strong><p>{metric.detail}</p><small>{metric.source}</small></article>)}</div>
 <div className="wk-panels"><section className="wk-panel"><span className="wc-kicker">WORKFLOW PULSE</span><h2>Status breakdown</h2>{current.data.map(s=><div className="wk-breakdown" key={s.module}><h3>{s.label}<small>{s.breakdownLabel}</small></h3>{s.breakdown.length===0?<p>No records in this snapshot.</p>:s.breakdown.map(b=>{const total=s.breakdown.reduce((a,x)=>a+x.value,0);const percent=total?Math.round(b.value/total*100):0;return <div className="wk-bar-row" key={b.label}><div><span>{b.label}</span><strong>{nf.format(b.value)} <small>· {percent}%</small></strong></div><div className="wk-bar" aria-hidden="true"><span style={{width:percent+'%'}}/></div></div>})}</div>)}</section>
 <section className="wk-panel wk-action"><span className="wc-kicker">ACTION CENTRE</span><h2>Needs attention</h2><p>Current workflow flags. One record may appear in more than one category.</p>{attention.length?attention.map(a=><Link className="wk-action-row" href={moduleHref(a.module)} key={a.module+':'+a.label} prefetch={false}><span><strong>{a.label}</strong><small>{a.source}</small></span><b>{nf.format(a.value)}</b><CommandIcon name="arrow" size={16}/></Link>):<p className="wk-clear">No flagged items in the loaded registers.{current.errors.length||current.stale.length?' Some registers are unavailable or stale.':''}</p>}</section></div><section className="wk-panel wk-detail"><span className="wc-kicker">REGISTER PERFORMANCE</span><h2>Detailed metrics</h2><div className="wk-detail-grid">{current.data.map(s=><div key={s.module}><h3>{s.label}</h3>{s.metrics.map(m=><div key={m.label} className="wk-detail-row"><span>{m.label}<small>{m.detail}</small></span><strong>{nf.format(m.value)}</strong></div>)}</div>)}</div></section></>}
 <div className="wc-environment"><strong>Development environment</strong><p>Existing synthetic operations only. Real patient data, payments and clinical workflows are not enabled. No external analytics or message credits used.</p></div></section>;
}
