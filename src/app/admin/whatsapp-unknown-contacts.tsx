'use client';
import {AttachmentCards} from './whatsapp-attachment-cards';

import {useEffect,useRef,useState} from 'react';
import CommandIcon from './command-icons';
import Link from 'next/link';
import {whatsappPageHref} from '../../lib/admin/whatsapp-pages';
import {InboxReadError,startInboxPolling} from '../../lib/admin/inbox-polling';
import './whatsapp-unknown-contacts.css';

import {eventLabel,record,reviewAvailability,safeError,snapshot,stateLabel,time,uuid} from './whatsapp-unknown-contacts-model';
import type {Filter,Operation,Snapshot} from './whatsapp-unknown-contacts-model';

type Props={onBusyChange:(active:boolean)=>void};
const endpoint='/api/welmity-whatsapp-live';

export default function WhatsAppUnknownContacts({onBusyChange}:Props){
 const [filter,setFilter]=useState<Filter>('pending');
 const [selected,setSelected]=useState('');
 const [needle,setNeedle]=useState('');
 const [category,setCategory]=useState('');
 const [data,setData]=useState<Snapshot|null>(null);
 const [loading,setLoading]=useState(true);
 const [busy,setBusy]=useState(false);
 const [reload,setReload]=useState(0);
 const [error,setError]=useState('');
 const [notice,setNotice]=useState('');
 const busyLock=useRef(false);
 const readyLock=useRef(false);
 const stopPolling=useRef<(()=>void)|null>(null);

 function invalidate(){stopPolling.current?.();readyLock.current=false;setData(null);setLoading(true);setError('');}
 function refresh(){if(busyLock.current)return;invalidate();setReload(n=>n+1);}
 function changeFilter(next:Filter){
  if(busyLock.current||next===filter)return;
  invalidate();setFilter(next);setSelected('');setCategory('');setNotice('');setNeedle('');
 }
 function selectContact(id:string){
  if(busyLock.current||id===selected)return;
  invalidate();setSelected(id);setCategory('');setNotice('');
 }

 useEffect(()=>{
  readyLock.current=false;setData(null);setLoading(true);setError('');
  const q=new URLSearchParams({view:'unknown',state:filter});
  if(selected)q.set('unknownId',selected);
  const poll=startInboxPolling<Snapshot>({
   canPoll:()=>document.visibilityState==='visible'&&!busyLock.current,
   read:async signal=>{
    const r=await fetch(endpoint+'?'+q.toString(),{credentials:'same-origin',cache:'no-store',signal});
    if(!r.ok)throw new InboxReadError('Unknown contacts unavailable.',r.status);
    const v:unknown=await r.json();
    if(!snapshot(v,selected))throw new InboxReadError('Invalid unknown contacts response.',422);
    return v;
   },
   onResult:v=>{setData(v);readyLock.current=true;setError('');},
   onError:e=>{
    readyLock.current=false;
    if(e instanceof InboxReadError&&[401,403,404,409,422].includes(e.status))setData(null);
    setError('Live updates interrupted. Review actions are paused until a fresh response arrives.');
   },
   onSettled:()=>setLoading(false)
  });
  stopPolling.current=poll.stop;
  document.addEventListener('visibilitychange',poll.wake);
  window.addEventListener('focus',poll.wake);
  return()=>{poll.stop();if(stopPolling.current===poll.stop)stopPolling.current=null;readyLock.current=false;document.removeEventListener('visibilitychange',poll.wake);window.removeEventListener('focus',poll.wake);};
 },[filter,selected,reload]);

 const current=data?.selected??null;
 const query=needle.trim().toLowerCase();
 const rows=(data?.items??[]).filter(c=>!query||c.reference.toLowerCase().includes(query)||c.phone_suffix.includes(query));
 const {canReview,canConvert}=reviewAvailability(data,loading,busy,error,category);

 async function act(operation:Operation){
  if(busyLock.current||!readyLock.current||!current||!canReview)return;
  if(operation==='convert'&&!canConvert)return;
  if(operation==='ignore'&&!window.confirm('Ignore '+current.reference+'? Future inbound text will not be captured. Existing history is retained.'))return;
  if(operation==='convert'&&!window.confirm('Convert '+current.reference+' to an enrolled '+category+' contact? Consent will remain not recorded. No message will be sent.'))return;
  const id=current.id, revision=current.revision;
  busyLock.current=true;readyLock.current=false;onBusyChange(true);setBusy(true);setNotice('');
  try{
   const body=operation==='convert'
    ?{action:'unknown_contact',unknownId:id,revision,operation,category,confirm:true}
    :{action:'unknown_contact',unknownId:id,revision,operation};
   const r=await fetch(endpoint,{method:'POST',credentials:'same-origin',cache:'no-store',
    headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
   const v:unknown=await r.json();
   if(!r.ok||!record(v)||v.ok!==true)throw Error(safeError(v,'Operation not confirmed.'));
   if(operation==='convert'){
    if(!uuid(v.recipientId)||v.consentState!=='not_recorded')throw Error('Unexpected conversion result.');
    setNotice('Contact converted. Consent remains not recorded; no message was sent.');
   }else{
    if(v.revision!==revision+1)throw Error('Unexpected review result.');
    setNotice(operation==='review'?'Review recorded. Conversion requires this current revision.':'Contact ignored. Existing history retained.');
   }
  }catch(e){
   setNotice((e instanceof Error?e.message:'Operation not confirmed.')+' Refreshing to verify the current record. No automatic retry.');
  }finally{
   // Do not make stale actions available between mutation completion and the refreshed snapshot.
   invalidate();setCategory('');setReload(n=>n+1);busyLock.current=false;setBusy(false);onBusyChange(false);
  }
 }

 return <section className="wuc" aria-label="Unknown WhatsApp contacts">
  <div className="wuc-toolbar">
   <div className="wuc-summary">
    <h2>Unknown contacts</h2>
    <p>Review incoming contacts before creating a live recipient.</p>
   </div>
   <button type="button" className="wa-secondary" disabled={loading||busy} onClick={refresh}>Refresh unknown contacts</button>
  </div>
  <div className="wuc-metrics">
   <article><span>Inbox</span><strong>{data?data.control.inboxEnabled?'Enabled':'OFF':'—'}</strong></article>
   <article><span>Unknown capture (database)</span><strong>{data?data.control.captureEnabled?'Enabled':'OFF':'—'}</strong></article>
   <article><span>Conversion policy</span><strong>{data?data.control.conversionEnabled?'Available':'Locked':'—'}</strong></article>
   <article><span>Contacts loaded</span><strong>{data?data.items.length+(data.hasMore?'+':''):'—'}</strong></article>
  </div>
  {error&&<p role="alert" className="wa-error">{error}</p>}
  {notice&&<p role="status" className="wuc-notice">{notice}</p>}
  {loading&&<p role="status" className="wuc-loading">Loading unknown contacts…</p>}
  {data&&!data.control.inboxEnabled&&<div className="wwa-notice">Live inbox is OFF. Unknown contact review and conversion are locked.</div>}
  {data?.control.inboxEnabled&&!data.control.captureEnabled&&<div className="wwa-notice">New unknown capture is OFF. Existing contacts may still be reviewed.</div>}

  <div className="wli-layout wuc-layout">
   <aside className="wli-sidebar">
    <div className="wli-sidebar-heading">
     <h2>Review queue</h2>
     <input aria-label="Search unknown contacts" placeholder="Reference or last 4 digits" maxLength={60}
      value={needle} disabled={busy} onChange={e=>setNeedle(e.target.value)}/>
     <select aria-label="Unknown contact state" value={filter} disabled={busy} onChange={e=>changeFilter(e.target.value as Filter)}>
      <option value="pending">Pending review</option><option value="ignored">Ignored</option>
      <option value="converted">Converted</option><option value="all">All states</option>
     </select>
    </div>
    <div className="wli-list">
     {!loading&&!rows.length&&<p className="wwa-empty">{error?'Unable to load contacts.':'No matching unknown contacts.'}</p>}
     {rows.map(c=><button type="button" className={'wli-contact '+(selected===c.id?'wli-active':'')} key={c.id}
       aria-pressed={selected===c.id} disabled={busy||loading||!data?.control.inboxEnabled}
       onClick={()=>selectContact(c.id)}>
       <span className="wwa-thread-icon"><CommandIcon name="whatsapp" size={20}/></span>
       <span className="wli-contact-text"><strong>{c.reference}</strong><small>•••• {c.phone_suffix}</small>
        <span className={'wuc-state wuc-'+c.state}>{stateLabel[c.state]}</span>
        <small>{c.inbound_count} inbound · {time(c.last_inbound_at)}</small>
       </span>
      </button>)}
     {data?.hasMore&&<p className="wwa-empty">Latest 100 contacts loaded. Search filters these records only.</p>}
    </div>
   </aside>

   <section className="wli-chat" aria-label="Unknown inbound history">
    {current?<><header className="wli-chat-header"><div><h2>{current.reference}</h2><p>WhatsApp · •••• {current.phone_suffix}</p></div>
      <span className="wwa-status wwa-closed">Read-only history</span></header>
     <div className="wli-stream">
      {data?.hasOlder&&<p className="wli-system">Showing latest 100 stored inbound messages.</p>}
      {!data?.messages.length&&<div className="wli-empty">No stored text. Media content is not collected.</div>}
      {data?.messages.map(m=><article key={m.id} className="wli-bubble wli-inbound"><p>{m.contentAvailable?m.text:m.contentRemoved===true?'Content removed under retention policy.':'Message content unavailable.'}</p><AttachmentCards items={m.attachments} disabled={!!error||loading||busy}/><footer><time>{time(m.occurredAt)}</time><span>Received</span></footer></article>)}
     </div>
     <div className="wli-composer-placeholder"><strong>Outbound messaging unavailable in this view</strong><p>Unknown contacts have no recorded consent or verified reply window. Conversion alone does not authorize messaging.</p></div>
    </>:<div className="wli-empty"><CommandIcon name="whatsapp" size={42}/><h3>Select an unknown contact</h3><p>Receipt-linked inbound history will appear here.</p></div>}
   </section>

   <aside className="wli-details wuc-details">
    <h2>Review & conversion</h2>
    {current?<><dl>
     <dt>Contact reference</dt><dd>{current.reference}</dd>
     <dt>Masked number</dt><dd>•••• {current.phone_suffix}</dd>
     <dt>State</dt><dd>{stateLabel[current.state]}</dd>
     <dt>First inbound</dt><dd>{time(current.first_inbound_at)}</dd>
     <dt>Last inbound</dt><dd>{time(current.last_inbound_at)}</dd>
     <dt>Inbound receipts</dt><dd>{current.inbound_count}</dd>
     <dt>Last owner review</dt><dd>{time(current.reviewed_at)}</dd>
    </dl>
    {current.state==='pending'&&<div className="wuc-review">
     <p className={'wuc-review-status '+(current.review_current?'wuc-reviewed':'')}>
      {current.review_current?'Current revision reviewed':'Owner review required'}</p>
     <button type="button" className="wwa-primary" disabled={!canReview||current.review_current} onClick={()=>act('review')}>Mark reviewed</button>
     <label><span>Recipient category</span><select value={category} disabled={!canReview||!current.review_current||!data?.control.conversionEnabled}
       onChange={e=>setCategory(e.target.value)}><option value="">Select category</option><option value="patient">Patient</option><option value="partner">Partner</option><option value="general">General</option></select></label>
     <button type="button" className="wwa-primary" disabled={!canConvert} onClick={()=>act('convert')}>Convert to live recipient</button>
     <p>Conversion preserves history and leaves consent not recorded.</p>
     <button type="button" className="wa-secondary wuc-ignore" disabled={!canReview} onClick={()=>act('ignore')}>Ignore contact</button>
    </div>}
    {current.state==='ignored'&&<p className="wuc-terminal">Ignored. New text is not captured; historical records remain.</p>}
    {current.state==='converted'&&<div className="wuc-terminal">Converted {time(current.converted_at)}. <Link href={whatsappPageHref('whatsapp-live-contacts')} prefetch={false} className="wcom-link">Manage recipient <CommandIcon name="arrow" size={16}/></Link></div>}
    <div className="wuc-audit"><h3>Contact activity</h3>
     {data?.hasOlderEvents&&<p className="wli-system">Latest 100 events.</p>}
     <ol>{data?.events.map(e=><li key={e.id}><strong>{eventLabel[e.event_type]}</strong>
       <small>{time(e.created_at)}{e.num_media?(' · '+e.num_media+' media (metadata only)'):''}</small></li>)}</ol>
     {!data?.events.length&&<p className="wwa-empty">No activity recorded.</p>}
    </div>
    </>:<p className="wwa-empty">No contact selected.</p>}
    <div className="wli-privacy"><CommandIcon name="security" size={20}/><div><strong>Restricted workspace</strong><p>Owner review only. Phone numbers are masked.</p></div></div>
   </aside>
  </div>
 </section>;
}
