'use client';
import {useSnapshotRead} from './use-safe-refresh';
import CommandIcon from './command-icons';
import {useEffect,useState,useRef} from 'react';
import Link from 'next/link';
import {templateCatalog,templateDefinition,renderTestTemplate,type ComposerSnapshot,type TestTemplate} from '../../lib/admin/whatsapp-template-catalog';
import type {TestConversation} from '../../lib/admin/whatsapp-register-db';
import {whatsappPageHref} from '../../lib/admin/whatsapp-pages';
import './whatsapp-composer.css';
import {useTestConsent} from './whatsapp-consent';
const secondary='wa-secondary';
const sample='WA-CT-000000000000';
function useComposer(){
 const [data,setData]=useState<ComposerSnapshot|null>(null),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[reload,setReload]=useState(0);
 const lock=useRef(false),mounted=useRef(true);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;}},[]);
 useSnapshotRead(background=>{const ac=new AbortController();if(!background){setData(null);setLoading(true);setError('');}fetch('/api/welmity-admin?module=whatsapp-test-composer',{credentials:'same-origin',cache:'no-store',signal:ac.signal}).then(async r=>{if(!ac.signal.aborted&&(r.status===401||r.status===403)){setData(null);window.dispatchEvent(new Event('ems:denied'));throw Error('Access unavailable.')}if(!r.ok)throw Error();const v=await r.json();if(typeof v.available!=='boolean'||v.deliveryEnabled!==false||!Array.isArray(v.templates)||!Array.isArray(v.drafts))throw Error();if(!ac.signal.aborted)setData(v);}).catch(()=>{if(!background&&!ac.signal.aborted)setError('Test composer unavailable. Refresh to try again.');}).finally(()=>{if(!ac.signal.aborted)setLoading(false);});return()=>ac.abort();},[reload],'whatsapp');
 function refresh(){setNotice('');setReload(n=>n+1);}
 async function change(payload:Record<string,unknown>,message:string){if(lock.current||busy||loading||!data?.available)return;lock.current=true;setBusy(true);setError('');setNotice('');try{const r=await fetch('/api/welmity-admin',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});const v=await r.json();if(!mounted.current)return;if(!r.ok||v.ok!==true){setError(typeof v.error==='string'?v.error:'Request rejected. Refresh before retrying.');return;}setNotice(message);setReload(n=>n+1);}catch{if(mounted.current){setError('Result not confirmed. Refresh before retrying.');setData(null);}}finally{lock.current=false;if(mounted.current)setBusy(false);}}
 return {data,loading,busy,error,notice,refresh,change,disabled:busy||loading||!data?.available};
}
function Feedback({state}:{state:ReturnType<typeof useComposer>}){return <>{state.notice&&<p className="wwa-success" role="status">{state.notice}</p>}{state.error&&<p className="wa-error" role="alert">{state.error}</p>}{state.loading&&<p role="status">Loading test composer…</p>}{state.data?.available===false&&<p role="alert">Apply the reviewed template migration to enable test drafting.</p>}</>}
function Preview({text}:{text:string}){return <div className="wwa-message-preview"><span>TEST PREVIEW · NOT SENT</span><p>{text}</p></div>}
export function WhatsAppTemplates(){
 const s=useComposer();
 const [search,setSearch]=useState(''),[filter,setFilter]=useState('all');
 const rows=templateCatalog.filter(t=>(!search||[t.title,t.category].some(x=>x.toLowerCase().includes(search.toLowerCase().trim())))&&(filter==='all'||s.data?.templates.find(r=>r.template_key===t.key)?.enabled===(filter==='enabled')));
 function toggle(t:TestTemplate){void s.change({action:'whatsapp-test-template-toggle',templateKey:t.template_key,revision:t.revision,enabled:!t.enabled},t.enabled?'Template disabled for new drafts. Existing drafts are preserved.':'Template enabled for test drafts.');}
 return <section className="wc-home wk-overview wcom wwa">
  <div className="wc-page-heading"><div><h1>Message Templates</h1><p>Prepare reusable test templates for the WhatsApp inbox.</p></div></div>
  <div className="wwa-notice">Test catalogue only. Enablement is internal; it does not confirm Twilio or WhatsApp approval.</div>
  <Feedback state={s}/>
  <section className="wk-panel"><div className="wwa-heading-row"><h2>Template catalogue</h2><Link href={whatsappPageHref('whatsapp-test-inbox')} prefetch={false} className="wcom-link">Open test inbox <CommandIcon name="arrow" size={16}/></Link></div><div className="wwa-template-metrics"><div><span>Available presets</span><strong>{templateCatalog.length}</strong></div><div><span>Enabled for drafts</span><strong>{s.data?.available?s.data.templates.filter(t=>t.enabled).length:'—'}</strong></div><div><span>Active test drafts</span><strong>{s.data?.available?s.data.drafts.length:'—'}</strong></div></div><div className="wwa-filters"><label>Search templates<input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search name or category" maxLength={60}/></label><label>Availability<select value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">All presets</option><option value="enabled">Enabled for test drafts</option><option value="disabled">Disabled</option></select></label></div></section>
  <div className="wwa-template-grid">{rows.map(t=>{const row=s.data?.templates.find(r=>r.template_key===t.key);return <article className="wk-panel wwa-template-card" key={t.key}><div className="wwa-heading-row"><div><h2>{t.title}</h2><small>{t.category} · English</small></div><span className={'wwa-status '+(row?.enabled?'wwa-open':'')}>{row?row.enabled?'Test enabled':'Disabled':'Unavailable'}</span></div><Preview text={renderTestTemplate(t.key,sample)??'Preview unavailable.'}/><div className="wwa-heading-row"><small>Provider approval: not verified</small><button type="button" className={row?.enabled?secondary:'wwa-primary'} disabled={s.disabled||!row} onClick={()=>row&&toggle(row)}>{row?.enabled?'Disable':'Enable for test drafts'}</button></div></article>;})}</div>
  {!rows.length&&<p className="wwa-empty">No matching templates.</p>}
  <p className="wcom-muted">Custom template text, translations, provider template submissions and live delivery are not enabled in this phase.</p>
 </section>;
}
export function WhatsAppComposer({conversation,disabled}:{conversation:TestConversation;disabled:boolean}){
 const s=useComposer(),[selected,setSelected]=useState('');
 const consent=useTestConsent();const consentGranted=consent.data?.available===true&&consent.data.contacts.some(c=>c.id===conversation.contact_id&&c.state==='granted');
 const draft=s.data?.drafts.find(d=>d.conversation_id===conversation.id);
 const allowed=s.data?.templates.filter(t=>t.enabled&&templateDefinition(t.template_key))??[];
 const chosen=allowed.find(t=>t.template_key===selected);
 const reference=conversation.contact_reference;
 const preview=chosen?renderTestTemplate(chosen.template_key,reference):null;
 const savedPreview=draft?renderTestTemplate(draft.template_key,draft.contact_reference,draft.template_version):null;
 const active=conversation.status==='open'||conversation.status==='waiting';
 return <section className="wwa-composer" aria-label="Test message composer">
  <div className="wwa-heading-row"><h3>Message composer</h3></div>
  <Feedback state={s}/>
  <div className="wwa-consent-gate">{consent.loading?'Checking test consent…':consentGranted?'Test coordination consent granted.':'Granted test consent required before creating a draft or new simulated delivery.'} <Link href={whatsappPageHref('whatsapp-consent')} className="wcom-link" prefetch={false}>Consent &amp; Privacy <CommandIcon name="arrow" size={16}/></Link> <button type="button" className={secondary} disabled={consent.loading} onClick={consent.refresh}>Check consent</button></div>
  {draft?<><div className="wwa-heading-row"><strong>Saved test draft</strong><span className="wwa-status wwa-closed">Draft only</span></div><Preview text={savedPreview??'Preview unavailable for this template version.'}/><small>{templateDefinition(draft.template_key)?.title??'Unknown template'} · Saved {new Date(draft.created_at).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})} IST</small><div className="wwa-actions"><button type="button" className={secondary} disabled={s.disabled||disabled} onClick={()=>{void s.change({action:'whatsapp-test-draft-discard',draftId:draft.id,conversationId:conversation.id},'Test draft discarded. No message was sent.')}}>Discard draft</button><Link href={whatsappPageHref('whatsapp-history')} className="wcom-link" prefetch={false}>Simulate delivery in History <CommandIcon name="arrow" size={16}/></Link></div></>:s.data?.available?<>{!active||!reference?<p>This conversation is inactive or has no linked test contact. Reopen a linked test conversation to draft.</p>:<>
  <label>Reusable template<select value={selected} disabled={s.disabled||disabled} onChange={e=>setSelected(e.target.value)}><option value="">Choose a test template</option>{allowed.map(t=><option key={t.template_key} value={t.template_key}>{templateDefinition(t.template_key)?.title}</option>)}</select></label>
  {!allowed.length&&<p>No templates enabled. <Link className="wcom-link" href={whatsappPageHref('whatsapp-templates')} prefetch={false}>Manage templates <CommandIcon name="arrow" size={16}/></Link></p>}
  {preview&&<Preview text={preview}/>}
  <div className="wwa-actions"><button type="button" className="wwa-primary" disabled={s.disabled||disabled||!consentGranted||!chosen||!preview} onClick={()=>{if(chosen)void s.change({action:'whatsapp-test-draft-save',conversationId:conversation.id,conversationRevision:conversation.revision,templateKey:chosen.template_key,templateRevision:chosen.revision},'Test draft saved. No message was sent.');}}>Save test draft</button><Link href={whatsappPageHref('whatsapp-templates')} className="wcom-link" prefetch={false}>Templates <CommandIcon name="arrow" size={16}/></Link></div>
  </>}</>:null}
  <small>Delivery disabled. This composer stores template references only, not message content or patient information.</small>
 </section>;
}
