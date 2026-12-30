'use client';
import {useSnapshotRead} from './use-safe-refresh';
import {useEffect,useRef,useState} from 'react';
import {validRetention,parseRetentionDays} from '../../lib/admin/whatsapp-live-retention-model';
import type {RetentionSnapshot} from '../../lib/admin/whatsapp-live-retention-model';
import {canExecuteRemoval,REMOVAL_CONFIRMATION,REMOVAL_LIMIT} from '../../lib/admin/whatsapp-live-removal-model';
import './whatsapp-live-usage.css';
const url='/api/welmity-whatsapp-live';
const time=(s:string|null|undefined)=>s?new Date(s).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})+' IST':'—';
export default function WhatsAppLiveRetention({reloadKey}:{reloadKey:number}){
 const [data,setData]=useState<RetentionSnapshot|null>(null),[days,setDays]=useState('');
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[reload,setReload]=useState(0);
 const [confirmation,setConfirmation]=useState('');
 const lock=useRef(false),mounted=useRef(false);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false}},[]);
 useSnapshotRead(silent=>{
  const ac=new AbortController();if(!silent)setData(null);if(!silent)setLoading(true);if(!silent)setError('');if(!silent)setConfirmation('');
  fetch(url+'?view=retention',{credentials:'same-origin',cache:'no-store',signal:ac.signal}).then(async r=>{
   if(r.status===401||r.status===403)window.dispatchEvent(new Event('ems:denied'));if(!r.ok)throw Error();const v:unknown=await r.json();if(!validRetention(v))throw Error();
   if(!ac.signal.aborted){setData(v);setDays(String(v.days));}
  }).catch(()=>{if(silent)return;if(!ac.signal.aborted)setError('Retention preview unavailable. Refresh before taking action.')})
   .finally(()=>{if(!ac.signal.aborted)setLoading(false)});
  return()=>ac.abort();
 },[reload,reloadKey],'whatsapp',!busy&&!confirmation&&(!data||days===String(data.days)));
 const planned=parseRetentionDays(days);
 const expected=data?data.inboundCandidates+data.outboundCandidates:0;
 const canRemove=!!data&&!busy&&!loading&&!error&&planned===data.days&&canExecuteRemoval(data.removal,expected,data.asOf,confirmation);
 async function remove(){
  if(!data||lock.current||loading||busy||error||planned!==data.days||!canExecuteRemoval(data.removal,expected,data.asOf,confirmation))return;
  if(!window.confirm('Permanently remove content from up to '+Math.min(expected,REMOVAL_LIMIT)+' eligible message records in the active database? This cannot be undone here.'))return;
  const requestId=crypto.randomUUID();
  lock.current=true;setBusy(true);setError('');setNotice('');setConfirmation('');
  try{
   const r=await fetch(url,{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'execute_retention',requestId,revision:data.revision,cutoff:data.cutoff,expected,confirmation:REMOVAL_CONFIRMATION})});
   const v=await r.json();if(!mounted.current)return;
   if(!r.ok||v.ok!==true||v.requestId!==requestId||!Number.isInteger(v.removed)||v.removed!==Math.min(expected,REMOVAL_LIMIT)){setData(null);setError('Removal not confirmed. Refresh audit and preview before any further action.');return;}
   setNotice(v.removed+' message content records removed. Metadata retained.');setReload(n=>n+1);
  }catch{if(mounted.current){setData(null);setError('Removal outcome unknown. Refresh audit before proceeding. Do not retry automatically.');}}
  finally{lock.current=false;if(mounted.current)setBusy(false);}
 }

 async function save(){
  if(!data||loading||lock.current||planned===null||planned===data.days)return;
  if(!window.confirm('Save '+planned+' days as the planned message-content retention period? This does not erase content or activate a purge.'))return;
  lock.current=true;setBusy(true);setError('');setNotice('');
  try{
   const r=await fetch(url,{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'plan_retention',days:planned,revision:data.revision})});
   const v=await r.json();if(!mounted.current)return;
   if(!r.ok||v.ok!==true||!Number.isInteger(v.revision)){setData(null);setError(typeof v.error==='string'?v.error:'Plan not confirmed. Refresh first.');return;}
   setNotice('Retention plan saved. No content deleted.');setReload(n=>n+1);
  }catch{if(mounted.current){setData(null);setError('Plan not confirmed. Refresh first.');}}
  finally{lock.current=false;if(mounted.current)setBusy(false);}
 }
 return <section className="wk-panel wusage" id="whatsapp-live-retention">
  <div className="wwa-heading-row"><div><h2>Message-content retention</h2><p>Owner-only manual removal · Automatic purge OFF</p></div></div>
  {loading&&<p role="status">Loading retention inventory…</p>}{error&&<p role="alert" className="wa-error">{error}</p>}{notice&&<p role="status" className="wwa-success">{notice}</p>}
  <div className="wusage-kpis">
   <article><span>Records with stored content</span><strong>{data?.total??'—'}</strong><small>Content removed: {data?.removed??'—'}</small></article>
   <article><span>Older than planned period</span><strong>{data?.expired??'—'}</strong></article>
   <article><span>Potential content-removal candidates</span><strong>{data?data.inboundCandidates+data.outboundCandidates:'—'}</strong><small>Inbound {data?.inboundCandidates??'—'} · Outbound {data?.outboundCandidates??'—'}</small></article>
   <article><span>Held for unresolved delivery</span><strong>{data?.held??'—'}</strong><small>Not eligible for removal</small></article>
  </div>
  <form className="wwa-operations-form" onSubmit={e=>{e.preventDefault();void save()}}>
   <label>Planned retention period (days)<input type="number" min={1} max={365} step={1} value={days} disabled={loading||busy||!data} onChange={e=>setDays(e.target.value)}/></label>
   <button type="submit" className="wwa-primary" disabled={loading||busy||!data||planned===null||planned===data.days}>Save retention plan</button>
  </form>
  <dl className="wcom-readiness"><div><dt>Preview cutoff (storage timestamp)</dt><dd>{time(data?.cutoff)}</dd></div><div><dt>Last policy change</dt><dd>{time(data?.lastChanged)}</dd></div><div><dt>Snapshot time</dt><dd>{time(data?.asOf)}</dd></div></dl>
  <section className="wusage-estimate">
   <h3>Manual content removal</h3>
   <dl className="wcom-readiness"><div><dt>Server release</dt><dd>{data?.removal?data.removal.serverEnabled?'Enabled':'OFF':'—'}</dd></div><div><dt>Database release</dt><dd>{data?.removal?data.removal.manualAllowed?'Enabled':'OFF':'—'}</dd></div><div><dt>Maintenance safeguards</dt><dd>{data?.removal?data.removal.maintenanceReady?'Ready':'Not ready':'—'}</dd></div></dl>
   <p>One confirmed batch removes at most {REMOVAL_LIMIT} eligible content records. This cannot be undone in the application. Refresh the preview before each batch.</p>
   <form className="wwa-operations-form" onSubmit={e=>{e.preventDefault();void remove()}}>
    <label>Type {REMOVAL_CONFIRMATION}<input value={confirmation} onChange={e=>setConfirmation(e.target.value)} autoComplete="off" maxLength={40} disabled={loading||busy||!data?.removal?.serverEnabled||!data?.removal?.manualAllowed||!data?.removal?.maintenanceReady||expected===0||planned!==data?.days}/></label>
    <button type="submit" className="wa-secondary" disabled={!canRemove}>Remove up to {Math.min(expected,REMOVAL_LIMIT)} records</button>
   </form>
   <h3>Recent removal batches</h3>
   <div className="wwa-operations-table"><table><thead><tr><th>Recorded (IST)</th><th>Policy revision</th><th>Preview count</th><th>Removed</th></tr></thead><tbody>{data?.removal?.audit.map((a,i)=><tr key={a.recordedAt+'-'+i}><td>{time(a.recordedAt)}</td><td>{a.revision}</td><td>{a.expected??'—'}</td><td>{a.removed}</td></tr>)}</tbody></table></div>
   {data?.removal?.audit.length===0&&<p>No removal batches recorded.</p>}
  </section>
  <p className="wcom-muted">This preview includes known and unknown conversations. No message text, recipient identity or provider identifiers are returned by this panel. Saving the plan does not remove or hide content; identity, consent, audit, dispatch and callback records are outside this proposed content policy. Manual removal requires separate server and database releases; neither is enabled here. Removal affects active database content only, not backups or provider copies.</p>
 </section>
}
