'use client';
import {useEffect,useState} from 'react';
import Link from 'next/link';
import CommandIcon from './command-icons';
import WhatsAppReadiness from './whatsapp-readiness';
import WhatsAppProviderProbe from './whatsapp-provider-probe';
import WhatsAppRegister from './whatsapp-register';
import AssignedInbox from './whatsapp-assigned/assigned-inbox';
import WhatsAppLiveInbox from './whatsapp-live-inbox';
import WhatsAppLiveDirectory from './whatsapp-live-directory';
import WhatsAppLiveTemplates from './whatsapp-live-templates';
import type {CommandActor} from './command-navigation';
import Campaigns from './whatsapp-campaigns';
import {WhatsAppTemplates} from './whatsapp-composer';
import {useWhatsAppInbound} from './whatsapp-inbound';
import WhatsAppHistory from './whatsapp-history';
import WhatsAppConsent from './whatsapp-consent';
import WhatsAppOperations from './whatsapp-operations';
import WhatsAppOperationalRecipients from './whatsapp-recipients';
import type {DeliveryCounts} from '../../lib/admin/whatsapp-history-types';
import type {ComposerSnapshot} from '../../lib/admin/whatsapp-template-catalog';
import {whatsappPages,whatsappPageHref,whatsappPage} from '../../lib/admin/whatsapp-pages';
import './whatsapp-workspace.css';
import type {WhatsAppSnapshot} from '../../lib/admin/whatsapp-dashboard-db';
import './communications-foundation.css';
import Summary from './whatsapp-summary';
const fmt=(n:number|undefined)=>typeof n==='number'?n.toLocaleString('en-IN'):'—';
const cards=[['Total conversations','total'],['Open','open'],['Awaiting response','waiting'],['Closed','closed'],['Archived','archived']] as const;
const statusLabels={open:'Open',waiting:'Awaiting response',closed:'Closed',archived:'Archived'};
function WhatsAppOverview(){
 const inbound=useWhatsAppInbound(true);
 const [delivery,setDelivery]=useState<DeliveryCounts|null>(null);
 const [composer,setComposer]=useState<ComposerSnapshot|null>(null);
 const [data,setData]=useState<WhatsAppSnapshot|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(true),[reload,setReload]=useState(0),[at,setAt]=useState('');
 useEffect(()=>{
  const ac=new AbortController();setData(null);setError('');setLoading(true);
  fetch('/api/welmity-admin?module=whatsapp-dashboard',{credentials:'same-origin',cache:'no-store',signal:ac.signal})
   .then(async r=>{if(!r.ok)throw Error('Authorized dashboard unavailable.');const v=await r.json();
    if(typeof v.available!=='boolean'||typeof v.callbackOpen!=='number'||v.operationsEnabled!==false||!Array.isArray(v.recent)||(v.available?(!v.counts||cards.some(([,k])=>typeof v.counts[k]!=='number')):v.counts!==null))throw Error('Invalid dashboard snapshot.');
    if(!ac.signal.aborted){setData(v);setAt(new Date().toISOString());}
   }).catch(()=>{if(!ac.signal.aborted)setError('Dashboard unavailable. Refresh to try again.');})
   .finally(()=>{if(!ac.signal.aborted)setLoading(false);});return()=>ac.abort();
 },[reload]);
 useEffect(()=>{const ac=new AbortController();setComposer(null);fetch('/api/welmity-admin?module=whatsapp-test-composer',{credentials:'same-origin',cache:'no-store',signal:ac.signal}).then(async r=>{if(!r.ok)throw Error();const v=await r.json();if(!ac.signal.aborted&&v.available===true&&v.deliveryEnabled===false&&Array.isArray(v.templates)&&Array.isArray(v.drafts))setComposer(v);}).catch(()=>{});return()=>ac.abort();},[reload]);
 useEffect(()=>{const ac=new AbortController();setDelivery(null);fetch('/api/welmity-admin?module=whatsapp-test-delivery-counts',{credentials:'same-origin',cache:'no-store',signal:ac.signal}).then(async r=>{if(!r.ok)throw Error();const v=await r.json();if(!ac.signal.aborted&&v.available===true&&v.liveDeliveryEnabled===false&&v.counts)setDelivery(v.counts);}).catch(()=>{});return()=>ac.abort();},[reload]);
 return <section className="wc-home wk-overview wcom">
  <div className="wc-page-heading"><div><span className="wc-kicker">WELMITY · COMMUNICATIONS</span><h1>WhatsApp Dashboard</h1><p>Conversation tracking and callback coordination.</p></div><button type="button" className="wa-secondary" disabled={loading} onClick={()=>{setReload(n=>n+1);inbound.refresh();}}>Refresh KPIs</button></div>
   <Summary key={reload}/>
   <div className="wk-hero"><div><span className="wc-kicker">WHATSAPP</span><h2>Conversation operations</h2><p>Owner-only synthetic workspace.</p></div><div className="wk-hero-date"><span>SYNTHETIC WORKSPACE</span><strong>No live delivery here</strong><Link href={whatsappPageHref('whatsapp-operations')}>See production status <CommandIcon name="arrow" size={16}/></Link></div></div>
  {error&&<p role="alert" className="wa-error">{error}</p>}
  {!loading&&!error&&data?.available===false&&<div className="wcom-banner"><CommandIcon name="whatsapp" size={23}/><div><strong>Conversation register not provisioned</strong><p>Apply the reviewed database migration before conversation KPIs become available. No unavailable result is counted as zero.</p></div></div>}
  <div className="wc-section-heading"><h2>Conversation indicators</h2><span>Synthetic register</span></div>
  <div className="wk-kpis">{cards.map(([label,key])=><article key={key} className="wk-kpi"><div className="wk-kpi-top"><span>{label}</span><span className="wk-icon"><CommandIcon name="whatsapp" size={20}/></span></div><strong>{loading?'…':fmt(data?.counts?.[key])}</strong></article>)}<article className="wk-kpi"><div className="wk-kpi-top"><span>Open AMITY WhatsApp callbacks</span><span className="wk-icon"><CommandIcon name="whatsapp" size={20}/></span></div><strong>{loading?'…':fmt(data?.callbackOpen)}</strong><p>Existing non-expired enquiries, not delivered messages</p></article><article className="wk-kpi"><div className="wk-kpi-top"><span>Enabled test templates</span><span className="wk-icon"><CommandIcon name="whatsapp-templates" size={20}/></span></div><strong>{fmt(composer?.templates.filter(t=>t.enabled).length)}</strong><p>Internal test enablement only</p></article><article className="wk-kpi"><div className="wk-kpi-top"><span>Saved test drafts</span><span className="wk-icon"><CommandIcon name="whatsapp-history" size={20}/></span></div><strong>{fmt(composer?.drafts.length)}</strong><p>Not sent or scheduled</p></article><article className="wk-kpi"><div className="wk-kpi-top"><span>Simulated inbound events</span><span className="wk-icon"><CommandIcon name="whatsapp-inbox" size={20}/></span></div><strong>{fmt(inbound.data?.total??undefined)}</strong><p>Test fixtures only</p></article><article className="wk-kpi"><div className="wk-kpi-top"><span>Unread test events</span><span className="wk-icon"><CommandIcon name="whatsapp-inbox" size={20}/></span></div><strong>{fmt(inbound.data?.unread??undefined)}</strong><p>Internal EMS read state</p></article><article className="wk-kpi"><div className="wk-kpi-top"><span>Outbound simulations</span><span className="wk-icon"><CommandIcon name="whatsapp-history" size={20}/></span></div><strong>{fmt(delivery?.total)}</strong><p>Never sent to provider</p></article><article className="wk-kpi"><div className="wk-kpi-top"><span>Simulated delivered / read</span><span className="wk-icon"><CommandIcon name="whatsapp-history" size={20}/></span></div><strong>{fmt(delivery?delivery.delivered+delivery.read:undefined)}</strong><p>Test lifecycle results only</p></article></div>
  <div className="wk-panels"><section className="wk-panel"><h2>Conversation status</h2>{cards.slice(1).map(([label,key])=><div key={key} style={{display:'grid',gridTemplateColumns:'minmax(110px,1fr) 2fr 48px',gap:10,alignItems:'center',margin:'12px 0'}}><span>{label}</span><div role="presentation" style={{height:9,borderRadius:6,background:'#e4ecef',overflow:'hidden'}}><div style={{height:'100%',background:'#087f83',width:(data?.counts?.total?Math.min(100,data.counts[key]/data.counts.total*100):0)+'%'}}/></div><strong style={{textAlign:'right'}}>{loading?'…':fmt(data?.counts?.[key])}</strong></div>)}<p className="wcom-muted">Counts are mutually exclusive current conversation statuses.</p></section>
   <section className="wk-panel"><h2>AMITY callback coordination</h2><p>Review existing callback requests without creating duplicate contact records.</p><Link className="wcom-link" href="/admin/workspaces/leads?page=leads-all" prefetch={false}>Manage AMITY enquiries <CommandIcon name="arrow" size={16}/></Link><h3>Production messaging</h3><Link className="wcom-link" href={whatsappPageHref('whatsapp-operations')}>View live messaging and verified activity <CommandIcon name="arrow" size={16}/></Link></section></div>
   <div className="wwa-links" aria-label="WhatsApp workspace pages">{whatsappPages.map(p=><Link key={p.id} href={whatsappPageHref(p.id)} prefetch={false} className="wwa-link-card"><span className="wwa-link-title"><span className="wwa-thread-icon"><CommandIcon name={p.id} size={20}/></span><strong>{p.label}</strong></span><p>{p.description}</p></Link>)}</div>
  <section className="wk-panel"><div className="wwa-heading-row"><h2>Recent test conversations</h2><Link href={whatsappPageHref('whatsapp-test-inbox')} prefetch={false} className="wcom-link">Open test inbox <CommandIcon name="arrow" size={16}/></Link></div>
   {loading?<p>Loading…</p>:!data?.available?<p>Conversation register unavailable.</p>:data.recent.length===0?<p>No synthetic conversations recorded.</p>:<div style={{overflowX:'auto'}}><table style={{width:'100%',borderCollapse:'collapse',textAlign:'left'}}><thead><tr><th>Reference</th><th>Status</th><th>Updated (IST)</th></tr></thead><tbody>{data.recent.map(row=><tr key={row.test_reference}><td style={{padding:'10px 6px'}}>{row.test_reference}</td><td>{statusLabels[row.status]??row.status}</td><td>{new Date(row.updated_at).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})}</td></tr>)}</tbody></table></div>}
  </section>
  {at&&!loading&&!error&&<p className="wcom-muted">Snapshot: {new Date(at).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})} IST</p>}
 </section>;
}

