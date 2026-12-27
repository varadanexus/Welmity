'use client';
import {useState} from 'react';
import type {Source} from '../../lib/admin/whatsapp-campaign';
import {Pages,request,Select,useData,useCampaignRights} from './whatsapp-campaign-controls';
import {amount} from './whatsapp-campaign-review';

type Report={state:string;summary:{selected:number;unique:number;suppressed:number;eligible:number;excluded:number;cost:number};counts:Record<string,number>;reservations:number;units:number;count:number;
 rows:{reference:string;state:string;receipt:string;reason:string;attempts:number;reservations:number}[];
 history:{state:string;recorded_at:string;reason:string}[]};
export default function CampaignReport({target}:{target:Source}){
 const can=useCampaignRights();
 const [tab,choose]=useState(can('analytics')?'Analytics':'Recipients'),[query,search]=useState(''),[status,filter]=useState(''),[page,go]=useState(0);
 const [busy,lock]=useState(false),[error,warn]=useState('');
 const criteria={group:false,target,query,status};
 const {data,state,reload}=useData<Report>(['reports','delivery','analytics'].some(can)?{...criteria,op:'report',page}:null,true);
 async function download(){
  if(busy||!confirm('Export all matching recipient references and outcomes? This action is logged.'))return;
  lock(true);warn('');
  try{
   const {csv}=await request<{csv:string}>({...criteria,op:'export',confirm:true});
   const link=document.createElement('a');link.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
   link.download=`campaign-${target.id}.csv`;link.click();setTimeout(()=>URL.revokeObjectURL(link.href),10000);reload();
  }catch(e){warn((e as Error).message)}finally{lock(false)}
 }
 const totals=data&&<p>{Object.entries(data.counts).map(([k,v])=>`${k}: ${v}`).join(' · ')}</p>;
 if(!can('analytics')&&!can('delivery'))return <section>{state}{totals}{can('export')&&<button disabled={busy} onClick={download}>Export matching CSV</button>}{error&&<p role="alert">{error}</p>}</section>;
 return <section>{can('export')&&!can('delivery')&&<button disabled={busy} onClick={download}>Export matching CSV</button>}{!can('analytics')&&totals}<nav className="wlt-tabs" aria-label="Run details">{['Analytics','Recipients','History'].filter(t=>can(t==='Analytics'?'analytics':'delivery')).map(t=><button key={t} aria-pressed={tab===t} onClick={()=>choose(t)}>{t}</button>)}</nav>
 {tab==='Recipients'&&<><label>Reference or reason<input type="search" value={query} maxLength={100} onChange={e=>{search(e.target.value);go(0)}}/></label>
 <Select label="Outcome" value={status} options={Array.from(new Set([...Object.keys(data?.counts??{}),...status?[status]:[]]))} change={v=>{filter(v);go(0)}}/></>}
 {state}{error&&<p role="alert">{error}</p>}
 {data&&<><p>Run: {data.state.replaceAll('_',' ')} · Refreshes every 30 seconds</p>
 {tab==='Analytics'?<><p>Reviewed: {data.summary.eligible} eligible · {data.summary.excluded} excluded · {amount(data.summary.cost)} estimated</p>
 <p>{data.summary.selected} selected · {data.summary.unique} unique · {data.summary.suppressed} suppressed at review</p>
 <p>Processing: {(data.counts.leased||0)+(data.counts.reserved||0)} · Pending reconciliation: {(data.counts.reserved||0)+(data.counts.uncertain||0)}</p>
 <p>{data.reservations} reservations including failed attempts · {amount(data.units)} estimated. Provider charges unavailable.</p>
  <p>Provider statuses overlap job outcomes.</p>{Object.entries(data.counts).map(([label,n])=><button key={label} disabled={!can('delivery')} onClick={()=>{search('');filter(label);go(0);choose('Recipients')}}>{label}: {n}</button>)}</>:tab==='History'?<ol>{data.history.map((h,i)=><li key={i}>{new Date(h.recorded_at).toLocaleString()} · {h.state} · {h.reason}</li>)}</ol>:
  <>{can('export')&&<button disabled={busy||!data.count} onClick={download}>Export matching CSV</button>}<small> Units = INR × 10,000</small>
 {data.rows.map((r,i)=><p className="wcm-info" key={i}><b>{r.reference}</b> · {r.state} {r.receipt} · {r.reason}<br/>{r.attempts} claims · {r.reservations} reservations</p>)}
 <Pages count={data.count} page={page} go={go}/></>}</>}</section>;
}