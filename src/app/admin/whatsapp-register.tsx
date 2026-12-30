'use client';
import {useSnapshotRead} from './use-safe-refresh';
import {useEffect,useState} from 'react';
import Link from 'next/link';
import CommandIcon from './command-icons';
import {whatsappPageHref} from '../../lib/admin/whatsapp-pages';
import type {TestCategory,TestConversation,TestRegister,TestStatus} from '../../lib/admin/whatsapp-register-db';
import './whatsapp-workspace.css';
import {WhatsAppComposer} from './whatsapp-composer';
import {WhatsAppInboundThread,useWhatsAppInbound} from './whatsapp-inbound';
const labels:Record<TestStatus,string>={open:'Open',waiting:'Awaiting response',closed:'Closed',archived:'Archived'};
const categories:Record<TestCategory,string>={patient_test:'Patient (test)',partner_test:'Partner (test)',general_test:'General (test)'};
const transitions:Record<TestStatus,TestStatus[]>={open:['waiting','closed'],waiting:['open','closed'],closed:['open','archived'],archived:['closed']};
const time=(v:string)=>new Date(v).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'});
const statusAction=(from:TestStatus,to:TestStatus)=>to==='open'?(from==='waiting'?'Mark open':'Reopen'):to==='waiting'?'Mark waiting':to==='archived'?'Archive':from==='archived'?'Restore':'Close';
const secondary='wa-secondary';
export default function WhatsAppRegister({mode}:{mode:'contacts'|'inbox'}){
 const [data,setData]=useState<TestRegister|null>(null),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState(''),[notice,setNotice]=useState(''),[reload,setReload]=useState(0);
 const [category,setCategory]=useState<TestCategory>('patient_test'),[contactId,setContactId]=useState(''),[filter,setFilter]=useState('all'),[contactFilter,setContactFilter]=useState('all'),[search,setSearch]=useState(''),[selectedId,setSelectedId]=useState('');
 useSnapshotRead(background=>{const ac=new AbortController();if(!background){setLoading(true);setData(null);setError('');}fetch('/api/welmity-admin?module=whatsapp-test-register',{credentials:'same-origin',cache:'no-store',signal:ac.signal}).then(async r=>{if(!ac.signal.aborted&&(r.status===401||r.status===403)){setData(null);window.dispatchEvent(new Event('ems:denied'));throw Error('Access unavailable.')}if(!r.ok)throw Error();const v=await r.json();if(typeof v.available!=='boolean'||!Array.isArray(v.contacts)||!Array.isArray(v.conversations))throw Error();if(!ac.signal.aborted)setData(v);}).catch(()=>{if(!background&&!ac.signal.aborted)setError('Test register unavailable. Refresh to retry.');}).finally(()=>{if(!ac.signal.aborted)setLoading(false);});return()=>ac.abort();},[reload],'whatsapp');
 async function change(payload:Record<string,unknown>,success:string){if(busy||loading||!data?.available)return;setBusy(true);setNotice('');setError('');try{const r=await fetch('/api/welmity-admin',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),cache:'no-store'});const v=await r.json();if(!r.ok||v.ok!==true){setError(typeof v.error==='string'?v.error:'Request rejected. Refresh before retrying.');return;}setNotice(success);if(payload.action==='whatsapp-test-conversation-create'){setSelectedId('');setFilter('all');setSearch('');}setReload(n=>n+1);}catch{setError('Result not confirmed. Refresh before trying again.');setData(null);}finally{setBusy(false);}}
 const inbound=useWhatsAppInbound(mode==='inbox');
 const disabled=busy||loading||!data?.available;
 const all=data?.conversations??[];
 const needle=search.toLowerCase().trim();
 const rows=all.filter(r=>(filter==='all'||r.status===filter)&&(!needle||[r.test_reference,r.contact_reference??''].some(v=>v.toLowerCase().includes(needle))));
 const contacts=(data?.contacts??[]).filter(c=>(contactFilter==='all'||c.category===contactFilter)&&(!needle||c.test_reference.toLowerCase().includes(needle)));
 const selected=rows.find(r=>r.id===selectedId)??rows[0];
 function update(row:TestConversation,status:TestStatus){void change({action:'whatsapp-test-conversation-status',id:row.id,revision:row.revision,status},'Test conversation status updated.');}
 return <section className="wc-home wk-overview wcom wwa">
  <div className="wc-page-heading"><div><h1>{mode==='inbox'?'WhatsApp Inbox':'WhatsApp Contacts'}</h1><p>{mode==='inbox'?'Review conversations and manage their lifecycle.':'Manage generated contact references for workflow testing.'}</p></div></div>
  <div className="wwa-notice"><CommandIcon name="whatsapp" size={20}/><span>Test workspace only. Real contact details and messaging are disabled.</span></div>
  {notice&&<p role="status" className="wwa-success">{notice}</p>}{error&&<p role="alert" className="wa-error">{error}</p>}
  {loading?<p role="status">Loading register…</p>:data?.available===false?<p role="alert">Apply the reviewed test register migration to enable this page.</p>:null}
  {mode==='contacts'?<>
   <div className="wk-panel"><h2>Create test contact</h2><form className="wwa-form-row" onSubmit={e=>{e.preventDefault();void change({action:'whatsapp-test-contact-create',category},'Test contact created.');}}><label>Contact type<select value={category} disabled={disabled} onChange={e=>setCategory(e.target.value as TestCategory)}>{Object.entries(categories).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label><button type="submit" className="wwa-primary" disabled={disabled||(data?.contacts.length??0)>=200}>Create test contact</button></form></div>
   <section className="wk-panel"><div className="wwa-heading-row"><h2>Contacts {data?.available? '('+data.contacts.length+')':''}</h2><Link href={whatsappPageHref('whatsapp-test-inbox')} prefetch={false} className="wcom-link">Open test inbox <CommandIcon name="arrow" size={16}/></Link></div><div className="wwa-filters"><label>Search references<input value={search} onChange={e=>setSearch(e.target.value)} maxLength={36} placeholder="WA-CT…"/></label><label>Contact type<select value={contactFilter} onChange={e=>setContactFilter(e.target.value)}><option value="all">All types</option>{Object.entries(categories).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label></div>
    {data?.available&&(!contacts.length?<p className="wwa-empty">No matching test contacts.</p>:<div className="wwa-table-wrap"><table className="wwa-table"><thead><tr><th>Contact reference</th><th>Type</th><th>Conversations</th><th>Created (IST)</th></tr></thead><tbody>{contacts.map(c=><tr key={c.id}><td><strong>{c.test_reference}</strong></td><td>{categories[c.category]}</td><td>{all.filter(r=>r.contact_id===c.id).length}</td><td>{time(c.created_at)}</td></tr>)}</tbody></table></div>)}
   </section>
  </>:<>
   <section className="wk-panel"><div className="wwa-heading-row"><h2>Open test conversation</h2><Link href={whatsappPageHref('whatsapp-contacts')} prefetch={false} className="wcom-link">Manage contacts <CommandIcon name="arrow" size={16}/></Link></div><form className="wwa-form-row" onSubmit={e=>{e.preventDefault();void change({action:'whatsapp-test-conversation-create',contactId},'Test conversation opened.');}}><label>Test contact<select value={contactId} disabled={disabled} onChange={e=>setContactId(e.target.value)}><option value="">Select a contact</option>{data?.contacts.map(c=><option key={c.id} value={c.id}>{c.test_reference} · {categories[c.category]}</option>)}</select></label><button type="submit" className="wwa-primary" disabled={disabled||!contactId||!data?.contacts.some(c=>c.id===contactId)}>Open conversation</button></form></section>
   <div className="wwa-inbox">
    <section className="wwa-thread-list" aria-label="Conversation list"><div className="wwa-thread-controls"><h2>Conversations {data?.available?'('+all.length+')':''}</h2><label>Search<input value={search} onChange={e=>setSearch(e.target.value)} maxLength={36} placeholder="Search conversation or contact"/></label><label>Status<select value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">All conversations</option>{Object.entries(labels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label></div>
    {data?.available&&!rows.length&&<p className="wwa-empty">No matching test conversations.</p>}{rows.map(row=><button type="button" key={row.id} className={'wwa-thread'+(selected?.id===row.id?' wwa-thread-active':'')} aria-pressed={selected?.id===row.id} onClick={()=>setSelectedId(row.id)}><span className="wwa-thread-icon"><CommandIcon name="whatsapp" size={20}/></span><span className="wwa-thread-info"><strong>{row.test_reference}</strong><small>{row.contact_reference??'Legacy test record'}</small><small>{time(row.updated_at)}</small>{!!inbound.data?.events.some(e=>e.conversation_id===row.id&&!e.read_at)&&<span className="wwa-thread-unread">{inbound.data.events.filter(e=>e.conversation_id===row.id&&!e.read_at).length} unread</span>}</span><span className={'wwa-status wwa-'+row.status}>{labels[row.status]}</span></button>)}
    </section>
    <section className="wwa-thread-detail" aria-label="Selected conversation">
     {selected?<><header><div><h2>{selected.test_reference}</h2><p>{selected.contact_reference??'Legacy test record'}</p></div><span className={'wwa-status wwa-'+selected.status}>{labels[selected.status]}</span></header><div className="wwa-detail-body"><WhatsAppInboundThread key={selected.id} conversation={selected} state={inbound} disabled={disabled}/><dl className="wwa-detail-meta"><div><dt>Last updated (IST)</dt><dd>{time(selected.updated_at)}</dd></div><div><dt>Contact type</dt><dd>{(data?.contacts.find(c=>c.id===selected.contact_id)?categories[data.contacts.find(c=>c.id===selected.contact_id)!.category]:'Not linked')}</dd></div></dl></div><WhatsAppComposer key={selected.id} conversation={selected} disabled={disabled}/><footer><strong>Conversation actions</strong><div className="wwa-actions">{(transitions[selected.status]??[]).map(s=><button className={secondary} type="button" key={s} disabled={disabled} onClick={()=>update(selected,s)}>{statusAction(selected.status,s)}</button>)}</div><small>Archive preserves this test record.</small></footer></>:<div className="wwa-detail-empty"><CommandIcon name="whatsapp" size={34}/><h3>Select a conversation</h3><p>Choose a thread from the list or open a test conversation above.</p></div>}
    </section>
   </div>
  </>}
 </section>;
}
