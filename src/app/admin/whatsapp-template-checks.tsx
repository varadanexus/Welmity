'use client';
import {useSnapshotRead} from './use-safe-refresh';
import {useEffect,useRef,useState} from 'react';
import {operationalPurposeList} from '../../lib/admin/whatsapp-operations-types';
import type {CheckRow,CheckSnapshot,CheckState} from '../../lib/admin/whatsapp-template-check-types';
import './whatsapp-template-checks.css';
const endpoint='/api/welmity-admin';
const states:Record<CheckState,string>={not_mapped:'Not mapped',not_checked:'Not checked',checking:'Check in progress',interrupted:'Interrupted · retry after refresh',stale:'Stale evidence',blocked:'Not eligible',approved_metadata:'Approved Utility text'};
const format=(s:string|null)=>s?new Date(s).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}):'—';
const label=(s:string|null)=>s?s.replaceAll('_',' ').replace(/^./,c=>c.toUpperCase()):'—';
export default function WhatsAppTemplateChecks({reloadKey}:{reloadKey:number}){
 const [data,setData]=useState<CheckSnapshot|null>(null),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[refresh,setRefresh]=useState(0);
 const lock=useRef(false),mounted=useRef(false);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;}},[]);
 useSnapshotRead(silent=>{const ac=new AbortController();if(!silent)setLoading(true);if(!silent)setData(null);
  fetch(endpoint+'?module=whatsapp-operational-template-checks',{credentials:'same-origin',cache:'no-store',signal:ac.signal}).then(async r=>{if(r.status===401||r.status===403)window.dispatchEvent(new Event('ems:denied'));if(!r.ok)throw Error();const v=await r.json();if(typeof v.available!=='boolean'||typeof v.enabled!=='boolean'||v.liveEnabled!==false||v.releaseEligible!==false||!Array.isArray(v.rows))throw Error();if(!ac.signal.aborted)setData(v);})
  .catch(()=>{if(silent)return;if(!ac.signal.aborted)setError('Operational template check status unavailable.');}).finally(()=>{if(!ac.signal.aborted)setLoading(false);});return()=>ac.abort();
 },[reloadKey,refresh],'whatsapp',true);
 async function run(row:CheckRow){
  if(lock.current||loading||!data?.available||!row.canCheck)return;
  if(!window.confirm('Check existing template approval using one read-only Twilio request? No message or template change will be made.'))return;
  lock.current=true;setBusy(true);setError('');setNotice('');
  try{const r=await fetch(endpoint,{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'whatsapp-operational-template-check',purpose:row.purpose,revision:row.revision,confirmReadOnly:true})});const v=await r.json();if(!mounted.current)return;
   if(!r.ok||v.ok!==true){setError(typeof v.error==='string'?v.error:'Verification rejected. Refresh before retrying.');return;}
   setNotice('Metadata check recorded. Live messaging remains OFF.');
  }catch{if(mounted.current)setError('Result not confirmed. Refresh before retrying.');}
  finally{lock.current=false;if(mounted.current){setBusy(false);setRefresh(x=>x+1);}}
 }
 const fresh=data?.rows.filter(r=>r.state==='approved_metadata').length??0;
 return <section className="wk-panel wwa-template-checks" id="operational-template-verification">
  <div className="wwa-heading-row"><div><h2>Operational template approval verification</h2><p>Read provider approval metadata for existing mapped templates.</p></div></div>
  {notice&&<p className="wwa-success" role="status">{notice}</p>}{error&&<p role="alert" className="wa-error">{error}</p>}
  <div className="wwa-check-metrics">
   <article><span>Local provider check</span><strong>{data?.available?(data.enabled?'Enabled':'OFF'):'—'}</strong></article>
   <article><span>Fresh approved Utility text</span><strong>{data?.available?fresh:'—'} / {operationalPurposeList.length}</strong></article>
   <article><span>Shared attempts remaining</span><strong>{data?.remaining??'—'} / 8</strong></article>
   <article><span>Live release</span><strong>Locked</strong></article>
  </div>
  {loading&&<p role="status">Loading local verification evidence…</p>}
  {data?.available===false&&<p role="alert">Template check migration or operational interlock unavailable.</p>}
  {data?.available&&!data.enabled&&<p className="wcom-muted">Local provider checking is disabled. Refreshing only reads stored evidence.</p>}
  {data?.available&&data.enabled&&!data.configured&&<p role="alert">Existing Twilio configuration is incomplete.</p>}
  {data?.available&&!data.preparationOpen&&<p className="wcom-muted">Open Operations preparation to check a mapping. Locking it prevents new checks.</p>}
  {data?.cooldown&&<p className="wcom-muted">Wait 60 seconds from the last provider check, then refresh status.</p>}
  <div className="wwa-operations-table"><table><thead><tr><th>Purpose / mapping</th><th>Metadata status</th><th>Category</th><th>Content kind</th><th>Completed (IST)</th><th>Action</th></tr></thead><tbody>{operationalPurposeList.map(p=>{const r=data?.rows.find(x=>x.purpose===p.key);return <tr key={p.key}><td><strong>{p.title}</strong><small>{r?.mapped?'HX…'+r.sid_suffix:'Not mapped'}</small></td><td><span className={'wwa-check-status state-'+(r?.state??'not_checked')}>{r?states[r.state]:'—'}</span>{r?.outcome&&<small>{label(r.outcome)}</small>}</td><td>{label(r?.category??null)}</td><td>{label(r?.contentKind??null)}</td><td>{format(r?.checkedAt??null)}</td><td><button type="button" className="wa-secondary" disabled={!r?.canCheck||loading||busy} onClick={()=>r&&void run(r)}>{busy?'Checking…':'Check approval'}</button></td></tr>})}</tbody></table></div>
  <p className="wcom-muted">Evidence expires after 24 hours or becomes stale if the mapping or provider configuration changes. Approved Utility text metadata does not establish purpose suitability, current sender eligibility, consent, pricing or delivery authorization. Actual template content and variables must be reviewed separately.</p>
 </section>;
}
