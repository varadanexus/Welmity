'use client';
import {useSnapshotRead} from './use-safe-refresh';
import {useEffect,useState} from 'react';
import {releaseReviewText,type WhatsAppReleaseReview} from '../../lib/admin/whatsapp-release-review-types';
import './whatsapp-release-review.css';
export default function WhatsAppReleaseReviewPanel({reloadKey}:{reloadKey:number}){
 const [review,setReview]=useState<WhatsAppReleaseReview|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState(''),[refresh,setRefresh]=useState(0),[notice,setNotice]=useState('');
 useSnapshotRead(silent=>{const ac=new AbortController();if(!silent)setReview(null);if(!silent)setLoading(true);if(!silent)setError('');if(!silent)setNotice('');
  fetch('/api/welmity-admin?module=whatsapp-release-review',{cache:'no-store',credentials:'same-origin',signal:ac.signal}).then(async r=>{if(r.status===401||r.status===403)window.dispatchEvent(new Event('ems:denied'));if(!r.ok)throw Error();const v=await r.json();if(v.liveReleaseAllowed!==false||v.providerRequests!==0||!Array.isArray(v.evidence)||!Array.isArray(v.requirements))throw Error();if(!ac.signal.aborted)setReview(v);}).catch(()=>{if(silent)return;if(!ac.signal.aborted)setError('Release evidence unavailable. Live release remains blocked.');}).finally(()=>{if(!ac.signal.aborted)setLoading(false);});return()=>ac.abort();
 },[reloadKey,refresh],'whatsapp',true);
 async function copy(){if(!review)return;try{await navigator.clipboard.writeText(releaseReviewText(review));setNotice('Readiness summary copied.');}catch{setNotice('Clipboard unavailable. Select and copy the evidence below.');}}
 const confirmed=review?.evidence.filter(e=>e.state==='observed').length;
 return <section className="wk-panel wwa-release" id="whatsapp-release-review">
  <div className="wwa-heading-row"><div><h2>Release readiness review</h2><p>Review recorded rehearsal evidence and the remaining requirements before live activation.</p></div><div className="wwa-release-actions"><button type="button" className="wa-secondary" disabled={loading||!review} onClick={()=>void copy()}>Copy summary</button></div></div>
  <div className="wwa-release-banner" role="status"><div><strong>Live release blocked</strong><span>No activation, sending, provider requests or actual recipient enrollment through this review.</span></div><strong>OFF · Locked</strong></div>
  {loading&&<p role="status">Loading recorded evidence…</p>}{error&&<p className="wa-error" role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
  {review&&<>
   <div className="wwa-release-metrics"><article><span>Recorded evidence observed</span><strong>{confirmed} / {review.evidence.length}</strong></article><article><span>Preparation</span><strong>{review.preparation==='locked'?'Locked':review.preparation==='open'?'Open':'Unavailable'}</strong></article><article><span>Webhook runs / dispatch attempts</span><strong>{review.webhookRuns??'—'} / {review.dispatchAttempts??'—'}</strong></article><article><span>Fresh Utility text metadata</span><strong>{review.freshUtilityMetadata??'—'} / 5</strong></article></div>
   <div className="wwa-release-grid"><section><h3>Recorded checks</h3><ul className="wwa-release-evidence">{review.evidence.map(e=><li key={e.key}><div><strong>{e.label}</strong><small>{e.detail}</small></div><span className={'wwa-release-state '+e.state}>{e.state==='observed'?'Observed':e.state==='pending'?'Pending':'Unavailable'}</span></li>)}</ul></section><section><h3>Outstanding release requirements</h3><ul className="wwa-release-requirements">{review.requirements.map(e=><li key={e.key}><strong>{e.label}</strong><small>{e.detail}</small></li>)}</ul></section></div>
   <p className="wcom-muted">Observed {new Date(review.checkedAt).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})} IST · Read-only snapshot, not a compliance certificate or live-release approval.</p>
  </>}
 </section>;
}
