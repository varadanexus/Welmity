'use client';
import Link from 'next/link';
import {useEffect,useState} from 'react';
import CommandIcon from './command-icons';
import WhatsAppReadiness from './whatsapp-readiness';
import {communicationWorkspaces,type CommunicationCounts} from '../../lib/admin/communications-foundation';
import './communications-foundation.css';
export default function CommunicationsOverview({workspace}:{workspace:string}){
 const item=communicationWorkspaces.find(w=>w.id===workspace);
 const measurable=!!item?.metrics.length;
 const [data,setData]=useState<CommunicationCounts|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(measurable),[reload,setReload]=useState(0),[at,setAt]=useState('');
 useEffect(()=>{if(!measurable)return;const ac=new AbortController();setLoading(true);setError('');setData(null);fetch('/api/welmity-admin?module=communications-foundation',{cache:'no-store',credentials:'same-origin',signal:ac.signal}).then(async r=>{if(!r.ok)throw Error('Authorized KPI snapshot unavailable.');const v=await r.json();if(!v.counts||typeof v.counts.total!=='number')throw Error('Invalid KPI snapshot.');if(!ac.signal.aborted){setData(v.counts);setAt(new Date().toISOString());}}).catch(e=>{if(!ac.signal.aborted)setError(e.message);}).finally(()=>{if(!ac.signal.aborted)setLoading(false)});return()=>ac.abort();},[measurable,reload,workspace]);
 if(!item)return null;
 return <section className="wc-home wk-overview wcom"><div className="wc-page-heading"><div><span className="wc-kicker">WELMITY · COMMUNICATIONS</span><h1>{item.title} Dashboard</h1><p>{item.description}</p></div>{measurable&&<button className="wa-secondary" disabled={loading} onClick={()=>setReload(n=>n+1)}>Refresh KPIs</button>}</div>
 <div className="wk-hero"><div><span className="wc-kicker">PHASE 2.8.1 · OWNER FOUNDATION</span><h2>{item.title}</h2><p>Independent workspace · shared communication architecture.</p></div><div className="wk-hero-date"><span>CHANNEL STATUS</span><strong>Not activated</strong><small>No provider calls</small></div></div>
 <div className="wcom-banner"><CommandIcon name={item.id} size={23}/><div><strong>Foundation only</strong><p>Outbound delivery, channel synchronization and new contact collection are not enabled by this release. Existing AMITY settings are unchanged.</p></div></div>
 <div className="wc-section-heading"><h2>Key performance indicators</h2><span>{measurable?'Existing AMITY records':'Awaiting operational integration'}</span></div>
 {error&&<p role="alert" className="wa-error">{error}</p>}
 {measurable?<><div className="wk-kpis">{item.metrics.map(([label,key])=><article className="wk-kpi" key={key}><div className="wk-kpi-top"><span>{label}</span><span className="wk-icon"><CommandIcon name={item.id} size={20}/></span></div><strong>{loading?'…':typeof data?.[key]==='number'?data[key].toLocaleString('en-IN'):'—'}</strong><p>Non-expired AMITY callback requests</p></article>)}</div><p className="wcom-muted">{at&&!loading&&!error?'Snapshot: '+new Date(at).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})+' IST. ':''}Requests are not verified contacts, delivered messages or completed calls. Follow-up dates use IST.</p></>:<div className="wk-panel"><h2>Operational metrics unavailable</h2><p>This channel has no connected operational register yet. Unavailable values are not counted as zero.</p></div>}
 <div className="wk-panels">{workspace==='whatsapp'?<WhatsAppReadiness/>:<section className="wk-panel"><span className="wc-kicker">READINESS</span><h2>Channel configuration</h2><dl className="wcom-readiness"><div><dt>Workspace access</dt><dd>Owner only</dd></div><div><dt>Provider delivery</dt><dd>Disabled / not implemented</dd></div><div><dt>New operational storage</dt><dd>Not yet provisioned</dd></div></dl></section>}<section className="wk-panel"><span className="wc-kicker">NEXT IMPLEMENTATION</span><h2>Planned functions</h2><p>{item.planned}</p>{measurable&&<Link className="wcom-link" href="/admin/workspaces/amity-ai?page=amity-leads" prefetch={false}>Manage existing AMITY enquiries →</Link>}</section></div>
 <p className="wcom-muted">This overview uses aggregate reads only. No duplicate contact records, messages, appointments or clinical data are created.</p></section>;
}
