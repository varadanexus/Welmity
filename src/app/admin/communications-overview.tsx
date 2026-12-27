'use client';
import Link from 'next/link';
import {useEffect,useState} from 'react';
import useSafeRefresh from './use-safe-refresh';
import CommandIcon from './command-icons';
import WhatsAppReadiness from './whatsapp-readiness';
import {communicationWorkspaces,type CommunicationCounts} from '../../lib/admin/communications-foundation';
import './communications-foundation.css';
export default function CommunicationsOverview({workspace,delegated=false,leadPage='leads-all'}:{workspace:string;delegated?:boolean;leadPage?:string}){
 const item=communicationWorkspaces.find(w=>w.id===workspace);
 const measurable=!!item?.metrics.length;
 const [data,setData]=useState<Partial<CommunicationCounts>|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(measurable),[reload,setReload]=useState(0),[at,setAt]=useState('');
 const scope=JSON.stringify([workspace,delegated,reload]);
 async function read(mayApply:()=>boolean,signal:AbortSignal){
  try{
   const r=await fetch('/api/welmity-admin?module='+(delegated?workspace:'communications-foundation'),
    {cache:'no-store',credentials:'same-origin',signal});
   if(signal.aborted||!mayApply())return;
   if(r.status===401){window.location.replace('/admin?sessionExpired=1');return;}
   if(r.status===403||r.status===404){setData(null);setError('');return;}
   if(!r.ok)throw Error();
   const body=await r.json();
   if(signal.aborted||!mayApply())return;
   if(!body.counts||typeof body.counts!=='object')throw Error();
   setData(body.counts);setAt(new Date().toISOString());setError('');
  }catch{if(mayApply()&&!signal.aborted){setData(null);setError('Could not refresh metrics.');}}
  finally{if(mayApply()&&!signal.aborted)setLoading(false);}
 }
 useEffect(()=>{
  if(!measurable)return;
  const ac=new AbortController();
  setLoading(true);setError('');setData(null);
  void read(()=>!ac.signal.aborted,ac.signal);
  return()=>ac.abort();
 },[measurable,scope]);
 useSafeRefresh(read,measurable&&!loading,scope);
 const definitions:readonly (readonly [string,keyof CommunicationCounts])[]=item?.metrics??[];
 const visible=definitions.filter(([,key])=>typeof data?.[key]==='number');
 if(!item)return null;
 return <section className="wc-home wk-overview wcom"><div className="wc-page-heading"><div><span className="wc-kicker">WELMITY · COMMUNICATIONS</span><h1>{item.title} Dashboard</h1><p>{item.description}</p></div>{(loading||visible.length>0||!!error)&&<button className="wa-secondary" disabled={loading} onClick={()=>setReload(n=>n+1)}>Refresh KPIs</button>}</div>
 <div className="wk-hero"><div><span className="wc-kicker">{delegated?'AUTHORIZED LEADS':'PHASE 2.8.1 · OWNER FOUNDATION'}</span><h2>{item.title}</h2><p>Independent workspace · shared communication architecture.</p></div><div className="wk-hero-date"><span>CHANNEL STATUS</span><strong>Not activated</strong><small>No provider calls</small></div></div>
 <div className="wcom-banner"><CommandIcon name={item.id} size={23}/><div><strong>Foundation only</strong><p>Outbound delivery, channel synchronization and new contact collection are not enabled by this release. Existing AMITY settings are unchanged.</p></div></div>
 {visible.length>0&&<div className="wc-section-heading"><h2>Key performance indicators</h2><span>{measurable?'Existing AMITY records':'Awaiting operational integration'}</span></div>}
 {error&&<p role="alert" className="wa-error">{error}</p>}
  {visible.length>0?<><div className="wk-kpis">{visible.map(([label,key])=><article className="wk-kpi" key={key}><div className="wk-kpi-top"><span>{label}</span><span className="wk-icon"><CommandIcon name={item.id} size={20}/></span></div><strong>{data?.[key]?.toLocaleString('en-IN')}</strong><p>Non-expired AMITY callback requests</p></article>)}</div><p className="wcom-muted">{at&&!loading&&!error?'Snapshot: '+new Date(at).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})+' IST. ':''}Requests are not verified contacts, delivered messages or completed calls. Follow-up dates use IST.</p></>:null}
 <div className="wk-panels">{workspace==='whatsapp'?<WhatsAppReadiness/>:<section className="wk-panel"><span className="wc-kicker">READINESS</span><h2>Channel configuration</h2><dl className="wcom-readiness"><div><dt>Workspace access</dt><dd>{delegated?'Scoped records':'Owner only'}</dd></div><div><dt>Provider delivery</dt><dd>Disabled / not implemented</dd></div><div><dt>New operational storage</dt><dd>Not yet provisioned</dd></div></dl></section>}<section className="wk-panel"><span className="wc-kicker">NEXT IMPLEMENTATION</span><h2>Planned functions</h2><p>{item.planned}</p>{visible.length>0&&<Link className="wcom-link" href={'/admin/workspaces/leads?page='+leadPage} prefetch={false}>Manage existing AMITY enquiries →</Link>}</section></div>
 <p className="wcom-muted">This overview uses aggregate reads only. No duplicate contact records, messages, appointments or clinical data are created.</p></section>;
}