import {DailyControls} from './whatsapp-assigned/daily-controls';
export default function WhatsAppDashboard({page='',actor}:{page?:string;actor:CommandActor}){
 if(!page)return <WhatsAppOverview/>;
 if(!actor.is_owner&&(page==='whatsapp-inbox'||page==='whatsapp-live-contacts')&&!actor.whatsapp_staff_read)return <section className="wc-home"><h1>WhatsApp · {page==='whatsapp-inbox'?'Inbox':'Contacts'}</h1><div className="wc-empty" role="status"><h2>Staff read access is not ready</h2><p>Your role includes this page. Ask the Owner to check the staff-read deployment switch, inbox and real-contact controls, and the current role’s assigned-read plan and release revision. Refresh after access is confirmed. Sending is a separate release.</p></div></section>;
 if(page==='whatsapp-inbox')return actor.is_owner?<WhatsAppLiveInbox/>:<AssignedInbox embedded staff={actor}/>;
 if(!actor.is_owner&&['whatsapp-operations','whatsapp-live-templates','whatsapp-live-contacts'].includes(page))return <DailyControls key={page} page={page} staff={actor}/>;
 if(page==='whatsapp-live-contacts')return <WhatsAppLiveDirectory/>;
 if(page==='whatsapp-live-templates')return <WhatsAppLiveTemplates/>;
 if(page==='whatsapp-campaigns')return <Campaigns actor={actor}/>;
 if(page==='whatsapp-test-inbox')return <WhatsAppRegister mode="inbox"/>;
 if(page==='whatsapp-contacts')return <WhatsAppRegister mode="contacts"/>;
 if(page==='whatsapp-templates')return <WhatsAppTemplates/>;
 if(page==='whatsapp-history')return <WhatsAppHistory/>;
 if(page==='whatsapp-consent')return <WhatsAppConsent/>;
 if(page==='whatsapp-operations')return <WhatsAppOperations/>;
 if(page==='whatsapp-recipients')return <WhatsAppOperationalRecipients/>;
 const item=whatsappPage(page);
 if(!item)return <section className="wc-home"><p role="alert">Workspace page unavailable.</p></section>;
 return <section className="wc-home wk-overview wcom wwa">
  <div className="wc-page-heading"><div><h1>{item.title}</h1><p>{item.description}</p></div><Link href={whatsappPageHref('')} prefetch={false} className="wcom-link"><CommandIcon name="wa-back" size={16}/> Dashboard</Link></div>
   {page==='whatsapp-settings'?<><WhatsAppReadiness/><WhatsAppProviderProbe/><section className="wk-panel"><h2>Operational boundaries</h2><p>These diagnostics are separate from production controls and authentication OTP.</p><Link href={whatsappPageHref('whatsapp-operations')}>View production messaging status <CommandIcon name="arrow" size={16}/></Link></section></>:<section className="wk-panel wwa-disabled-panel"><span className="wwa-thread-icon"><CommandIcon name={item.id} size={22}/></span><h2>{page==='whatsapp-templates'?'Template management not enabled':'Message history not available'}</h2><p>{page==='whatsapp-templates'?'Composer and reusable test templates are planned for the next phase. No external template approval has been checked.':'Live delivery history is not available. Synthetic incoming events can be reviewed in the test inbox; they are not verified provider messages or read receipts.'}</p><Link href={whatsappPageHref('whatsapp-test-inbox')} prefetch={false} className="wcom-link">Open test inbox <CommandIcon name="arrow" size={16}/></Link></section>}
 </section>;
}
