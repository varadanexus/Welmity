'use client';

import {useState} from 'react';
import {useSnapshotRead} from './use-safe-refresh';
import {validUsage,usagePeriod,scenarioCost,parseScenarioRate} from '../../lib/admin/whatsapp-live-usage-model';
import type {UsageSnapshot,Period} from '../../lib/admin/whatsapp-live-usage-model';
import './whatsapp-live-usage.css';

const count=(n:number|undefined)=>n===undefined?'—':n.toLocaleString('en-IN');
const inr=(n:number)=>n.toLocaleString('en-IN',{style:'currency',currency:'INR',minimumFractionDigits:2,maximumFractionDigits:4});
const dateLabel=(v:string)=>new Date(v+'T00:00:00Z').toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});

export default function WhatsAppLiveUsage({reloadKey}:{reloadKey:number}){
 const [data,setData]=useState<UsageSnapshot|null>(null);
 const [loading,setLoading]=useState(true),[error,setError]=useState(''),[reload,setReload]=useState(0);
 const [period,setPeriod]=useState<Period>('month');
 const [templateRate,setTemplateRate]=useState(''),[freeformRate,setFreeformRate]=useState('');
 useSnapshotRead(background=>{
  const ac=new AbortController();
  if(!background){setData(null);setLoading(true);setError('')}
  fetch('/api/welmity-whatsapp-live?view=usage',{credentials:'same-origin',cache:'no-store',signal:ac.signal})
   .then(async r=>{
    if(!ac.signal.aborted&&[401,403].includes(r.status)){setData(null);window.dispatchEvent(new Event('ems:denied'))}
    if(!r.ok)throw Error('Live usage ledger unavailable.');
    const v:unknown=await r.json();
    if(!validUsage(v))throw Error('Invalid usage snapshot.');
    if(!ac.signal.aborted)setData(v);
   }).catch(()=>{if(!background&&!ac.signal.aborted)setError('Live usage unavailable. No usage or cost has been assumed.');})
   .finally(()=>{if(!ac.signal.aborted)setLoading(false);});
  return()=>ac.abort();
 },[reloadKey,reload],'whatsapp');

 const today=data?.days.at(-1);
 const range=data?usagePeriod(data,period):null;
 const totals=range?.counts;
 const estimate=totals?scenarioCost(totals,templateRate,freeformRate):null;
 const max=Math.max(1,...(range?.days.map(d=>d.total)??[]));
 const invalidRate=(templateRate.trim()!==''&&parseScenarioRate(templateRate)===null)||(freeformRate.trim()!==''&&parseScenarioRate(freeformRate)===null);
 return <section id="whatsapp-live-usage" className="wk-panel wusage">
  <div className="wwa-heading-row"><div><h2>Live usage & cost planning</h2><p>Operational messaging and authentication OTP share one ledger total. Synthetic rehearsals are excluded.</p></div>
   </div>
  {error&&<p role="alert" className="wa-error">{error}</p>}
  {loading&&<p role="status">Loading usage ledger…</p>}
  <div className="wusage-kpis">
   <article><span>Today’s reservations (IST)</span><strong>{count(today?.total)}{data?.dailyLimitEnabled?' / '+count(data.dailyLimit):''}</strong><small>All outcomes consume a reservation</small></article>
   <article><span>Today’s remaining policy capacity</span><strong>{data&&today?data.dailyLimitEnabled?count(Math.max(0,data.dailyLimit-today.total)):'No application limit':'—'}</strong><small>Not permission to send</small></article>
   <article><span>Database outbound flags</span><strong>{data?data.outboundEnabled&&data.realContactsEnabled?'Enabled':'OFF':'—'}</strong><small>Recipient cap: {data?.recipientLimitEnabled?count(data.recipientDailyLimit)+' / day':data?'No application limit':'—'}</small></article>
   <article><span>Actual provider charges</span><strong>Not connected</strong><small>No invoice or billing lookup</small></article>
  </div>

  <div className="wusage-period"><label>Reporting period<select value={period} onChange={e=>setPeriod(e.target.value as Period)}>
   <option value="month">Month to date (IST)</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option>
  </select></label>{range&&data&&<span>{dateLabel(range.start)} – {dateLabel(data.today)}</span>}</div>

  <div className="wusage-kpis">
   <article><span>Total reservations</span><strong>{count(totals?.total)}</strong><small>{totals?count(totals.template-totals.otp):'—'} operational template · {count(totals?.otp)} authentication OTP · {count(totals?.freeform)} free-form</small></article>
   <article><span>Linked provider message IDs</span><strong>{count(totals?.provider_linked)}</strong><small>Not a charge or invoice</small></article>
   <article><span>Delivered / read status</span><strong>{count(totals?.delivered_read)}</strong><small>Current recorded provider status</small></article>
   <article><span>Reserved / uncertain</span><strong>{totals?count(totals.reserved+totals.uncertain):'—'}</strong><small>Review reconciliation before retrying</small></article>
  </div>

  {range&&<div className="wusage-grid">
   <section><h3>Daily reservations</h3><div className="wusage-trend" aria-label="Daily reservation counts">
    {range.days.map(d=><div key={d.date} className="wusage-bar-row"><span>{dateLabel(d.date)}</span>
      <div className="wusage-bar-track" aria-hidden="true"><div className="wusage-bar" style={{width:`${d.total/max*100}%`}}/></div><strong>{count(d.total)}</strong></div>)}
   </div></section>
   <section><h3>Current outcome breakdown</h3><dl className="wcom-readiness">
    <div><dt>Accepted</dt><dd>{count(totals?.accepted)}</dd></div>
    <div><dt>Failed</dt><dd>{count(totals?.failed)}</dd></div>
    <div><dt>Reserved</dt><dd>{count(totals?.reserved)}</dd></div>
    <div><dt>Uncertain</dt><dd>{count(totals?.uncertain)}</dd></div>
   </dl><p className="wcom-muted">Totals are attributed to the original IST reservation date. Later callbacks can change the outcome.</p></section>
  </div>}

  <section className="wusage-estimate">
   <h3>Cost scenario (INR)</h3>
   <p>Enter your own planning assumptions per outbound reservation. This is not actual billing or a cost ceiling.</p>
   <div className="wwa-filters"><label>Template rate (₹)<input inputMode="decimal" maxLength={10} placeholder="Enter assumed rate" value={templateRate} onChange={e=>setTemplateRate(e.target.value)}/></label>
    <label>Free-form rate (₹)<input inputMode="decimal" maxLength={10} placeholder="Enter assumed rate" value={freeformRate} onChange={e=>setFreeformRate(e.target.value)}/></label>
    <article className="wusage-total"><span>Scenario estimate for period</span><strong>{estimate===null?'—':inr(estimate)}</strong></article>
   </div>
   {invalidRate&&<p role="alert" className="wa-error">Enter a nonnegative rate up to ₹1,000 with at most four decimal places.</p>}
   <p className="wcom-muted">All recorded reservations are included, even failed or uncertain outcomes. Authentication OTPs use the template rate once. Taxes, inbound charges, number rental and other provider fees are not calculated. Rates are not saved.</p>
  </section>
  {data&&<small className="wcom-muted">Snapshot: {new Date(data.asOf).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})} IST</small>}
 </section>;
}
