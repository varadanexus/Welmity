'use client';
import CommandIcon from './command-icons';
import {Preferences} from './whatsapp-campaign-preferences';
import {Lifecycle,More,toggleId,type Task} from './whatsapp-lifecycle';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {whatsappPageHref} from '../../lib/admin/whatsapp-pages';
import {AttachmentCards,type Attachment} from './whatsapp-attachment-cards';
import './whatsapp-contact-directory.css';

const api='/api/welmity-whatsapp-live';
const date=(value:string)=>value?new Date(value).toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'short'}):'—';
const label=(s:string)=>s.replaceAll('_',' ');
const thread=(id:string)=>whatsappPageHref('whatsapp-inbox')+'&conversationId='+encodeURIComponent(id);
const sections=['Overview','Contact Details','Consent & Permissions','Communication History','Attachments','Notes & Activity'];
type Summary={id:string;name:string;phone:string;email:string;category:string;country:string;consent:string;activity:string;archived:boolean;conversationId:string|null};
type Detail=Summary&{preferred:string;tags:string;notes:string;directoryKey:string;linkedName:string;revision:number;profileRevision:number|null;windowOpen:boolean;reference:string;source:string;status:string;created:string};
type Page={metrics:{total:number;active:number;granted:number};items:Summary[];more:boolean};
type Match={key:string;name:string;category:string};
type ResponseData={ok:boolean;error?:string;existing?:string;conversationId?:string;recipientId?:string;matches?:Match[]};
type Profile={item:Detail;matches:Match[];canStart:boolean;events:{operation:string;created_at:string}[];consentHistory:{source:string;revision:number;state:string;obtained_on:string;evidence:string;created_at:string}[]};
type History={messages:{id:string;text:string;direction:string;occurredAt:string;providerStatus:string;attachments:Attachment[]}[];hasOlder:boolean};
type Sender={id:string;phone:string;unknown_id:string|null;unknown_revision:number;provider:string};
class AccessError extends Error{}
async function post<T>(body:object,signal?:AbortSignal):Promise<T>{
 const res=await fetch(api,{method:'POST',credentials:'same-origin',cache:'no-store',signal,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 if([401,403].includes(res.status))throw new AccessError();
 const data=await res.json();
 if(!res.ok)throw Error(data.error||'Request unavailable.');
 return data;
}
export function Avatar({name}:{name:string}){
 return <span className="wcd-avatar" aria-hidden="true">{name?name.split(/\s+/).slice(0,2).map(s=>Array.from(s)[0]).join('').toUpperCase():<CommandIcon name="account"/>}</span>;
}
function ContactMenu({c,view,edit,act}:{c:Summary;view:()=>void;edit:()=>void;act:(t:Task)=>void}){
 const run=(op:string)=>act({op,ids:[c.id],title:c.name||c.phone});
 async function start(){
  try{
   const profile=await post<Profile>({action:'contact',recipientId:c.id});
   const id=profile.item.conversationId||(profile.canStart&&(await post<ResponseData>({action:'start_thread',recipientId:c.id,revision:profile.item.revision})).conversationId);
   if(id)location.assign(thread(id));else alert('No eligible approved template dispatch.');
  }catch{alert('Cannot start conversation. Refresh and check eligibility.');}
 }
 return <More label="Contact actions"><button onClick={view}>View</button><button disabled={c.archived} onClick={edit}>Edit</button>{c.conversationId?<a href={thread(c.conversationId)}>Open conversation</a>:<button disabled={c.archived||c.consent!=='granted'} onClick={start}>Start conversation</button>}<button onClick={()=>run('export')}>Export contact</button><button onClick={()=>run(c.archived?'unarchive':'archive')}>{c.archived?'Restore':'Archive'}</button><button className="wl-danger" onClick={()=>run('remove')}>Delete contact</button></More>;
}
export default function WhatsAppLiveDirectory(){
 const [selecting,setSelecting]=useState(false);
 const [ids,pick]=useState<string[]>([]),[task,act]=useState<Task>(),[edit,editing]=useState(false),[notice,notify]=useState('');
 const [data,set]=useState<Page>(),[query,search]=useState(''),[filter,select]=useState('all'),[page,go]=useState(0);
 const [selected,open]=useState<string>(),[nonce,refresh]=useState(0),[error,report]=useState(false);
 useEffect(()=>{
  const abort=new AbortController();set(undefined);report(false);
  const timer=setTimeout(()=>post<Page>({action:'contacts',query,filter,page},abort.signal).then(v=>{if(!abort.signal.aborted)set(v);}).catch(()=>{if(!abort.signal.aborted){open(undefined);report(true);}}),220);
  return()=>{abort.abort();clearTimeout(timer);};
 },[query,filter,page,nonce]);
 return <section className="wc-home wk-overview wcom wwa wcd">
  <div className="wc-page-heading"><div><span className="wc-kicker">WHATSAPP · DIRECTORY</span><h1>Contacts</h1></div>
   <button className="wl-bin" onClick={()=>act({op:'bin',ids:[]})}><CommandIcon name="wa-bin" size={16}/>Recycle Bin</button></div>
  <div className="wcd-overview"><span><b>{data?.metrics.total??'—'}</b> contacts</span><span><b>{data?.metrics.active??'—'}</b> active</span><span><b>{data?.metrics.granted??'—'}</b> with consent</span></div>
  <div className="wcd-card"><div className="wcd-tools">
   <input type="search" aria-label="Search contacts" placeholder="Search name, number, email, tag or reference" value={query} maxLength={100} onChange={e=>{search(e.target.value);go(0);}}/>
   <select aria-label="Filter contacts" value={filter} onChange={e=>{select(e.target.value);go(0);}}>{['all','active','archived','granted','not_recorded','declined','withdrawn'].map(k=><option key={k} value={k}>{k==='all'?'All contacts':label(k)}</option>)}</select>
  </div>
  <div className="wl-actions">
  {!!ids.length&&<b>{ids.length} selected</b>}<button onClick={()=>act({op:'export',ids,filter,query})}>Export</button>
  <button type="button" onClick={()=>{if(selecting)pick([]);setSelecting(!selecting);}}>{selecting?'Cancel Selection':'Select'}</button>
  {ids.length?<><button onClick={()=>act({op:'archive',ids})}>Archive</button><button onClick={()=>act({op:'unarchive',ids})}>Restore</button><button className="wl-danger" onClick={()=>act({op:'remove',ids})}>Delete</button><button onClick={()=>pick([])}>Clear selection</button></>:<button className="wcd-primary" onClick={()=>open('')}><CommandIcon name="wa-new" size={16}/> Add Contact</button>}
  </div>{notice&&<div role="status" className="wl-notice">{notice}</div>}
  {task&&<Lifecycle task={task} close={()=>act(undefined)} done={m=>{notify(m);act(undefined);pick([]);refresh(n=>n+1);}}/>}
  {error?<button onClick={()=>refresh(n=>n+1)}>Directory unavailable · Retry</button>:!data?<p role="status">Loading contacts…</p>:!data.items.length?<p>No contacts found. Try another search or add a contact.</p>:
  <table><thead><tr>{['Contact','WhatsApp','Email','Category','Country','Consent','Last contact','Status','Actions'].map(h=><th key={h}>{h}</th>)}</tr></thead>
   <tbody>{data.items.map(c=><tr key={c.id}><td><div className="wcd-contact-row">
    {selecting&&<input type="checkbox" className="wl-check" aria-label={'Select '+(c.name||c.phone)} checked={ids.includes(c.id)} onChange={()=>pick(toggleId(ids,c.id))}/>}
    <button className="wcd-person" onClick={()=>open(c.id)}><Avatar name={c.name}/>{c.name||c.phone}</button>
   </div></td>
    <td>{c.phone}</td><td>{c.email||'—'}</td><td>{c.category}</td><td>{c.country||'—'}</td><td><span className={'wcd-pill '+c.consent}>{label(c.consent)}</span></td><td>{date(c.activity)}</td><td>{c.archived?'Archived':'Active'}</td><td><ContactMenu c={c} view={()=>open(c.id)} edit={()=>{editing(true);open(c.id);}} act={act}/></td></tr>)}</tbody></table>}
  <div className="wcd-tools"><button disabled={!page} onClick={()=>go(page-1)}>Previous</button> Page {page+1} <button disabled={!data?.more} onClick={()=>go(page+1)}>Next</button></div></div>
  {selected!==undefined&&<ContactDrawer edit={edit} initial={selected} close={()=>{editing(false);open(undefined);}} changed={()=>refresh(n=>n+1)}/>}
 </section>;
}
const groups=[['Personal',['firstName','First name',80],['lastName','Last name',80],['displayName','Preferred display name',150]],
 ['Communication',['phone','WhatsApp number (+ country code)',32],['alternate','Alternate mobile',35],['email','Email',180],['channel','Preferred channel',20]],
 ['Location',['country','Country',100],['state','State or province',100],['city','City',100]],
 ['Classification',['category','Category',20],['organization','Organisation',150],['language','Preferred language',80],['tags','Tags (comma separated)',160]],
 ['Additional',['notes','Internal notes',600]]] as const;
function field(item:Detail|undefined,key:string){return String(item?.[key as keyof Detail]??'');}
function ContactForm({item,sender,matches,prefill}:{prefill?:string;item?:Detail;sender?:Sender;matches:Match[]}){
 return <>
  {sender&&<p>Review the sender and number. This keeps the original conversation. {sender.provider&&<>Unverified provider name: {sender.provider}</>}</p>}
  {groups.map(([title,...fields])=><fieldset key={title}><legend>{title}</legend>{fields.map(([key,title,max])=><label key={key}>{title}
   {key==='category'||key==='channel'?<select name={key} defaultValue={field(item,key)||(key==='category'?'general':'')}>{(key==='category'?['general','partner','patient']:['','WhatsApp','Email','Phone']).map(v=><option key={v} value={v}>{v||'Not specified'}</option>)}</select>:
    <input name={key} defaultValue={key==='phone'?item?.phone??sender?.phone??prefill:key==='displayName'?item?.preferred:field(item,key)} required={key==='phone'} type={key==='email'?'email':key==='phone'||key==='alternate'?'tel':'text'} readOnly={key==='phone'&&!!(sender||item)} maxLength={max}/>}
  </label>)}</fieldset>)}
  <small>Use operational details only. Do not enter medical, passport or government ID information.</small>
  {(matches.length>0||item?.directoryKey)&&<label>Directory identity · confirm an exact match<select name="directoryKey" required defaultValue={item?.directoryKey||''}><option value="">Review identity…</option>{matches.map(m=><option key={m.key} value={m.key}>{m.name} · {m.category} · {m.key.split(':')[0]}</option>)}<option value="distinct">Separate identity / remove link</option></select></label>}
  <p>Consent · {label(item?.consent??'not_recorded')}. Record evidence separately in Consent &amp; Permissions.</p>
  {sender&&<label><input name="review" type="checkbox" required/> I verified this sender and number. Save without granting consent.</label>}
  <button className="wcd-primary">Save Contact</button>
 </>;
}

export function ContactDrawer({initial,sender,close,changed,edit=false,prefill}:{prefill?:string;initial:string;sender?:Sender;close:()=>void;changed:()=>void;edit?:boolean}){
 const ref=useRef<HTMLDialogElement>(null),lock=useRef(false);
 const [id,select]=useState(initial),[data,set]=useState<Profile>(),[editing,toggle]=useState(!initial||edit);
 const [section,tab]=useState(0),[busy,working]=useState(false),[error,report]=useState('');
 const [result,show]=useState<ResponseData>(),[nonce,refresh]=useState(0),[history,load]=useState<History>();
 const item=data?.item;
 const [task,act]=useState<Task>();
 useEffect(()=>{const el=ref.current!;el.showModal();return()=>el.close();},[]);
 useEffect(()=>{
  if(!id)return;
  const a=new AbortController();set(undefined);load(undefined);report('');
  post<Profile>({action:'contact',recipientId:id},a.signal).then(v=>{if(!a.signal.aborted)set(v);}).catch(()=>{if(!a.signal.aborted)report('Profile unavailable. Close and refresh.');});
  return()=>a.abort();
 },[id,nonce]);
 useEffect(()=>{
  if(!item?.conversationId||![3,4].includes(section))return;
  const a=new AbortController();load(undefined);
  fetch(api+'?view=inbox&conversationId='+item.conversationId,{cache:'no-store',signal:a.signal}).then(async r=>{
   if(!r.ok)throw Error();const v=await r.json();if(!a.signal.aborted&&v.conversationId===item.conversationId)load(v);
  }).catch(()=>{if(!a.signal.aborted){set(undefined);report('History unavailable. Close and refresh.');}});
  return()=>a.abort();
 },[item,section]);
 async function mutate(action:string,values:Record<string,unknown>={}){
  if(lock.current)return;
  lock.current=true;working(true);report('');show(undefined);
  try{
   const v=await post<ResponseData>({...values,action,recipientId:id||undefined,revision:item?.revision,profileRevision:item?.profileRevision,
    unknownId:!id?sender?.unknown_id:undefined,unknownRevision:sender?.unknown_revision,conversationId:sender?.id});
   if(!v.ok){show(v);report(v.error||'Review contact.');return;}
   if(v.conversationId){window.location.assign(thread(v.conversationId));return;}
   changed();
   if(sender){close();return;}
   if(v.recipientId)select(v.recipientId);
   set(undefined);toggle(false);refresh(n=>n+1);
  }catch(e){if(e instanceof AccessError){changed();close();}else report(e instanceof Error?e.message:'Update unavailable.');}
  finally{lock.current=false;working(false);}
 }
 function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault();const v=Object.fromEntries(new FormData(e.currentTarget));
  if(editing){
   const displayName=String(v.displayName||'').trim()||[v.firstName,v.lastName].filter(Boolean).join(' ');
   void mutate('save_contact',{...v,displayName,confirm:v.review==='on',distinct:v.directoryKey==='distinct',directoryKey:v.directoryKey==='distinct'?null:v.directoryKey});
  }else void mutate('consent',{...v,confirm:v.confirm==='on'});
 }
 function reset(){show(undefined);report('');}
 return <dialog className="wcd-drawer" ref={ref} aria-label="Contact profile" onCancel={e=>{e.preventDefault();if(!busy)close();}}>
  <header><div><small>WHATSAPP · CONTACTS</small><h2>{editing?id?'Edit Contact':'Add Contact':'Contact profile'}</h2></div><button disabled={busy} onClick={close}>Close</button></header>
  <fieldset disabled={busy} className="wcd-body">
   {id&&!item&&!error&&<p>Loading profile…</p>}
   {editing&&(!id||item)?<form onSubmit={submit} autoComplete="off"><ContactForm prefill={prefill} item={item} sender={sender} matches={result?.matches??data?.matches??[]}/></form>:item&&data&&<>
    <div className="wcd-identity"><Avatar name={item.name}/><div><h3>{item.name||item.phone}</h3>{item.name&&item.phone} · {item.category}</div></div>
    {task&&<Lifecycle task={task} close={()=>act(undefined)} done={()=>{act(undefined);changed();close();}}/>}<div className="wcd-tools"><ContactMenu c={item} view={()=>tab(0)} edit={()=>toggle(true)} act={act}/>{!item.archived&&<button onClick={()=>{reset();toggle(true);}}>Edit Contact</button>}
     {item.conversationId?<a href={thread(item.conversationId)}>Open Conversation <CommandIcon name="arrow" size={16}/></a>:data.canStart&&<button onClick={()=>mutate('start_thread')}>Start Conversation</button>}</div>
    <nav>{sections.map((s,i)=><button key={s} aria-pressed={section===i} onClick={()=>{reset();tab(i);}}>{s}</button>)}</nav>
    {section===0&&<><dl>{Object.entries({'Record status':item.archived?'Archived':'Active',Consent:label(item.consent),'Service window':item.windowOpen?'Open':'Closed','Last communication':date(item.activity),Tags:item.tags,Directory:item.linkedName||(item.directoryKey?'Link inactive':'Not linked'),Created:date(item.created)}).map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v||'—'}</dd></div>)}</dl>
     <details><summary>Technical details</summary>{item.reference}<br/>{item.id}<br/>{item.directoryKey}</details>
     {item.consent==='granted'?<p>Withdraw consent with evidence before archiving.</p>:<button onClick={()=>{if(window.confirm('Change archive status? History will be retained.'))void mutate(item.archived?'restore_contact':'archive_contact',{confirm:true});}}>{item.archived?'Restore Contact':'Archive Contact'}</button>}</>}
    {section===1&&<dl>{groups.slice(0,4).flatMap(([, ...fields])=>fields.map(([k,title])=><div key={k}><dt>{title}</dt><dd>{field(item,k)||'—'}</dd></div>))}</dl>}
    {section===2&&<><h3>Operational Consent · {label(item.consent)}</h3>{!item.archived&&<form key={item.revision} onSubmit={submit} autoComplete="off">
     <label>Decision<select name="state" required><option value="">Select decision</option>{item.consent==='granted'?<option value="withdrawn">Withdrawn</option>:<option value="granted">Granted</option>}{item.consent==='not_recorded'&&<option value="declined">Declined</option>}</select></label>
     <label>Consent source<select required name="source"><option value="">Choose evidence source</option>{['direct_whatsapp_opt_in','web_form_opt_in','written_consent','partner_business_contact'].map(s=><option key={s} value={s}>{label(s)}</option>)}</select></label>
     <label>Evidence reference<input required name="evidence" minLength={3} maxLength={100} placeholder="Reference only · no personal details"/></label>
     <label>Date obtained (IST)<input type="date" name="obtained" required/></label>
     <label><input type="checkbox" required name="confirm"/> I verified genuine evidence for this decision.</label>
     <button className="wcd-primary">{item.consent==='granted'?'Withdraw Consent':'Record Consent'}</button></form>}
     <h3>Consent history</h3>{!data.consentHistory.length&&<p>No consent events recorded.</p>}{data.consentHistory.map(e=><p key={e.revision}>{label(e.state)} · {label(e.source)} · {e.obtained_on||date(e.created_at)} · {e.evidence||'Legacy entry'}</p>)}</>}
    {section===2&&<Preferences key={item.id} id={item.id}/>}
    {(section===3||section===4)&&(!item.conversationId?<p>No conversation yet.</p>:!history?<p>Loading history…</p>:<>
     {history.hasOlder&&<p>Most recent 100 messages</p>}{!history.messages.some(m=>section===3||m.attachments.length)&&<p>Nothing recorded here yet.</p>}
     {history.messages.filter(m=>section===3||m.attachments.length).map(m=><article key={m.id}><small>{date(m.occurredAt)} · {m.direction} {m.providerStatus}</small>{section===3?<p>{m.text??'Content unavailable'}</p>:<AttachmentCards items={m.attachments} conversationId={m.direction==='outbound'?item.conversationId??undefined:undefined}/>}</article>)}
    </>)}
    {section===5&&<><h3>Internal notes</h3><p>{item.notes||'No notes yet.'}</p><h3>Recent activity</h3>{data.events.map((e,i)=><p key={i}>{date(e.created_at)} · {e.operation}</p>)}</>}
   </>}
   {error&&<p role="alert">{error}</p>}
   {result?.existing&&<button onClick={()=>{select(result.existing!);toggle(false);reset();}}>Review existing contact</button>}
   {result?.conversationId&&<a href={thread(result.conversationId)}>Review original conversation <CommandIcon name="arrow" size={16}/></a>}
  </fieldset>
 </dialog>;
}
