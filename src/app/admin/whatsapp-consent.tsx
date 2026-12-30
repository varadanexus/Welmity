'use client';
import {useSnapshotRead} from './use-safe-refresh';
import CommandIcon from './command-icons';
import {useEffect,useState,useRef} from 'react';
import Link from 'next/link';
import {consentStates,consentLabels,consentTransitions,type ConsentSnapshot,type ConsentContact,type RecordedConsent} from '../../lib/admin/whatsapp-consent-types';
import {whatsappPageHref} from '../../lib/admin/whatsapp-pages';
import './whatsapp-consent.css';
const endpoint='/api/welmity-admin';
const time=(s:string|null)=>s?new Date(s).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}):'—';
const actionLabels:Record<RecordedConsent,string>={granted:'Grant test consent',declined:'Decline',withdrawn:'Withdraw test consent'};
const category:Record<string,string>={patient_test:'Patient (test)',partner_test:'Partner (test)',general_test:'General (test)'};
export function useTestConsent(){
 const [data,setData]=useState<ConsentSnapshot|null>(null),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[reload,setReload]=useState(0);
 const lock=useRef(false),mounted=useRef(false);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 useSnapshotRead(background=>{const ac=new AbortController();if(!background){setData(null);setLoading(true);setError('');}fetch(endpoint+'?module=whatsapp-test-consent',{credentials:'same-origin',cache:'no-store',signal:ac.signal}).then(async r=>{if(!ac.signal.aborted&&(r.status===401||r.status===403)){setData(null);window.dispatchEvent(new Event('ems:denied'));throw Error('Access unavailable.')}if(!r.ok)throw Error();const v=await r.json();if(typeof v.available!=='boolean'||v.liveDeliveryEnabled!==false||!Array.isArray(v.contacts)||!Array.isArray(v.events))throw Error();if(!ac.signal.aborted)setData(v);}).catch(()=>{if(!background&&!ac.signal.aborted)setError('Test consent unavailable. Refresh to try again.');}).finally(()=>{if(!ac.signal.aborted)setLoading(false);});return()=>ac.abort();},[reload],'whatsapp');
 function refresh(){setNotice('');setData(null);setLoading(true);setReload(n=>n+1);}
 async function change(contact:ConsentContact,state:RecordedConsent){
  if(lock.current||loading||!data?.available||!consentTransitions(contact.state).includes(state))return;
  lock.current=true;setBusy(true);setError('');setNotice('');
  try{
   const r=await fetch(endpoint,{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'whatsapp-test-consent-record',contactId:contact.id,revision:contact.revision,state})});
   const v=await r.json();if(!mounted.current)return;
   if(!r.ok||v.ok!==true){setError(typeof v.error==='string'?v.error:'Request rejected. Refresh before retrying.');setData(null);return;}
   setNotice(state==='withdrawn'?'Test consent withdrawn. New drafts and new simulated deliveries are blocked.':'Test consent '+state+'.');setData(null);setLoading(true);setReload(n=>n+1);
  }catch{if(mounted.current){setError('Result not confirmed. Refresh before retrying.');setData(null);}}
  finally{lock.current=false;if(mounted.current)setBusy(false);}
 }
 return {data,loading,busy,error,notice,refresh,change};
}
export default function WhatsAppConsent(){
 const s=useTestConsent(),[search,setSearch]=useState(''),[filter,setFilter]=useState('all'),[tab,setTab]=useState<'contacts'|'events'>('contacts');
 const rows=s.data?.contacts.filter(c=>c.test_reference.toLowerCase().includes(search.toLowerCase().trim())&&(filter==='all'||c.state===filter))??[];
 const events=s.data?.events.filter(e=>e.test_reference.toLowerCase().includes(search.toLowerCase().trim())&&(filter==='all'||e.state===filter))??[];
 const blocked=s.loading||s.busy||!s.data?.available;
 return <section className="wc-home wk-overview wcom wwa wwa-consent">
  <div className="wc-page-heading"><div><h1>Consent &amp; Privacy</h1><p>Manage synthetic coordination permission before preparing test messages.</p></div></div>
  <div className="wwa-notice">Test consent only — not actual patient consent or WhatsApp opt-in. Real contact details, evidence uploads, marketing and live messaging remain disabled.</div>
  {s.notice&&<p className="wwa-success" role="status">{s.notice}</p>}{s.error&&<p className="wa-error" role="alert">{s.error}</p>}{s.loading&&<p role="status">Loading consent register…</p>}{s.data?.available===false&&<p role="alert">Apply the reviewed test consent migration. Draft creation and new simulated delivery remain blocked.</p>}
  <div className="wwa-consent-metrics">{consentStates.map(k=><article className="wk-panel" key={k}><span>{consentLabels[k]}</span><strong>{s.data?.counts?.[k]??'—'}</strong></article>)}</div>
  <section className="wk-panel wwa-consent-policy"><div><h2>Coordination permission</h2><p>New drafts and simulated outbound queueing or acceptance require granted test consent. Withdrawal blocks new activity but preserves historical records and permits completing already accepted simulations.</p></div><Link href={whatsappPageHref('whatsapp-contacts')} prefetch={false} className="wcom-link">Manage test contacts <CommandIcon name="arrow" size={16}/></Link></section>
  <div className="wwa-consent-tabs" aria-label="Consent views"><button type="button" aria-pressed={tab==='contacts'} onClick={()=>setTab('contacts')}>Contact consent</button><button type="button" aria-pressed={tab==='events'} onClick={()=>setTab('events')}>Consent history</button></div>
  <section className="wk-panel"><div className="wwa-heading-row"><h2>{tab==='contacts'?'Contact consent register':'Consent event history'}</h2><span className="wcom-muted">{tab==='contacts'?rows.length:events.length} matching</span></div>
  <div className="wwa-filters"><label>Contact reference<input value={search} onChange={e=>setSearch(e.target.value)} placeholder="WA-CT…" maxLength={40}/></label><label>Consent state<select value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">All states</option>{consentStates.map(k=><option key={k} value={k}>{consentLabels[k]}</option>)}</select></label></div>
  <div className="wwa-consent-table">{tab==='contacts'?<table><thead><tr><th>Contact reference</th><th>Type</th><th>Consent</th><th>Updated (IST)</th><th>Actions</th></tr></thead><tbody>{rows.map(c=><tr key={c.id}><td><strong>{c.test_reference}</strong></td><td>{category[c.category]??'Test contact'}</td><td><span className={'wwa-consent-status state-'+c.state}>{consentLabels[c.state]}</span></td><td>{time(c.updated_at)}</td><td><div className="wwa-actions">{consentTransitions(c.state).map(state=><button key={state} type="button" className={state==='granted'?'wwa-primary':'wa-secondary'} disabled={blocked} onClick={()=>void s.change(c,state)}>{actionLabels[state]}</button>)}</div></td></tr>)}</tbody></table>:<table><thead><tr><th>Contact reference</th><th>Previous state</th><th>New state</th><th>Revision</th><th>Recorded (IST)</th></tr></thead><tbody>{events.map(e=><tr key={e.id}><td>{e.test_reference}</td><td>{consentLabels[e.previous_state??'not_recorded']}</td><td><span className={'wwa-consent-status state-'+e.state}>{consentLabels[e.state]}</span></td><td>{e.revision}</td><td>{time(e.created_at)}</td></tr>)}</tbody></table>}</div>
  {s.data?.available&&(tab==='contacts'?rows:events).length===0&&<p className="wwa-empty">No matching {tab==='contacts'?'test contacts.':'consent events.'}</p>}
  {tab==='events'&&<p className="wcom-muted">Latest 1,200 test consent events. History is append-only; no editing or deletion is available.</p>}
  </section>
 </section>;
}
