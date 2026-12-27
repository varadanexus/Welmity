'use client';
import CommandIcon from './command-icons';
import type {CommandActor} from './command-navigation';
import {permitsCommunication,type CommunicationAction} from '../../lib/admin/communication-access';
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
type ScopedContact=Summary&{revision:number;profileRevision:number|null;profileReady:boolean;fields?:Record<string,string>};
type Scope={can:(action:string)=>boolean;rows:ScopedContact[]};
type Position={offset:number;after?:string};
type Page={metrics:{total:number;active:number;granted:number};items:Summary[];more:boolean;scope?:Scope;next?:Position;examined?:number};
async function scopedRequest<T>(key:string,body:object,signal?:AbortSignal):Promise<T>{
 const r=await fetch('/api/welmity-whatsapp-assigned',{method:'POST',credentials:'same-origin',cache:'no-store',signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,key:'whatsapp-live-contacts.'+key})});
 if(!r.ok)throw new AccessError();return r.json();
}
async function directory(staff:CommandActor,query:string,filter:string,position:Position,signal:AbortSignal):Promise<Page>{
 const archived=filter==='archived';
 const v=await scopedRequest<{items:Omit<ScopedContact,'email'|'conversationId'|'activity'>[];more:boolean;manage:boolean;start:boolean;metrics:Page['metrics'];next?:Position;examined:number}>(archived?'restore':'view',{directory:true,query,filter,...position},signal);
 const can=(action:string)=>(action==='profile'||v.manage)&&(action!=='start'||v.start)&&permitsCommunication(staff,('whatsapp-live-contacts.'+action) as CommunicationAction);
 const items=v.items.map(r=>({...r,country:r.country??'',email:'',activity:'',conversationId:null}));
 return {items,more:v.more,next:v.next,examined:v.examined,metrics:v.metrics,scope:{rows:items,can}};
}
export async function chatContacts(staff:CommandActor,query:string,position:Position,signal:AbortSignal){
 const result=await directory(staff,query,'active',position,signal);
 const items=(result.scope?.rows??[]).filter(c=>!c.archived&&c.consent==='granted');
 return {items,next:result.next,ready:result.scope?.can('start')===true};
}
export async function startChat(id:string,revision:number){
 const result=await scopedRequest<ResponseData>('start',{id,revision,confirm:true}).catch(()=>undefined);
 if(!result?.ok||!result.conversationId)throw Error('Unable to open chat. Refresh and check access, consent and messaging availability.');
 return result.conversationId;
}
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
function ContactMenu({c,view,edit,act,scope}:{scope?:Scope;c:Summary;view:()=>void;edit:()=>void;act:(t:Task)=>void}){
 if(scope)return <More label="Contact actions"><button onClick={view}>View</button>{!c.archived&&scope.rows.find(r=>r.id===c.id)?.profileReady&&scope.can('edit')&&scope.can('profile')&&<button onClick={edit}>Edit</button>}</More>;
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
export default function WhatsAppLiveDirectory({staff}:{staff?:CommandActor}){
 return <Directory key={staff?JSON.stringify([staff.id,staff.permissions]):'owner'} staff={staff}/>;
}
function Directory({staff}:{staff?:CommandActor}){
 const [positions,track]=useState<Position[]>([]);
 function reset(){track([]);go(0);open(undefined);editing(false)}
 const [selecting,setSelecting]=useState(false);
 const [ids,pick]=useState<string[]>([]),[task,act]=useState<Task>(),[edit,editing]=useState(false),[notice,notify]=useState('');
 const [data,set]=useState<Page>(),[query,search]=useState(''),[filter,select]=useState('all'),[page,go]=useState(0);
 const [selected,open]=useState<string>(),[nonce,refresh]=useState(0),[error,report]=useState(false);
 useEffect(()=>{
  const abort=new AbortController();set(undefined);report(false);
  const timer=setTimeout(()=>{if(staff&&document.hidden)return;void (staff?directory(staff,query,filter,positions.at(-1)??{offset:0},abort.signal):post<Page>({action:'contacts',query,filter,page},abort.signal)).then(v=>{if(!abort.signal.aborted&&(!staff||!document.hidden))set(v);}).catch(()=>{if(!abort.signal.aborted){open(undefined);report(true);}})},220);
  return()=>{abort.abort();clearTimeout(timer);};
 },[query,filter,page,nonce,staff,positions]);
 useEffect(()=>{if(!staff)return;const clear=()=>{set(undefined);open(undefined);editing(false);refresh(n=>n+1)};document.addEventListener('visibilitychange',clear);window.addEventListener('pagehide',clear);window.addEventListener('pageshow',clear);return()=>{document.removeEventListener('visibilitychange',clear);window.removeEventListener('pagehide',clear);window.removeEventListener('pageshow',clear)}},[staff]);
 const scope=data?.scope;
 const filters=staff?['active',...(scope?.can('restore')||filter==='archived'?['archived']:[])]:['all','active','archived','granted','not_recorded','declined','withdrawn'];
 return <section className="wc-home wk-overview wcom wwa wcd">
  <div className="wc-page-heading"><div><span className="wc-kicker">WHATSAPP · DIRECTORY</span><h1>Contacts</h1></div>
   {staff?<button className="wa-secondary" onClick={()=>refresh(n=>n+1)}>Refresh</button>:<button className="wl-bin" onClick={()=>act({op:'bin',ids:[]})}><CommandIcon name="wa-bin" size={16}/>Recycle Bin</button>}</div>
  <div className="wcd-overview">{staff&&<span>On this page</span>}<span><b>{data?.metrics.total??'—'}</b> contacts</span><span><b>{data?.metrics.active??'—'}</b> active</span><span><b>{data?.metrics.granted??'—'}</b> with consent</span></div>
  <div className="wcd-card"><div className="wcd-tools">
   <input type="search" aria-label="Search contacts" placeholder={staff?`${filter!=='archived'&&permitsCommunication(staff,'whatsapp-live-contacts.profile')?'Name, organisation, ':''}${permitsCommunication(staff,'whatsapp-live-contacts.phone')?'phone number':'last digits'}, category or reference`:'Search name, number, email, tag or reference'} value={query} maxLength={100} onChange={e=>{search(e.target.value);if(staff)reset();else go(0)}}/>
   <select aria-label="Filter contacts" value={staff&&filter==='all'?'active':filter} onChange={e=>{select(e.target.value);if(staff)reset();else go(0)}}>{filters.map(k=><option key={k} value={k}>{k==='all'?'All contacts':label(k)}</option>)}</select>
  </div>
  <div className="wl-actions">
  {!staff&&<>{!!ids.length&&<b>{ids.length} selected</b>}<button onClick={()=>act({op:'export',ids,filter,query})}>Export</button>
  <button type="button" onClick={()=>{if(selecting)pick([]);setSelecting(!selecting);}}>{selecting?'Cancel Selection':'Select'}</button>
  </>}
  {(!staff||scope?.can('enroll'))&&<>
  {ids.length?<><button onClick={()=>act({op:'archive',ids})}>Archive</button><button onClick={()=>act({op:'unarchive',ids})}>Restore</button><button className="wl-danger" onClick={()=>act({op:'remove',ids})}>Delete</button><button onClick={()=>pick([])}>Clear selection</button></>:<button className="wcd-primary" onClick={()=>open('')}><CommandIcon name="wa-new" size={16}/> Add Contact</button>}
  </>}</div>{notice&&<div role="status" className="wl-notice">{notice}</div>}
  {task&&<Lifecycle task={task} close={()=>act(undefined)} done={m=>{notify(m);act(undefined);pick([]);refresh(n=>n+1);}}/>}
  {scope&&query.trim()&&<p role="status">Checked {data?.examined} authorized contacts in this batch. {data?.more?'Continue to search the next batch.':'End of search.'}</p>}
  {error?<button onClick={()=>refresh(n=>n+1)}>Directory unavailable · Retry</button>:!data?<p role="status">Loading contacts…</p>:!data.items.length?<p>{staff&&query.trim()?'No matches in this batch.':'No contacts found. Try another search or add a contact.'}</p>:
  <table><thead><tr>{['Contact','WhatsApp','Email','Category','Country','Consent','Last contact','Status','Actions'].map(h=><th key={h}>{h}</th>)}</tr></thead>
   <tbody>{data.items.map(c=><tr key={c.id}><td><div className="wcd-contact-row">
    {selecting&&<input type="checkbox" className="wl-check" aria-label={'Select '+(c.name||c.phone)} checked={ids.includes(c.id)} onChange={()=>pick(toggleId(ids,c.id))}/>}
    <button className="wcd-person" onClick={()=>open(c.id)}><Avatar name={c.name}/>{c.name||c.phone}</button>
   </div></td>
    <td>{c.phone}</td><td>{c.email||'—'}</td><td>{c.category}</td><td>{c.country||'—'}</td><td><span className={'wcd-pill '+c.consent}>{label(c.consent)}</span></td><td>{date(c.activity)}</td><td>{c.archived?'Archived':'Active'}</td><td><ContactMenu scope={scope} c={c} view={()=>open(c.id)} edit={()=>{editing(true);open(c.id);}} act={act}/></td></tr>)}</tbody></table>}
  <div className="wcd-tools"><button disabled={!page} onClick={()=>{if(staff)track(positions.slice(0,-1));go(page-1)}}>Previous</button> {staff&&query.trim()?'Batch':'Page'} {page+1} <button disabled={!data?.more||!!staff&&!data.next} onClick={()=>{if(staff&&data?.next)track([...positions,data.next]);go(page+1)}}>{staff&&query.trim()?'Continue search':'Next'}</button></div></div>
  {selected!==undefined&&(!staff||scope)&&<ContactDrawer scope={scope} edit={edit} initial={selected} close={()=>{editing(false);open(undefined);}} changed={()=>refresh(n=>n+1)}/>}
 </section>;
}
const groups=[['Personal',['firstName','First name',80],['lastName','Last name',80],['displayName','Preferred display name',150]],
 ['Communication',['phone','WhatsApp number (+ country code)',32],['alternate','Alternate mobile',35],['email','Email',180],['channel','Preferred channel',20]],
 ['Location',['country','Country',100],['state','State or province',100],['city','City',100]],
 ['Classification',['category','Category',20],['organization','Organisation',150],['language','Preferred language',80],['tags','Tags (comma separated)',160]],
 ['Additional',['notes','Internal notes',600]]] as const;
function field(item:Detail|undefined,key:string){return String(item?.[key as keyof Detail]??'');}
function ContactForm({item,sender,matches,prefill,restricted}:{restricted?:ScopedContact|true;prefill?:string;item?:Detail;sender?:Sender;matches:Match[]}){
 const permitted=restricted===true?['phone','category']:restricted?['displayName','organization','language','country']:undefined;
 return <>
  {sender&&<p>Review the sender and number. This keeps the original conversation. {sender.provider&&<>Unverified provider name: {sender.provider}</>}</p>}
  {groups.map(([title,...fields])=>fields.some(([k])=>!permitted||permitted.includes(k))&&<fieldset key={title}><legend>{title}</legend>{fields.filter(([k])=>!permitted||permitted.includes(k)).map(([key,title,max])=><label key={key}>{title}
   {key==='category'||key==='channel'?<select name={key} defaultValue={field(item,key)||(key==='category'?'general':'')}>{(key==='category'?['general','partner','patient']:['','WhatsApp','Email','Phone']).map(v=><option key={v} value={v}>{v||'Not specified'}</option>)}</select>:
    <input name={key} defaultValue={restricted&&restricted!==true?restricted.fields?.[key]:key==='phone'?item?.phone??sender?.phone??prefill:key==='displayName'?item?.preferred:field(item,key)} required={key==='phone'||!!restricted&&key==='displayName'} type={key==='email'?'email':key==='phone'||key==='alternate'?'tel':'text'} readOnly={key==='phone'&&!!(sender||item)} maxLength={max}/>}
  </label>)}</fieldset>)}
  <small>Use operational details only. Do not enter medical, passport or government ID information.</small>
  {(matches.length>0||item?.directoryKey)&&<label>Directory identity · confirm an exact match<select name="directoryKey" required defaultValue={item?.directoryKey||''}><option value="">Review identity…</option>{matches.map(m=><option key={m.key} value={m.key}>{m.name} · {m.category} · {m.key.split(':')[0]}</option>)}<option value="distinct">Separate identity / remove link</option></select></label>}
  <p>Consent · {label(restricted&&restricted!==true?restricted.consent:item?.consent??'not_recorded')}. Record evidence separately in Consent &amp; Permissions.</p>
  {sender&&<label><input name="review" type="checkbox" required/> I verified this sender and number. Save without granting consent.</label>}
  <button className="wcd-primary">Save Contact</button>
 </>;
}

function ProfileFields({item,row}:{item?:Detail;row?:ScopedContact}){
 return <dl>{groups.slice(0,4).flatMap(([, ...fields])=>fields.map(([k,title])=>{
  if(row&&!['displayName','organization','language','country','category','phone'].includes(k))return null;
  const value=row?k==='phone'?row.phone:k==='category'?row.category:row.fields?.[k]:field(item,k);
  return <div key={k}><dt>{title}</dt><dd>{value||'—'}</dd></div>;
 }))}</dl>;
}
function ConsentForm({contact,decisions,submit,scoped=false}:{contact:Summary;decisions:string[];submit:(e:FormEvent<HTMLFormElement>)=>void;scoped?:boolean}){
 return <><h3>Operational Consent · {label(contact.consent)}</h3>{!contact.archived&&decisions.length>0&&<form onSubmit={submit} autoComplete="off">
  <label>Decision<select name="state" required defaultValue=""><option value="">Select decision</option>{decisions.map(k=><option key={k} value={k}>{label(k)}</option>)}</select></label>
  <label>Consent source<select required name="source"><option value="">Choose evidence source</option>{['direct_whatsapp_opt_in','web_form_opt_in','written_consent',...(!scoped?['partner_business_contact']:[])].map(s=><option key={s} value={s}>{label(s)}</option>)}</select></label>
  <label>Evidence reference<input required name="evidence" minLength={3} maxLength={100} placeholder="Reference only · no personal details"/></label>
  <label>Date obtained (IST)<input type="date" name={scoped?'date':'obtained'} required/></label>
  <label><input type="checkbox" required name="confirm"/> I verified genuine evidence for this decision and any new opt-in is later than the prior refusal or withdrawal.</label>
  <button className="wcd-primary">{contact.consent==='granted'?'Withdraw Consent':'Record Consent'}</button></form>}</>;
}
function ContactOverview({contact,details}:{contact:Summary;details?:Detail}){
 const values={'Record status':contact.archived?'Archived':'Active',Consent:label(contact.consent),...(details?{'Service window':details.windowOpen?'Open':'Closed','Last communication':date(details.activity),Tags:details.tags,Directory:details.linkedName||(details.directoryKey?'Link inactive':'Not linked'),Created:date(details.created)}:{})};
 return <dl>{Object.entries(values).map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v||'—'}</dd></div>)}</dl>;
}
export function ContactDrawer({initial,sender,allConversations=false,suffix,delegated=false,close,changed,edit=false,prefill,scope}:{scope?:Scope;prefill?:string;initial:string;sender?:Sender;allConversations?:boolean;suffix?:string;delegated?:boolean;close:()=>void;changed:()=>void;edit?:boolean}){
 const ref=useRef<HTMLDialogElement>(null),lock=useRef(false);
 const [id,select]=useState(initial),[data,set]=useState<Profile>(),[editing,toggle]=useState(!initial||edit);
 const [section,tab]=useState(0),[busy,working]=useState(false),[error,report]=useState('');
 const [result,show]=useState<ResponseData>(),[nonce,refresh]=useState(0),[history,load]=useState<History>();
 const item=data?.item;
 const [task,act]=useState<Task>();
 useEffect(()=>{const el=ref.current!;el.showModal();return()=>el.close();},[]);
 useEffect(()=>{
  if(!id||scope)return;
  const a=new AbortController();set(undefined);load(undefined);report('');
  post<Profile>({action:'contact',recipientId:id},a.signal).then(v=>{if(!a.signal.aborted)set(v);}).catch(()=>{if(!a.signal.aborted)report('Profile unavailable. Close and refresh.');});
  return()=>a.abort();
 },[id,nonce,scope]);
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
    if(sender&&delegated){
     if(lock.current)return;
     lock.current=true;working(true);report('');
     void scopedRequest<ResponseData>('convert',{phone:v.phone,category:v.category,all:allConversations,
      unknownId:sender.unknown_id,unknownRevision:sender.unknown_revision,conversationId:sender.id,confirm:v.review==='on'})
      .then(result=>{if(!result.ok)throw Error();changed();close();})
      .catch(()=>report('Could not save this sender. Check the number and refresh the unsaved list.'))
      .finally(()=>{lock.current=false;working(false);});
    }
    else void mutate('save_contact',{...v,displayName,confirm:v.review==='on',distinct:v.directoryKey==='distinct',directoryKey:v.directoryKey==='distinct'?null:v.directoryKey});
  }else void mutate('consent',{...v,confirm:v.confirm==='on'});
 }
 function reset(){show(undefined);report('');}
 const row=scope?.rows.find(r=>r.id===id);
 const contact=scope?row:item;
 const canEdit=!!row?.profileReady&&!row.archived&&scope?.can('profile')&&scope.can('edit');
 const tabs=sections.map((name,index)=>({name,index})).filter(({index})=>!scope||index===0||index===2||index===1&&row?.profileReady);
 const navigation=<nav>{tabs.map(({name,index})=><button key={name} aria-pressed={section===index} onClick={()=>{reset();tab(index)}}>{name}</button>)}</nav>;
 const decisions=row?.consent==='granted'?['withdraw']:row?.consent==='not_recorded'?['grant','decline']:['reinstate'];
 async function saveScoped(action:string,values:object={}){
  if(lock.current||!scope?.can(action)||id&&!row||action==='edit'&&!canEdit)return;
  lock.current=true;working(true);
  try{
   const result=await scopedRequest<ResponseData>(action,{...values,id:row?.id,revision:row?.revision,confirm:true});
   if(action==='start'){
    if(!result.ok||!result.conversationId)throw Error();
    window.location.assign(thread(result.conversationId));return;
   }
   changed();close();
  }catch{report(action==='start'?'Check Inbox for an existing conversation. Otherwise refresh and verify consent, approved templates, release and budget eligibility.':'Update unavailable. Close and refresh to verify the current record before retrying.')}
  finally{lock.current=false;working(false)}
 }
 return <dialog className="wcd-drawer" ref={ref} aria-label="Contact profile" onCancel={e=>{e.preventDefault();if(!busy)close();}}>
  <header><div><small>WHATSAPP · CONTACTS</small><h2>{editing?id?'Edit Contact':'Add Contact':'Contact profile'}</h2></div><button disabled={busy} onClick={close}>Close</button></header>
  <fieldset disabled={busy} className="wcd-body">
   {!editing&&contact&&<div className="wcd-identity"><Avatar name={contact.name}/><div><h3>{contact.name||contact.phone}</h3>{contact.name&&contact.phone} · {contact.category}</div></div>}
   {scope?<>{editing?(!id||row)&&<form autoComplete="off" onSubmit={e=>{e.preventDefault();const fields=Object.fromEntries(new FormData(e.currentTarget));void (row?saveScoped('edit',{fields,profileRevision:row.profileRevision}):saveScoped('enroll',fields))}}><ContactForm restricted={row??true} matches={[]}/></form>:row&&<>
    <div className="wcd-tools">{canEdit&&<button onClick={()=>toggle(true)}>Edit Contact</button>}
    {!row.archived&&row.consent==='granted'&&scope.can('start')&&<button onClick={()=>{if(confirm('Open a conversation without sending a message?'))void saveScoped('start')}}>Start Conversation</button>}
    {!row.archived&&(!scope.can('start')||row.consent!=='granted')&&<small>{row.consent!=='granted'?'New chat requires granted consent.':'New chat requires Contacts Start, Inbox All, Initiate and Send access, and an active template messaging release.'}</small>}
    {!row.archived&&row.consent==='granted'?<p>Withdraw consent with evidence before archiving.</p>:scope.can(row.archived?'restore':'archive')&&<button onClick={()=>{if(confirm('Change archive status? History will be retained.'))void saveScoped(row.archived?'restore':'archive')}}>{row.archived?'Restore':'Archive'}</button>}</div>
    {navigation}
    {section===0&&<ContactOverview contact={row}/>}
    {!row.archived&&scope.can('profile')&&!row.profileReady&&<p role="status">Profile unavailable. Refresh the directory to try again.</p>}
    {section===1&&row.profileReady&&<ProfileFields row={row}/>}
    {section===2&&<ConsentForm contact={row} scoped decisions={decisions.filter(scope.can)} submit={e=>{e.preventDefault();const f=new FormData(e.currentTarget),k=String(f.get('state'));if(decisions.includes(k)&&f.has('confirm'))void saveScoped(k,{source:f.get('source'),date:f.get('date'),evidence:f.get('evidence')})}}/>}
   </>}</>:<>{id&&!item&&!error&&<p>Loading profile…</p>}
   {editing&&(!id||item)?<form onSubmit={submit} autoComplete="off">{sender&&delegated?<><p>Verify the original sender{suffix?' ending in '+suffix:''}. Saving keeps the conversation and does not grant consent.</p>
    <label>Full WhatsApp number with country code<input name="phone" required type="tel" defaultValue={sender.phone.startsWith('+')?sender.phone:''} placeholder="+91…" maxLength={16}/></label>
    <label>Category<select name="category" defaultValue="general"><option value="general">General</option><option value="patient">Patient</option><option value="partner">Partner</option></select></label>
    <label><input type="checkbox" name="review" required/> I verified the sender and number.</label>
    <button type="submit" className="wa-primary" disabled={busy}>Save contact</button></>:<ContactForm prefill={prefill} item={item} sender={sender} matches={result?.matches??data?.matches??[]}/>}</form>:item&&data&&<>
    {task&&<Lifecycle task={task} close={()=>act(undefined)} done={()=>{act(undefined);changed();close();}}/>}<div className="wcd-tools"><ContactMenu c={item} view={()=>tab(0)} edit={()=>toggle(true)} act={act}/>{!item.archived&&<button onClick={()=>{reset();toggle(true);}}>Edit Contact</button>}
     {item.conversationId?<a href={thread(item.conversationId)}>Open Conversation <CommandIcon name="arrow" size={16}/></a>:data.canStart&&<button onClick={()=>mutate('start_thread')}>Start Conversation</button>}</div>
    {navigation}
    {section===0&&<><ContactOverview contact={item} details={item}/>
     <details><summary>Technical details</summary>{item.reference}<br/>{item.id}<br/>{item.directoryKey}</details>
     {item.consent==='granted'?<p>Withdraw consent with evidence before archiving.</p>:<button onClick={()=>{if(window.confirm('Change archive status? History will be retained.'))void mutate(item.archived?'restore_contact':'archive_contact',{confirm:true});}}>{item.archived?'Restore Contact':'Archive Contact'}</button>}</>}
    {section===1&&<ProfileFields item={item}/>}
    {section===2&&<><ConsentForm key={item.revision} contact={item} submit={submit} decisions={item.consent==='granted'?['withdrawn']:item.consent==='not_recorded'?['granted','declined']:['granted']}/>
     <h3>Consent history</h3>{!data.consentHistory.length&&<p>No consent events recorded.</p>}{data.consentHistory.map(e=><p key={e.revision}>{label(e.state)} · {label(e.source)} · {e.obtained_on||date(e.created_at)} · {e.evidence||'Legacy entry'}</p>)}</>}
    {section===2&&<Preferences key={item.id} id={item.id}/>}
    {(section===3||section===4)&&(!item.conversationId?<p>No conversation yet.</p>:!history?<p>Loading history…</p>:<>
     {history.hasOlder&&<p>Most recent 100 messages</p>}{!history.messages.some(m=>section===3||m.attachments.length)&&<p>Nothing recorded here yet.</p>}
     {history.messages.filter(m=>section===3||m.attachments.length).map(m=><article key={m.id}><small>{date(m.occurredAt)} · {m.direction} {m.providerStatus}</small>{section===3?<p>{m.text??'Content unavailable'}</p>:<AttachmentCards items={m.attachments} conversationId={m.direction==='outbound'?item.conversationId??undefined:undefined}/>}</article>)}
    </>)}
    {section===5&&<><h3>Internal notes</h3><p>{item.notes||'No notes yet.'}</p><h3>Recent activity</h3>{data.events.map((e,i)=><p key={i}>{date(e.created_at)} · {e.operation}</p>)}</>}
   </>}
   </>}
   {error&&<p role="alert">{error}</p>}
   {result?.existing&&<button onClick={()=>{select(result.existing!);toggle(false);reset();}}>Review existing contact</button>}
   {result?.conversationId&&<a href={thread(result.conversationId)}>Review original conversation <CommandIcon name="arrow" size={16}/></a>}
  </fieldset>
 </dialog>;
}
