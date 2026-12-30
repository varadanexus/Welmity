'use client';
import {useSnapshotRead} from './use-safe-refresh';
import {useEffect,useState,type FormEvent} from 'react';
import Link from 'next/link';

import {emailPage,emailMetrics,validateEmailDraft,validateEmailAccount,type EmailItem,type EmailDraft,type EmailAccount,type AccountDraft,type EmailCounts} from '../../lib/admin/email-workspace';
import './email-workspace.css';
import {permitsCommunication,type CommunicationAction} from '../../lib/admin/communication-access';
import {sections,type Section} from '../../lib/admin/outbound';
import dynamic from 'next/dynamic';
const Outbound=dynamic(()=>import('./outbound'),{loading:()=><p role="status">Loading email tools…</p>});
import type {CommandActor} from './command-navigation';
import {MailboxPicker,MailFolders,MailHistory,MailSettings} from './mail-tools';
import ZohoConnectionPanel from './zoho-connection-panel';
import ZohoMailViewer from './zoho-mail-viewer';
import ZohoSendPanel,{type SendSeed} from './zoho-send-panel';
type Data={counts:Partial<EmailCounts>|null;rows:EmailItem[];accounts:EmailAccount[];total:number;available:boolean;templates?:Pick<EmailItem,'id'|'subject'|'body'>[]};
type Contact={key:string;name:string;email:string;organization:string|null};
async function post(body:object,signal?:AbortSignal){const r=await fetch('/api/welmity-admin',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal});if(r.status===401){window.location.replace('/admin?sessionExpired=1');throw Object.assign(Error('Session expired.'),{status:401});}const v=await r.json();if(!r.ok)throw Object.assign(Error(v.error??'Request unavailable.'),{status:r.status});return v;}
const date=(v:string|null)=>v?new Date(v).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'}):'—';
const baseDraft=(kind:EmailDraft['kind'],mailboxId:string|null):EmailDraft=>({id:crypto.randomUUID(),revision:null,kind,mailboxId:kind==='template'?null:mailboxId,recipient:'',subject:'',body:'',state:'draft',plannedAt:null,starred:false});
const toDraft=(r:EmailItem):EmailDraft=>({id:r.id,revision:r.revision,kind:r.kind,mailboxId:r.mailbox_id,recipient:r.recipient,subject:r.subject,body:r.body,state:r.state,plannedAt:r.planned_at?new Date(r.planned_at).toISOString():null,starred:r.starred});
function istInput(v:string|null){return v?new Date(Date.parse(v)+19800000).toISOString().slice(0,16):'';}
type DeskRow=Pick<EmailItem,'id'|'revision'|'subject'|'body'|'recipient'|'expires_at'>;
type DeskData={rows?:DeskRow[];account?:EmailAccount;mailbox:string};
type Report={action:string;n:number};
type MailData=Data&{mailbox?:string;reports?:Report[]};
function adaptDesk(v:DeskData,mode:string,offset:number):MailData{
 const rows=v.rows??[];
 return {mailbox:v.mailbox,counts:null,available:true,total:rows.length,accounts:v.account?[v.account]:[],rows:rows.slice(offset,offset+50).map(r=>({...r,kind:'draft',mailbox_id:v.mailbox,state:mode==='drafts'?'draft':'archived',starred:false,planned_at:null,updated_at:''}))};
}
import MailDesk from './mail-desk';
export default function EmailWorkspace({page,staff}:{page:string;staff?:CommandActor}){
 if(Object.hasOwn(sections,page))return <Outbound scope={staff?.id||'owner'} key={page} page={page as Section}/>;
 return <MailDesk page={page} staff={staff} management={<MailPage key={page} page={page} staff={staff}/>}/>;
}
function MailPage({page,staff}:{page:string;staff?:CommandActor}){
 const allowed=(key:CommunicationAction)=>!staff||permitsCommunication(staff,key);
 const item=emailPage(page),mode=item?.mode??'overview',module=page||'email-overview';
 const [data,setData]=useState<MailData|null>(null),[loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[reload,setReload]=useState(0),[q,setQ]=useState(''),[search,setSearch]=useState(''),[offset,setOffset]=useState(0),[draft,setDraft]=useState<EmailDraft|null>(null),[account,setAccount]=useState<AccountDraft|null>(null),[contactQuery,setContactQuery]=useState(''),[contacts,setContacts]=useState<Contact[]>([]),[contactBusy,setContactBusy]=useState(false);
 const [seed,compose]=useState<SendSeed|null>(null);
 const scoped=!!staff&&mode!=='templates';
 useSnapshotRead(silent=>{if(['inbox','sent','delivery','settings'].includes(mode)||!staff&&mode==='accounts')return;const ac=new AbortController();if(!silent)setLoading(true);if(!silent)setError('');if(!silent)setData(null);
  async function read():Promise<MailData|null>{
   const empty={counts:null,rows:[],accounts:[],available:true,total:0};

   if(!scoped)return post({action:'email-query',query:{module,query:search,offset}},ac.signal);
   if(mode==='overview'){const v=await post({action:'workspace-summary',op:'mail_counts'},ac.signal);return {...empty,counts:v.values}}
   if(mode==='accounts'&&!allowed('email-accounts.view')||!['accounts','drafts','trash','archive'].includes(mode))return null;
   return adaptDesk(await post({action:'email-desk',op:mode,search},ac.signal),mode,offset);
  }
  void read().then(v=>{if(!ac.signal.aborted)setData(v)}).catch(e=>{if(silent)return;if(!ac.signal.aborted)setError(e.message)}).finally(()=>{if(!ac.signal.aborted)setLoading(false)});return()=>ac.abort();
 },[module,mode,search,offset,reload,scoped,staff],'mail',!saving);
 const active=(data?.accounts??[]).filter(a=>a.active),editing=!!draft||!!account;
 const refresh=()=>setReload(n=>n+1);
 async function change(body:object){setSaving(true);setError('');setNotice('');try{await post(body);setDraft(null);setAccount(null);setContacts([]);setNotice('Saved.');refresh();}catch(e){if(staff&&[401,403,404,409].includes((e as {status:number}).status)){setDraft(null);setAccount(null);setData(null);setContacts([])}setError((e as Error).message);}finally{setSaving(false);}}
 function desk(op:string,fields:object){if(!scoped||!data?.mailbox||saving)return;void change({action:'email-desk',op,mailbox:data.mailbox,...fields})}
 function save(e:FormEvent){e.preventDefault();if(!draft||saving||!editable)return;if(!validateEmailDraft(draft)){setError('Check the subject, sender, recipient and planned date.');return;}if(scoped){const {id,revision,recipient,subject,body}=draft;return desk('save',{id,revision,recipient,subject,body})}void change({action:staff?'email-template-save':'email-item-save',item:draft});}
 function saveAccount(e:FormEvent){e.preventDefault();if(!account||saving)return;if(!validateEmailAccount(account)){setError('Enter a valid WELMITY or Varada Nexus address and mailbox label.');return;}if(scoped){const saved=data?.accounts.find(a=>a.id===account.id);if(!saved)return;const changes=(['label','signature'] as const).filter(k=>saved[k]!==account[k]&&allowed(`email-accounts.${k}`));if(!changes.length)return;return desk(changes.length===2?'details':changes[0],{revision:account.revision,value:changes.length===2?{label:account.label,signature:account.signature}:account[changes[0]]})}void change({action:'email-account-save',account});}
 async function findContacts(){if(contactBusy||!contactQuery.trim())return;setContactBusy(true);setError('');setContacts([]);try{const vs=await Promise.all(['directory-business','directory-referrals'].map(module=>post({action:'directory-query',query:{module,query:contactQuery.trim(),offset:0}})));const rows=vs.flatMap(v=>v.rows??[]).filter(r=>r.source==='standalone'&&r.status==='active'&&r.consent==='coordination'&&r.method==='email'&&r.email);setContacts(rows.slice(0,20));if(!rows.length)setNotice('No matching business contacts with recorded email coordination permission.');}catch(e){setError((e as Error).message);}finally{setContactBusy(false);}}
 const set=(patch:Partial<EmailDraft>)=>setDraft(d=>d?{...d,...patch}:null);
 const add=()=>{setError('');setNotice('');setContacts([]);setContactQuery('');setDraft(baseDraft(mode==='templates'?'template':'draft',data?.mailbox??active[0]?.id??null));};
 if(mode==='inbox'||mode==='sent')return <section className="wc-home wem zmail-workspace"><ZohoMailViewer key={mode} folder={mode} staff={staff}/></section>;
 const editable=!staff|| (scoped?mode==='drafts'&&allowed(draft?.revision===null?'email-drafts.create':'email-drafts.edit'):allowed(draft?.revision===null?'email-templates.create':'email-templates.edit'));
 const accountEdit=allowed('email-accounts.label')||allowed('email-accounts.signature');
 if(mode==='accounts'&&!staff)return <ZohoConnectionPanel/>;
 if(mode==='delivery')return <MailHistory/>;
 if(mode==='settings')return <MailSettings owner={!staff}/>;
 const schedule=allowed('email-scheduled.send')&&allowed('email-compose.send');
 return <section className="wc-home wk-overview wem"><div className="wc-page-heading"><div><span className="wc-kicker">WELMITY MAIL</span><h1>{mode==='overview'?'Email':item?.title}</h1></div></div>
 {mode==='scheduled'&&<><MailHistory key={reload} scheduled/>{schedule&&<ZohoSendPanel scheduleAllowed startScheduled/>}</>}
 {(mode==='archive'||mode==='trash'||mode==='starred')&&<MailFolders key={reload} mode={mode} staff={staff}/>}
 {error&&<p className="wa-error" role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}{loading&&<p role="status">Loading…</p>}
 {mode==='compose'&&allowed('email-compose.send')&&<ZohoSendPanel scheduleAllowed={schedule}/>}
 {seed&&<div className="zsend-overlay"><ZohoSendPanel seed={seed} scheduleAllowed={schedule} onClose={()=>compose(null)} onAccepted={()=>{setNotice('Zoho accepted the submission. The saved copy remains in Drafts.');setDraft(null);refresh()}}/></div>}
 {mode==='overview'&&<><div className="wk-panels">{allowed('email-inbox.view')&&<Link className="wk-panel" href="/admin/workspaces/email?page=email-inbox">Open Inbox →</Link>}{allowed('email-compose.send')&&<Link className="wk-panel" href="/admin/workspaces/email?page=email-compose">Compose →</Link>}{allowed('email-accounts.view')&&<Link className="wk-panel" href="/admin/workspaces/email?page=email-accounts">Email accounts →</Link>}</div><div className="wk-kpis">{emailMetrics.filter(([,k])=>typeof data?.counts?.[k]==='number').map(([label,k])=><article className="wk-kpi" key={k}><span>{label}</span><strong>{data?.counts?.[k]}</strong></article>)}</div></>}
 {mode==='accounts'&&data?.accounts.map(a=><article className="wk-panel" key={a.id}><h2>{a.label}</h2><p>{a.address}</p><p>{a.signature}</p>{accountEdit&&!('locked' in a&&a.locked===true)&&<button onClick={()=>setAccount({...a})}>Edit details</button>}</article>)}
 {account&&<form className="wem-form" onSubmit={saveAccount}><label>Display name<input disabled={!allowed('email-accounts.label')} maxLength={100} required value={account.label} onChange={e=>setAccount({...account,label:e.target.value})}/></label><label>Signature<textarea disabled={!allowed('email-accounts.signature')} maxLength={1000} value={account.signature} onChange={e=>setAccount({...account,signature:e.target.value})}/></label><button disabled={saving}>Save</button><button type="button" onClick={()=>setAccount(null)}>Cancel</button></form>}
 {data&&data.available&&['compose','drafts','scheduled','starred','archive','trash','templates'].includes(mode)&&!loading&&<article className="wa-panel wem-panel"><div className="wem-toolbar"><h2>{mode==='templates'?'Business templates':mode==='scheduled'?'Unsubmitted plans':'Saved drafts'}</h2>{allowed(scoped?'email-drafts.create':'email-templates.create')&&['compose','drafts','templates'].includes(mode)&&<button className="wa-primary" disabled={editing||saving||mode!=='templates'&&!active.length&&!data.mailbox} onClick={add}>{mode==='templates'?'New template':'New draft'}</button>}</div>{mode==='compose'&&!active.length&&!staff&&<p>Register an active <Link href="/admin/workspaces/email?page=email-accounts">mailbox</Link> first.</p>}
 <form className="wem-toolbar" onSubmit={e=>{e.preventDefault();setOffset(0);setSearch(q);}}>{(!scoped||allowed('email-drafts.search'))&&<><label>Search subject or recipient<input value={q} maxLength={120} disabled={editing||saving} onChange={e=>setQ(e.target.value)}/></label><button className="wa-secondary" disabled={editing||saving}>Search</button></>}<span>{data.total} records{scoped&&data.total===500?' (first 500)':''}</span></form>
 <div className="wa-table-scroll"><table><thead><tr><th>Subject</th><th>Recipient</th><th>State</th>{!scoped&&<th>Planned (IST)</th>}<th>{scoped?'Expires':'Updated'} (IST)</th><th>Action</th></tr></thead><tbody>{data.rows.map(r=><tr key={r.id}><td>{r.starred?'★ ':''}{r.subject}</td><td>{r.recipient||'—'}</td><td>{mode==='trash'?'Trash':r.state==='planned'?'Unsubmitted':r.state}</td>{!scoped&&<td>{date(r.planned_at)}</td>}<td>{date(scoped?r.expires_at:r.updated_at)}</td><td><button className="wa-secondary" disabled={saving||editing} onClick={()=>setDraft(toDraft(r))}>{r.state==='archived'||!allowed(scoped?'email-drafts.edit':'email-templates.edit')?'View':'Edit'}</button>
 {(mode==='trash'||mode==='archive')&&allowed(mode==='trash'?'email-trash.restore':'email-archive.restore')&&<button className="wa-secondary" disabled={saving||editing} onClick={()=>{if(confirm('Restore this draft without extending retention?'))void change({action:'email-desk',op:mode==='trash'?'restoreTrash':'restoreArchive',mailbox:data.mailbox,id:r.id,revision:r.revision})}}>Restore</button>}
 {!scoped&&allowed('email-templates.erase')&&<button className="wa-secondary" disabled={saving||editing} onClick={()=>{if(confirm('Permanently erase this saved item?'))void change({action:staff?'email-template-erase':'email-item-erase',item:{id:r.id,revision:r.revision}});}}>Erase</button>}
 </td></tr>)}</tbody></table></div>{!data.rows.length&&<p>No saved items in this view.</p>}<div className="wem-actions"><button className="wa-secondary" disabled={offset===0||editing||saving} onClick={()=>setOffset(n=>Math.max(0,n-50))}>Previous</button><span>Page {offset/50+1}</span><button className="wa-secondary" disabled={offset+50>=data.total||editing||saving} onClick={()=>setOffset(n=>n+50)}>Next</button></div></article>}
 {draft&&<article className="wa-panel wem-panel"><h2>{draft.state==='archived'?'Archived record':draft.kind==='template'?'Business template':'Edit draft'}</h2><form className="wa-form wem-form" onSubmit={save}><fieldset disabled={saving||!editable||draft.state==='archived'}>
 {draft.kind==='draft'&&<>{!staff&&<label>From<select required value={draft.mailboxId??''} onChange={e=>set({mailboxId:e.target.value||null})}><option value="">Select mailbox</option>{(data?.accounts??[]).filter(a=>a.active||a.id===draft.mailboxId).map(a=><option value={a.id} key={a.id} disabled={!a.active}>{a.label} · {a.address}{a.active?'':' (inactive)'}</option>)}</select></label>}<label>To (single authorized recipient)<input type="email" value={draft.recipient} maxLength={254} onChange={e=>set({recipient:e.target.value})}/></label>{!staff&&<div className="wem-contact"><label>Search permitted business / referral contacts<input value={contactQuery} maxLength={150} onChange={e=>setContactQuery(e.target.value)}/></label><button type="button" className="wa-secondary" disabled={contactBusy||!contactQuery.trim()} onClick={()=>void findContacts()}>Find contacts</button>{contacts.map(c=><button className="wa-secondary" type="button" key={c.key} onClick={()=>{set({recipient:c.email});setContacts([]);}}>{c.name} · {c.email}</button>)}<small>Permission is checked for this picker only. No send authorization is implied.</small></div>}{!!data?.templates?.length&&<label>Apply business template<select defaultValue="" onChange={e=>{const t=data.templates?.find(t=>t.id===e.target.value);if(t&&confirm('Replace the current subject and body with this template?'))set({subject:t.subject,body:t.body});}}><option value="">Select template</option>{data.templates.map(t=><option key={t.id} value={t.id}>{t.subject}</option>)}</select></label>}</>}
 <label>Subject<input required maxLength={200} value={draft.subject} onChange={e=>set({subject:e.target.value})}/></label><label>Plain-text body<textarea rows={10} maxLength={6000} value={draft.body} onChange={e=>set({body:e.target.value})}/></label>
 {!staff&&draft.kind==='draft'&&<><button type="button" className="wa-secondary" onClick={()=>{const a=data?.accounts.find(a=>a.id===draft.mailboxId);if(a?.signature)set({body:(draft.body+'\n\n'+a.signature).slice(0,6000)});}}>Append signature</button><label><span><input type="checkbox" checked={draft.starred} onChange={e=>set({starred:e.target.checked})}/> Star draft</span></label><label>Draft status<select value={draft.state} onChange={e=>{const state=e.target.value as EmailDraft['state'];set({state,plannedAt:state==='planned'?draft.plannedAt:null});}}><option value="draft">Draft</option><option value="planned">Reminder only · use composer to schedule</option></select></label>{draft.state==='planned'&&<label>Planned date / time (IST)<input type="datetime-local" required value={istInput(draft.plannedAt)} onChange={e=>{const v=e.target.value;const ms=Date.parse(v+':00+05:30');set({plannedAt:v&&Number.isFinite(ms)?new Date(ms).toISOString():null});}}/></label>}</>}</fieldset><div className="wem-actions">
  {draft.kind==='draft'&&draft.mailboxId&&draft.state!=='archived'&&allowed('email-compose.send')&&<button type="button" className="wa-primary" onClick={()=>compose({mode:'draft',mailboxId:draft.mailboxId!,to:draft.recipient,subject:draft.subject,content:draft.body,replyId:null})}>Open in composer</button>}
 {editable&&draft.state!=='archived'&&<button className="wa-primary" disabled={saving}>Save changes</button>}
 {draft.kind==='draft'&&draft.state==='draft'&&draft.revision!==null&&allowed('email-drafts.trash')&&<button type="button" className="wa-secondary" disabled={saving} onClick={()=>{if(confirm('Move the saved draft to Trash? It expires within seven days.'))void change({action:'email-desk',op:'trashDraft',mailbox:data?.mailbox,id:draft.id,revision:draft.revision})}}>Trash</button>}
 {allowed(scoped?'email-drafts.archive':'email-templates.archive')&&draft.revision!==null&&draft.state!=='archived'&&<button type="button" className="wa-secondary" disabled={saving} onClick={()=>{if(!confirm('Archive this record? It will expire within 7 days.'))return;if(scoped)return desk('archiveDraft',{id:draft.id,revision:draft.revision});void change({action:staff?'email-template-save':'email-item-save',item:{...draft,state:'archived',plannedAt:null}});}}>Archive</button>}<button type="button" className="wa-secondary" disabled={saving} onClick={()=>{setDraft(null);setContacts([]);}}>Close</button></div></form><p>Drafts are kept for 30 days. Templates are kept for one year.</p></article>}
 </section>;
}
