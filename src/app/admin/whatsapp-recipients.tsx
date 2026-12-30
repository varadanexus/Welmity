'use client';
import {useSnapshotRead} from './use-safe-refresh';
import CommandIcon from './command-icons';
import {useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import {recipientCategories,recipientConsentStates,recipientConsentLabels,recipientConsentTransitions,type RecipientCategory,type RecipientSnapshot,type OperationalRecipient,type RecipientConsentChange} from '../../lib/admin/whatsapp-recipient-types';
import {whatsappPageHref} from '../../lib/admin/whatsapp-pages';
import './whatsapp-recipients.css';
const endpoint='/api/welmity-admin';
const time=(s:string)=>new Date(s).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'});
const categoryLabels:Record<RecipientCategory,string>={patient:'Patient (rehearsal)',partner:'Partner (rehearsal)',general:'General (rehearsal)'};
const actionLabels:Record<RecipientConsentChange,string>={granted:'Grant rehearsal permission',declined:'Decline',withdrawn:'Withdraw'};
const keyLabels={missing:'Not configured',invalid:'Invalid configuration',ready:'Ready',mismatch:'Original key required'};
export default function WhatsAppOperationalRecipients(){
 const [data,setData]=useState<RecipientSnapshot|null>(null),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[reload,setReload]=useState(0),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [category,setCategory]=useState<RecipientCategory>('patient'),[query,setQuery]=useState(''),[consent,setConsent]=useState('all'),[life,setLife]=useState('active'),[tab,setTab]=useState<'recipients'|'events'>('recipients');
 const lock=useRef(false),mounted=useRef(false);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;}},[]);
 useSnapshotRead(silent=>{const ac=new AbortController();if(!silent)setLoading(true);if(!silent)setData(null);
  fetch(endpoint+'?module=whatsapp-operational-recipients',{cache:'no-store',credentials:'same-origin',signal:ac.signal}).then(async r=>{if(r.status===401||r.status===403)window.dispatchEvent(new Event('ems:denied'));if(!r.ok)throw Error();const v=await r.json();if(typeof v.available!=='boolean'||v.realContactsEnabled!==false||v.liveEnabled!==false||!Array.isArray(v.recipients)||!Array.isArray(v.events))throw Error();if(!ac.signal.aborted)setData(v);})
   .catch(()=>{if(silent)return;if(!ac.signal.aborted)setError('Recipient register unavailable. Refresh to retry.');}).finally(()=>{if(!ac.signal.aborted)setLoading(false);});
  return()=>ac.abort();
 },[reload],'whatsapp',!busy);
 const blocked=loading||busy||!data?.available;
 const ready=!!data?.available&&data.preparationOpen&&data.rehearsalEnabled&&data.keyStatus==='ready';
 async function act(body:Record<string,unknown>,success:string){
  if(blocked||lock.current)return;
  lock.current=true;setBusy(true);setError('');setNotice('');
  try{
   const r=await fetch(endpoint,{method:'POST',cache:'no-store',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
   const v=await r.json();if(!mounted.current)return;
   if(!r.ok||v.ok!==true){setError(typeof v.error==='string'?v.error:'Request rejected. Refresh first.');setData(null);return;}
   setNotice(success);setData(null);setLoading(true);setReload(n=>n+1);
  }catch{if(mounted.current){setError('Result not confirmed. Refresh before retrying.');setData(null);}}
  finally{lock.current=false;if(mounted.current)setBusy(false);}
 }
 function change(row:OperationalRecipient,state:RecipientConsentChange){
  if(row.archived||!recipientConsentTransitions(row.consent_state).includes(state)||(state!=='withdrawn'&&!ready))return;
  if(state==='withdrawn'&&!window.confirm('Withdraw rehearsal permission? The history will be preserved.'))return;
  void act({action:'whatsapp-operational-recipient-consent',recipientId:row.id,revision:row.revision,state},'Rehearsal permission '+state+'. No real consent recorded.');
 }
 const rows=data?.recipients??[];
 const active=rows.filter(r=>!r.archived),granted=active.filter(r=>r.consent_state==='granted');
 const matching=rows.filter(r=>r.reference.toLowerCase().includes(query.trim().toLowerCase())&&(consent==='all'||r.consent_state===consent)&&(life==='all'||(life==='archived')===r.archived));
 const events=(data?.events??[]).filter(e=>e.reference.toLowerCase().includes(query.trim().toLowerCase())&&(consent==='all'||e.state===consent));
 const count=(v:number)=>data?.available?v:'—';
 return <section className="wc-home wk-overview wcom wwa wwa-recipients">
  <div className="wc-page-heading"><div><h1>Operational Recipients</h1><p>Prepare a separate recipient directory and coordination permission workflow.</p></div></div>
  <div className="wwa-recipient-banner"><div><h2>Recipient enrollment locked</h2><p>Only generated rehearsal records are permitted. No real contact data, patient information or provider opt-in.</p></div><strong>Live delivery OFF</strong></div>
  {notice&&<p className="wwa-success" role="status">{notice}</p>}{error&&<p className="wa-error" role="alert">{error}</p>}{loading&&<p role="status">Loading recipient register…</p>}{data?.available===false&&<p role="alert">Apply the reviewed recipient migration and verify Operations Control. Actual enrollment remains locked.</p>}
  <div className="wwa-recipient-metrics">{[['Active rehearsal contacts',count(active.length)],['Rehearsal permission granted',count(granted.length)],['Archived records',count(rows.filter(r=>r.archived).length)],['Real recipients','0 · Locked']].map(([label,value])=><article className="wk-panel" key={label}><span>{label}</span><strong>{value}</strong></article>)}</div>
  <div className="wwa-recipient-grid">
   <section className="wk-panel"><div className="wwa-heading-row"><h2>Enroll rehearsal recipient</h2><Link prefetch={false} href={whatsappPageHref('whatsapp-operations')} className="wcom-link">Operations Control <CommandIcon name="arrow" size={16}/></Link></div>
    <p>Generate a fictional contact reference and encrypted fixture number. No phone number entry is available.</p>
    <form className="wwa-recipient-form" onSubmit={e=>{e.preventDefault();if(ready)void act({action:'whatsapp-operational-recipient-create',category},'Rehearsal recipient enrolled.')}}><label>Contact type<select value={category} onChange={e=>setCategory(e.target.value as RecipientCategory)} disabled={blocked||!ready}>{recipientCategories.map(k=><option key={k} value={k}>{categoryLabels[k]}</option>)}</select></label><button type="submit" className="wwa-primary" disabled={blocked||!ready||rows.length>=30}>Generate rehearsal contact</button></form>
    <small>{rows.length} / 30 lifetime rehearsal records, including archived.</small>
   </section>
   <section className="wk-panel"><h2>Preparation safeguards</h2><dl className="wcom-readiness"><div><dt>Operations preparation</dt><dd>{data?.available?(data.preparationOpen?'Open':'Locked'):'—'}</dd></div><div><dt>Local rehearsal switch</dt><dd>{data?.available?(data.rehearsalEnabled?'Enabled':'Disabled'):'—'}</dd></div><div><dt>Encryption key</dt><dd>{data?.available?keyLabels[data.keyStatus]:'—'}</dd></div><div><dt>Actual consent / recipient enrollment</dt><dd>Locked</dd></div></dl><p className="wcom-muted">Withdrawal and archiving remain available when preparation is locked. Keys and full fixture numbers never appear in the interface.</p></section>
  </div>
  <div className="wwa-recipient-tabs" aria-label="Recipient views"><button type="button" aria-pressed={tab==='recipients'} onClick={()=>setTab('recipients')}>Recipient directory</button><button type="button" aria-pressed={tab==='events'} onClick={()=>setTab('events')}>Consent timeline</button><Link href={whatsappPageHref('whatsapp-contacts')} prefetch={false} className="wcom-link">Existing test contacts <CommandIcon name="arrow" size={16}/></Link></div>
  <section className="wk-panel"><div className="wwa-heading-row"><h2>{tab==='recipients'?'Rehearsal directory':'Rehearsal consent events'}</h2><small>{tab==='recipients'?matching.length:events.length} matching</small></div>
   <div className="wwa-filters"><label>Recipient reference<input value={query} placeholder="WA-OP…" maxLength={40} onChange={e=>setQuery(e.target.value)}/></label><label>Permission state<select value={consent} onChange={e=>setConsent(e.target.value)}><option value="all">All states</option>{recipientConsentStates.map(s=><option key={s} value={s}>{recipientConsentLabels[s]}</option>)}</select></label>{tab==='recipients'&&<label>Record status<select value={life} onChange={e=>setLife(e.target.value)}><option value="active">Active</option><option value="archived">Archived</option><option value="all">All records</option></select></label>}</div>
   <div className="wwa-recipient-table">{tab==='recipients'?<table><thead><tr><th>Recipient / masked fixture</th><th>Type</th><th>Permission</th><th>Updated (IST)</th><th>Actions</th></tr></thead><tbody>{matching.map(r=><tr key={r.id}><td><strong>{r.reference}</strong><small>•••• {r.phone_suffix}{r.archived?' · Archived':''}</small></td><td>{categoryLabels[r.category]}</td><td><span className={'wwa-recipient-pill state-'+r.consent_state}>{recipientConsentLabels[r.consent_state]}</span></td><td>{time(r.updated_at)}</td><td>{r.archived?'Archived':<div className="wwa-actions">{recipientConsentTransitions(r.consent_state).map(s=><button key={s} type="button" className={s==='granted'?'wwa-primary':'wa-secondary'} disabled={blocked||(s!=='withdrawn'&&(!ready||r.revision>=100))} onClick={()=>change(r,s)}>{actionLabels[s]}</button>)}<button type="button" className="wa-secondary" disabled={blocked||r.consent_state==='granted'} onClick={()=>{if(window.confirm('Archive this rehearsal recipient? This cannot be undone.'))void act({action:'whatsapp-operational-recipient-archive',recipientId:r.id,revision:r.revision},'Rehearsal recipient archived. Historical records preserved.')}}>Archive</button></div>}</td></tr>)}</tbody></table>:<table><thead><tr><th>Recipient</th><th>Previous state</th><th>New state</th><th>Revision</th><th>Recorded (IST)</th></tr></thead><tbody>{events.map(e=><tr key={e.id}><td>{e.reference}</td><td>{recipientConsentLabels[e.previous_state]}</td><td><span className={'wwa-recipient-pill state-'+e.state}>{recipientConsentLabels[e.state]}</span></td><td>{e.revision}</td><td>{time(e.created_at)}</td></tr>)}</tbody></table>}</div>
   {data?.available&&(tab==='recipients'?matching:events).length===0&&<p className="wwa-empty">No matching rehearsal {tab==='recipients'?'recipients.':'events.'}</p>}
   {tab==='events'&&<p className="wcom-muted">Latest 1,200 rehearsal permission events. Historical records are append-only.</p>}
  </section>
 </section>;
}
