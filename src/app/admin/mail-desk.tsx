'use client';
import {useEffect,useLayoutEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import {emailPage} from '../../lib/admin/email-workspace';
import {permitsCommunication,type CommunicationAction} from '../../lib/admin/communication-access';
import type {CommandActor} from './command-navigation';
import {safeEmailDocument} from './email-safe-html';
import ZohoAttachmentPanel from './zoho-attachment-panel';
import Composer,{type Composition} from './mail-compose';
import {takeOutreach} from './outreach-transfer';
import './mail-desk.css';
export type Box={address:string;id:string;signature:string};
export type Settings={designation?:string;compact?:boolean;plain?:boolean;autoRead?:boolean;notify?:boolean;autoFiles?:boolean;signature?:string;signatureOn?:boolean;preferred?:string};
export type Session={displayName:string;owner:boolean;registered:number|null;boxes:Box[];selected?:string|null;scope:string;settings:Settings;drive:boolean;upload:boolean};
export type Row={id:string;folder:'inbox'|'sent'|'trash'|'archive';subject:string;to:string;cc:string;from:string;sender:string;summary:string;date:number;threadId:string|null;count:number;attachment:boolean;unread:boolean;star:boolean};
type Body={body:string;quoteText?:string;html:string|null;inlineImages:Record<string,string>;row:Row};
type Page={rows:Row[];more:boolean};
type Entry={data:any;at:number;args:Record<string,any>};
const stamp=(t:string|number)=>t?new Date(t).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',day:'numeric',month:'short',year:'2-digit',hour:'numeric',minute:'2-digit'}):'—';
export type Call=(op:string,args?:Record<string,unknown>,signal?:AbortSignal,files?:File[])=>Promise<any>;
export type Can=(action:CommunicationAction)=>boolean;
export type Desk={session:Session;box:Box;call:Call;can:Can;cache:Map<string,Entry>;pending:Map<string,Flight>;activity:(fn:(n:number)=>number)=>void;epoch:{current:Record<string,number>};warn:(text:string)=>void;invalidate:(...keys:string[])=>void;open:(seed?:Partial<Composition>)=>void};
const fail=(e:unknown)=>(e as Error).message;
async function api(payload:object,signal?:AbortSignal,files:File[]=[]){
 const json=JSON.stringify({action:'mail-live',...payload}),form=new FormData();if(files.length){form.set('payload',json);for(const file of files)form.append('file',file)}
 const r=await fetch('/api/welmity-admin',{method:'POST',cache:'no-store',credentials:'same-origin',keepalive:(payload as {op?:string}).op==='selectMailbox',headers:files.length?{}:{'Content-Type':'application/json'},body:files.length?form:json,signal:signal??AbortSignal.timeout(45000)});
 if(r.status===401)window.dispatchEvent(new Event('mail-clear'));
 if(r.status===403)window.dispatchEvent(new Event((payload as {op?:string}).op==='verify'?'mail-clear':'mail-verify'));
 const v=await r.json().catch(()=>null);if(!r.ok||!v)throw Object.assign(Error(v?.error||'Mail request interrupted. Check History before retrying a submission.'),{status:r.status<500?r.status:undefined});return v;
}
type Flight={promise:Promise<void>;abort:AbortController;users:number};
function useData<T>(desk:Desk,args:Record<string,unknown>,enabled=true){
 const {cache,pending,epoch,call,activity}=desk,key=JSON.stringify(args),list=args.op==='list';
 const version=()=>[args.op,args.view,list?'lists:'+args.mailbox:''].map(k=>epoch.current[String(k)]??0).join(':');
 const generation=version(),[retry,refetch]=useState(0),requestKey=JSON.stringify([key,generation,retry]);
 const [state,set]=useState({key:'',error:'',busy:false,authorized:false});
 const refreshing=useRef<Entry|undefined>(undefined);
 const entry=cache.get(key),same=state.key===requestKey;
 const error=enabled&&same?state.error:'',loading=enabled&&(!same||state.busy);
 const data=enabled&&same&&state.authorized?entry?.data as T|undefined:undefined;
 const evicted=enabled&&same&&!state.busy&&!error&&state.authorized&&!entry;
 useEffect(()=>{if(evicted)refetch(n=>n+1)},[evicted]);
 useLayoutEffect(()=>{
  if(!enabled){set({key:'',error:'',busy:false,authorized:false});return}
  let live=true;
  const current=()=>live&&generation===version();
  const hit=cache.get(key),usable=hit&&(!list||hit.data.rows.length>0);
  const fresh=usable&&Date.now()-hit.at<90000;
  const finish=(error='',authorized=true)=>{if(current())set({key:requestKey,error,busy:false,authorized})};
  const keep=!!usable&&refreshing.current===hit;
  refreshing.current=undefined;
  set({key:requestKey,error:'',busy:true,authorized:keep});
  // Show an already fetched page as soon as the shared scope check passes.
  // An empty page never masks a pending fetch. A late check cannot undo an error.
  let settled=false;
  if(usable&&!fresh&&list&&!keep)call('verify').then(()=>{
   if(current()&&!settled&&cache.get(key)===hit)set({key:requestKey,error:'',busy:true,authorized:true});
  }).catch(()=>{});
  let job=pending.get(requestKey);
  if(!job){
   const abort=new AbortController();
   const promise=call(fresh?'verify':String(args.op),fresh?{}:args,abort.signal).then(value=>{
    if(abort.signal.aborted||generation!==version())return;
    if(!fresh){
     if(list&&!Array.isArray(value?.rows))throw Error('Invalid mailbox response. Retry retrieval.');
     if(!cache.has(key)&&cache.size>=32)cache.delete(cache.keys().next().value!);
     cache.set(key,{data:value,at:Date.now(),args});
    }
   }).finally(()=>{if(pending.get(requestKey)?.abort===abort)pending.delete(requestKey)});
   job={promise,abort,users:0};pending.set(requestKey,job);
  }
  const flight=job;flight.users++;
  flight.promise.then(()=>{settled=true;finish()}).catch(e=>{settled=true;finish(fail(e)||'Retrieval failed. Retry.',false)});
  return()=>{
   live=false;
   if(--flight.users===0&&pending.get(requestKey)===flight){pending.delete(requestKey);flight.abort.abort()}
  };
 },[requestKey,enabled,desk.session.scope]);
 useLayoutEffect(()=>{
  if(!loading)return;
  activity(n=>n+1);return()=>activity(n=>n-1);
 },[loading,activity]);
 function reload(){
  if(loading)return;
  const hit=cache.get(key);
  if(hit){hit.at=0;if(list&&data)refreshing.current=hit}
  refetch(n=>n+1);
 }
 return {data,error,loading,reload};
}
export default function MailDesk({page,staff,management}:{page:string;staff?:CommandActor;management:ReactNode}){
 const [session,set]=useState<Session>(),[id,select]=useState(''),[note,warn]=useState(''),[version,restart]=useState(0);
 useEffect(()=>{const ac=new AbortController();const reset=()=>{ac.abort();set(undefined);select('');warn('Access changed. Reopen Mail.');};
  window.addEventListener('mail-clear',reset);window.addEventListener('pagehide',reset);
  api({op:'init'},ac.signal).then((s:Session)=>{if(!ac.signal.aborted){select(s.selected??'');set(s)}}).catch(e=>{if(!ac.signal.aborted)warn(fail(e))});
  return()=>{ac.abort();window.removeEventListener('mail-clear',reset);window.removeEventListener('pagehide',reset)};
 },[version]);
 if(!session)return <section className="md">{note?<p role="alert">{note} <button onClick={()=>{warn('');restart(n=>n+1)}}>Reopen Mail</button></p>:<><div className="md-progress active"/><Loading mailbox/></>}</section>;
 return <Workspace key={session.scope} session={session} staff={staff} page={page} management={management} select={select} id={id} update={settings=>set({...session,settings})}/>;
}
function Workspace({page,session,staff,management,id,select:setAddress,update}:{page:string;session:Session;staff?:CommandActor;management:ReactNode;id:string;select:(id:string)=>void;update:(s:Settings)=>void}){
 const [all,group]=useState(false);
 const mode=emailPage(page)?.mode??'overview',box=session.boxes.find(x=>x.id===id)!,can:Can=k=>!staff||permitsCommunication(staff,k);
 const [note,warn]=useState(''),[seed,edit]=useState<Partial<Composition>|null>(null),[nonce,refresh]=useState(0),[locked,lock]=useState(false);
 const cache=useRef(new Map<string,Entry>()).current,pending=useRef(new Map<string,Flight>()).current,epoch=useRef<Record<string,number>>({});
 const checking=useRef<Promise<any>|null>(null);
 const saving=useRef(Promise.resolve()),latest=useRef(id);
 function select(next:string){
  if(next===latest.current||!session.boxes.some(x=>x.id===next))return;
  latest.current=next;setAddress(next);
  // Serialize rapid changes without delaying the reader or fetching mail twice.
  saving.current=saving.current.then(async()=>{
   if(latest.current!==next)return;
   try{await api({op:'selectMailbox',mailbox:next,scope:session.scope})}
   catch{if(latest.current===next){latest.current='';warn('Could not remember this address. Switch addresses to retry.')}}
  });
 }
 const call:Call=(op,args,signal,files)=>{
  if(op==='verify')return checking.current??(checking.current=api({op,scope:session.scope}).finally(()=>{checking.current=null}));
  return api({op,mailbox:id,...args,scope:session.scope},signal,files);
 };
 function invalidate(...keys:string[]){for(const k of keys)epoch.current[k]=(epoch.current[k]??0)+1;for(const [key,e] of cache)if(keys.includes(e.args.op)||keys.includes(e.args.view))cache.delete(key);refresh(n=>n+1)}
 function open(next:Partial<Composition>={}){if(seed){window.dispatchEvent(new Event('mail-restore'));if(next.id||next.intent)warn('Close the active composition first.');return}edit({...next,mailbox:next.mailbox??id})}
 useEffect(()=>{if(mode==='compose'&&box&&can('email-compose.send')){
  const draft=takeOutreach('email-compose',staff?staff.id||'':'owner');
  open(draft?.to?{to:draft.to,subject:draft.subject,content:draft.content,plain:true}:{});
 }},[mode]);
 useEffect(()=>{const restore=()=>{if(can('email-compose.send')&&box)open()};window.addEventListener('mail-compose',restore);return()=>window.removeEventListener('mail-compose',restore)});
 useEffect(()=>{let stopped=false;const guard=()=>{if(document.hidden){lock(true);return}call('verify').then(()=>{if(!stopped)lock(false)}).catch(()=>{if(!stopped){lock(true);warn('Waiting for session verification.')}})};
 document.addEventListener('visibilitychange',guard);window.addEventListener('mail-verify',guard);return()=>{stopped=true;cache.clear();pending.clear();document.removeEventListener('visibilitychange',guard);window.removeEventListener('mail-verify',guard)}},[]);
 const [requests,activity]=useState(0);
 const desk:Desk={session,box,call,can,cache,pending,epoch,warn,invalidate,open,activity};
 const live=['inbox','sent','starred','archive','trash'].includes(mode),picker=live||['overview','drafts','scheduled'].includes(mode);
 return <section className={'md '+(session.settings.compact?'md-compact':'')} hidden={locked}>
 <header className="md-head"><h1>{emailPage(page)?.title??'Email overview'}</h1>
 {picker&&box&&<select aria-label="Email address" value={all&&live?'*':id} onChange={e=>{group(e.target.value==='*');if(e.target.value!=='*')select(e.target.value);warn('')}}>{live&&session.boxes.length>1&&<option value="*">All authorized mailboxes</option>}{session.boxes.map(x=><option key={x.id} value={x.id}>{x.address}</option>)}</select>}
 {box&&can('email-compose.send')&&<button className="primary" onClick={()=>open()}>＋ Compose</button>}</header><div className={requests>0?'md-progress active':'md-progress'} aria-hidden="true"/>
 {note&&<div role="status">{note} <button onClick={()=>warn('')}>Dismiss</button></div>}
 {mode==='templates'||mode==='accounts'&&!staff?management:mode==='settings'?<Preferences desk={desk} update={update}/>:mode==='delivery'?<History desk={desk} owner={!staff}/>:mode==='accounts'?<Accounts desk={desk}/>:!box?<Empty title="No authorized email addresses"/>:live&&all?<AllAddresses key={mode} desk={desk} mode={mode} choose={x=>{select(x);group(false)}}/>:live?<Reader key={id+mode} desk={desk} mode={mode}/>:mode==='drafts'?<Drafts key={id} desk={desk}/>:mode==='scheduled'?<History key={id} desk={desk} scheduled owner={!staff}/>:mode==='compose'?<Empty title="Compose mail"/>:<Overview key={id} desk={desk}/>}
 {seed&&<Composer desk={desk} seed={seed} close={()=>edit(null)} page={mode}/>}
 </section>;
}
function Loading({body=false,mailbox=false}:{body?:boolean;mailbox?:boolean}){
 return <div className={'md-skeleton '+(body?'md-reading-load':'md-row-load')} role="status">
  <small>{mailbox?'Loading mailbox…':body?'Loading message…':'Loading messages…'}</small>
  {[0,1,2,3,4].map(n=><i key={n} aria-hidden="true"/>)}
 </div>;
}
function Empty({title}:{title:string}){return <div className="md-empty"><span aria-hidden>✉</span><h3>{title}</h3></div>}
function InboxEmpty({more,reload}:{more:boolean;reload:()=>void}){
 return <div className="md-empty"><h3>No matches for this address on this page</h3><p>Only messages addressed to the selected identity in To or Cc are shown.{more?' Check the next page for older mail.':''}</p></div>;
}
function Icon({name,children,click,disabled=false}:{name:string;children:ReactNode;click:()=>void;disabled?:boolean}){return <button title={name} aria-label={name} disabled={disabled} onClick={click}>{children}</button>}
const folderFor=(mode:string,can:Can)=>mode==='starred'||mode==='archive'?can('email-inbox.view')?'inbox':can('email-sent.view')?'sent':'archive':mode;
const query=(d:Desk,mode:string)=>({op:'list',mailbox:d.box.id,view:mode,folder:folderFor(mode,d.can),filter:'all',start:1,field:'entire',search:'',thread:''});
function AllAddresses({desk:d,mode,choose}:{desk:Desk;mode:string;choose:(id:string)=>void}){
 const [term,set]=useState('');
 return <><input type="search" placeholder="Filter authorized addresses" value={term} onChange={e=>set(e.target.value)}/><p>Expand an address to load its latest page. Open the mailbox for search, reading and actions.</p>{d.session.boxes.filter(b=>b.address.includes(term.toLowerCase())).map(box=><AddressGroup key={box.id} desk={{...d,box}} mode={mode} choose={choose}/>)}</>;
}
function AddressGroup({desk:d,mode,choose}:{desk:Desk;mode:string;choose:(id:string)=>void}){
 const [expanded,show]=useState(false);const {data,error,reload,loading}=useData<Page>(d,query(d,mode),expanded);
 return <details onToggle={e=>show(e.currentTarget.open)}><summary>{d.box.address} {loading&&<span className="md-spin" aria-label="Refreshing">↻</span>}</summary><button onClick={()=>choose(d.box.id)}>Open mailbox</button>{expanded&&(error?<p role="alert">{error} <button onClick={reload}>Retry</button></p>:(!data?<Loading/>:data.rows.length?data.rows.map(x=><p key={x.id}>{x.unread?'● ':''}{x.star?'★ ':''}{x.folder==='sent'?x.to:x.from} · {x.subject} · {stamp(x.date)}</p>):'No matches on this page'))}</details>;
}
function Reader({desk:d,mode}:{desk:Desk;mode:string}){
 const {can,box,cache}=d,base=query(d,mode),viewKey='view:'+box.id+mode;
 const [q,change]=useState<typeof base>(()=>cache.get(viewKey)?.data??base),[text,type]=useState(q.search),[selected,pick]=useState<Row>(),[busy,set]=useState(''),[remote,load]=useState(false),[paint,draw]=useState(0);
 const {data,error,reload,loading}=useData<Page>(d,q),m=selected;
 const msg=useData<Body>(d,{op:'body',mailbox:box.id,view:mode,folder:m?.folder,message:m?.id},!!m);
 const body=msg.data,html=useMemo(()=>body?.html?safeEmailDocument(body.html,remote,document,body.inlineImages):null,[body,remote]);
 function update(patch:Partial<typeof q>){const next={...q,start:1,...patch};pick(undefined);change(next);cache.set(viewKey,{data:next,args:{},at:Date.now()})}
 useEffect(()=>{if(text===q.search)return;const timer=setTimeout(()=>update({search:text}),450);return()=>clearTimeout(timer)},[text,q]);
 const manage=(x:Row)=>x.folder==='inbox'||x.folder==='sent'?can(`email-${x.folder}.manage`):d.session.owner;
 const pending=useRef(new Set<string>()).current;
 async function act(x:Row,op:string,destinationFolder='inbox'){
  if(pending.has(x.id))return;pending.add(x.id);set(x.id);
  const star=op==='star'||op==='unstar',read=op==='read'||op==='unread',patch=star?{star:op==='star'}:read?{unread:op==='unread'}:{};
  const undo:Array<()=>void>=[];
  for(const e of cache.values())if(e.args.op==='list'&&e.args.mailbox===box.id){
   const list=e.data as Page,idx=list.rows.findIndex(t=>t.id===x.id);if(idx<0)continue;
   const old=list.rows[idx],next={...old,...patch};list.rows[idx]=next;undo.push(()=>{list.rows[idx]=old});
  }
  pick(old=>old?.id===x.id?{...old,...patch}:old);draw(n=>n+1);
  try{await d.call(op,{folder:x.folder,view:mode,message:x.id,destinationFolder});
   if(op==='archive'||op==='unarchive'){
    const affected=new Set([box.id]);
    for(const [key,e] of cache){
     if(e.args.op==='body'&&e.args.message===x.id)cache.delete(key);
     if(e.args.op==='list'&&(e.args.mailbox===box.id||e.data.rows.some((row:Row)=>row.id===x.id))){
      affected.add(e.args.mailbox);cache.delete(key);
     }
    }
    const target=op==='archive'?'archive':x.folder==='archive'?destinationFolder:x.folder;
    cache.delete('view:'+box.id+target);
    pick(old=>old?.id===x.id?undefined:old);
    d.invalidate(...Array.from(affected,id=>'lists:'+id));
    return;
   }
   for(const [key,e] of cache)if(e.args.op==='list'){
    if(e.args.mailbox!==box.id){if(e.data.rows.some((t:Row)=>t.id===x.id))cache.delete(key);continue}
    if(!read&&!star||star&&e.args.view==='starred'||read&&e.args.filter!=='all'){
     e.at=0;
     if(!star&&!read||star&&op==='unstar'&&e.args.view==='starred'||read&&e.args.filter!=='all'&&e.args.filter!==op)e.data.rows=e.data.rows.filter((t:Row)=>t.id!==x.id);
    }
   }
   if(!star&&!read){for(const [key,e] of cache)if(e.args.op==='body'&&e.args.message===x.id)cache.delete(key);pick(old=>old?.id===x.id?undefined:old)}
  }catch(err){undo.forEach(fn=>fn());pick(old=>old?.id===x.id?x:old);d.warn(fail(err))}finally{pending.delete(x.id);set('');draw(n=>n+1)}
 }
 function open(x:Row){load(false);pick(x);if(x.unread&&manage(x)&&d.session.settings.autoRead!==false)void act(x,'read')}
 const star=(x:Row)=><Icon name={x.star?'Unstar':'Star'} disabled={!manage(x)||busy===x.id} click={()=>act(x,x.star?'unstar':'star')}><span className={x.star?'gold':''}>{x.star?'★':'☆'}</span></Icon>;
 function reply(all=false,forward=false){if(!m||!body)return;
  const others=(body.row.to+','+body.row.cc).split(',').map(x=>x.trim().replace(/^[^<>]*<([^<>]+)>$/,'$1')).filter(x=>x.includes('@')&&![box.address,m.from].includes(x));
  d.open({intent:forward?'forward':'reply',original:m.id,folder:m.folder,to:forward?'':m.from,cc:all?[...new Set(others)].join(','):'',subject:(forward?'Fwd: ':'Re: ')+m.subject,quote:`\n\nOn ${stamp(m.date)} IST, ${m.from} wrote:\n${(body.quoteText??body.body).slice(0,8500)}`,includeFiles:forward&&m.attachment&&can('email-compose.attach')&&can(`email-${m.folder}.download` as CommunicationAction),missing:forward&&m.attachment});
 }
 const fileAccess=m&&(m.folder==='inbox'||m.folder==='sent'?can(`email-${m.folder}.download`)?'download':can(`email-${m.folder}.attachments`)?'list':null:d.session.owner||can('email-inbox.download')&&can('email-sent.download')?'download':can('email-inbox.attachments')&&can('email-sent.attachments')?'list':null);
 return <><div className="md-tools"><input type="search" aria-label="Search" placeholder={mode==='archive'?'Search archive page':'Search folder in Zoho'} maxLength={120} value={text} onChange={e=>type(e.target.value)}/>
 {mode!=='archive'&&<select aria-label="Search field" value={q.field} onChange={e=>update({field:e.target.value})}>{['entire','sender','to','subject','content'].map(v=><option key={v}>{v}</option>)}</select>}
 {['all','unread','read'].map(v=><button key={v} aria-pressed={q.filter===v} onClick={()=>update({filter:v})}>{v}{v==='unread'&&data?' · '+data.rows.filter(x=>x.unread).length:''}</button>)}
 {q.thread&&<button onClick={()=>update({thread:''})}>Exit conversation</button>}
 <Icon name="Previous page" disabled={q.start===1} click={()=>update({start:q.start-100})}>‹</Icon>Page {(q.start-1)/100+1}<Icon name="Next page" disabled={!data?.more} click={()=>update({start:q.start+100})}>›</Icon></div>
 {error&&<p role="alert">{error}</p>}
 <div className={'md-panes '+(m?'opened':'')}><div className="md-list">{error&&!data?.rows.length?<button onClick={reload}>Retry retrieval</button>:!data?<Loading/>:!data.rows.length?mode==='inbox'&&!q.search&&!q.thread&&q.filter==='all'?<InboxEmpty more={data.more} reload={reload}/>:<Empty title={data.more?'No matches here · next page available':mode==='archive'&&q.start===1&&!q.search&&!q.thread&&q.filter==='all'?'No archived messages for this address':'No matching messages'}/>:data.rows.map(x=>{
 const name=x.folder==='sent'?x.to:x.sender||x.from;
 return <div key={x.id} className={'md-row '+(x.unread?'unread ':'')+(m?.id===x.id?'selected':'')}>
 <button className="md-item" onClick={()=>m?.id===x.id&&q.thread?pick(undefined):open(x)}><span className="md-avatar">{name.replace(/[^a-z0-9]/gi,'').slice(0,2).toUpperCase()}</span><span><strong>{x.unread?'● ':''}{name}</strong><b>{x.subject}</b><small>{x.summary}</small><small>{x.folder==='sent'?x.from+' · ':''}{stamp(x.date)} {x.attachment?' · 📎':''} {x.threadId?' · ↳ '+(x.count||''):''}</small></span></button>{star(x)}</div>})}</div>
 <article>{!m?<Empty title="Select a message"/>:<><div className="md-tools"><Icon name="Back to list" click={()=>pick(undefined)}>←</Icon>{star(m)}
 {manage(m)&&<><button disabled={!!busy} onClick={()=>act(m,m.unread?'read':'unread')}>Mark {m.unread?'read':'unread'}</button>
 {mode!=='archive'&&mode!=='trash'&&<button disabled={!!busy} onClick={()=>act(m,'archive')}>Archive</button>}{mode!=='trash'&&<button disabled={!!busy} onClick={()=>act(m,'trash')}>Trash</button>}</>}
 {mode==='archive'&&can('email-archive.restore')&&(m.folder==='archive'?<>
 {can('email-inbox.view')&&<button disabled={!!busy} onClick={()=>act(m,'unarchive','inbox')}>Restore to Inbox</button>}
 {can('email-sent.view')&&<button disabled={!!busy} onClick={()=>act(m,'unarchive','sent')}>Restore to Sent</button>}</>:<button disabled={!!busy} onClick={()=>act(m,'unarchive')}>Restore</button>)}
 {mode==='trash'&&can('email-trash.restore')&&['inbox','sent'].map(dest=><button disabled={!!busy} key={dest} onClick={()=>act(m,'restoreTrash',dest)}>Restore to {dest}</button>)}
 {m.threadId&&!q.thread&&<button onClick={()=>{type('');update({thread:m.threadId!,filter:'all',search:''})}}>Conversation</button>}</div>
 <h2>{m.subject}</h2><p>{m.sender} · {m.from}<br/>To: {m.to} {m.cc&&' · Cc: '+m.cc}<br/>{stamp(m.date)} IST</p>
 {msg.error?<p role="alert">{msg.error} <button onClick={msg.reload}>Retry message</button></p>:!body?<Loading body/>:<>{html?<><button onClick={()=>load(!remote)}>{remote?'Block external images':'Load external images (may allow tracking)'}</button><iframe title="Message" sandbox="" referrerPolicy="no-referrer" srcDoc={html}/></>:<pre>{body.body}</pre>}
 {m.attachment&&fileAccess&&<ZohoAttachmentPanel key={m.id} scope={d.session.scope} view={mode} folder={m.folder} mailboxId={box.id} messageId={m.id} employee={d.session.owner?undefined:fileAccess} auto={d.session.settings.autoFiles!==false}/>}
 <div className="md-tools">{m.folder==='inbox'&&can('email-inbox.reply')&&<><button onClick={()=>reply()}>Reply</button><button onClick={()=>reply(true)}>Reply all</button></>}{['inbox','sent'].includes(m.folder)&&can('email-compose.forward')&&<button onClick={()=>reply(false,true)}>Forward</button>}</div><div id="md-inline" data-message={m.id}/></>}</>}</article></div></>;
}
function Accounts({desk:d}:{desk:Desk}){return <div className="md-grid">{d.session.boxes.map(x=><section key={x.id}><strong>{x.address}</strong><p>{x.signature||'Authorized address'}</p></section>)}</div>}
function Preferences({desk:d,update}:{desk:Desk;update:(s:Settings)=>void}){
 const [v,set]=useState(d.session.settings);
 return <><div className="md-grid">{([['Appearance','compact','Compact message rows'],['Composer','plain','Start in plain text'],['Reading','autoRead','Mark as read on open'],['Notifications','notify','Show draft save notices'],['Attachments','autoFiles','Load file details on open'],['Signatures','signatureOn','Insert automatically']] as const).map(([title,key,label])=><section key={key}><h3>{title}</h3><label><input type="checkbox" checked={v[key]??['autoRead','autoFiles'].includes(key)} onChange={e=>set({...v,[key]:e.target.checked})}/>{label}</label>{key==='signatureOn'&&<textarea placeholder="Personal signature" value={v.signature??''} maxLength={2000} onChange={e=>set({...v,signature:e.target.value})}/>}</section>)}<section><h3>General · Default account</h3><select aria-label="Default address" value={v.preferred??''} onChange={e=>set({...v,preferred:e.target.value})}><option value="">First authorized address</option>{d.session.boxes.map(x=><option key={x.id} value={x.id}>{x.address}</option>)}</select></section></div>
 <label>Branded email designation <input value={v.designation??''} maxLength={100} placeholder="Team Member" onChange={e=>set({...v,designation:e.target.value})}/></label>
 <button className="primary" onClick={()=>d.call('settings',{value:v}).then(()=>{update(v);d.warn('Preferences saved.')}).catch(e=>d.warn(fail(e)))}>Save preferences</button></>;
}
type Draft={id:string;revision:number;value:Partial<Composition>;updated_at:string;legacy?:boolean};
function Drafts({desk:d}:{desk:Desk}){
 const {data,error,reload}=useData<{rows:Draft[]}>(d,{op:'drafts',mailbox:d.box.id});const [q,set]=useState('');
 if(!data)return error?<p role="alert">{error} <button onClick={reload}>Retry</button></p>:<Loading/>;
 return <>{d.can('email-drafts.search')&&<input placeholder="Find a draft" value={q} onChange={e=>set(e.target.value)}/>}{!data.rows.length&&<Empty title="No saved drafts"/>}{data.rows.filter(x=>JSON.stringify(x.value).toLowerCase().includes(q.toLowerCase())).map(x=><div className="md-row" key={x.id}><button className="md-item" disabled={!d.can('email-drafts.edit')&&!d.can('email-compose.send')} onClick={()=>d.open({...x.value,id:x.legacy?crypto.randomUUID():x.id,revision:x.legacy?0:x.revision})}><span className="md-avatar">✎</span><span><strong>{x.value.to||'No recipients'} · {d.box.address}</strong><b>{x.value.subject||'Untitled draft'}</b><small>{x.value.content?.replace(/<[^>]*>/g,' ')}</small><small>{stamp(x.updated_at)} IST</small></span></button>{d.can('email-drafts.trash')&&<button onClick={()=>confirm('Discard this draft?')&&d.call('discard',{id:x.id,revision:x.revision,legacy:x.legacy}).then(reload).catch(e=>d.warn(fail(e)))}>Discard</button>}</div>)}</>;
}
type Activity={id:string;employee:string;stamp:string;details?:{from:string;to:string;subject:string;schedule?:string;intent:string};outcome:string};
const outcomes:Record<string,string>={zoho_send_accepted:'Accepted by Zoho',zoho_send_unknown:'Uncertain · verify in Zoho',zoho_send_not_submitted:'Not submitted',zoho_send_rejected:'Rejected'};
function History({desk:d,scheduled=false,owner,mini=false}:{desk:Desk;scheduled?:boolean;owner:boolean;mini?:boolean}){
 const [filters,set]=useState<Record<string,string>>({}),[terms,apply]=useState(filters),[offset,move]=useState(0);
 useEffect(()=>{const t=setTimeout(()=>{apply(filters);move(0)},400);return()=>clearTimeout(t)},[filters]);
 const {data,error,reload}=useData<{rows:Activity[];more:boolean}>(d,{op:scheduled?'scheduled':'history',mailbox:scheduled?d.box.id:undefined,offset,...terms});
 return <><p>{scheduled?'Schedule requests · manage or verify pending mail in Zoho.':'Submission history · last 30 days.'} IST · Acceptance does not confirm sending or delivery.</p>
 {!mini&&<div className="md-tools">{['search',...(!scheduled?['from']:[]),...(owner?['employee']:[]),'after','before'].map(k=><label key={k}>{k} <input type={['after','before'].includes(k)?'date':'search'} value={filters[k]??''} onChange={e=>set({...filters,[k]:e.target.value})}/></label>)}<select aria-label="Outcome" onChange={e=>set({...filters,status:e.target.value})}><option value="">All statuses</option>{Object.entries(outcomes).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></div>}
 {error?<p role="alert">{error} <button onClick={reload}>Retry</button></p>:!data?<Loading/>:!data.rows.length?<Empty title="No submissions found"/>:<div className="md-table"><table><thead><tr>{['Submitted',...(owner?['Employee']:[]),'From','Recipients','Subject','Operation','Scheduled for','Provider status'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{data.rows.slice(0,mini?5:25).map(x=><tr key={x.id}><td>{stamp(x.stamp)}</td>{owner&&<td>{x.employee}</td>}<td>{x.details?.from||'—'}</td><td>{x.details?.to||'—'}</td><td>{x.details?.subject||'—'}</td><td>{x.details?.intent||'—'}</td><td>{x.details?.schedule?stamp(x.details.schedule):'—'}</td><td>{outcomes[x.outcome]}</td></tr>)}</tbody></table></div>}
 {!mini&&<><button disabled={!offset} onClick={()=>move(offset-25)}>Previous</button> {offset/25+1} <button disabled={!data?.more} onClick={()=>move(offset+25)}>Next</button></>}</>;
}
function Overview({desk:d}:{desk:Desk}){
 const inbox=d.can('email-inbox.view'),{data,error,reload}=useData<Page>(d,query(d,'inbox'),inbox);
 const drafts=useData<{rows:Draft[]}>(d,{op:'drafts',mailbox:d.box.id},d.can('email-drafts.view'));
 const scheduled=useData<{rows:Activity[];more:boolean}>(d,{op:'scheduled',mailbox:d.box.id,offset:0},d.can('email-scheduled.view'));
 const stats:Record<string,number>={'Authorized identities':d.session.boxes.length};if(d.session.registered!=null)stats['Linked accounts']=d.session.registered;
 if(scheduled.data)stats['Schedule requests · page']=scheduled.data.rows.length;
 if(data){stats['Inbox · page']=data.rows.length;stats['Unread · page']=data.rows.filter(x=>x.unread).length}
 if(drafts.data)stats['Saved drafts · loaded']=drafts.data.rows.length;
 for(const mode of ['sent','starred']){const hit=d.cache.get(JSON.stringify(query(d,mode)));if(data&&hit)stats[mode+' · cached page']=hit.data.rows.length}
 return <><details className="md-authorized"><summary>Authorized mailboxes ({d.session.boxes.length}) · <strong>{d.box.address}</strong></summary>
 <ul>{d.session.boxes.map(b=><li key={b.id} aria-current={b.id===d.box.id}>{b.address}</li>)}</ul></details>
 <div className="md-grid">{Object.entries(stats).map(([k,v])=><section key={k}>{k}<h2>{v}</h2></section>)}</div>
 {inbox&&<><h3>Recent messages · <a href="?page=email-inbox">Open Inbox →</a></h3>
 {error?<p role="alert">{error} <button onClick={reload}>Retry retrieval</button></p>:!data?<Loading/>:!data.rows.length?<InboxEmpty more={data.more} reload={reload}/>:data.rows.slice(0,5).map(x=><div className="md-recent" key={x.id}><strong>{x.unread?'● ':''}{x.sender||x.from}</strong><span>{x.subject}</span><small>{stamp(x.date)}</small></div>)}</>}
 {d.can('email-delivery.reports')&&<History desk={d} owner={d.session.owner} mini/>}</>;
}
