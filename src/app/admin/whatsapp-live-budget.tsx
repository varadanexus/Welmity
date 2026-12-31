'use client';
import {useSnapshotRead} from './use-safe-refresh';
import {OperationReview,Allocation} from './whatsapp-operation-review';
import {useEffect,useRef,useState} from 'react';
import {validBudget,parseBudgetInput,budgetStatus} from '../../lib/admin/whatsapp-live-budget-model';
import type {BudgetSnapshot} from '../../lib/admin/whatsapp-live-budget-model';
import './whatsapp-live-usage.css';
const money=(n:number|null)=>n===null?'—':(n/10000).toLocaleString('en-IN',{style:'currency',currency:'INR',minimumFractionDigits:2,maximumFractionDigits:4});
const input=(n:number|null)=>n===null?'':String(n/10000);
const url='/api/welmity-whatsapp-live';
export function BudgetIndicators({data,status,enforced}:{data?:{month:string;cap:number|null;used:number|null;reservations:number};status:string;enforced:boolean}){
 return <div className="wusage-kpis">
   <article><span>Current IST month</span><strong>{data?.month.slice(0,7)??'—'}</strong><small>{status}</small></article>
   <article><span>Estimated budget</span><strong>{money(data?.cap??null)}</strong></article>
   <article><span>Estimated reserved</span><strong>{money(data?.used??null)}</strong><small>{data?.reservations??'—'} total attempts</small></article>
   <article><span>Estimated remaining</span><strong>{enforced?money(data&&data.cap!==null&&data.used!==null?Math.max(0,data.cap-data.used):null):'No application limit'}</strong></article>
 </div>;
}
export default function WhatsAppLiveBudget({reloadKey,enforced=true}:{reloadKey:number;enforced?:boolean}){
 const [data,setData]=useState<BudgetSnapshot|null>(null),[cap,setCap]=useState(''),[template,setTemplate]=useState(''),[freeform,setFreeform]=useState('');
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[reload,setReload]=useState(0);
 const lock=useRef(false),mounted=useRef(false);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false}},[]);
 useSnapshotRead(silent=>{
  const ac=new AbortController();if(!silent)setData(null);if(!silent)setLoading(true);if(!silent)setError('');
  fetch(url+'?view=budget',{credentials:'same-origin',cache:'no-store',signal:ac.signal}).then(async r=>{
   if(r.status===401||r.status===403)window.dispatchEvent(new Event('ems:denied'));if(!r.ok)throw Error();const v:unknown=await r.json();if(!validBudget(v))throw Error();
   if(!ac.signal.aborted){setData(v);setCap(input(v.cap));setTemplate(input(v.template));setFreeform(input(v.freeform));}
  }).catch(()=>{if(silent)return;if(!ac.signal.aborted)setError('Budget unavailable. New reservations require a valid monthly policy.')})
  .finally(()=>{if(!ac.signal.aborted)setLoading(false)});
  return()=>ac.abort();
 },[reload,reloadKey],'whatsapp',!busy&&(!data||cap===input(data.cap)&&template===input(data.template)&&freeform===input(data.freeform)));
 const cu=parseBudgetInput(cap,1000000000),tu=parseBudgetInput(template,10000000,1),fu=parseBudgetInput(freeform,10000000,1);
 const rateLocked=!!data&&data.revision>0&&data.templates+data.freeforms>0;
 const changed=!!data&&(cu!==data.cap||tu!==data.template||fu!==data.freeform);
 const [review,setReview]=useState(false);
 async function save(){
  if(!data||lock.current||loading||cu===null||tu===null||fu===null||!changed)return;
  lock.current=true;setBusy(true);setError('');setNotice('');
  try{
   const r=await fetch(url,{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'save_budget',month:data.month,revision:data.revision,cap:cu,template:tu,freeform:fu,confirm:true})});
   const v=await r.json();
   if(!mounted.current)return;
   if(!r.ok||v.ok!==true||!Number.isInteger(v.revision)){setData(null);setError(typeof v.error==='string'?v.error:'Budget save not confirmed. Refresh first.');return;}
   setNotice('Budget saved. Messaging release settings unchanged.');setReload(n=>n+1);
  }catch{if(mounted.current){setData(null);setError('Budget save not confirmed. Refresh before retrying.');}}
  finally{lock.current=false;if(mounted.current)setBusy(false);}
 }
 const disabled=loading||busy||!data;
  const status=data?(enforced?budgetStatus(data):'No application limit'):'—';
 return <section className="wk-panel wusage" id="whatsapp-live-budget">
  <div className="wwa-heading-row"><div><h2>Monthly reservation budget</h2><p>Estimated outbound allocation in INR. Actual provider charges are not measured or capped.</p></div></div>
  {error&&<p className="wa-error" role="alert">{error}</p>}{notice&&<p className="wwa-success" role="status">{notice}</p>}{loading&&<p role="status">Loading budget…</p>}
  <BudgetIndicators data={data?{...data,reservations:data.templates+data.freeforms}:undefined} status={status} enforced={enforced}/>
   {enforced&&data&&data.cap!==null&&data.used!==null&&data.cap>0&&<div className="wusage-bar-track" role="progressbar" aria-label="Estimated monthly budget consumed" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100,Math.round(data.used/data.cap*100))}><div className="wusage-bar" style={{width:Math.min(100,data.used/data.cap*100)+'%',background:status==='Warning'||status==='Limit reached'?'#ac6c15':undefined}}/></div>}
  {data&&data.otp!==undefined&&<p>Operational messaging · {data.templates+data.freeforms-data.otp} reservations · {money(data.used===null?null:data.used-data.otp*data.template!)} &nbsp; | &nbsp; Authentication OTP · {data.otp} reservations · {money(data.template===null?null:data.otp*data.template)}</p>}
  {data&&(status==='Warning'||status==='Limit reached'||status==='Paused'||status==='Not configured')&&<p role="status">{status==='Warning'?'At least 80% of the estimated monthly allocation has been reserved.':status==='Limit reached'?'Remaining allocation cannot cover another reservation.':status==='Paused'?'Budget paused. New reservations are blocked.':'Configure this month’s budget before making any new live reservation.'}</p>}
  {review&&data&&<OperationReview back={()=>setReview(false)} apply={()=>{setReview(false);void save()}}><p>{data.month.slice(0,7)} · Allocation ₹{cap} · Template ₹{template} · Free-form ₹{freeform}. This does not activate messaging or limit actual provider charges.</p></OperationReview>}
  <form onSubmit={e=>{e.preventDefault();setReview(true)}} className="wwa-operations-form">
   <Allocation value={cap} change={setCap} disabled={disabled}/>
   <label>Template assumption (₹)<input inputMode="decimal" value={template} maxLength={10} disabled={disabled||rateLocked} onChange={e=>setTemplate(e.target.value)} placeholder="Positive rate"/></label>
   <label>Free-form assumption (₹)<input inputMode="decimal" value={freeform} maxLength={10} disabled={disabled||rateLocked} onChange={e=>setFreeform(e.target.value)} placeholder="Positive rate"/></label>
    <div><button type="submit" className="wwa-primary" disabled={disabled||!changed||cu===null||tu===null||fu===null}>Save budget</button> <button type="button" className="wa-secondary" disabled={disabled||!changed} onClick={()=>{if(data){setCap(input(data.cap));setTemplate(input(data.template));setFreeform(input(data.freeform));}}}>Cancel</button>{changed&&<small>Unsaved changes</small>}</div>
  </form>
  <p className="wcom-muted">Every new reservation, including failed and uncertain attempts, counts against this monthly allocation. Previous reservations this month are counted using these assumptions. Rates lock after a policy is saved and the month has reservations. A new IST month requires a new policy. Already reserved/in-flight attempts are not cancelled by a budget change. Authentication OTPs are included once at the shared template rate. Taxes, inbound traffic, rental and other charges are excluded.</p>
 </section>
}
