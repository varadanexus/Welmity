'use client';
import {Fragment,useEffect,useMemo,useRef,useState} from 'react';
import Link from 'next/link';
import type {CommandActor} from './command-navigation';
import {permitsCommunication} from '../../lib/admin/communication-access';
import CommandIcon from './command-icons';
import {safeEmailDocument} from './email-safe-html';
import ZohoAttachmentPanel from './zoho-attachment-panel';
import ZohoSendPanel,{type SendSeed} from './zoho-send-panel';
import {mailMemory,clearMailSession,staleList,REFRESH_MS,type MailMessage,type MailFilter,type MailQuery,type MailContent,type MailList} from './zoho-mail-cache';
import './zoho-mail-viewer.css';
type Mailbox={id:string;address:string;label:string};
type Message=MailMessage;
type Status={enabled:boolean;mailboxes:Mailbox[];used:number;limit:number;cacheScope:string|null};
type Filter=MailFilter;
async function call(body:object,signal?:AbortSignal){const r=await fetch('/api/welmity-admin',{method:'POST',cache:'no-store',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal});if(r.status===401){clearMailSession();window.location.replace('/admin?sessionExpired=1');throw Object.assign(Error('Session expired.'),{status:401});}const v=await r.json();if(!r.ok){if(r.status===403)clearMailSession();throw Object.assign(Error(v.error??'Mailbox request failed.'),{status:r.status});}return v;}
const date=(v:string|null,short=false)=>{if(!v)return '—';const d=new Date(Number(v));return Number.isFinite(d.getTime())?d.toLocaleString('en-IN',short?{timeZone:'Asia/Kolkata',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}:{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'}):'—';};
const dayKey=(v:string|null)=>{const d=v?new Date(Number(v)):null;return d&&Number.isFinite(d.getTime())?d.toLocaleDateString('en-CA',{timeZone:'Asia/Kolkata'}):'';};
function groupDate(v:string|null){const key=dayKey(v);if(!key)return 'Unknown date';const now=Date.now();if(key===dayKey(String(now)))return 'Today';if(key===dayKey(String(now-86400000)))return 'Yesterday';return new Date(Number(v)).toLocaleDateString('en-IN',{timeZone:'Asia/Kolkata',day:'numeric',month:'long',year:'numeric'});}
const initials=(v:string)=>v.trim().replace(/^[<\s]+/,'').slice(0,2).toUpperCase()||'EM';
export default function ZohoMailViewer({folder,staff}:{folder:'inbox'|'sent';staff?:CommandActor}){
 const canSend=!staff||permitsCommunication(staff,'email-compose.send'),canReply=!staff||permitsCommunication(staff,'email-inbox.reply');
 const [status,setStatus]=useState<Status|null>(null),[mailbox,setMailbox]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[rows,setRows]=useState<Message[]|null>(null),[start,setStart]=useState(1),[more,setMore]=useState(false),[filter,setFilter]=useState<Filter>('all'),[thread,setThread]=useState<string|null>(null),[search,setSearch]=useState(''),[selected,setSelected]=useState<Message|null>(null),[body,setBody]=useState<string|null>(null),[html,setHtml]=useState<string|null>(null),[inlineImages,setInlineImages]=useState<Record<string,string>>({}),[textOnly,setTextOnly]=useState(false),[truncated,setTruncated]=useState(false);
 const [sendSeed,setSendSeed]=useState<SendSeed|null>(null);
 const controller=useRef<AbortController|null>(null),autoLoaded=useRef(''),inFlight=useRef(false);
 const [checkedAt,setCheckedAt]=useState<number|null>(null);
 const scope=status?.cacheScope??null;
 const query=(next=start,threadId:string|null=thread):MailQuery=>({mailboxId:mailbox,folder,start:next,filter,threadId});
 function resetReader(){setSelected(null);setBody(null);setHtml(null);setInlineImages({});setTextOnly(false);setTruncated(false);}
 function resetView(){setRows(null);setCheckedAt(null);setMore(false);resetReader();}
 async function updateMessage(op:string){
  if(!selected||busy)return;
  const sharing=op==='release'||op==='withdraw';
  if(sharing&&!confirm(op==='release'?'Share this entire message, including quoted history and attachments, with authorized employees?':'Withdraw this business message?'))return;
  if(op==='trash'&&!confirm('Move this message to Zoho Trash?'))return;
  setBusy(true);setError('');
  try{await call({action:sharing?'mail-account':'mail-operation',op,mailbox,folder,message:selected.id,confirm:true});clearMailSession();window.location.reload()}
  catch(e){setError((e as Error).message);setBusy(false)}
 }
 function closeMessage(){resetReader();mailMemory.setView(scope,{...query(),selectedId:null});}
 function clear(){autoLoaded.current='';resetView();setStart(1);setThread(null);setSearch('');setError('');}
 function show(m:Message,v:MailContent){setSelected(m);setBody(v.body);setHtml(v.html);setInlineImages(v.inlineImages);setTruncated(v.truncated);setTextOnly(false);}
 function applyList(q:MailQuery,v:MailList){
  const old=mailMemory.getView(scope,folder);const same=!!old&&old.mailboxId===q.mailboxId&&old.filter===q.filter&&old.start===q.start&&old.threadId===q.threadId;
  const m=same?v.rows.find(x=>x.id===old.selectedId):undefined;
  const content=m&&!staff?mailMemory.getBody(scope,q,m.id):undefined;
  setRows(prev=>JSON.stringify(prev)===JSON.stringify(v.rows)?prev:v.rows);setMore(v.hasMore);setCheckedAt(v.checkedAt);setStart(q.start);setThread(q.threadId);
  if(m&&content){if(selected?.id!==m.id||body===null)show(m,content);else setSelected(m);}else resetReader();
  mailMemory.setView(scope,{...q,selectedId:m&&content?m.id:null});
 }
 function applyStatus(v:Status,initial=false){
  const next=v.enabled&&v.cacheScope?v.cacheScope:null;
  const unchanged=mailMemory.valid(next);
  mailMemory.bind(next);setStatus(v);
  if(initial||!unchanged){
   autoLoaded.current='';resetView();const remembered=mailMemory.getView(next,folder);
   const saved=remembered&&v.mailboxes.some(m=>m.id===remembered.mailboxId)?remembered:undefined;
   setMailbox(saved?.mailboxId??v.mailboxes[0]?.id??'');setFilter(saved?.filter??'all');setStart(saved?.start??1);setThread(saved?.threadId??null);
  }
  return !!next&&next===scope;
 }
 const [attempt,retry]=useState(0);
 useEffect(()=>{
  const ac=new AbortController();setError('');
  const timer=window.setTimeout(()=>{ac.abort();clearMailSession();setError('Mailbox access check timed out.')},20000);
  void call({action:'zoho-read-status',folder},ac.signal).then((v:Status)=>{if(!ac.signal.aborted)applyStatus(v,true)})
   .catch(e=>{if(!ac.signal.aborted){clearMailSession();setError(e.message||'Mailbox unavailable.')}}).finally(()=>window.clearTimeout(timer));
  return()=>{window.clearTimeout(timer);ac.abort();controller.current?.abort()};
 },[folder,attempt]);
 async function run(next=1,threadId:string|null=thread,message:Message|null=null,force=false){
  if(inFlight.current||!status?.enabled||!mailbox||!scope||!mailMemory.valid(scope))return;
  const q=query(next,threadId);
  const cached=message&&!staff?mailMemory.getBody(scope,q,message.id):undefined;
  if(message&&cached&&!force){setError('');show(message,cached);mailMemory.setView(scope,{...q,selectedId:message.id});return;}
  if(!message){autoLoaded.current=JSON.stringify([mailbox,folder,filter]);const list=staff?undefined:mailMemory.getList(scope,q);if(list){applyList(q,list);if(!force&&!staleList(list))return;}else{resetView();setStart(next);setThread(threadId);}}
  inFlight.current=true;
  const ac=new AbortController();controller.current?.abort();controller.current=ac;setBusy(true);setError('');
  if(message){if(!cached){resetReader();setSelected(message);}else show(message,cached);mailMemory.setView(scope,{...q,selectedId:message.id});}
  try{
   const v=await call({action:'zoho-read-mail',query:{...q,messageId:message?.id??null}},ac.signal);if(ac.signal.aborted)return;
   // Recheck authorization/configuration before caching a response. This is an EMS DB check, not a Zoho request.
   const fresh:Status=await call({action:'zoho-read-status',folder},ac.signal);if(ac.signal.aborted)return;
   if(!applyStatus(fresh)||!mailMemory.valid(scope))return;
   if(v.rateNotice)setError(String(v.rateNotice)+' Message content is shown when available.');
   if(!message&&v.kind==='list'&&Array.isArray(v.rows)){
    const list:MailList={rows:v.rows,hasMore:v.hasMore===true,checkedAt:Date.now()};mailMemory.setList(scope,q,list);applyList(q,list);
   }else if(message&&v.kind==='message'&&typeof v.body==='string'){
    const content:MailContent={body:v.body,html:typeof v.html==='string'&&v.html.length<=300000?v.html:null,inlineImages:v.inlineImages&&typeof v.inlineImages==='object'&&!Array.isArray(v.inlineImages)?v.inlineImages:{},truncated:v.truncated===true};mailMemory.setBody(scope,q,message.id,content);show(message,content);
   }else throw Error('Unexpected provider response.');
  }catch(e){if(!ac.signal.aborted){const code=(e as {status?:number}).status;if(code===401||code===403||code===404){clearMailSession();resetView();setStatus(null);}setError((e as Error).message);}}finally{if(!ac.signal.aborted)setBusy(false);inFlight.current=false;}
 }
 // Cached pages are displayed immediately after the EMS authorization check. No Zoho call if still fresh.
 useEffect(()=>{if(!status?.enabled||!mailbox||!scope){autoLoaded.current='';return;}const key=JSON.stringify([mailbox,folder,filter]);if(autoLoaded.current===key)return;const timer=window.setTimeout(()=>{if(autoLoaded.current!==key&&!inFlight.current)void run(start,thread);},180);return()=>window.clearTimeout(timer);},[status?.enabled,mailbox,folder,filter,scope]);
 // Refresh only the visible, mounted mail view, after freshness expires; preserve the cached UI on failure.
 // No polling while another EMS workspace or a hidden tab is open. One timer, not per-message polling.
 useEffect(()=>{if(!status?.enabled||!mailbox||!scope||!rows||busy)return;let cancelled=false;let timer:number|undefined;
  const schedule=()=>{if(cancelled)return;timer=window.setTimeout(check,REFRESH_MS);};
  function check(){if(cancelled)return;if(timer!==undefined)window.clearTimeout(timer);if(document.visibilityState==='visible'&&!inFlight.current&&staleList(mailMemory.getList(scope,query()))){void run(start,thread,null,true);}schedule();}
  schedule();window.addEventListener('focus',check);document.addEventListener('visibilitychange',check);return()=>{cancelled=true;if(timer!==undefined)window.clearTimeout(timer);window.removeEventListener('focus',check);document.removeEventListener('visibilitychange',check);};
 },[status?.enabled,mailbox,folder,filter,scope,start,thread,rows,busy]);
 const documentHtml=useMemo(()=>{if(!html||textOnly||typeof document==='undefined')return null;try{return safeEmailDocument(html,true,document,inlineImages);}catch{return null;}},[html,textOnly,inlineImages]);
 const matches=(rows??[]).filter(r=>[r.subject,r.from,r.to,r.summary,r.sender??''].some(s=>s.toLowerCase().includes(search.trim().toLowerCase())));
 const attachments=!staff||permitsCommunication(staff,`email-${folder}.attachments`);
 const download=staff&&permitsCommunication(staff,`email-${folder}.download`);
 if(!status&&error)return <section className="zmail"><p role="alert">{error}</p><button onClick={()=>retry(n=>n+1)}>Retry mailbox access</button></section>;
 return <section className="zmail"><header className="zmail-header"><div><span className="wc-kicker">WELMITY MAIL <span className="zmail-live">LIVE</span></span><h1>{folder==='inbox'?'Inbox':'Sent mail'}</h1><p>Corporate correspondence</p></div><div className="zmail-header-actions">{(!staff||permitsCommunication(staff,'email-accounts.view'))&&<Link href="/admin/workspaces/email?page=email-accounts">Accounts</Link>}{canSend&&<Link href="/admin/workspaces/email?page=email-compose">Compose</Link>}</div></header>
 {error&&<p role="alert" className="wa-error">{error}</p>}{!status?<div className="zmail-empty" role="status">Checking mailbox access…</div>:!status.enabled?<div className="zmail-empty"><h2>Live mailbox reading is disabled</h2><p>Check provider authorization in Email accounts.</p></div>:!status.mailboxes.length?<div className="zmail-empty"><h2>No authorized mailbox</h2><p>Check mailbox approval and your inbox assignment.</p><button type="button" onClick={()=>retry(n=>n+1)}>Retry mailbox access</button></div>:<><div className="zmail-toolbar"><div className="zmail-field"><label htmlFor="zmail-account">Mailbox</label><select id="zmail-account" value={mailbox} disabled={busy} onChange={e=>{clear();setMailbox(e.target.value)}}>{status.mailboxes.map(m=><option key={m.id} value={m.id}>{m.label} · {m.address}</option>)}</select></div><div className="zmail-field zmail-filter"><label htmlFor="zmail-filter">Filter</label><select id="zmail-filter" value={filter} disabled={busy} onChange={e=>{clear();setFilter(e.target.value as Filter)}}><option value="all">All messages</option><option value="unread">Unread only</option><option value="read">Read only</option></select></div><button className="wa-primary" disabled={busy||!mailbox} onClick={()=>void run(start,thread,null,true)}>{busy?'Retrieving…':'↻ Refresh'}</button></div>
 <div className="zmail-toolbar zmail-searchbar"><label className="zmail-search"><CommandIcon name="email" size={18}/><input aria-label="Search this loaded page" type="search" maxLength={120} value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search this loaded page"/></label><span>{rows?`${matches.length} shown · ${rows.length} loaded`:error?'Mailbox unavailable':'Auto-loading mailbox'}</span>{thread&&<button className="wa-secondary" disabled={busy} onClick={()=>void run(1,null)}>Clear conversation filter</button>}<div className="zmail-paging"><button aria-label="Previous page" disabled={busy||start===1} onClick={()=>void run(start-20)}>‹</button><span>Page {(start-1)/20+1}</span><button aria-label="Next page" disabled={busy||!more} onClick={()=>void run(start+20)}>›</button></div></div>
 <div className={'zmail-layout'+(selected?' zmail-has-selection':'')}><div className="zmail-list"><div className="zmail-list-heading"><strong>{folder==='inbox'?'Messages':'Sent messages'}</strong><span>{rows?.length??'—'}</span></div>{matches.map((m,i)=><Fragment key={m.id}>{(i===0||dayKey(m.date)!==dayKey(matches[i-1].date))&&<div className="zmail-date-group">{groupDate(m.date)}</div>}<button type="button" className={'zmail-row'+(selected?.id===m.id?' zmail-selected':'')} aria-pressed={selected?.id===m.id} disabled={busy} onClick={()=>void run(start,thread,m)}><span className="zmail-avatar">{initials(folder==='inbox'?(m.sender||m.from):m.to)}</span><span className="zmail-row-main"><span className="zmail-row-top"><strong>{folder==='inbox'?(m.sender||m.from):m.to}</strong><small>{date(m.date,true)}</small></span><span className="zmail-subject">{m.subject}{m.attachment&&<span title="Attachment present" aria-label="Attachment present"> · 📎</span>}</span><span className="zmail-summary">{m.summary}</span></span></button></Fragment>)}{!matches.length&&<div className="zmail-list-empty">{busy?'Retrieving messages…':rows===null?(error?'Mailbox could not be loaded. Use Refresh to retry.':'Opening mailbox automatically…'):'No matching messages on this page.'}</div>}</div>
 <section className="zmail-reader" aria-label="Message reader">{selected?<><div className="zmail-message-head"><div className="zmail-subjectbar"><h2>{selected.subject}</h2><button className="wa-secondary" disabled={busy} onClick={closeMessage}>Close</button></div><div className="zmail-message-meta"><span className="zmail-avatar zmail-avatar-large">{initials(selected.from)}</span><div><strong>{selected.sender||selected.from}</strong>{selected.sender&&selected.sender!==selected.from&&<small>{selected.from}</small>}<span>To: {selected.to||'—'}</span><small>{date(selected.date)}</small></div></div>
  <div className="zmail-message-actions">
   {body!==null&&(!staff||permitsCommunication(staff,`email-${folder}.manage`)&&status?.mailboxes.find(m=>m.id===mailbox)?.address!=='admin@varadanexus.com')&&<div className="wem-actions">{[['star','Star'],['unstar','Unstar'],['read','Mark read'],['unread','Mark unread'],['archive','Archive'],['trash','Trash']].map(([op,title])=><button className="wa-secondary" key={op} disabled={busy} onClick={()=>void updateMessage(op)}>{title}</button>)}</div>}
   {!staff&&body!==null&&status?.mailboxes.find(m=>m.id===mailbox)?.address==='admin@varadanexus.com'&&<><button disabled={busy} onClick={()=>void updateMessage('release')}>Share business message</button><button disabled={busy} onClick={()=>void updateMessage('withdraw')}>Withdraw sharing</button></>}
   {canReply&&folder==='inbox'&&body!==null&&<button className="wa-secondary" disabled={busy} onClick={()=>setSendSeed({mailboxId:mailbox,replyId:selected.id,replyProof:selected.replyProof,to:selected.from.replace(/^<|>$/g,''),subject:(/^re:/i.test(selected.subject)?selected.subject:'Re: '+selected.subject).slice(0,200),content:'',mode:'reply'})}>Reply</button>}
   {(!staff||permitsCommunication(staff,'email-compose.forward'))&&body!==null&&<button className="wa-secondary" disabled={busy} onClick={()=>setSendSeed({mailboxId:mailbox,replyId:null,to:'',subject:(/^fwd:/i.test(selected.subject)?selected.subject:'Fwd: '+selected.subject).slice(0,200),content:('\n\n--- Forwarded message (text copy) ---\nFrom: '+selected.from+'\nSubject: '+selected.subject+'\nDate: '+date(selected.date)+'\n\n'+body).slice(0,12000),mode:'forward',forward:staff?{mailboxId:mailbox,folder,messageId:selected.id,attachmentId:null}:undefined})}>Forward text</button>}
   {selected.threadId&&<button className="wa-secondary" disabled={busy} onClick={()=>void run(1,selected.threadId)}>Conversation</button>}
   {html&&<button className="wa-secondary" onClick={()=>setTextOnly(v=>!v)}>{textOnly?'Formatted view':'Plain text'}</button>}
   {body!==null&&<button className="wa-secondary" disabled={busy} onClick={()=>void run(start,thread,selected,true)}>Refresh message</button>}{selected.attachment&&<span>📎 Attachment present</span>}
  </div></div>
  {attachments&&selected.attachment&&body!==null&&<ZohoAttachmentPanel key={[mailbox,folder,selected.id,staff?.id,download].join(':')} mailboxId={mailbox} folder={folder} messageId={selected.id} employee={staff?download?'download':'list':undefined}/>}
  {documentHtml?<iframe title="Email content" sandbox="" referrerPolicy="no-referrer" srcDoc={documentHtml}/>:<pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{body??(busy?'Loading…':'Message unavailable.')}</pre>}{truncated&&<p>Message truncated.</p>}
 </>:<div className="zmail-empty">Select a message to read it.</div>}</section></div>
 <footer className="zmail-footer"><span>Zoho API requests: {status.used}/{status.limit} in the last minute · no daily reading cap</span><span>{checkedAt?'Checked '+new Date(checkedAt).toLocaleTimeString('en-IN',{timeZone:'Asia/Kolkata',hour:'numeric',minute:'2-digit'})+' IST · ':''}Page {(start-1)/20+1} · 20 per page</span></footer></>}
 {sendSeed&&(sendSeed.replyId?canReply:!staff||permitsCommunication(staff,'email-compose.forward'))&&<div className="zsend-overlay"><ZohoSendPanel seed={sendSeed} onClose={()=>setSendSeed(null)}/></div>}
 <p className="zmail-note">Sending requires separate authorization. External HTTPS images can reveal message opens. Mail is cached in memory in this signed-in tab, not written to disk.</p></section>;
}
