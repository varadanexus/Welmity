'use client';
import {useSnapshotRead} from './use-safe-refresh';
import {useEffect,useRef,useState} from 'react';
import type {WebhookSecuritySnapshot,WebhookLabResult} from '../../lib/admin/whatsapp-webhook-security-types';
import './whatsapp-webhook-security.css';
const endpoint='/api/welmity-admin';
const time=(s:string)=>new Date(s).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'});
export default function WhatsAppWebhookSecurity({reloadKey}:{reloadKey:number}){
 const [data,setData]=useState<WebhookSecuritySnapshot|null>(null),[result,setResult]=useState<WebhookLabResult|null>(null),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[refresh,setRefresh]=useState(0);
 const lock=useRef(false),mounted=useRef(false);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;}},[]);
 useSnapshotRead(silent=>{const ac=new AbortController();if(!silent)setLoading(true);if(!silent)setData(null);
  fetch(endpoint+'?module=whatsapp-webhook-security',{credentials:'same-origin',cache:'no-store',signal:ac.signal}).then(async r=>{if(r.status===401||r.status===403)window.dispatchEvent(new Event('ems:denied'));if(!r.ok)throw Error();const v=await r.json();if(typeof v.available!=='boolean'||v.publicInboundEnabled!==false||v.publicStatusEnabled!==false||v.liveValidationEnabled!==false||!Array.isArray(v.runs))throw Error();if(!ac.signal.aborted)setData(v);}).catch(()=>{if(silent)return;if(!ac.signal.aborted)setError('Webhook rehearsal status unavailable.');}).finally(()=>{if(!ac.signal.aborted)setLoading(false);});return()=>ac.abort();
 },[reloadKey,refresh],'whatsapp',true);
 async function run(mode:'new'|'replay'){
  if(lock.current||loading||!data?.available||!data.localLabEnabled)return;
  if(mode==='new'&&(data.receiptCount??40)>=data.runLimit*2||mode==='replay'&&!data.runs.length)return;
  lock.current=true;setBusy(true);setError('');setResult(null);
  try{const r=await fetch(endpoint,{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'whatsapp-webhook-security-rehearse',mode,confirmFixtureOnly:true})});const v=await r.json();if(!mounted.current)return;if(!r.ok||v.ok!==true){setError(typeof v.error==='string'?v.error:'Rehearsal rejected.');return;}if(v.result?.liveValidationEnabled!==false||v.result?.providerRequests!==0||!Array.isArray(v.result.checks))throw Error();setResult(v.result);}
  catch{if(mounted.current)setError('Result not confirmed. Refresh before repeating.');}
  finally{lock.current=false;if(mounted.current){setBusy(false);setRefresh(x=>x+1);}}
 }
 const ready=!!data?.available&&data.localLabEnabled,blocked=loading||busy||!ready;
 const configured=data?.configuration;
 const readiness=[['Canonical HTTPS origin',configured?.originConfigured],['Separate webhook Auth Token',configured?.authTokenConfigured],['Dedicated event digest key',configured?.eventKeyConfigured],['Provider account format',configured?.accountConfigured],['WhatsApp sender format',configured?.senderConfigured]] as const;
 return <section className="wk-panel wwa-webhook-security" id="operational-webhook-security">
  <div className="wwa-heading-row"><div><h2>Webhook &amp; inbound security</h2><p>Offline rehearsal for signed incoming messages and delivery receipts.</p></div></div>
  <div className="wwa-webhook-metrics"><article><span>Public inbound callback</span><strong>404 · Closed</strong></article><article><span>Public status callback</span><strong>404 · Closed</strong></article><article><span>Stored fixture receipts</span><strong>{data?.receiptCount??'—'} / {data?.runLimit?data.runLimit*2:40}</strong></article><article><span>Local security lab</span><strong>{data?.available?(data.localLabEnabled?'Available':'Disabled'):'—'}</strong></article></div>
  {loading&&<p role="status">Loading local security evidence…</p>}{error&&<p className="wa-error" role="alert">{error}</p>}{data?.available===false&&<p role="alert">Apply the reviewed webhook security migration and verify the operational interlock.</p>}
  <div className="wwa-webhook-grid"><section><h3>Configuration readiness</h3><dl className="wcom-readiness">{readiness.map(([label,ok])=><div key={label}><dt>{label}</dt><dd>{ok===undefined?'—':ok?'Present':'Not configured'}</dd></div>)}</dl><p className="wcom-muted">No keys or provider requests are required for this lab. Do not register either callback with Twilio.</p></section>
  <section><h3>Security rehearsal</h3><p>Run fixed fictional signatures and store two metadata-only receipts. Replay the same run across transactions to check persistent deduplication.</p><div className="wwa-actions"><button className="wwa-primary" type="button" disabled={blocked||(data?.receiptCount??40)>=40} onClick={()=>void run('new')}>{busy?'Running…':'Run security rehearsal'}</button><button className="wa-secondary" type="button" disabled={blocked||!data?.runs.length} onClick={()=>void run('replay')}>Replay latest run</button></div><small>20 lifetime runs; exact replay and conflict detection do not insert new rows.</small>
  {result&&<div className="wwa-webhook-result" role="status"><strong>{result.checks.filter(c=>c.passed).length}/{result.checks.length} passed</strong><span>{result.created} created · {result.replayed} duplicate replays · {result.conflicts} conflicts blocked</span><span>Provider requests: {result.providerRequests}</span></div>}</section></div>
  {result&&<section className="wwa-webhook-checklist"><h3>Latest results</h3><ul>{result.checks.map(c=><li key={c.label}><span>{c.label}</span><strong className={c.passed?'pass':'fail'}>{c.passed?'Pass':'Fail'}</strong></li>)}</ul></section>}
  <div className="wwa-operations-table"><table><thead><tr><th>Rehearsal reference</th><th>Recorded (IST)</th><th>Unique fixture receipts</th></tr></thead><tbody>{data?.runs.map(r=><tr key={r.runId}><td>{r.runId}</td><td>{time(r.createdAt)}</td><td>{r.receiptCount}</td></tr>)}</tbody></table>{data?.available&&!data.runs.length&&<p className="wwa-empty">No security rehearsals recorded.</p>}</div>
  <p className="wcom-muted">This does not establish production validation. Real provider requests, payload collection, media downloads, replies and dispatch updates remain disabled. The future receiver needs SDK parity, deployment-proxy validation and a separately reviewed retention policy.</p>
 </section>;
}
