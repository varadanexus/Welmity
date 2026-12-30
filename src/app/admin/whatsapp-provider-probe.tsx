'use client';
import {useSnapshotRead} from './use-safe-refresh';
import {useEffect,useRef,useState} from 'react';
import type {ProviderProbeResult} from '../../lib/server/whatsapp-provider-probe';
import './whatsapp-provider-probe.css';
const endpoint='/api/welmity-admin';
type Gate={enabled:boolean;configured:boolean;latestAttempt:string|null};
const labels:Record<string,string>={verified:'Verified',not_checked:'Not checked',not_configured:'Configuration incomplete',account_mismatch:'Configured account does not match',template_mismatch:'Configured template does not match',unauthorized:'Credentials or API permission rejected',not_found:'Resource not found',rate_limited:'Provider rate limit',provider_error:'Provider error',unavailable:'Unavailable or timed out',invalid_response:'Unexpected response',approved:'Approved',received:'Received',pending:'Pending',rejected:'Rejected',paused:'Paused',disabled:'Disabled',not_submitted:'Not submitted',unknown:'Unrecognized / unavailable',authentication:'Authentication',utility:'Utility',marketing:'Marketing',online:'Online',offline:'Offline',creating:'Creating',pending_verification:'Pending verification',verifying:'Verifying',updating:'Updating',twilio_review:'Twilio review',draft:'Draft',stubbed:'Stubbed',not_found_on_page:'Not found on first 20 senders'};
const label=(s:string)=>labels[s]??'Unknown';
const time=(s:string|null)=>s?new Date(s).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}):'—';
export default function WhatsAppProviderProbe(){
 const [gate,setGate]=useState<Gate|null>(null),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[result,setResult]=useState<ProviderProbeResult|null>(null),[error,setError]=useState(''),[reload,setReload]=useState(0);
 const lock=useRef(false),mounted=useRef(false);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;}},[]);
 useSnapshotRead(silent=>{const ac=new AbortController();if(!silent)setLoading(true);fetch(endpoint+'?module=whatsapp-provider-probe-status',{credentials:'same-origin',cache:'no-store',signal:ac.signal}).then(async r=>{if(r.status===401||r.status===403)window.dispatchEvent(new Event('ems:denied'));if(!r.ok)throw Error();const v=await r.json();if(typeof v.enabled!=='boolean'||typeof v.configured!=='boolean')throw Error();if(!ac.signal.aborted)setGate(v);}).catch(()=>{if(silent)return;if(!ac.signal.aborted){if(!silent)setGate(null);setError('Provider verification status unavailable.');}}).finally(()=>{if(!ac.signal.aborted)setLoading(false);});return()=>ac.abort();},[reload],'whatsapp',true);
 async function run(){
  if(lock.current||!gate?.enabled||!gate.configured)return;
  lock.current=true;setBusy(true);setError('');setResult(null);
  try{
   const r=await fetch(endpoint,{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'whatsapp-provider-probe',confirmReadOnly:true})});
   const v=await r.json();if(!mounted.current)return;
   if(!r.ok){setError(typeof v.error==='string'?v.error:'Verification rejected.');return;}
   if(v.ok!==true||v.result?.operationsEnabled!==false||v.result?.liveDeliveryTested!==false||typeof v.result.checkedAt!=='string'||typeof v.result.requests!=='number')throw Error();
   setResult(v.result);
  }catch{if(mounted.current)setError('Verification result unavailable. Refresh status; do not retry repeatedly.');}
  finally{lock.current=false;if(mounted.current){setBusy(false);setReload(n=>n+1);}}
 }
 return <section className="wk-panel wwa-probe">
  <div className="wwa-probe-heading"><div><h2>Provider verification</h2><p>Check existing Twilio credentials, sender and authentication-template approval without sending a message.</p></div><span className="wwa-probe-badge">{loading?'Checking…':gate?.enabled?'Local check enabled':'Disabled'}</span></div>
  <div className="wwa-probe-note">Development only. At most two read-only requests per attempt. No messages, contact data, template changes, webhook registration or account upgrades.</div>
  <dl className="wcom-readiness">
   <div><dt>Configured account / API key scope</dt><dd>{result?label(result.account):'Not checked'}</dd></div>
   <div><dt>Existing OTP template approval</dt><dd>{result?label(result.template):'Not checked'}</dd></div>
   <div><dt>Reported template category</dt><dd>{result?label(result.category):'Not checked'}</dd></div>
   <div><dt>Sender endpoint access</dt><dd>{result?label(result.senderCheck):'Not checked'}</dd></div>
   <div><dt>Configured WhatsApp sender</dt><dd>{result?label(result.sender):'Not checked'}</dd></div>
   <div><dt>Outbound / inbound operational messaging</dt><dd>Disabled</dd></div>
   <div><dt>Last check attempt (IST)</dt><dd>{time(gate?.latestAttempt??null)}</dd></div>
  </dl>
  {result&&<div className="wwa-probe-note" role="status">{result.requests} metadata request(s) attempted; no delivery test performed. Checked {time(result.checkedAt)} IST.</div>}
  {error&&<p role="alert" className="wa-error">{error}</p>}
  {!loading&&!gate?.enabled&&<p className="wcom-muted">The local provider-check switch is off. No external calls are made until explicitly enabled.</p>}
  {!loading&&gate?.enabled&&!gate.configured&&<p className="wcom-muted">Complete existing configuration before testing; do not paste secrets here.</p>}
  <div className="wwa-probe-actions"><button type="button" className="wwa-primary" disabled={loading||busy||!gate?.enabled||!gate.configured} onClick={()=>void run()}>{busy?'Verifying…':'Run read-only provider check'}</button></div>
  <p className="wcom-muted">Verification confirms metadata access only. It does not establish patient consent, billing eligibility, approval of operational templates, or permission to deliver messages. Existing OTP configuration is unchanged.</p>
 </section>;
}
