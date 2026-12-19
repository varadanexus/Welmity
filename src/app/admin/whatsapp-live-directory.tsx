'use client';

import {useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import {whatsappPageHref} from '../../lib/admin/whatsapp-pages';
import './whatsapp-recipients.css';
import WhatsAppCustomerProfile from './whatsapp-customer-profile';

const endpoint='/api/welmity-whatsapp-live';

type Recipient={
 id:string;
 reference:string;
 category:string;
 phone_suffix:string;
 consent_state:string;
 consent_source:string|null;
 archived:boolean;
 revision:number;
 updated_at:string;
 conversation_id:string|null;
 conversation_status:string|null;
 service_window_open:boolean;
};

type Snapshot={
 control:{
  real_contacts_enabled:boolean;
  outbound_enabled:boolean;
 };
 recipients:Recipient[];
 hasMore:boolean;
 metrics:{
  total:number;
  active:number;
  archived:number;
  granted:number;
  pending_consent:number;
  withdrawn:number;
 };
};

const sources=[
 ['written_consent','Written consent'],
 ['direct_whatsapp_opt_in','Direct WhatsApp opt-in'],
 ['web_form_opt_in','Website opt-in'],
 ['partner_business_contact','Partner business contact']
];

const time=(s:string)=>new Date(s).toLocaleString(
 'en-IN',{timeZone:'Asia/Kolkata'}
);

export default function WhatsAppLiveDirectory(){
 const [data,setData]=useState<Snapshot|null>(null);
 const [loading,setLoading]=useState(true);
 const [busy,setBusy]=useState(false);
 const [reload,setReload]=useState(0);
 const [error,setError]=useState('');
 const [notice,setNotice]=useState('');
 const [phone,setPhone]=useState('');
 const [category,setCategory]=useState('general');
 const [query,setQuery]=useState('');
 const [consent,setConsent]=useState('all');
 const [life,setLife]=useState('active');
 const [source,setSource]=useState('');
 const [confirmed,setConfirmed]=useState(false);
 const [profileId,setProfileId]=useState<string|null>(null);
 const lock=useRef(false);
 const profileLock=useRef(false);
 const [profileActive,setProfileActive]=useState(false);

 function profileInteraction(value:boolean){
  profileLock.current=value;
  setProfileActive(value);
 }

 useEffect(()=>{
  const ac=new AbortController();
  setLoading(true);
  setData(null);
  fetch(endpoint+'?view=directory',{
   credentials:'same-origin',
   cache:'no-store',
   signal:ac.signal
  }).then(async r=>{
   const v=await r.json();
   if(!r.ok||!v.control||!v.metrics||
      !Array.isArray(v.recipients))
    throw Error('Directory unavailable.');
   if(!ac.signal.aborted)setData(v);
  }).catch(()=>{
   if(!ac.signal.aborted)
    setError('Directory unavailable. Refresh to retry.');
  }).finally(()=>{
   if(!ac.signal.aborted)setLoading(false);
  });
  return()=>ac.abort();
 },[reload]);

 function refresh(){
  if(lock.current||profileLock.current)return;
  setError('');
  setReload(n=>n+1);
 }

 async function act(
  payload:Record<string,unknown>,
  success:string
 ){
  if(lock.current||profileLock.current||loading||!data)return;
  lock.current=true;
  setBusy(true);
  setError('');
  setNotice('');

  try{
   const r=await fetch(endpoint,{
    method:'POST',
    credentials:'same-origin',
    cache:'no-store',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify(payload)
   });
   const v=await r.json();

   if(!r.ok||v.ok!==true)
    throw Error(v.error??'Request rejected.');

   setNotice(success);
   setPhone('');
   setSource('');
   setConfirmed(false);
  }catch(e){
   setError(
    e instanceof Error
     ?e.message+' Refresh and verify before retrying.'
     :'Request outcome unknown. Verify before retrying.'
   );
  }finally{
   lock.current=false;
   setBusy(false);
   setReload(n=>n+1);
  }
 }

 function enroll(){
  if(!data?.control.real_contacts_enabled||
     !/^\+[1-9]\d{7,14}$/.test(phone.trim()))
   return;

  if(!window.confirm(
   'Enroll this real contact? Enrollment does not grant messaging consent or send a message.'
  ))return;

  void act({
   action:'enroll',
   phone:phone.trim(),
   category
  },'Recipient enrolled. Consent must be recorded separately.');
 }

 function changeConsent(row:Recipient,state:string){
  if(row.archived||!source||!confirmed)return;

  if(!window.confirm(
   'Record '+state+' consent for '+row.reference+
   '? Confirm that this reflects the actual permission received.'
  ))return;

  void act({
   action:'consent',
   recipientId:row.id,
   revision:row.revision,
   state,
   source
  },'Consent record updated.');
 }

 const rows=(data?.recipients??[]).filter(r=>{
  const needle=query.trim().toLowerCase();

  return (
   (!needle||
    r.reference.toLowerCase().includes(needle)||
    r.phone_suffix.includes(needle))&&
   (consent==='all'||r.consent_state===consent)&&
   (life==='all'||(life==='archived')===r.archived)
  );
 });

 const metrics=data?.metrics;
 const blocked=busy||loading||profileActive||!data;

 return <section className="wc-home wk-overview wcom wwa wwa-recipients">

  <div className="wc-page-heading">
   <div>
    <h1>Live Contacts</h1>
    <p>Manage operational WhatsApp recipients and communication permissions.</p>
   </div>
   <button type="button" className="wa-secondary"
    disabled={busy||loading||profileActive} onClick={refresh}>
    Refresh
   </button>
  </div>

  <div className="wwa-recipient-banner">
   <div>
    <h2>Live recipient directory</h2>
    <p>Encrypted contact storage. Phone numbers are masked in the directory.</p>
   </div>
   <strong>
    {data?.control.real_contacts_enabled
     ?'Enrollment enabled':'Enrollment locked'}
   </strong>
  </div>

  {error&&<p role="alert" className="wa-error">{error}</p>}
  {notice&&<p role="status" className="wwa-success">{notice}</p>}
  {loading&&<p role="status">Loading live directory...</p>}

  <div className="wwa-recipient-metrics">
   {[
    ['Total contacts',metrics?.total],
    ['Active contacts',metrics?.active],
    ['Consent granted',metrics?.granted],
    ['Pending consent',metrics?.pending_consent],
    ['Withdrawn',metrics?.withdrawn],
    ['Archived',metrics?.archived]
   ].map(([label,value])=>
    <article className="wk-panel" key={label}>
     <span>{label}</span>
     <strong>{value??'—'}</strong>
    </article>
   )}
  </div>

  <div className="wwa-recipient-grid">

   <section className="wk-panel">
    <h2>Enroll recipient</h2>
    <p>Enrollment does not send messages or establish consent.</p>

    <form className="wwa-recipient-form"
     onSubmit={e=>{e.preventDefault();enroll();}}>

     <label>International WhatsApp number
      <input type="tel"
       autoComplete="off"
       placeholder="+ Country code and number"
       maxLength={16}
       value={phone}
       disabled={blocked||!data?.control.real_contacts_enabled}
       onChange={e=>setPhone(e.target.value)}/>
     </label>

     <label>Contact category
      <select value={category}
       disabled={blocked}
       onChange={e=>setCategory(e.target.value)}>
       <option value="general">General enquiry</option>
       <option value="patient">Patient</option>
       <option value="partner">Business partner</option>
      </select>
     </label>

     <button type="submit" className="wwa-primary"
      disabled={blocked||
       !data?.control.real_contacts_enabled||
       !/^\+[1-9]\d{7,14}$/.test(phone.trim())}>
      Enroll recipient
     </button>
    </form>
   </section>

   <section className="wk-panel">
    <h2>Consent recording</h2>
    <p>Select the actual source of permission before recording a consent decision.</p>

    <div className="wwa-recipient-form">
     <label>Permission source
      <select value={source} disabled={blocked}
       onChange={e=>{
        setSource(e.target.value);
        setConfirmed(false);
       }}>
       <option value="">Select evidence source</option>
       {sources.map(([value,label])=>
        <option key={value} value={value}>{label}</option>
       )}
      </select>
     </label>

     <label>
      <input type="checkbox"
       checked={confirmed}
       disabled={blocked||!source}
       onChange={e=>setConfirmed(e.target.checked)}/>
      I confirm the selected source reflects the actual consent decision.
     </label>

     <Link href={whatsappPageHref('whatsapp-operations')}
      prefetch={false} className="wcom-link">
      Operations Control
     </Link>
    </div>
   </section>

  </div>

  <section className="wk-panel">
   <div className="wwa-heading-row">
    <h2>Customer directory</h2>
    <small>{rows.length} matching loaded records</small>
   </div>

   <div className="wwa-filters">

    <label>Search reference or last four digits
     <input value={query} maxLength={40}
      onChange={e=>setQuery(e.target.value)}/>
    </label>

    <label>Consent
     <select value={consent}
      onChange={e=>setConsent(e.target.value)}>
      <option value="all">All states</option>
      <option value="not_recorded">Not recorded</option>
      <option value="granted">Granted</option>
      <option value="declined">Declined</option>
      <option value="withdrawn">Withdrawn</option>
     </select>
    </label>

    <label>Record status
     <select value={life}
      onChange={e=>setLife(e.target.value)}>
      <option value="active">Active</option>
      <option value="archived">Archived</option>
      <option value="all">All records</option>
     </select>
    </label>

   </div>

   {profileId&&data&&(()=>{
    const contact=data.recipients.find(r=>r.id===profileId);

    if(!contact)return null;

    return <div className="wcp-directory-panel">
     <div className="wcp-heading">
      <strong>{contact.reference}</strong>
      <button type="button"
       className="wcp-secondary"
       disabled={busy||loading||profileActive}
       onClick={()=>{
        if(lock.current||profileLock.current)return;
        setProfileId(null);
       }}>
       Close profile
      </button>
     </div>

     <WhatsAppCustomerProfile
      key={contact.id}
      recipientId={contact.id}
      archived={contact.archived}
      disabled={busy||loading}
      onInteractionChange={profileInteraction}/>
    </div>;
   })()}

   <div className="wwa-recipient-table">
    <table>
     <thead>
      <tr>
       <th>Recipient</th>
       <th>Category</th>
       <th>Consent</th>
       <th>Conversation</th>
       <th>Service window</th>
       <th>Updated (IST)</th>
       <th>Actions</th>
      </tr>
     </thead>

     <tbody>
      {rows.map(r=><tr key={r.id}>
       <td>
        <strong>{r.reference}</strong>
        {!r.archived&&<button
         type="button"
         className="wcp-secondary"
         disabled={busy||loading||profileActive}
         onClick={()=>{
          if(lock.current||profileLock.current)return;
          setProfileId(r.id);
         }}>
         View profile
        </button>}
        <small>•••• {r.phone_suffix}</small>
       </td>
       <td>{r.category}</td>
       <td>
        <span className={'wwa-recipient-pill state-'+r.consent_state}>
         {r.consent_state.replace(/_/g,' ')}
        </span>
       </td>
       <td>{r.conversation_status??'No conversation'}</td>
       <td>{r.service_window_open?'Open':'Closed'}</td>
       <td>{time(r.updated_at)}</td>
       <td>
        {r.archived?'Archived':
         <div className="wwa-actions">
          {(r.consent_state==='granted'
           ?['withdrawn']
           :r.consent_state==='not_recorded'
            ?['granted','declined']
            :['granted']
          ).map(state=>
           <button key={state} type="button"
            className={state==='granted'?'wwa-primary':'wa-secondary'}
            disabled={blocked||!source||!confirmed}
            onClick={()=>changeConsent(r,state)}>
            {state==='granted'?'Grant consent':
             state==='withdrawn'?'Withdraw consent':'Decline'}
           </button>
          )}
         </div>}
       </td>
      </tr>)}
     </tbody>
    </table>
   </div>

   {!loading&&data&&rows.length===0&&
    <p className="wwa-empty">No matching contacts.</p>}

   {data?.hasMore&&
    <p className="wcom-muted">
     Showing the latest 200 contacts. Directory totals include all records.
    </p>}

  </section>
 </section>;
}
