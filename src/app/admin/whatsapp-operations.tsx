'use client';
import {useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import {operationalPurposeList,validPlannedLimits,type OperationsSnapshot,type OperationalPurpose,type PreparationMode} from '../../lib/admin/whatsapp-operations-types';
import {whatsappPageHref} from '../../lib/admin/whatsapp-pages';
import './whatsapp-operations.css';
import WhatsAppLiveDispatchReview from './whatsapp-live-dispatch-review';
import WhatsAppLiveRolePermissions from './whatsapp-live-role-permissions';
import WhatsAppLiveRetention from './whatsapp-live-retention';
import WhatsAppLiveBudget from './whatsapp-live-budget';
import WhatsAppLiveUsage from './whatsapp-live-usage';
import WhatsAppTemplateChecks from './whatsapp-template-checks';
import WhatsAppWebhookSecurity from './whatsapp-webhook-security';
import WhatsAppDispatchRehearsal from './whatsapp-dispatch-rehearsal';
import WhatsAppReleaseReviewPanel from './whatsapp-release-review';
const endpoint='/api/welmity-admin';
const time=(v:string|null)=>v?new Date(v).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}):'—';
export default function WhatsAppOperations(){
 const [data,setData]=useState<OperationsSnapshot|null>(null),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[reload,setReload]=useState(0),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [daily,setDaily]=useState('0'),[recipient,setRecipient]=useState('1'),[purpose,setPurpose]=useState<OperationalPurpose>('enquiry_acknowledgement'),[sid,setSid]=useState('');
 const lock=useRef(false),mounted=useRef(false);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;}},[]);
 useEffect(()=>{
  const ac=new AbortController();setLoading(true);setData(null);
  fetch(endpoint+'?module=whatsapp-operational-control',{cache:'no-store',credentials:'same-origin',signal:ac.signal}).then(async r=>{
   if(!r.ok)throw Error();const v=await r.json();
   if(typeof v.available!=='boolean'||v.liveEnabled!==false||v.incomingEnabled!==false||v.realContactsEnabled!==false||v.transportReady!==false||!Array.isArray(v.templates))throw Error();
   if(!ac.signal.aborted){setData(v);if(v.policy){setDaily(String(v.policy.planned_daily_limit));setRecipient(String(v.policy.planned_recipient_limit));}}
  }).catch(()=>{if(!ac.signal.aborted)setError('Operational controls unavailable. No activation is possible.');}).finally(()=>{if(!ac.signal.aborted)setLoading(false);});
  return()=>ac.abort();
 },[reload]);
 const policy=data?.policy,preparing=policy?.mode==='preparation',blocked=loading||busy||!data?.available||!policy;
 const chosen=data?.templates.find(t=>t.purpose===purpose);
 const validLimit=daily!==''&&recipient!==''&&validPlannedLimits(Number(daily),Number(recipient));
 const changed=Number(daily)!==policy?.planned_daily_limit||Number(recipient)!==policy?.planned_recipient_limit;
 async function act(body:Record<string,unknown>,success:string){
  if(blocked||lock.current)return;
  lock.current=true;setBusy(true);setError('');setNotice('');
  try{
   const r=await fetch(endpoint,{method:'POST',cache:'no-store',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
   const v=await r.json();if(!mounted.current)return;
   if(!r.ok||v.ok!==true){setError(typeof v.error==='string'?v.error:'Request rejected. Refresh first.');setData(null);return;}
   setNotice(success);setSid('');setData(null);setLoading(true);setReload(n=>n+1);
  }catch{if(mounted.current){setError('Result not confirmed. Refresh before retrying.');setData(null);}}
  finally{lock.current=false;if(mounted.current)setBusy(false);}
 }
 function save(mode:PreparationMode,d:number,r:number){if(policy)void act({action:'whatsapp-operational-policy-save',mode,dailyLimit:d,recipientLimit:r,revision:policy.revision},mode==='locked'?'Preparation locked. Planned daily limit reset to zero.':'Preparation policy saved. Live messaging is still OFF.')}
 const mapped=data?.available?data.templates.filter(t=>t.mapped).length:null;
 return <section className="wc-home wk-overview wcom wwa wwa-operations">
  <div className="wc-page-heading"><div><h1>Operations Control</h1><p>Prepare the operational channel separately from test conversations and authentication OTP.</p></div><button type="button" className="wa-secondary" disabled={busy||loading} onClick={()=>{setError('');setNotice('');setReload(n=>n+1)}}>Refresh</button></div>
  <section className="wwa-operations-banner"><div><h2>Live messaging</h2><p>Master activation is locked by the application and database until operational safety gates are implemented and approved.</p></div><div className="wwa-operations-off"><span className="wwa-switch" role="switch" aria-checked={false} aria-disabled="true" aria-label="Live messaging master switch"><span/></span><strong>OFF · Locked</strong></div></section>
  {notice&&<p className="wwa-success" role="status">{notice}</p>}{error&&<p className="wa-error" role="alert">{error}</p>}{loading&&<p role="status">Loading operational controls…</p>}{data?.available===false&&<p role="alert">Operational migration is missing or the interlock is invalid. Live messaging remains unavailable.</p>}
  <div className="wwa-operations-metrics"><article className="wk-panel"><span>Preparation</span><strong>{policy?(preparing?'Open':'Locked'):'—'}</strong></article><article className="wk-panel"><span>Planned daily send ceiling</span><strong>{policy?.planned_daily_limit??'—'}</strong></article><article className="wk-panel"><span>Mapped operational templates</span><strong>{mapped??'—'} / {operationalPurposeList.length}</strong></article><article className="wk-panel"><span>Live-release verified templates</span><strong>{data?.available?'0':'—'}</strong></article></div>
  <div className="wwa-operations-grid">
   <section className="wk-panel"><div className="wwa-heading-row"><h2>Preparation policy</h2><span className="wwa-operations-pill">{preparing?'Preparation open':'Locked'}</span></div>
    <p>Set proposed manual dispatch limits for a future approved release. These values do not authorize delivery or guarantee a cost ceiling.</p>
    <div className="wwa-filters"><label>Planned sends per day<input type="number" min={0} max={25} step={1} value={daily} disabled={blocked||!preparing} onChange={e=>setDaily(e.target.value)}/></label><label>Planned sends per recipient / day<input type="number" min={1} max={3} step={1} value={recipient} disabled={blocked||!preparing} onChange={e=>setRecipient(e.target.value)}/></label></div>
    <div className="wwa-actions">{preparing?<><button type="button" className="wwa-primary" disabled={blocked||!validLimit||!changed} onClick={()=>save('preparation',Number(daily),Number(recipient))}>Save planned limits</button><button type="button" className="wa-secondary" disabled={blocked} onClick={()=>save('locked',0,1)}>Lock preparation</button></>:<button type="button" className="wwa-primary" disabled={blocked} onClick={()=>save('preparation',0,1)}>Open preparation</button>}</div>
    <p className="wcom-muted">Opening preparation permits metadata configuration only. Locking preparation resets the daily limit to zero and preserves mappings.</p>
    <small>Last update: {policy?.updated_at?time(policy.updated_at)+' IST':'—'}</small>
   </section>
   <section className="wk-panel"><h2>Release requirements</h2><dl className="wcom-readiness"><div><dt>Existing OTP metadata</dt><dd><Link prefetch={false} className="wcom-link" href={whatsappPageHref('whatsapp-settings')}>Twilio Settings →</Link></dd></div><div><dt>Real-recipient directory and consent</dt><dd><Link prefetch={false} className="wcom-link" href={whatsappPageHref('whatsapp-recipients')}>Rehearsal only →</Link></dd></div><div><dt>Operational template approval verification</dt><dd><a href="#operational-template-verification" className="wcom-link">Review metadata ↓</a></dd></div><div><dt>Authenticated inbound webhook</dt><dd><a href="#operational-webhook-security" className="wcom-link">Closed · Security lab ↓</a></dd></div><div><dt>Outbound dispatch and receipt processing</dt><dd><a href="#dispatch-rehearsal" className="wcom-link">OFF · Rehearsal ↓</a></dd></div><div><dt>Billing / activation approval</dt><dd><a href="#whatsapp-release-review" className="wcom-link">Release review ↓</a></dd></div></dl></section>
  </div>
  <section className="wk-panel"><div className="wwa-heading-row"><h2>Operational template mappings</h2><Link href={whatsappPageHref('whatsapp-templates')} prefetch={false} className="wcom-link">Test templates →</Link></div>
   <p>Map an existing provider Content SID to an operational purpose. Mapping is not provider approval. The authentication template and synthetic test catalogue cannot be reused as operational approval evidence.</p>
   <div className="wwa-operations-table"><table><thead><tr><th>Purpose</th><th>Mapped Content reference</th><th>Provider verification</th><th>Updated (IST)</th><th>Action</th></tr></thead><tbody>{operationalPurposeList.map(p=>{const t=data?.templates.find(x=>x.purpose===p.key);return <tr key={p.key}><td><strong>{p.title}</strong><small>{p.description}</small></td><td>{t?t.mapped?'HX…'+t.sid_suffix:'Not mapped':'—'}</td><td><span className="wwa-operations-pill">{t?.mapped?'See metadata check':'Not checked'}</span></td><td>{time(t?.updated_at??null)}</td><td><button type="button" className="wa-secondary" disabled={blocked||!preparing||!t?.mapped} onClick={()=>t&&void act({action:'whatsapp-operational-template-clear',purpose:p.key,revision:t.revision},'Mapping cleared. No provider changes made.')}>Clear</button></td></tr>})}</tbody></table></div>
   <form className="wwa-operations-form" onSubmit={e=>{e.preventDefault();if(chosen&&preparing&&data?.otpTemplateSeparated)void act({action:'whatsapp-operational-template-map',purpose,contentSid:sid,revision:chosen.revision},'Template mapped as unverified. No provider changes made.')}}>
    <label>Operational purpose<select value={purpose} disabled={blocked||!preparing} onChange={e=>{setPurpose(e.target.value as OperationalPurpose);setSid('')}}>{operationalPurposeList.map(p=><option key={p.key} value={p.key}>{p.title}</option>)}</select></label>
    <label>Existing provider Content SID<input value={sid} disabled={blocked||!preparing} onChange={e=>setSid(e.target.value)} placeholder="HX followed by 32 hexadecimal characters" maxLength={34} autoComplete="off" spellCheck={false}/></label>
    <button type="submit" className="wwa-primary" disabled={blocked||!preparing||!chosen||!data?.otpTemplateSeparated||!/^HX[0-9a-fA-F]{32}$/.test(sid)}>Save unverified mapping</button>
   </form>
   <p className="wcom-muted">Only use an existing intended operational Content SID. Do not create a paid resource or enter an OTP template, credentials, real phone number, clinical information or message text.</p>
  </section>
  <WhatsAppLiveUsage reloadKey={reload}/>
  <WhatsAppLiveBudget reloadKey={reload}/>
  <WhatsAppLiveRetention reloadKey={reload}/>
  <WhatsAppLiveDispatchReview reloadKey={reload}/>
  <WhatsAppLiveRolePermissions reloadKey={reload}/>
  <WhatsAppTemplateChecks reloadKey={reload}/>
  <WhatsAppWebhookSecurity reloadKey={reload}/>
  <WhatsAppDispatchRehearsal reloadKey={reload}/>
  <WhatsAppReleaseReviewPanel reloadKey={reload}/>
 </section>;
}
