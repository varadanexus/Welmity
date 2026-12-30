'use client';
import {useSnapshotRead} from './use-safe-refresh';
import {useEffect,useRef,useState} from 'react';
import {validReviewSnapshot,reasonLabels,reviewReasons,type ReviewItem,type ReviewReason,type ReviewSnapshot} from '../../lib/admin/whatsapp-live-dispatch-review-model';

const endpoint='/api/welmity-whatsapp-live';
const time=(v:string)=>new Date(v).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'});
const status=(v:string)=>v.replaceAll('_',' ');
export default function WhatsAppLiveDispatchReview({reloadKey}:{reloadKey:number}){
 const [data,setData]=useState<ReviewSnapshot|null>(null),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[reload,setReload]=useState(0);
 const [selected,setSelected]=useState<string|null>(null),[reason,setReason]=useState<ReviewReason>('awaiting_evidence');
 const lock=useRef(false),mounted=useRef(false);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false}},[]);
 useSnapshotRead(silent=>{
  const ac=new AbortController();if(!silent)setLoading(true);if(!silent)setData(null);if(!silent)setSelected(null);if(!silent)setError('');
  fetch(endpoint+'?view=dispatch_review',{cache:'no-store',credentials:'same-origin',signal:ac.signal})
   .then(async r=>{if(r.status===401||r.status===403)window.dispatchEvent(new Event('ems:denied'));if(!r.ok)throw Error();const v:unknown=await r.json();if(!validReviewSnapshot(v))throw Error();if(!ac.signal.aborted)setData(v)})
   .catch(()=>{if(silent)return;if(!ac.signal.aborted)setError('Reconciliation register unavailable. Refresh before reviewing.')})
   .finally(()=>{if(!ac.signal.aborted)setLoading(false)});
  return()=>ac.abort();
 },[reloadKey,reload],'whatsapp',!busy&&!selected);
 const item=data?.items.find(x=>x.requestId===selected);
 const blocked=loading||busy||!data;
 async function record(row:ReviewItem){
  if(blocked||lock.current||!row.reviewable||row.reviewReason!==null||(row.hasProviderReference&&reason==='missing_provider_reference'))return;
  if(!window.confirm('Record this review and keep the dispatch on hold? This does not confirm delivery or permit another send.'))return;
  lock.current=true;setBusy(true);setError('');setNotice('');
  try{
   const r=await fetch(endpoint,{method:'POST',cache:'no-store',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'review_dispatch',requestId:row.requestId,outcome:row.outcome,version:row.version,reason})});
   const v=await r.json();
   if(!mounted.current)return;
   if(!r.ok||v.ok!==true||typeof v.created!=='boolean'){setError('Review not recorded or snapshot changed. Refresh and verify.');setData(null);return;}
   setNotice(v.created?'Review recorded. Dispatch remains unresolved and blocked.':'Review already recorded. Dispatch remains blocked.');
   setData(null);setLoading(true);setReload(n=>n+1);
  }catch{if(mounted.current){setData(null);setError('Review result unconfirmed. Refresh the register before repeating.');}}
  finally{lock.current=false;if(mounted.current)setBusy(false);}
 }
 return <section className="wk-panel" id="live-dispatch-reconciliation">
  <div className="wwa-heading-row"><h2>Dispatch reconciliation</h2></div>
  <p>Uncertain attempts and reservations awaiting a result. A reservation becomes reviewable after 15 minutes without an update. Reviews preserve the hold. For newer attempts, a signed and correlated provider callback can resolve the attempt; older attempts without correlation cannot be matched by guessing.</p>
  {loading&&<p role="status">Loading unresolved attempts…</p>}{error&&<p className="wa-error" role="alert">{error}</p>}{notice&&<p className="wwa-success" role="status">{notice}</p>}
  {data&&<>
   <p>{data.items.length}{data.hasMore?'+':''} unresolved attempts shown. Reviewed attempts remain in this list until their dispatch outcome changes.</p>
   <div className="wwa-operations-table"><table><thead><tr><th>Recipient / Request</th><th>Purpose</th><th>Outcome / Last update (IST)</th><th>Provider evidence</th><th>Review</th></tr></thead>
   <tbody>{data.items.map(x=><tr key={x.requestId}><td><strong>{x.reference}</strong><small>{x.requestId}</small></td><td>{status(x.purpose)}<small>{x.messageType}</small></td><td>{status(x.outcome)}<small>{time(x.version)}</small></td><td>{x.hasProviderReference?'Reference linked':'No reference'}<small>{x.providerStatus??'No confirmed status'}</small><small>{x.correlated?'Correlated callback expected':'Legacy attempt'}</small></td><td>{x.reviewReason?reasonLabels[x.reviewReason]:x.reviewable?<button type="button" className="wa-secondary" disabled={blocked} onClick={()=>{setSelected(x.requestId);setReason('awaiting_evidence')}}>Review</button>:'Awaiting result'}</td></tr>)}
   {!data.items.length&&<tr><td colSpan={5}>No unresolved attempts.</td></tr>}</tbody></table></div>
   {item&&item.reviewable&&item.reviewReason===null&&<form className="wwa-operations-form" onSubmit={e=>{e.preventDefault();void record(item)}}>
    <label>Reviewing {item.reference}<select value={reason} disabled={blocked} onChange={e=>{const r=reviewReasons.find(x=>x===e.target.value);if(r)setReason(r)}}>{reviewReasons.filter(r=>r!=='missing_provider_reference'||!item.hasProviderReference).map(r=><option key={r} value={r}>{reasonLabels[r]}</option>)}</select></label>
    <button type="submit" className="wwa-primary" disabled={blocked}>Record review · Keep hold</button><button type="button" className="wa-secondary" disabled={busy} onClick={()=>setSelected(null)}>Cancel</button>
   </form>}
   <h3>Verified provider callback evidence</h3>
   <div className="wwa-operations-table"><table><thead><tr><th>Recipient / Request</th><th>Provider status</th><th>Current outcome</th><th>Received (IST)</th></tr></thead><tbody>{data.callbackAudit.map(x=><tr key={x.id}><td>{x.reference}<small>{x.requestId}</small></td><td>{x.status}</td><td>{x.currentOutcome}</td><td>{time(x.recordedAt)}</td></tr>)}{!data.callbackAudit.length&&<tr><td colSpan={4}>No correlated callback evidence.</td></tr>}</tbody></table></div>
   <h3>Recent review audit</h3>
   <div className="wwa-operations-table"><table><thead><tr><th>Recipient / Request</th><th>Reviewed state</th><th>Reason</th><th>Current outcome</th><th>Reviewed (IST)</th></tr></thead><tbody>{data.audit.map(x=><tr key={x.id}><td>{x.reference}<small>{x.requestId}</small></td><td>{x.outcome}</td><td>{reasonLabels[x.reason]}</td><td>{x.currentOutcome}</td><td>{time(x.reviewedAt)}</td></tr>)}{!data.audit.length&&<tr><td colSpan={5}>No reviews recorded.</td></tr>}</tbody></table></div>
  </>}
 </section>;
}
