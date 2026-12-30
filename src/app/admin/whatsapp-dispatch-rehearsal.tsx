'use client';
import {useSnapshotRead} from './use-safe-refresh';
import {useEffect,useRef,useState} from 'react';
import {operationalPurposeList,type OperationalPurpose} from '../../lib/admin/whatsapp-operations-types';
import {rehearsalOutcomeLabels,rehearsalOutcomes,type RehearsalOutcome,type DispatchSnapshot,type DispatchRequest,type DispatchResult,type DispatchRecord} from '../../lib/admin/whatsapp-dispatch-types';
import './whatsapp-dispatch.css';
const endpoint='/api/welmity-admin';
const time=(s:string)=>new Date(s).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'});
const title=(v:OperationalPurpose)=>operationalPurposeList.find(p=>p.key===v)?.title??v;
const replayRequest=(r:DispatchRecord):DispatchRequest=>({action:'whatsapp-dispatch-rehearse',requestId:r.requestId,recipientId:r.recipientId,recipientRevision:r.recipientRevision,policyRevision:r.policyRevision,purpose:r.purpose,outcome:r.outcome,confirmFixtureOnly:true});
export default function WhatsAppDispatchRehearsal({reloadKey}:{reloadKey:number}){
 const [data,setData]=useState<DispatchSnapshot|null>(null),[result,setResult]=useState<DispatchResult|null>(null),[pending,setPending]=useState<DispatchRequest|null>(null);
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[refresh,setRefresh]=useState(0);
 const [recipient,setRecipient]=useState(''),[purpose,setPurpose]=useState<OperationalPurpose>('enquiry_acknowledgement'),[outcome,setOutcome]=useState<RehearsalOutcome>('accepted');
 const lock=useRef(false),mounted=useRef(false);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;}},[]);
 useSnapshotRead(silent=>{const ac=new AbortController();if(!silent)setLoading(true);if(!silent)setData(null);
  fetch(endpoint+'?module=whatsapp-dispatch-rehearsal',{credentials:'same-origin',cache:'no-store',signal:ac.signal}).then(async r=>{if(r.status===401||r.status===403)window.dispatchEvent(new Event('ems:denied'));if(!r.ok)throw Error();const v=await r.json();if(typeof v.available!=='boolean'||v.liveEnabled!==false||v.providerRequests!==0||!Array.isArray(v.recipients)||!Array.isArray(v.records))throw Error();if(!ac.signal.aborted)setData(v);}).catch(()=>{if(silent)return;if(!ac.signal.aborted)setError('Dispatch rehearsal status unavailable.');}).finally(()=>{if(!ac.signal.aborted)setLoading(false);});return()=>ac.abort();
 },[reloadKey,refresh],'whatsapp',true);
 const selected=data?.recipients.find(r=>r.id===recipient);
 const limits=!!data&&data.dailyLimit>data.usedToday&&data.total<data.lifetimeLimit;
 const ready=!!data?.available&&data.rehearsalEnabled&&data.preparationOpen&&data.keyReady&&data.securityRehearsed&&data.policyRevision!==null&&limits;
 const blocked=loading||busy;
 async function run(req:DispatchRequest){
  if(lock.current||loading||!data?.available||!data.rehearsalEnabled)return;
  lock.current=true;setBusy(true);setPending(req);setError('');setResult(null);
  try{
   const r=await fetch(endpoint,{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(req)});
   const v=await r.json();if(!mounted.current)return;
   if(!r.ok||v.ok!==true){if(r.status>=400&&r.status<500)setPending(null);setError(typeof v.error==='string'?v.error:'Rehearsal result not confirmed.');return;}
   if(v.result?.providerRequests!==0||v.result?.liveEnabled!==false||v.result?.record?.requestId!==req.requestId||typeof v.result?.replay!=='boolean')throw Error();
   setResult(v.result);setPending(null);
  }catch{if(mounted.current)setError('Rehearsal result not confirmed. Retry the same request; this cannot send a message.');}
  finally{lock.current=false;if(mounted.current){setBusy(false);setRefresh(n=>n+1);}}
 }
 function create(){
  if(!data||!selected||!ready||blocked||pending||selected.usedToday>=data.recipientLimit||data.policyRevision===null)return;
  try{void run({action:'whatsapp-dispatch-rehearse',requestId:crypto.randomUUID(),recipientId:selected.id,recipientRevision:selected.revision,policyRevision:data.policyRevision,purpose,outcome,confirmFixtureOnly:true});}
  catch{setError('Secure local browser context required.');}
 }
 return <section className="wk-panel wwa-dispatch" id="dispatch-rehearsal">
  <div className="wwa-heading-row"><div><h2>Outbound dispatch rehearsal</h2><p>Exercise manual dispatch permission, usage limits and replay handling without sending messages.</p></div></div>
  <div className="wwa-dispatch-metrics"><article><span>Live delivery</span><strong>OFF · Locked</strong></article><article><span>Today (IST)</span><strong>{data?.available?data.usedToday+' / '+data.dailyLimit:'—'}</strong></article><article><span>Selected recipient today</span><strong>{selected&&data?selected.usedToday+' / '+data.recipientLimit:'—'}</strong></article><article><span>Lifetime rehearsal records</span><strong>{data?.available?data.total+' / '+data.lifetimeLimit:'—'}</strong></article></div>
  {loading&&<p role="status">Loading rehearsal status…</p>}{error&&<p className="wa-error" role="alert">{error}</p>}{data?.available===false&&<p role="alert">Apply the reviewed dispatch rehearsal migration and verify the operational interlock.</p>}
  <div className="wwa-dispatch-two"><section><h3>Rehearsal safeguards</h3><dl>{([['Local rehearsal mode',data?.rehearsalEnabled],['Preparation open',data?.preparationOpen],['Fixture encryption key ready',data?.keyReady],['Webhook rehearsal completed',data?.securityRehearsed],['Planned capacity available',data?.available?limits:undefined]] as const).map(([label,ok])=><div key={label}><dt>{label}</dt><dd>{!data?.available||ok===undefined?'—':ok?'Ready':'Blocked'}</dd></div>)}</dl><p className="wcom-muted">Only generated recipients with granted rehearsal permission are listed. No real template, phone number, message content or provider request is used.</p></section>
  <section><h3>Simulate manual dispatch</h3><div className="wwa-dispatch-fields"><label>Rehearsal recipient<select value={recipient} onChange={e=>setRecipient(e.target.value)} disabled={blocked||!!pending}><option value="">Select a fixture with granted permission</option>{data?.recipients.map(r=><option key={r.id} value={r.id}>{r.reference} · {r.category} · {r.usedToday}/{data.recipientLimit} today</option>)}</select></label>
  <label>Fixture purpose<select value={purpose} onChange={e=>setPurpose(e.target.value as OperationalPurpose)} disabled={blocked||!!pending}>{operationalPurposeList.map(p=><option value={p.key} key={p.key}>{p.title}</option>)}</select></label>
  <label>Simulated outcome<select value={outcome} onChange={e=>setOutcome(e.target.value as RehearsalOutcome)} disabled={blocked||!!pending}>{rehearsalOutcomes.map(o=><option value={o} key={o}>{rehearsalOutcomeLabels[o]}</option>)}</select></label></div>
  <div className="wwa-dispatch-actions"><button className="wwa-primary" type="button" disabled={!ready||!selected||selected.usedToday>=(data?.recipientLimit??0)||blocked||!!pending} onClick={create}>Simulate dispatch</button>{pending&&<button className="wa-secondary" type="button" disabled={blocked||!data?.available||!data.rehearsalEnabled} onClick={()=>void run(pending)}>Retry same request</button>}<button className="wa-secondary" type="button" disabled={blocked||!!pending||!data?.available||!data.rehearsalEnabled||!data.records.length} onClick={()=>{if(data?.records[0])void run(replayRequest(data.records[0]));}}>Replay latest</button></div>
  <p className="wcom-muted">Every new fictional attempt consumes the planned rehearsal limit, including a rejected or unknown outcome. Exact replay does not consume capacity. No automatic retry.</p>
  {result&&<div className="wwa-dispatch-result" role="status"><strong>{result.replay?'Exact replay recognized · no new record':rehearsalOutcomeLabels[result.record.outcome]}</strong><span>{result.replay?'0':'1'} created · provider requests: 0 · never sent</span></div>}</section></div>
  <div className="wwa-operations-table"><table><thead><tr><th>Recipient reference</th><th>Fixture purpose</th><th>Simulated outcome</th><th>Recorded (IST)</th><th>Request reference</th></tr></thead><tbody>{data?.records.map(r=><tr key={r.requestId}><td>{r.recipientReference}</td><td>{title(r.purpose)}</td><td>{rehearsalOutcomeLabels[r.outcome]}</td><td>{time(r.createdAt)}</td><td className="wwa-dispatch-id">{r.requestId}</td></tr>)}</tbody></table>{data?.available&&!data.records.length&&<p className="wwa-empty">No dispatch rehearsals recorded.</p>}</div>
  <p className="wcom-muted">This is not a delivery queue or proof of real template approval, actual consent, provider delivery, or billing eligibility.</p>
 </section>;
}
