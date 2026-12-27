'use client';
import {useHandoff} from './lead-handoff';
import type {CommandActor} from './command-navigation';
import {permitsCommunication} from '../../lib/admin/communication-access';
import {DailyControls} from './whatsapp-assigned/daily-controls';
import {Lifecycle,More,toggleId,type Task} from './whatsapp-lifecycle';
import {AttachmentCards,type Attachment} from './whatsapp-attachment-cards';

import {Fragment,useEffect,useLayoutEffect,useState,useRef} from 'react';
import Link from 'next/link';
import CommandIcon from './command-icons';
import {TemplatePicker,scopedMessage} from './whatsapp-template-picker';
import {estimate} from '../../lib/admin/whatsapp-template-messaging';
import {whatsappPageHref} from '../../lib/admin/whatsapp-pages';
import {InboxReadError,startInboxPolling} from '../../lib/admin/inbox-polling';
import {createInboxAcknowledgements} from '../../lib/admin/inbox-acknowledgements';
import './whatsapp-live-inbox.css';
import {Sheet,Picker,Forward,Emoji,Recorder,Gallery,QuickReplies,impact,post} from './whatsapp-experience';
import './whatsapp-experience.css';
import {Avatar,ContactDrawer,chatContacts,startChat} from './whatsapp-live-directory';
import WhatsAppConversationManager from './whatsapp-conversation-manager';
import {OutboundPicker,OutboundPreview,uploadPendingMedia,type PendingMedia} from './whatsapp-outbound-composer';
import {canCaption,outboundLimit,outboundMime} from '../../lib/admin/whatsapp-outbound-media';
import {dailyRestrictions,correlatedReceiptNotice,type Feature,type Release} from '../../lib/admin/whatsapp-live-controls';

type Conversation={
 status:string;
 revision:number;
 assigned_to:string|null;
 last_read_at:string|null;
 unread_count:number;
 id:string;
 recipient_id:string|null;
 name:string;phone:string;tags:string;identifier:string;preview:string;activity:string|null;mime:string|null;
 unknown_id:string|null;unknown_revision:number;unknown_state:string|null;provider:string;
 reference:string;
 category:string;
 phone_suffix:string;
 consent_state:string;
 archived:boolean;
 last_inbound_at:string|null;
 last_verified_inbound_at:string|null;
 service_window_open:boolean;
 daily_used:number;
 unresolved_dispatch:boolean;
};

type Message={
 template?:boolean;
 starred?:boolean;replyTo?:string;forwarded?:boolean;
 id:string;
 direction:'inbound'|'outbound';
 unread:boolean;
 text:string|null;
 contentAvailable:boolean;
 contentRemoved?:boolean;
 attachments?:Attachment[];
 occurredAt:string;
 outcome:string|null;
 providerStatus:string|null;
 submission?:'not_submitted'|'rejected'|'rate_limited'|'ambiguous'|'linked'|null;
};

type Snapshot={
 advanced?:boolean;preferences?:{kind:string;target:string}[];unitCost?:number|null;
 inbox:{
  enabled:boolean;
  freeform_enabled:boolean;
  retention_days:number;
 };
 control:Release;
 features:Record<Feature,{effective:boolean;reasons:string[]}>;
 budgetReasons:Record<'freeform'|'template',string|null>;
 dayReset:string;
 dispatchReceipt:{requestId:string;status:string|null}|null;
 conversations:Conversation[];
 conversationId:string|null;
 messages:Message[];
 hasOlder:boolean;
 templates:{purpose:string;revision:number}[];
 dailyUsed:number;
 serverTime:string;
 transport:{
  enabled:boolean;
  freeformEnabled:boolean;
  outboundAttachmentsEnabled?:boolean;
  captureEnabled:boolean;
 };
};

const endpoint='/api/welmity-whatsapp-live';

const time=(value:string|null)=>value
 ?new Date(value).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})
 :'Not available';

function remaining(value:string|null,now:number){
 if(!value)return 0;
 return Math.max(0,Date.parse(value)+1438*60000-now);
}

function countdown(ms:number){
 const seconds=Math.max(0,Math.floor(ms/1000));
 return [
  Math.floor(seconds/3600),
  Math.floor(seconds%3600/60),
  seconds%60
 ].map(n=>String(n).padStart(2,'0')).join(':');
}

function delivery(m:Message){
 if(m.direction==='inbound')return 'Received';
 if(m.submission==='ambiguous')return 'Needs reconciliation · do not resend';
 if(m.submission==='rate_limited')return 'Provider rate limit · no message created';
 if(m.submission==='rejected')return 'Provider rejected · no message created';
 if(m.submission==='not_submitted')return 'Not submitted';
 return m.providerStatus??m.outcome??'Pending';
}

function day(value:string){return new Date(value).toLocaleDateString('en-GB',{dateStyle:'medium',timeZone:'Asia/Kolkata'});}
type ScopedThread={id:string;pendingSender?:boolean;reference?:string;category:string;status:string;updatedAt:string;revision?:number;assigned?:boolean;windowOpen?:boolean;verifiedInbound?:string|null;name?:string;phone?:string;preview?:string;unread?:number};
type ScopedInbox={reply?:boolean;attach?:boolean;initiate?:boolean;templateReason?:string|null;items:ScopedThread[];conversation?:ScopedThread;messages:Message[];hasMore:boolean;hasOlder:boolean;media:boolean;manage:boolean;next?:string;older?:string;asOf?:string;limited?:boolean;historyLimited?:boolean};
async function scopedInbox(id:string,wide:boolean,signal:AbortSignal,after?:string,before?:string,asOf?:string,searching=false):Promise<ScopedInbox>{
 const params=new URLSearchParams({scope:wide?'all':'assigned',workspace:'1'});
 if(searching)params.set('scan','1');
 if(after)params.set('after',after);
 if(id&&before)params.set('before',before);
 if(id&&asOf)params.set('asOf',asOf);
 if(id)params.set('conversation',id);
 const r=await fetch('/api/welmity-whatsapp-assigned?'+params,{signal,credentials:'same-origin',cache:'no-store'});
 if(!r.ok)throw new InboxReadError('Inbox unavailable',r.status);
 const v=await r.json();
 if(!v.ok||!Array.isArray(v.items)||v.items.length>100||id&&(v.conversation?.id!==id||!Array.isArray(v.messages)||v.messages.length>100))throw new InboxReadError('Invalid inbox',422);
  return {...v,messages:(v.messages??[]).map((m:Message)=>({...m,unread:false,contentAvailable:!m.contentRemoved&&m.text!==null}))};
}
function secondary(c:Conversation){
 if(!c.phone)return c.category;
 return c.unknown_id?'Unsaved'+(c.provider?' · '+c.provider+' (unverified)':''):(c.name?c.phone+' · ':'')+c.category;
}
// Only mount when both Operations grants are effective. Use the same audited
// projections as Operations, independent of the conversation polling loop.
function InboxUsage(){
 const [usage,setUsage]=useState<{used:number;remaining:number|null}>();
 useEffect(()=>{
  let ac:AbortController|undefined;
  async function update(){
   ac?.abort();setUsage(undefined);
   if(document.hidden)return;
   ac=new AbortController();const signal=ac.signal;
   const read=async(key:string)=>{
    const r=await fetch('/api/welmity-whatsapp-assigned',{method:'POST',credentials:'same-origin',cache:'no-store',signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({key,confirm:false})});
    if(!r.ok)throw Error();
    return r.json();
   };
   try{
    const [limits,rows]=await Promise.all([read('whatsapp-operations.controls'),read('whatsapp-operations.analytics')]);
    if(signal.aborted||!Array.isArray(rows)||typeof limits?.dailyEnabled!=='boolean'||!Number.isSafeInteger(limits.daily))return;
    const day=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
    let used=0;
    for(const row of rows){
     if(typeof row.dispatch_day!=='string'||!Number.isSafeInteger(row.n)||row.n<0)return;
     if(row.dispatch_day===day)used+=row.n;
    }
    setUsage({used,remaining:limits.dailyEnabled?Math.max(0,limits.daily-used):null});
   }catch{if(!signal.aborted)setUsage(undefined)}
  }
  void update();document.addEventListener('visibilitychange',update);
  return()=>{ac?.abort();document.removeEventListener('visibilitychange',update)};
 },[]);
 return usage?<span>{usage.used} used · {usage.remaining===null?'No application limit':usage.remaining+' remaining'}</span>:null;
}
export default function WhatsAppLiveInbox({staff,assignedOnly=false}:{staff?:CommandActor|true;assignedOnly?:boolean}){
 return <Inbox key={staff===true?'assigned':staff?JSON.stringify([staff.id,staff.permissions,assignedOnly]):'owner'} staff={staff} assignedOnly={assignedOnly}/>;
}
function Inbox({staff,assignedOnly}:{staff?:CommandActor|true;assignedOnly:boolean}){
 const actor=staff===true?undefined:staff;
 const wide=!assignedOnly&&!!actor&&permitsCommunication(actor,'whatsapp-inbox.all');
 const [scope,setScope]=useState<ScopedInbox & {personal?:boolean;preferences?:{kind:string;target:string}[]}>();
 const personal=(op:'pin'|'star'|'notifications'|'read_status')=>!!actor&&scope?.personal===true&&permitsCommunication(actor,`whatsapp-inbox.${op}`);
 const [pageChanged,warnPage]=useState(false);
 const [threads,turn]=useState<string[]>([]),[edges,trail]=useState<string[]>([]),[asOf,pinTime]=useState<string>();
 function resetHistory(){trail([]);pinTime(undefined);page(0)}
 function changeThreads(next?:string){
  stopPolling.current?.();setScope(undefined);setLoading(true);setDetailsOpen(false);setSelected('');openFinder('');resetHistory();
  turn(old=>next?[...old,next]:old.slice(0,-1));
 }
 const {lead:handoff}=useHandoff();
 const [advanced,setAdvanced]=useState(false);
 const [edit,setEdit]=useState(false);
 useEffect(()=>{
  const id=new URLSearchParams(location.search).get('conversationId');
  if(id&&/^[a-f0-9-]{36}$/.test(id))setSelected(id);
 },[]);
 const [data,setData]=useState<Snapshot|null>(null);
 const [task,act]=useState<Task>(),[picked,pick]=useState<string[]>(),[notice,notify]=useState('');
 const [selected,setSelected]=useState('');
 const [search,setSearch]=useState(handoff?.phone??'');
 const [filter,setFilter]=useState('all');
 type LifeOp='unsaved'|'status'|'archive'|'reopen'|'bin'|'restore'|'recycle';
 type Entry={id:string;revision:number;bucket?:string;updated_at?:string;expires?:string};
 type PendingContact={suffix:string;updated_at:string;unknown_id?:string;unknown_revision?:number;conversation_id?:string};
 const [reviewSender,reviewPending]=useState<PendingContact>();
 const [recovery,setRecovery]=useState<{op:'bin'|'reopen';items:Entry[];offset:number}|{op:'unsaved';items:PendingContact[];offset:number}>();
 const [changing,setChanging]=useState(false);
 const lifeAllowed=(op:LifeOp)=>!!actor&&scope?.personal===true&&scope.manage===true&&permitsCommunication(actor,`whatsapp-inbox.${op}`);
 const mayConvert=lifeAllowed('unsaved')&&!!actor&&permitsCommunication(actor,'whatsapp-live-contacts.convert');
 const pendingHistory=!!actor&&permitsCommunication(actor,'whatsapp-inbox.unsaved_history');
 async function lifecycle(op:LifeOp,entry?:Entry,status?:string,offset=0){
  if(changing||!lifeAllowed(op))return;
  const confirmation=op==='recycle'?window.prompt('Move this conversation and retained messages to the Recycle Bin? Type DELETE 1 to confirm.') : undefined;
  if(op==='recycle'&&confirmation!=='DELETE 1'||entry&&op!=='recycle'&&!window.confirm(`Confirm ${status??op} for conversation ${entry.id.slice(0,8)}?`))return;
  setChanging(true);
  try{
   const r=await fetch('/api/welmity-whatsapp-assigned',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key:'whatsapp-inbox.'+op,all:wide,list:!entry,id:entry?.id,revision:entry?.revision,bucket:entry?.bucket,status,offset,confirmation,confirm:!!entry})});
   if(!r.ok)throw Error();const v=await r.json();if(!v.ok)throw Error();
   if(!entry&&document.hidden)return;
   if(!entry&&op==='unsaved'&&Array.isArray(v.items)){setRecovery({op,items:v.items,offset});return;}
   if(!entry&&(op==='bin'||op==='reopen')&&Array.isArray(v.items)){setRecovery({op,items:v.items,offset});return;}
   reviewPending(undefined);setRecovery(undefined);
   if(op==='archive'||op==='recycle'){stopPolling.current?.();setScope(undefined);setSelected('');turn([]);resetHistory();setDetailsOpen(false)}
   refresh();
  }catch{reviewPending(undefined);setRecovery(undefined);notify('Conversation unavailable or changed. Refresh and check access.');refresh()}
  finally{setChanging(false)}
 }
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState('');
 const [reload,setReload]=useState(0);
 const [now,setNow]=useState(0);
 const [offset,setOffset]=useState(0);
 const [draft,setDraft]=useState('');
 const [panel,show]=useState(''),[reply,quote]=useState(''),[forward,setForward]=useState('');
 const [historyPage,page]=useState(0),[finder,find]=useState(''),[term,queryText]=useState(''),[index,move]=useState(0);
 const [recent,remember]=useState<string[]>([]),[queue,enqueue]=useState<PendingMedia[]>([]);
 const editor=useRef<HTMLTextAreaElement>(null),audio=useRef<AudioContext|null>(null);
 const counts=useRef<Map<string,number>|null>(null);
 useEffect(()=>()=>{void audio.current?.close();},[]);
 function insert(s:string){
  const el=editor.current;if(!el||el.disabled)return;
  const pos=el.selectionStart,value=draft.slice(0,pos)+s+draft.slice(el.selectionEnd);
  if(value.length>1600){notify('Message exceeds 1600 characters.');show('');return;}
  setDraft(value);show('');requestAnimationFrame(()=>{el.focus();el.setSelectionRange(pos+s.length,pos+s.length);});
 }
 const pref=(kind:string,target?:string)=>!!(scope??data)?.preferences?.some(p=>p.kind===kind&&(!target||p.target===target));
 async function preference(kind:string,enabled:boolean,target?:string){
  try{
   if(kind==='browser'&&enabled&&(!window.Notification||await Notification.requestPermission()!=='granted'))throw Error('Browser notifications not permitted.');
   if(kind==='sound'&&enabled){audio.current??=new AudioContext();await audio.current.resume();}
   if(staff){
    const key='whatsapp-inbox.'+(['mute','browser','sound'].includes(kind)?'notifications':kind);
    const id=selected||(['browser','sound'].includes(kind)?scope?.items[0]?.id:undefined);
    if(!id)throw Error('Select an authorized conversation first.');
    const result=await fetch('/api/welmity-whatsapp-assigned',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key,kind,id,all:wide,enabled,target})});
    if(!result.ok||!(await result.json()).ok)throw Error('Preference unavailable. Refresh the conversation.');
   }else await post({action:'experience',op:'preference',kind,enabled,target,conversationId:selected});
   refresh();
  }catch(e){notify((e as Error).message);show('');}
 }
 useEffect(()=>{
  if(!data?.inbox.enabled&&!scope?.personal){counts.current=null;return;}
  const previous=counts.current;
  const entries=scope?scope.items.map(c=>({id:c.id,unread_count:c.unread??0})):data!.conversations;
  counts.current=new Map(entries.map(c=>[c.id,c.unread_count]));
  if(!previous||!entries.some(c=>(!staff||previous.has(c.id))&&c.unread_count>(previous.get(c.id)??0)&&!pref('mute',c.id)))return;
  try{
   if(pref('browser')&&window.Notification?.permission==='granted')new Notification('WELMITY',{body:'New inbox activity',tag:'welmity-inbox',silent:true});
   if(pref('sound')){
    const a=audio.current??=new AudioContext(),tone=a.createOscillator(),gain=a.createGain();
    gain.gain.value=.06;tone.connect(gain).connect(a.destination);tone.start();tone.stop(a.currentTime+.16);
   }
  }catch{/* Notification support varies by device. */}
 },[data,scope,staff]);
 const [pendingMedia,setPendingMedia]=useState<PendingMedia|null>(null);
 const [uploadProgress,setUploadProgress]=useState<number|null>(null);
 const receipt=useRef<{requestId:string;conversationId:string;status:string|null}|null>(null);
 const uploadRequest=useRef<XMLHttpRequest|null>(null);
 useEffect(()=>()=>uploadRequest.current?.abort(),[]);
 const [sending,setSending]=useState(false);
 const [sendNotice,setSendNotice]=useState('');
 const [uncertain,setUncertain]=useState(false);
 const sendLock=useRef(false);
 const managementLock=useRef(false);
 const profileLock=useRef(false);
 const [profileActive,setProfileActive]=useState(false);
 const [detailsOpen,setDetailsOpen]=useState(false);
 const [lastSynced,setLastSynced]=useState(0);
 const [showJump,setShowJump]=useState(false);
 const streamRef=useRef<HTMLDivElement>(null);
 const followLatest=useRef(true);
 const lastMessage=useRef('');
 const stopPolling=useRef<(()=>void)|null>(null);
 const wakePolling=useRef<(()=>void)|null>(null);
 const [forConversation]=useState(createInboxAcknowledgements);
 const acknowledgements=useRef<ReturnType<typeof forConversation>|null>(null);
 const readCovered=useRef(false);

 function profileInteraction(value:boolean){
  profileLock.current=value;
  setProfileActive(value);
 }
 const [managing,setManaging]=useState(false);

 function managementBusy(value:boolean){
  managementLock.current=value;
  setManaging(value);
 }

 useEffect(()=>{
  function protectDraft(e:BeforeUnloadEvent){
   if(draft.trim()||sending||managing||profileLock.current){
    e.preventDefault();
    e.returnValue='';
   }
  }

  window.addEventListener('beforeunload',protectDraft);
  return()=>window.removeEventListener('beforeunload',protectDraft);
 },[draft,sending,managing]);

 useEffect(()=>{
  const timer=setInterval(()=>setNow(Date.now()),1000);
  setNow(Date.now());
  return()=>clearInterval(timer);
 },[]);

 useEffect(()=>{
  setLoading(true);

  const query=new URLSearchParams({view:'inbox'});
  if(selected)query.set('conversationId',selected);
  if(historyPage)query.set('historyPage',String(historyPage));
  if(staff){
   const start=()=>startInboxPolling<ScopedInbox>({canPoll:()=>!document.hidden,read:signal=>scopedInbox(selected,wide,signal,threads.at(-1),edges.at(-1),asOf),
    onResult:v=>{setScope(v);setError('');setLastSynced(Date.now())},
    onError:e=>{searchJob.current?.abort();warnPage(e instanceof InboxReadError&&e.status===409);setScope(undefined);reviewPending(undefined);setRecovery(undefined);setSelected('');setDetailsOpen(false);if(threads.length)turn([]);if(edges.length||asOf)resetHistory();setError('Inbox unavailable. Refresh to check access.')},onSettled:()=>setLoading(false)});
   let poll:ReturnType<typeof start>|undefined;
   const stop=()=>{if(poll){poll.stop();poll=undefined}};
   const hide=()=>{stop();searchJob.current?.abort();setScope(undefined);reviewPending(undefined);setRecovery(undefined);setDetailsOpen(false);openFinder('');setSearch('')};
   const visibility=()=>{if(document.hidden)hide();else if(poll)poll.wake();else poll=start()};
   document.addEventListener('visibilitychange',visibility);window.addEventListener('pagehide',hide);window.addEventListener('pageshow',visibility);window.addEventListener('focus',visibility);
   stopPolling.current=stop;visibility();
   return()=>{stop();if(stopPolling.current===stop)stopPolling.current=null;document.removeEventListener('visibilitychange',visibility);window.removeEventListener('pagehide',hide);window.removeEventListener('pageshow',visibility);window.removeEventListener('focus',visibility)};
  }
  const pending=forConversation(selected);
  acknowledgements.current=pending;
  const canPoll=()=>document.visibilityState==='visible'&&!sendLock.current&&!managementLock.current&&!profileLock.current;
  const poll=startInboxPolling<Snapshot>({
   canPoll,
   read:async signal=>{
    await pending.flush(()=>!signal.aborted&&canPoll()&&!readCovered.current&&!document.querySelector('dialog[open]'),async(conversationId,messageIds)=>{
     const response=await fetch(endpoint,{method:'POST',credentials:'same-origin',cache:'no-store',
      signal:AbortSignal.timeout(10000),headers:{'Content-Type':'application/json'},
      body:JSON.stringify({action:'ack_inbox',conversationId,messageIds})});
     if(!response.ok||(await response.json()).ok!==true)throw Error('Read acknowledgement unavailable.');
    });
    if(signal.aborted||!canPoll())throw Error('Inbox is no longer visible.');
     const requestQuery=new URLSearchParams(query);
     if(receipt.current?.conversationId===selected)requestQuery.set('dispatchRequestId',receipt.current.requestId);
     const r=await fetch(endpoint+'?'+requestQuery.toString(),{credentials:'same-origin',cache:'no-store',signal});
    if(!r.ok)throw new InboxReadError('Inbox refresh unavailable (HTTP '+r.status+').',r.status);
    const v=await r.json();
     if(!v.inbox||!v.control||!v.transport||!v.features||!v.budgetReasons||!Array.isArray(v.conversations)||
       !Array.isArray(v.messages)||v.conversationId!==(selected||null)||!Number.isFinite(Date.parse(v.serverTime)))
     throw new InboxReadError('Invalid inbox response.',422);
    return v;
   },
   onResult:v=>{setData(v);setError('');setLastSynced(Date.now());setOffset(Date.parse(v.serverTime)-Date.now());},
   onError:e=>{
    // Never retain private data after an authorization/identity/disabled-inbox failure.
    if(e instanceof InboxReadError&&[401,403,404,409,422].includes(e.status))setData(null);
    setError('Live updates interrupted. Sending is paused until a fresh inbox response arrives.');
   },
   onSettled:()=>setLoading(false)
  });
  document.addEventListener('visibilitychange',poll.wake);
  window.addEventListener('focus',poll.wake);
  stopPolling.current=poll.stop;
  wakePolling.current=poll.wake;
  return()=>{
   poll.stop();
   if(stopPolling.current===poll.stop){stopPolling.current=null;wakePolling.current=null;acknowledgements.current=null;}
   document.removeEventListener('visibilitychange',poll.wake);window.removeEventListener('focus',poll.wake);
  };
 },[selected,reload,forConversation,historyPage,wide,!!staff,threads,edges,asOf]);

 const thread=scope?.conversation?.id===selected?scope.conversation:undefined;
 const card=(t:ScopedThread):Conversation=>({id:t.id,status:t.status,category:t.category,activity:t.updatedAt,name:t.name||`${t.category} · ${t.id.slice(0,8).toUpperCase()}`,phone:t.phone??'',preview:t.preview||(!historyPage&&thread?.id===t.id?scope?.messages.at(-1)?.text?.slice(0,100)??'':''),reference:'',revision:t.revision??0,assigned_to:null,last_read_at:null,unread_count:0,recipient_id:null,tags:'',identifier:'',mime:null,unknown_id:null,unknown_revision:0,unknown_state:null,provider:'',phone_suffix:'',consent_state:'granted',archived:false,last_inbound_at:null,last_verified_inbound_at:null,service_window_open:false,daily_used:0,unresolved_dispatch:false});
 const staffStart=!!actor&&wide&&permitsCommunication(actor,'whatsapp-live-contacts.start')&&permitsCommunication(actor,'whatsapp-live-contacts.view')&&permitsCommunication(actor,'whatsapp-inbox.initiate')&&permitsCommunication(actor,'whatsapp-inbox.send');
 const staffCompose=!!actor&&permitsCommunication(actor,'whatsapp-inbox.send')&&(permitsCommunication(actor,'whatsapp-inbox.initiate')||permitsCommunication(actor,'whatsapp-inbox.reply'));
 const advancedAllowed=!staff||!!actor&&permitsCommunication(actor,'whatsapp-inbox.search');
  const cards=staff?scope?.items.map(t=>({...card(t),...(t.pendingSender?{name:t.phone||'Unsaved contact',unknown_id:t.id,unknown_state:'pending',consent_state:'not_recorded'}:{}),service_window_open:t.windowOpen===true,last_verified_inbound_at:t.verifiedInbound??null,unread_count:t.unread??0,reference:advancedAllowed?t.reference??'':''})):data?.conversations;
 const current=thread?{...card(thread),...(thread.pendingSender?{name:thread.phone||'Unsaved contact',unknown_id:thread.id,unknown_state:'pending',consent_state:'not_recorded'}:{}),service_window_open:thread.windowOpen===true,last_verified_inbound_at:thread.verifiedInbound??null,unread_count:thread.unread??0,reference:advancedAllowed?thread.reference??'':''}:data?.conversationId===selected?data.conversations.find(c=>c.id===selected):undefined;
 const list=current?(scope??data)?.messages??[]:[];
 const original=list.find(m=>m.id===reply&&m.contentAvailable);
 const forwarded=list.find(m=>m.id===forward&&m.contentAvailable);
 const q=term.trim().toLowerCase();
 const matches=(m:Message)=>m.contentAvailable&&(finder!=='stars'||m.starred)&&(!q||m.text?.toLowerCase().includes(q)||m.attachments?.some(a=>a.filename?.toLowerCase().includes(q)));
 const hits=finder?list.filter(matches):[];
 const [scanning,scan]=useState(false),searchJob=useRef<AbortController|null>(null);
 useEffect(()=>()=>searchJob.current?.abort(),[finder,q,selected,error,threads,edges,wide]);
 async function navigateHit(step:number){
  if(scanning||loading||!current)return;
  const next=index+step;
  if(next>=0&&next<hits.length){move(next);return;}
  if(staff&&(!advancedAllowed||!scope?.asOf)){move(step>0?0:Math.max(0,hits.length-1));return;}
  const ac=searchJob.current=new AbortController();scan(true);
  try{
   if(staff&&scope?.asOf){
    const path=[...edges],snapshot=scope.asOf;
    let cursor=scope.older;
    while(step<0?!!cursor:path.length>0){
     if(step<0){if(!cursor||path.includes(cursor))throw Error();path.push(cursor)}else path.pop();
     const result=await scopedInbox(selected,wide,ac.signal,threads.at(-1),path.at(-1),snapshot,true);
     if(ac.signal.aborted)return;
     const found=result.messages.filter(matches);
     if(found.length){
      stopPolling.current?.();setScope(result);pinTime(snapshot);trail(path);page(path.length);quote('');move(step>0?0:found.length-1);return;
     }
     cursor=result.older;
    }
    notify(step<0?'No earlier results.':'No later results.');return;
   }
   for(let n=historyPage-step;n>=0&&(step>0||n>historyPage+1||data?.hasOlder);n-=step){
    const r=await fetch(endpoint+'?view=inbox&conversationId='+encodeURIComponent(selected)+'&historyPage='+n,{cache:'no-store',signal:ac.signal});
    if(!r.ok)throw Error();
    const snapshot:Snapshot=await r.json();
    if(ac.signal.aborted||snapshot.conversationId!==selected)return;
    const found=snapshot.messages.filter(matches);
    if(found.length){stopPolling.current?.();setData(snapshot);page(n);move(step>0?0:found.length-1);return;}
    if(step<0&&!snapshot.hasOlder)break;
   }
   notify(step<0?'No earlier results.':'No later results.');
  }catch{if(!ac.signal.aborted){notify('Search interrupted.');refresh();}}
  finally{if(searchJob.current===ac)scan(false);}
 }
 const hit=hits[index%hits.length];
 useEffect(()=>{if(hit)document.getElementById('wa-'+hit.id)?.scrollIntoView({block:'center'});},[hit?.id,index,q]);
 function openFinder(kind:string){find(kind);queryText('');move(0);}
 function history(n:number,latest=false){
  if(staff){
   if(loading||!scope||n>historyPage&&!scope.older)return;
   stopPolling.current?.();setScope(undefined);setDetailsOpen(false);
   pinTime(latest?undefined:scope.asOf);
   trail(n>historyPage?[...edges,scope.older!]:edges.slice(0,n));
  }
  page(n);move(0);quote('');setLoading(true);
 }
 const newest=list.at(-1)?.id??'';
 useLayoutEffect(()=>{
  followLatest.current=true;lastMessage.current='';setShowJump(false);
 },[selected]);
 useLayoutEffect(()=>{
  const el=streamRef.current;
  if(!el||!current)return;
  if(followLatest.current){el.scrollTop=el.scrollHeight;setShowJump(false);}
  else if(newest&&lastMessage.current&&newest!==lastMessage.current)setShowJump(true);
  lastMessage.current=newest;
 },[current?.id,newest,list.length]);
 useLayoutEffect(()=>{
  // Details can cover the stream at narrow widths; a native modal makes the inbox inert.
  readCovered.current=detailsOpen;
 },[detailsOpen]);
 useEffect(()=>{
  const stream=streamRef.current;
  const pending=acknowledgements.current;
  if(!stream||!pending||!current||loading||error||detailsOpen)return;
  const nodes=stream.querySelectorAll<HTMLElement>('[data-unread-message]');
  if(!nodes.length)return;
  // Start a fresh observation after visibility changes. An entry queued while
  // hidden (or from a previous conversation) must not authorize a write.
  let observer:IntersectionObserver|undefined;
  function observe(){
   observer?.disconnect();
   if(document.visibilityState!=='visible')return;
   const next=new IntersectionObserver(entries=>{
    if(observer!==next||document.visibilityState!=='visible'||acknowledgements.current!==pending||document.querySelector('dialog[open]'))return;
    let seen=false;
    for(const entry of entries){
     const id=(entry.target as HTMLElement).dataset.unreadMessage;
     if(id&&entry.isIntersecting&&entry.intersectionRect.height>0&&entry.intersectionRect.width>0&&pending!.observe(id))seen=true;
    }
    if(seen)wakePolling.current?.();
   });
   observer=next;
   for(const node of nodes)next.observe(node);
  }
  observe();
  document.addEventListener('visibilitychange',observe);
  return()=>{observer?.disconnect();observer=undefined;document.removeEventListener('visibilitychange',observe);};
 },[data,current,detailsOpen,error,loading]);
 function handleStreamScroll(){
  const el=streamRef.current;
  if(!el)return;
  followLatest.current=el.scrollHeight-el.scrollTop-el.clientHeight<64;
  if(followLatest.current)setShowJump(false);
 }
 function jumpToLatest(){
  const el=streamRef.current;
  if(el){followLatest.current=true;el.scrollTop=el.scrollHeight;setShowJump(false);}
 }
 const clock=now+offset;
 const left=remaining(current?.last_verified_inbound_at??null,clock);

 const windowOpen=!!current?.service_window_open&&left>0;

 const needle=search.trim().toLowerCase();
 type SearchPosition={ids:string[];at:number;path:string[];snapshot?:string};
 const resume=useRef<SearchPosition|null>(null);
 const [progress,describe]=useState('');
 useEffect(()=>{
  resume.current=null;describe('');
  return()=>searchJob.current?.abort();
 },[needle,wide,threads,error,advancedAllowed,reload]);
 async function searchMessages(){
  if(scanning||!scope||!staff||!advancedAllowed||!needle||loading||error||document.hidden)return;
  const ac=searchJob.current=new AbortController();scan(true);
   const pos:SearchPosition=resume.current??{ids:scope.items.filter(t=>!t.pendingSender||pendingHistory).map(t=>t.id),at:0,path:[]};
  try{
   for(let n=0;n<8&&pos.at<pos.ids.length;n++){
    const id=pos.ids[pos.at];
    const result=await scopedInbox(id,wide,ac.signal,threads.at(-1),pos.path.at(-1),pos.snapshot,true);
    if(ac.signal.aborted||document.hidden)return;
    if(!result.asOf||result.historyLimited||result.older&&pos.path.includes(result.older))throw Error();
    const path=pos.path;
    if(result.older){pos.path=[...path,result.older];pos.snapshot=result.asOf}
    else{pos.at++;pos.path=[];pos.snapshot=undefined}
    resume.current=pos;
    if(!result.messages.some(m=>m.contentAvailable&&m.text?.toLowerCase().includes(needle)))continue;
    if(sendLock.current||managementLock.current||profileLock.current||ac.signal.aborted)return;
    if(id!==selected){if(!selectConversation(id))return;}
    stopPolling.current?.();setScope(result);pinTime(result.asOf);trail(path);page(path.length);
    quote('');setForward('');find('search');queryText(needle);move(0);
    describe('Match found. Continue to search the next history page.');return;
   }
   if(pos.at>=pos.ids.length){resume.current=null;describe('Finished this conversation page. Use Next to search another page.');}
   else describe('More history available. Continue searching.');
  }catch{
   if(!ac.signal.aborted){resume.current=null;setScope(undefined);reviewPending(undefined);setRecovery(undefined);setDetailsOpen(false);describe('Search interrupted. Refreshing access.');refresh()}
  }finally{if(searchJob.current===ac)scan(false)}
 }

  const rows=[...(cards??[])].sort((a,b)=>Number(pref('pin',b.id))-Number(pref('pin',a.id))).filter(c=>{
   const match=!needle||[c.name,c.phone,c.category,c.tags,c.identifier,c.provider,advanced?c.reference:''].some(v=>v?.toLowerCase().includes(needle))||
    (/^[+() .\d-]+$/.test(needle)&&!!needle.replace(/\D/g,'')&&c.phone.replace(/\D/g,'').includes(needle.replace(/\D/g,'')));

  return match&&(
   filter==='all'||
   (filter==='unsaved'&&!!c.unknown_id)||
   (filter==='active'&&!c.archived)||
   (filter==='window'&&!c.archived&&c.service_window_open&&
    remaining(c.last_verified_inbound_at,clock)>0)||
   (filter==='archived'&&c.archived)||
   (filter==='unread'&&c.unread_count>0)||
   (filter==='open'&&c.status==='open'&&!c.archived)||
   (filter==='awaiting_response'&&c.status==='awaiting_response'&&!c.archived)||
   (filter==='resolved'&&c.status==='resolved')||
   (filter==='conversation_archived'&&c.status==='archived')||
   (filter==='assigned'&&(staff?scope?.items.find(t=>t.id===c.id)?.assigned===true:!!c.assigned_to))||
   (filter==='unassigned'&&(staff?scope?.items.find(t=>t.id===c.id)?.assigned===false:!c.assigned_to))
  );
 });


  const common=data&&current?[
   ...dailyRestrictions(data.control,data.dailyUsed,current.daily_used),
   ...(current.archived?['Recipient inactive.']:[]),
   ...(current.status==='archived'?['Conversation archived. Reopen it before sending.']:[]),
   ...(current.consent_state!=='granted'?['Recipient consent unavailable.']:[]),
   ...(current.unresolved_dispatch?['Unresolved dispatch exists. Reconcile before sending again.']:[])
  ]:[];
  const reasons=(type:'freeform'|'template')=>data?[...new Set([
   ...data.features[type].reasons,...common,
   ...(data.budgetReasons[type]?[data.budgetReasons[type]]:[]),
   ...(type==='freeform'&&!windowOpen?['WhatsApp service window expired or not verified.']:[]),
   ...(type==='template'&&!data.templates.length?['No approved operational template is configured.']:[])
  ])]:[];
  const freeformReasons=reasons('freeform'),templateReasons=reasons('template');
  const canDispatch=!!(data&&current?.recipient_id&&!current.unknown_id&&!loading&&!error&&data.inbox.enabled&&!managing&&!profileActive);
  const scopedReady=!!actor&&!!thread&&!loading&&!error&&!managing&&!profileActive&&!historyPage;
  const canInitiate=staff?scopedReady&&scope?.initiate===true:canDispatch;
 const browseTemplates=staff?!!actor&&!!thread&&scopedReady&&(permitsCommunication(actor,'whatsapp-live-templates.view')||permitsCommunication(actor,'whatsapp-inbox.initiate')):canInitiate;
  const canFreeform=staff?scopedReady&&windowOpen&&scope?.reply===true:canDispatch&&!freeformReasons.length;
  const currentReceipt=receipt.current?.conversationId===selected?receipt.current:null;
  const confirmation=currentReceipt?correlatedReceiptNotice(currentReceipt,data?.dispatchReceipt):null;

 function refresh(){stopPolling.current?.();setLoading(true);setReload(n=>n+1);}

 function openProfile(editing=false){
  if(!current||sendLock.current||managementLock.current||profileLock.current||loading||error)return;
  stopPolling.current?.();setEdit(editing);profileInteraction(true);
 }
 function manualRefresh(){
  if(sendLock.current||managementLock.current||profileLock.current)return;
  refresh();
 }

 function selectConversation(id:string){
  if(sendLock.current||managementLock.current||profileLock.current)return;

  if((draft.trim()||pendingMedia)&&id!==selected&&
     !window.confirm('Discard the unsent message?'))return;

  if(id!==selected){
   show('');quote('');setForward('');openFinder('');if(staff)resetHistory();else page(0);
   pick(undefined);
   stopPolling.current?.();
   setLoading(true);
   removeMedia();setDraft('');
   setSendNotice('');
   setDetailsOpen(false);
  }

  setSelected(id);
  return true;
 }

 const resolvedLead=useRef('');
 useEffect(()=>{
  if(!handoff?.phone||!data||loading||error||resolvedLead.current===handoff.reference)return;
  resolvedLead.current=handoff.reference;
  const digits=(v:string)=>v.replace(/\D/g,'');
  const phone=digits(handoff.phone);
  if(!/^[1-9]\d{6,14}$/.test(phone)){notify('Check the contact number in Leads.');return}
  const matches=data.conversations.filter(c=>digits(c.phone)===phone);
  if(matches.length===1){setSearch('');selectConversation(matches[0].id)}
  else if(matches.length>1)notify('Multiple conversations found. Verify the recipient before choosing.');
  else if(data.advanced)show('new');
  else notify('New chat is not available for this account.');
 },[data,loading,error,handoff]);
 const mediaEnabled=staff?scope?.attach===true:!!data?.transport.outboundAttachmentsEnabled;
 const canAttach=canFreeform&&mediaEnabled&&!sending&&!uncertain;

 function cancelMedia(media:PendingMedia){
  if(staff)return;
  void fetch(endpoint,{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({action:'cancel_outbound_upload',uploadId:media.id,conversationId:media.conversationId})}).catch(()=>{});
 }

 function removeMedia(){
  const request=uploadRequest.current;uploadRequest.current=null;request?.abort();
  if(pendingMedia)cancelMedia(pendingMedia);
  enqueue([]);
  setPendingMedia(null);setUploadProgress(null);
  if(request)setSendNotice('Upload cancelled. No message submitted.');
 }

 function pickMedia(files:FileList|File[]){
  if(!canAttach||!current)return;
  const file=files[0];
  const chosen=Array.from(files);
  if(staff&&(chosen.length!==1||draft.trim())){setSendNotice('Choose one attachment without a caption.');return}
  if(!file||files.length>10||chosen.some(f=>!outboundMime(f.type)||!f.size||f.size>outboundLimit(f.type))){
   setSendNotice('Choose up to 10 files: PDF, JPEG, PNG, MP3, Ogg/Opus, H.264/AAC MP4 ≤4 MiB or WebP sticker <100 KB.');return;
  }
  if((!canCaption(file.type)||files.length>1)&&draft.trim()){
   setSendNotice('Clear your draft first. Captions require a single JPEG or PNG.');return;
  }
  if(pendingMedia)cancelMedia(pendingMedia);
  enqueue(chosen.slice(1).map(file=>({file,id:crypto.randomUUID(),conversationId:current.id})));
  setPendingMedia({file,id:crypto.randomUUID(),conversationId:current.id});setSendNotice('');
 }

 const allowForward=!!actor&&permitsCommunication(actor,'whatsapp-inbox.forward')&&scope?.reply===true&&!error&&!uncertain&&!sending&&!loading;
 async function forwardScoped(to:Conversation){
  if(!allowForward||!forwarded?.text||sendLock.current||document.hidden||selected===to.id)return;
  sendLock.current=true;setSending(true);let submitted=false;
  try{
   const fields={key:'whatsapp-inbox.forward',source:selected,message:forwarded.id};
   const v=await scopedMessage(to.id,wide,{...fields,phase:'review'});
   if(!v.ticket||!v.request||v.text!==forwarded.text||!Number.isSafeInteger(v.price)||document.hidden||!window.confirm(`Forward text to ${to.name} ${to.phone}?\n${v.text}\n${estimate(v.price)}`))return;
   submitted=true;
   const result=await scopedMessage(to.id,wide,{...fields,phase:'send',request:v.request,expires:v.expires,ticket:v.ticket,confirm:true});
   if(!['accepted','failed'].includes(result.outcome))throw Error();
   notify(result.outcome==='accepted'?'Forward accepted for dispatch.':'Forward failed. Check delivery status.');refresh();
  }catch{setUncertain(submitted);notify(submitted?'Delivery uncertain. Reconcile before retrying.':'Forward unavailable. Check access, consent and the destination window.')}
  finally{setForward('');sendLock.current=false;setSending(false)}
 }
 async function sendScoped(){
  if(!current||!thread||!canFreeform||sendLock.current||uncertain||document.hidden)return;
  const id=thread.id,file=pendingMedia?.file;
  if(file?(!canAttach||pendingMedia?.conversationId!==id||draft.trim()):!draft.trim())return;
  sendLock.current=true;setSending(true);setSendNotice('');
  let submitting=false;
  try{
   const upload=file?await scopedMessage(id,wide,{},file):null;
   const fields={key:file?'whatsapp-inbox.attach':'whatsapp-inbox.reply',text:file?undefined:draft,request:upload?.request};
   const review=await scopedMessage(id,wide,{...fields,phase:'review'});
   if(!review.ticket||!review.request||!Number.isSafeInteger(review.price)||(!file&&review.text!==draft)||document.hidden||!editor.current?.isConnected)return;
   if(!window.confirm(`Send to ${current.name} ${current.phone}?\n${file?.name??review.text}\n${estimate(review.price)}`))return;
   submitting=true;
   const result=await scopedMessage(id,wide,{...fields,phase:'send',confirm:true,request:review.request,expires:review.expires,ticket:review.ticket});
   if(result.outcome==='accepted'){setDraft('');removeMedia();setSendNotice('Accepted for delivery.');refresh()}
   else if(result.outcome==='failed')setSendNotice('Submission failed. Check delivery status.');
   else throw Error();
  }catch{setUncertain(submitting);setSendNotice(submitting?'Delivery uncertain. Reconcile before retrying.':'Review unavailable. Check access, consent and the messaging window.')}
  finally{sendLock.current=false;setSending(false)}
 }
 async function sendMessage(fixed?:{purpose:string;revision:number}){
  if(staff)return sendScoped();
  if(!current?.recipient_id||current.unknown_id||sendLock.current||managementLock.current||profileLock.current||uncertain)return;

  const freeform=!fixed;

   let media=freeform&&pendingMedia?.conversationId===current.id?pendingMedia:null;
   if(freeform&&reply&&!original)return;
   if(freeform&&(!canFreeform||(!media&&!draft.trim())||draft.length>1600||
     (media&&(!data?.transport.outboundAttachmentsEnabled||(!canCaption(media.file.type)&&!!draft.trim())))))
   return;

  if(fixed&&(!canDispatch||templateReasons.length||!data?.templates.some(t=>t.purpose===fixed.purpose&&t.revision===fixed.revision)))return;

  if(!window.confirm(
   'Send a real WhatsApp message to '+(current.name?current.name+' · ':'')+current.phone+
   '? Provider charges may apply.'+(fixed?' Template: '+fixed.purpose.replaceAll('_',' '):'')+(media?' '+impact(1+queue.length,data?.unitCost):'')
  ))return;

  if(fixed)show('');
  sendLock.current=true;
  setSending(true);
  setSendNotice('');

   let dispatchStarted=false;
   try{
    const rest=media?[...queue]:[];
    do{
    dispatchStarted=false;
    const requestId=media?.id??crypto.randomUUID();
    if(media){
     const upload=new XMLHttpRequest();uploadRequest.current=upload;setUploadProgress(0);
     await uploadPendingMedia(media,upload,setUploadProgress);
     if(uploadRequest.current!==upload)return;
     uploadRequest.current=null;setUploadProgress(null);
    }

   const payload=freeform
    ?{
       action:media?'send_outbound_attachment':'send_freeform',
      requestId,
      recipientId:current.recipient_id,
       ...(media?{conversationId:media.conversationId}:{}),
       ...(reply?{replyTo:reply,sourceChat:current.id}:{}),
       text:media&&!draft.trim()?'':draft
     }
    :{
      action:'send',
      requestId,
      recipientId:current.recipient_id,
      purpose:fixed.purpose,
      mappingRevision:fixed.revision
     };

    dispatchStarted=true;
    const response=await fetch(endpoint,{
    method:'POST',
    credentials:'same-origin',
    cache:'no-store',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify(payload)
   });

   const result=await response.json();

   if(media&&result.outcome==='failed'&&['not_submitted','rejected','rate_limited'].includes(result.submission)){
    enqueue([]);
    setPendingMedia(null);
    setSendNotice(result.submission==='rate_limited'
     ?'Twilio did not process this message. Wait before reattaching to send again. A new send uses a new budget reservation.'
     :'No provider message was created. Resolve the send issue before reattaching. A new send uses a new budget reservation.');
    return;
   }

   if(response.status>=500||
      result.outcome==='uncertain'||
      result.outcome==='reserved'){
    setUncertain(true);
    setSendNotice(
     'Delivery outcome uncertain. Request '+requestId+
     '. Review dispatch history before attempting another message.'
    );
    return;
   }

   if(!response.ok||!result.ok){
    setSendNotice(result.error??'Dispatch blocked.');
    return;
   }

   if(result.outcome==='accepted'){
     if(media){media=rest.shift()??null;setPendingMedia(media);enqueue([...rest]);}
    if(freeform)setDraft('');
     receipt.current={requestId,conversationId:current.id,status:result.providerStatus??null};
   }else{
    setUncertain(true);
    setSendNotice('Unexpected dispatch outcome. Review dispatch history.');
    return;
   }
   }while(media);
   if(freeform)quote('');
   if(historyPage)page(0);

   }catch(e){
    if(media&&!dispatchStarted){
     if(uploadRequest.current)setSendNotice(e instanceof Error?e.message:'Upload unavailable.');
     return;
    }
   setUncertain(true);
   setSendNotice(
    'Dispatch outcome unknown. Do not resend until dispatch history is reviewed.'
   );
  }finally{
    uploadRequest.current=null;setUploadProgress(null);
   sendLock.current=false;
   setSending(false);
   refresh();
  }
 }


 return <section className="wc-home wk-overview wcom wwa wli wli-known">
  <div className="wc-page-heading">
   <div>
    <span className="wc-kicker">WELMITY · COMMUNICATIONS</span>
    <h1><CommandIcon name="whatsapp" size={24}/> WhatsApp Inbox</h1>
    <p>Live conversations and service coordination.</p>
   </div>
   <div className="wwa-actions">
     {(!staff||actor&&permitsCommunication(actor,'whatsapp-operations.controls'))&&<Link href={whatsappPageHref('whatsapp-operations')+'&section=messaging'}
     className="wa-secondary" prefetch={false}
      onClick={e=>{if(sendLock.current||managementLock.current||profileLock.current)e.preventDefault();else if((draft.trim()||pendingMedia)&&!window.confirm('Discard the unsent message?'))e.preventDefault();}}>Manage Messaging Controls</Link>}
    <button type="button" className="wa-secondary"
     disabled={loading||sending||managing||profileActive} onClick={manualRefresh} title="Refresh inbox"><CommandIcon name="refresh" size={16}/> Refresh</button>
   </div>
  </div>

   <div className="wli-view-tabs" aria-label="Inbox status">
    {current&&<button type="button" className="wli-back" aria-label="Back to conversations" title="Back to conversations" onClick={()=>selectConversation('')} disabled={sending||managing||profileActive}><CommandIcon name="wa-back" size={17}/></button>}
    <span>{staff?wide?(scope?'Inbox enabled':error?'Inbox unavailable':'Connecting'):'Assigned conversations':data?.inbox.enabled?'Inbox enabled':'Inbox paused'}</span>
    {scope?.limited&&<small>Only the latest 100 conversations are available.</small>}
    {pageChanged&&<small role="status">The page changed. Returned to the latest conversations. <button onClick={()=>warnPage(false)}>Dismiss</button></small>}
    {actor&&wide&&scope&&!error&&permitsCommunication(actor,'whatsapp-operations.controls')&&permitsCommunication(actor,'whatsapp-operations.analytics')&&<InboxUsage key={reload}/>}
    {data&&<span title={'Reset '+time(data.dayReset)+' IST'}>{data.dailyUsed} used · {data.control.daily_limit_enabled?Math.max(0,data.control.daily_limit-data.dailyUsed)+' remaining':'No application limit'}</span>}
    <span className={'wli-sync '+(error?'wli-sync-error':'')} role="status">
    <span aria-hidden="true" className="wli-sync-dot"/>
    {error?'Connection interrupted':sending||managing||profileActive?'Updates paused':lastSynced?'Auto-updates on':'Connecting'}
    </span>
  </div>


  {error&&<p className="wa-error" role="alert">{error}</p>}
  {loading&&<p role="status">Loading live inbox…</p>}

  {data&&!data.inbox.enabled&&
   <div className="wwa-notice">
    Live inbox capture is disabled. Message history and free-form
    messaging remain unavailable until authorized activation.
   </div>}

  <div className={'wli-layout'+(detailsOpen?' wli-with-details':'')+(current?' wli-has-selection':'')}>
   <aside className="wli-sidebar">
    <div className="wli-sidebar-heading">
     <div className="wex-tools"><h2>Conversations</h2>
     {(data?.advanced||(thread||!!scope?.items.length)&&personal('notifications'))&&!error&&<button aria-label="Notification preferences" aria-haspopup="dialog" data-active={!!(pref('browser')||pref('sound'))} title="Notification preferences" onClick={()=>show('alerts')}><CommandIcon name="alerts"/></button>}</div>
     <input aria-label="Search conversations"
      placeholder={staff?'Name, number or category':'Name, number, category or tag'}
      maxLength={60} disabled={!!recovery||changing} value={search}
      onChange={e=>setSearch(e.target.value)}/>
     {advancedAllowed&&<label className="wli-advanced"><input type="checkbox" checked={advanced} onChange={e=>setAdvanced(e.target.checked)}/> Include technical references</label>}
     {staff&&scope&&advancedAllowed&&needle&&!recovery&&<div className="wex-tools">
      {scanning?<button onClick={()=>searchJob.current?.abort()}>Cancel search</button>:<button disabled={loading||sending||managing||changing||profileActive||!!error} onClick={()=>void searchMessages()}>{resume.current?'Continue message search':'Search messages across this page'}</button>}
      <small role="status">{progress}</small>
     </div>}
     <select aria-label="Conversation filter"
      disabled={changing||!!reviewSender}
      value={recovery?.op==='bin'?'bin':recovery?.op==='unsaved'?'unsaved':recovery?.op==='reopen'?'conversation_archived':filter}
      onChange={e=>{
       const value=e.target.value;
       reviewPending(undefined);setRecovery(undefined);
       if(staff&&(value==='unsaved'||value==='conversation_archived')){
        setFilter('all');setSearch('');void lifecycle(value==='unsaved'?'unsaved':'reopen');return;
       }
       setFilter(value);
      }}>
      {recovery?.op==='bin'&&<option value="bin">Recycle Bin</option>}
      <option value="all">All conversations</option>
      {(!staff||lifeAllowed('unsaved'))&&<option value="unsaved">Unsaved contacts</option>}
      <option value="active">Active contacts</option>
      {(!staff||scope?.personal)&&<option value="window">Open service window</option>}
      {(!staff||personal('read_status'))&&<option value="unread">Unread messages</option>}
      <option value="open">Open conversations</option>
      <option value="awaiting_response">Awaiting response</option>
      <option value="resolved">Resolved conversations</option>
      {(!staff||scope?.personal&&wide)&&<><option value="assigned">Assigned conversations</option>
      <option value="unassigned">Unassigned conversations</option></>}
      {(!staff||lifeAllowed('reopen'))&&<option value="conversation_archived">Archived conversations</option>}
      {!staff&&<option value="archived">Archived contacts</option>}
     </select>
    </div>

    <div className="wli-list">
     {recovery&&lifeAllowed(recovery.op)?<>
      <div className="wex-tools"><button disabled={changing} onClick={()=>{reviewPending(undefined);setRecovery(undefined)}}>Back</button>{recovery.op==='bin'?'Recycle Bin':recovery.op==='unsaved'?'Unsaved contacts':'Archived conversations'}</div>
      {recovery.op==='unsaved'&&mayConvert&&reviewSender?.unknown_id&&reviewSender.conversation_id&&typeof reviewSender.unknown_revision==='number'&&
       <ContactDrawer initial="" delegated allConversations={wide}
        sender={{id:reviewSender.conversation_id,unknown_id:reviewSender.unknown_id,unknown_revision:reviewSender.unknown_revision,provider:'',phone:''}}
        suffix={reviewSender.suffix} close={()=>reviewPending(undefined)}
        changed={()=>{reviewPending(undefined);setRecovery(undefined);refresh();}}/>}
      {!recovery.items.length&&<p className="wwa-empty">No eligible conversations.</p>}
      {recovery.op==='unsaved'?recovery.items.slice(0,50).map((item,i)=><div key={item.conversation_id??i} className="wli-contact"><span className="wli-contact-text"><strong>•••• {item.suffix}</strong><small>Pending · {time(item.updated_at)}</small></span>
        {pendingHistory&&item.conversation_id&&<button type="button" disabled={loading||changing||sending||!!reviewSender} onClick={()=>{if(selectConversation(item.conversation_id!))setRecovery(undefined)}}>Open conversation</button>}
        {mayConvert&&item.unknown_id&&item.conversation_id&&typeof item.unknown_revision==='number'&&
         <button type="button" className="wa-secondary" disabled={changing||sending} onClick={()=>reviewPending(item)}>Save contact</button>}</div>):recovery.items.slice(0,50).map(item=><button key={item.id} className="wli-contact" disabled={changing||sending||!!draft||!!pendingMedia||!lifeAllowed(recovery.op==='bin'?'restore':'reopen')} onClick={()=>lifecycle(recovery.op==='bin'?'restore':'reopen',item)}><span className="wli-contact-text"><strong>{item.id.slice(0,8)} · {recovery.op==='bin'?'Restore':'Reopen'}</strong><small>{item.expires?'Expires '+time(item.expires):item.updated_at?time(item.updated_at):''}</small></span></button>)}
      <div className="wex-tools"><button disabled={changing||!recovery.offset} onClick={()=>lifecycle(recovery.op,undefined,undefined,recovery.offset-50)}>Previous</button><button disabled={changing||recovery.items.length<=50} onClick={()=>lifecycle(recovery.op,undefined,undefined,recovery.offset+50)}>Next</button></div>
     </>:<>{!loading&&!rows.length&&
      <p className="wwa-empty">No matching live conversations.</p>}

     {rows.map(c=>
      <button type="button" key={c.id}
       disabled={(!staff&&!data?.inbox.enabled)||sending||managing||loading||profileActive}
       aria-pressed={selected===c.id}
       className={'wli-contact '+(selected===c.id?'wli-active':'')}
       onClick={()=>staff&&c.unknown_id&&!pendingHistory?void lifecycle('unsaved'):selectConversation(c.id)}>
       <Avatar name={c.name}/>
       <span className="wli-contact-text">
        <strong>{pref('pin',c.id)&&<span role="img" aria-label="Pinned" title="Pinned"><CommandIcon name="wa-pin" size={15}/></span>}{pref('mute',c.id)&&<span role="img" aria-label="Muted" title="Muted"><CommandIcon name="wa-muted" size={15}/></span>}{c.name||c.phone}</strong>
        <small>{secondary(c)}</small>
        <small>{c.mime?(c.mime==='application/pdf'?'PDF':c.mime.split('/')[0])+' · ':''}{c.preview||c.status.replaceAll('_',' ')}</small>
       </span>
       <span className="wli-activity"><time>{(c.activity||c.last_inbound_at)?new Date((c.activity||c.last_inbound_at)!).toLocaleString('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'Asia/Kolkata'}):''}</time>
        {c.unread_count>0&&<b aria-label={c.unread_count+' unread'}>{c.unread_count>99?'99+':c.unread_count}</b>}</span>
      </button>
     )}</>}
    </div>
    {(data?.advanced||staffStart)&&!error&&<button type="button" className="wli-new" aria-haspopup="dialog" title="Start a new chat" disabled={sending||loading||managing||changing||!!reviewSender} onClick={()=>{
     if(staff&&(!!draft||!!pendingMedia||!!queue.length)){notify('Finish or discard the current message first.');return;}
     show('new');
    }}><CommandIcon name="wa-new"/>New Chat</button>}
    {staff&&!recovery&&(threads.length>0||scope?.next)&&<div className="wli-sidebar-footer wex-tools">
     <button disabled={loading||!threads.length} onClick={()=>changeThreads()}>Previous</button> Page {threads.length+1}
     <button disabled={loading||!scope?.next} onClick={()=>changeThreads(scope?.next)}>Next</button>
    </div>}
    {(!staff||lifeAllowed('bin'))&&<div className="wli-sidebar-footer">
     <button className="wl-bin" disabled={changing||!!reviewSender} onClick={()=>{if(staff){setFilter('all');setSearch('');void lifecycle('bin')}else act({op:'bin',ids:[]})}}><CommandIcon name="wa-bin" size={16}/>Recycle Bin</button>
    </div>}
   </aside>

    <section className="wli-chat" aria-label="Live message history">
     {current?<>
     <header className="wli-chat-header">
      <Avatar name={current.name}/><div className="wli-title">
       <h2>{current.name||current.phone}</h2><p>{secondary(current)}</p>
      </div>
      {staff&&thread?.windowOpen===undefined?<span className="wwa-status">{current.status.replaceAll('_',' ')}</span>:<span className={'wwa-status '+(windowOpen?'wwa-open':'wwa-closed')}>
       {windowOpen?'Open · '+countdown(left):'Window closed'}
      </span>}
      <More key={current.id} label="Conversation actions">
       <button onClick={()=>openFinder('search')}><CommandIcon name="search"/>Search in chat</button>
       {staff&&!thread?.pendingSender&&!loading&&!error&&<>
        {personal('pin')&&<button onClick={()=>preference('pin',!pref('pin',selected),selected)}>{pref('pin',selected)?'Unpin':'Pin'} conversation</button>}
        {personal('star')&&<button onClick={()=>openFinder('stars')}>Starred messages</button>}
        {lifeAllowed('status')&&['open','awaiting_response','resolved'].filter(s=>s!==current.status).map(s=><button key={s} disabled={changing||sending||managing} onClick={()=>lifecycle('status',current,s)}>Mark {s.replaceAll('_',' ')}</button>)}
        {lifeAllowed('archive')&&<button disabled={changing||sending||managing||!!draft||!!pendingMedia} onClick={()=>lifecycle('archive',current)}>Archive conversation</button>}
        {lifeAllowed('recycle')&&<button className="wl-danger" disabled={changing||sending||managing||!!draft||!!pendingMedia} onClick={()=>lifecycle('recycle',current)}>Delete conversation</button>}
        {personal('read_status')&&<button onClick={()=>preference('read_status',true)}>Mark read for me</button>}
        {personal('notifications')&&['mute','sound','browser'].map(k=><button key={k} aria-pressed={pref(k,k==='mute'?selected:undefined)} onClick={()=>preference(k,!pref(k,k==='mute'?selected:undefined),selected)}>{k==='mute'?'Mute conversation':k==='sound'?'Notification sound':'Browser notifications'}</button>)}
       </>}
       {!staff&&current.unknown_state!=='removed'&&current.unknown_state!=='ignored'&&<button disabled={loading||!!error||sending||managing||profileActive} onClick={()=>openProfile()}><CommandIcon name="account"/>{current.unknown_id?'Add to Contacts':'View contact'}</button>}
       <button className="wli-settings-toggle" aria-controls="wli-customer-details" aria-expanded={detailsOpen} disabled={sending||managing||profileActive} onClick={()=>setDetailsOpen(open=>!open)}><CommandIcon name="wa-info"/>{detailsOpen?'Hide details':'Details'}</button>
       {!staff&&!sending&&!managing&&!loading&&!error&&<>
        {data?.advanced&&<>
         <button aria-pressed={!!pref('pin',selected)} onClick={()=>preference('pin',!pref('pin',selected),selected)}><CommandIcon name="wa-pin"/>{pref('pin',selected)?'Unpin':'Pin'} conversation</button>
         <button aria-pressed={!!pref('mute',selected)} onClick={()=>preference('mute',!pref('mute',selected),selected)}><CommandIcon name={pref('mute',selected)?'alerts':'wa-muted'}/>{pref('mute',selected)?'Unmute':'Mute'} conversation</button>
         <button onClick={()=>openFinder('stars')}><CommandIcon name="wa-star"/>Starred messages</button>
        </>}
        {current.recipient_id&&!current.archived&&<button onClick={()=>openProfile(true)}><CommandIcon name="wa-new"/>Edit contact</button>}
        <button onClick={()=>act({op:'export',chat:selected,ids:[]})}><CommandIcon name="wa-download"/>Export chat</button>
        <button onClick={()=>pick([])}><CommandIcon name="wa-select"/>Select messages</button>
        <button onClick={()=>act({op:current.status==='archived'?'open_chat':'archive_chat',ids:[selected],title:current.name||current.phone})}><CommandIcon name="wa-archive"/>{current.status==='archived'?'Reopen':'Archive'} conversation</button>
        <button className="wl-danger" onClick={()=>act({op:'clear',ids:[selected],title:current.name||current.phone})}><CommandIcon name="wa-close"/>Clear chat</button>
        <button className="wl-danger" disabled={!!draft||!!pendingMedia} onClick={()=>act({op:'chat',ids:[selected],title:current.name||current.phone})}><CommandIcon name="wa-bin"/>Delete conversation</button>
       </>}
      </More>
     </header>

     {finder&&<div className="wex-tools"><input key={finder} autoFocus aria-label="Find in conversation" placeholder={finder==='stars'?'Starred messages':'Text or filename'} value={term} onChange={e=>{queryText(e.target.value);move(0);}}/>
      <small>{hit?`${index%hits.length+1}/${hits.length} · ${time(hit.occurredAt)}`:'No matches on page'}</small>
      <button disabled={scanning||sending||loading} title="Previous result" aria-label="Previous result" onClick={()=>navigateHit(-1)}><CommandIcon name="wa-up" size={16}/></button><button disabled={scanning||sending||loading} title="Next result" aria-label="Next result" onClick={()=>navigateHit(1)}><CommandIcon name="wa-down" size={16}/></button><button title="Close search" aria-label="Close search" onClick={()=>openFinder('')}><CommandIcon name="wa-close" size={16}/></button>{scanning&&<small>Searching history…</small>}</div>}
     {((scope??data)?.hasOlder||historyPage>0||asOf)&&<div className="wex-tools"><button disabled={!(scope??data)?.hasOlder||loading||sending} onClick={()=>history(historyPage+1)}>Older</button> Page {historyPage+1} <button disabled={!historyPage||loading||sending} onClick={()=>history(historyPage-1)}>Newer</button>{(historyPage>0||asOf)&&<button disabled={loading||sending} onClick={()=>history(0,true)}>Latest</button>}{scope?.historyLimited&&<small>Only the latest 100 messages are available.</small>}</div>}
     <div className="wli-stream" aria-label="Messages" ref={streamRef} onScroll={handleStreamScroll}>
      {picked&&<div className="wl-actions"><b>{picked.length} selected</b><button disabled={!picked.length} onClick={()=>act({op:'export',chat:selected,ids:picked})}>Export selected</button><button className="wl-danger" disabled={!picked.length} onClick={()=>act({op:'messages',chat:selected,ids:picked,title:current.name||current.phone})}>Delete selected</button><button onClick={()=>pick(undefined)}>Cancel selection</button></div>}

      {!list.length&&
       <div className="wli-empty">No stored messages.</div>}

      {list.map((m,i)=><Fragment key={m.id}>
       {(!i||day(list[i-1].occurredAt)!==day(m.occurredAt))&&<time className="wli-date">{day(m.occurredAt)}</time>}
       <article key={m.id} data-unread-message={m.direction==='inbound'&&m.unread&&(m.contentAvailable||m.contentRemoved===true)?m.id:undefined}
        id={'wa-'+m.id} className={'wli-bubble wli-'+m.direction+(hit?.id===m.id?' wex-hit':'')}>
        {m.contentAvailable&&m.replyTo&&<blockquote><CommandIcon name="wa-reply" size={15}/> {list.find(x=>x.id===m.replyTo)?.text?.slice(0,100)||'Original unavailable on this page'}</blockquote>}
        {m.contentAvailable&&m.forwarded&&<small>Forwarded</small>}
        {picked&&<input className="wl-check" type="checkbox" aria-label="Select message" checked={picked.includes(m.id)} onChange={()=>pick(toggleId(picked,m.id))}/>}
         {m.template&&<small>Template</small>}
         {!(m.direction==='outbound'&&m.attachments?.length&&m.contentAvailable&&!m.text?.trim())&&<p>{m.contentAvailable?highlight(m.text,finder?q:''):m.contentRemoved===true?'Content removed under retention policy.':'Message content unavailable.'}</p>}
         {!staff&&<AttachmentCards items={m.attachments} conversationId={m.direction==='outbound'?current.id:undefined} disabled={!!error||loading||sending||managing||profileActive} previewBlocked={!!error}/>}
        <footer>
         {allowForward&&m.contentAvailable&&m.text&&<button title="Forward text" aria-label="Forward text" onClick={()=>setForward(m.id)}><CommandIcon name="wa-forward" size={16}/></button>}
         {!thread?.pendingSender&&m.contentAvailable&&personal('star')&&!loading&&!error&&<button title={m.starred?'Unstar':'Star'} aria-pressed={!!m.starred} onClick={()=>preference('star',!m.starred,m.id)}><CommandIcon name="wa-star" size={16}/></button>}
         {m.contentAvailable&&data?.advanced&&!picked&&!error&&!loading&&!sending&&<>
          <button title={m.starred?'Unstar':'Star'} aria-label={m.starred?'Unstar':'Star'} aria-pressed={!!m.starred} onClick={()=>preference('star',!m.starred,m.id)}><CommandIcon name="wa-star" size={16}/></button>
          {current.recipient_id&&<><button title="Reply" aria-label="Reply" disabled={!canFreeform} onClick={()=>{quote(m.id);editor.current?.focus();}}><CommandIcon name="wa-reply" size={16}/></button><button title="Forward" aria-label="Forward" onClick={()=>setForward(m.id)}><CommandIcon name="wa-forward" size={16}/></button></>}
         </>}
         <time>{new Date(m.occurredAt).toLocaleTimeString("en-GB",{hour:"2-digit",minute:"2-digit",timeZone:"Asia/Kolkata"})} IST</time>
         <span className={'wli-delivery wli-status-'+delivery(m)}>
          {delivery(m)}
         </span>
        </footer>
       </article>
      </Fragment>)}
     </div>
     {showJump&&<button type="button" className="wli-jump" onClick={jumpToLatest}>Jump to latest <CommandIcon name="wa-down" size={15}/></button>}

     {staff&&(!staffCompose||thread?.pendingSender)?<div className="wli-composer-placeholder">{thread?.pendingSender&&'Unsaved sender · Replies unavailable. '}{browseTemplates&&<button type="button" onClick={()=>show('templates')}>Templates</button>}</div>:current.unknown_id?<div className="wli-composer-placeholder">Unsaved sender · Replies unavailable. Saving does not grant consent or establish a service window.{current.unknown_state==="ignored"&&" Previously ignored; review required."}</div>:
      <div className="wli-composer" onDragOver={e=>{if(canAttach&&e.dataTransfer.types.includes('Files'))e.preventDefault();}}
       onDrop={e=>{if(e.dataTransfer.files.length){e.preventDefault();if(canAttach)pickMedia(e.dataTransfer.files);}}}>
        <button className="wtp-open" type="button" title={scope?.templateReason??'Templates'} aria-label="Templates" aria-haspopup="dialog" disabled={!browseTemplates||sending||uncertain} onClick={()=>show('templates')}>
        <CommandIcon name="documents-settings" size={17}/>Templates
       </button>
        {staff&&!canFreeform&&!canInitiate&&!loading&&<small role="status" className="wli-compose-warning">{historyPage?'Return to the latest messages to send.':scope?.templateReason??(!windowOpen?'Replies require an open service window. No template dispatch is currently available.':'Sending is currently unavailable for this conversation.')}</small>}
       {freeformReasons.length>0&&<ul className="wli-compose-warning">{freeformReasons.map(reason=><li key={reason}>{reason}</li>)}</ul>}
        {data&&!data.features.outboundMedia.effective&&<small>{data.features.outboundMedia.reasons.join(' · ')}</small>}

       {reply&&<div className="wex-tools"><small>Reply · inbox only — {original?.text?.trim().slice(0,90)||original?.attachments?.[0]?.filename||'Original unavailable'}</small><button disabled={sending} onClick={()=>quote('')}>Cancel reply</button></div>}
       <textarea ref={editor}
         aria-label={pendingMedia?'WhatsApp attachment caption':'WhatsApp message'}
         placeholder={pendingMedia?'Optional caption…':'Write your message...'}
        value={draft}
        maxLength={1600}
         disabled={!canFreeform||sending||uncertain||!!queue.length||!!(pendingMedia&&(staff||!canCaption(pendingMedia.file.type)))}
        onChange={e=>setDraft(e.target.value)}
       />
       {pendingMedia&&<OutboundPreview key={pendingMedia.id} media={pendingMedia} progress={uploadProgress} busy={sending} onRemove={removeMedia}/>}
       {queue.map(m=><OutboundPreview key={m.id} media={m} progress={null} busy={sending} onRemove={()=>enqueue(queue.filter(x=>x!==m))}/>)}
       {pendingMedia&&<small>{impact(queue.length+1,data?.unitCost)}</small>}


      {sendNotice&&<p role="status" className="wli-compose-warning">
       {sendNotice}
      </p>}
       {!sendNotice&&confirmation&&<p role="status">{confirmation}</p>}

      {uncertain&&<Link
       href={whatsappPageHref('whatsapp-operations')}
       prefetch={false} className="wcom-link">
       Review operational dispatch records
      </Link>}

      <div className="wli-compose-footer">
       {(data?.advanced||staffCompose)&&<><button className="wa-secondary" aria-label="Emoji" title="Emoji" disabled={!canFreeform||sending||uncertain||!!pendingMedia} onClick={()=>show('emoji')}><CommandIcon name="wa-smile"/></button>
        {data?.advanced&&<button className="wa-secondary" aria-label="Quick replies" title="Quick replies" disabled={sending||uncertain} onClick={()=>show('quick')}><CommandIcon name="auto-alerts"/></button>}
        {canAttach&&!pendingMedia&&!draft&&<Recorder key={current.id} pick={files=>{pickMedia(files);show('');}}/>}</>}
        {mediaEnabled&&<OutboundPicker disabled={!canAttach} onPick={pickMedia}/>}
       <small>{draft.length} / 1600 · Provider charges may apply.</small>

       <button type="button"
        className="wli-send"
        disabled={
         sending||uncertain||
           !canFreeform||!!reply&&!original||(!pendingMedia&&!draft.trim())||!!(pendingMedia&&(!mediaEnabled||(!canCaption(pendingMedia.file.type)&&draft.trim())))
        }
        title={pendingMedia?'Send attachment':'Send WhatsApp message'} onClick={()=>sendMessage()}>
         <CommandIcon name="wa-send" size={18}/><span>{sending?(uploadProgress!==null?'Uploading…':'Sending…'):pendingMedia?'Send attachment':'Send WhatsApp message'}</span>
       </button>
      </div>
      </div>}

    </>:<div className="wli-empty">
     <CommandIcon name="whatsapp" size={48}/>
     <h3>Select a customer conversation</h3>
     <p>Verified live messages will appear here.</p>
    </div>}
   </section>

   <aside className="wli-details" id="wli-customer-details" hidden={!detailsOpen}>
    <div className="wli-details-heading"><h2>Contact details</h2><button type="button" className="wa-secondary" disabled={sending||managing||profileActive} onClick={()=>setDetailsOpen(false)} aria-label="Close customer details">Close</button></div>

    {staff&&current&&thread&&detailsOpen&&<div className="wli-profile"><Avatar name={current.name}/><h2>{current.name||current.phone}</h2><small>{secondary(current)}</small>
     {actor&&scope&&((scope.media&&permitsCommunication(actor,'whatsapp-inbox.media'))||(wide&&scope.manage&&thread.revision!==undefined&&permitsCommunication(actor,thread.assigned?'whatsapp-inbox.reassign':'whatsapp-inbox.assign')))&&<DailyControls key={thread.id+':'+thread.revision} staff={actor} page="whatsapp-inbox" thread={{...thread,reference:current.name,media:scope.media,manage:wide&&scope.manage,wide}} changed={()=>{setScope(undefined);setSelected('');setDetailsOpen(false);refresh()}}/>}
    </div>}
    {!staff&&<>{current&&<div className="wli-profile">
     <Avatar name={current.name}/><h2>{current.name||current.phone}</h2><small>{secondary(current)}</small>
     {current.unknown_state!=='removed'&&current.unknown_state!=='ignored'&&<button type="button" disabled={loading||sending||managing||!!error} className="wa-secondary" onClick={()=>openProfile(!current.archived)}>{current.unknown_id?'Add to Contacts':current.archived?'View Contact':'Edit Contact'}</button>}
     <p>{current.tags||'No tags'}</p>
     {current.recipient_id&&<ContactNotes key={current.recipient_id+reload} id={current.recipient_id} visible={detailsOpen&&!error}/>}
     {detailsOpen&&!error&&<Gallery key={current.id} revision={lastSynced} chat={current.id}/>}
     <details><summary>Technical details</summary>{current.reference}<br/>{current.id}</details>
    </div>}
    {current&&data&&!!current.recipient_id&&<WhatsAppConversationManager
     key={current.id}
     conversation={current}
     messageId={
      data.conversationId===current.id&&
       !historyPage&&!data.hasOlder&&
       !data.messages.some(m=>m.direction==='inbound'&&!m.contentAvailable&&m.contentRemoved!==true)
       ?[...data.messages].reverse().find(
        m=>m.direction==='inbound'&&(m.contentAvailable||m.contentRemoved===true)
       )?.id??null
       :null
     }
     disabled={loading||sending||profileActive||!!error||!data.inbox.enabled}
     onBusyChange={managementBusy}
     onChanged={refresh}/>}




    {current?<>
     <dl>
      <dt>WhatsApp number</dt><dd>{current.phone}</dd>
      <dt>Category</dt><dd>{current.category}</dd>
      <dt>Consent</dt><dd>{current.consent_state??"Not recorded"}</dd>
      <dt>Contact status</dt><dd>{current.unknown_id?"Unsaved":current.archived?"Archived":"Active"}</dd>
      <dt>Last verified inbound</dt>
      <dd>{time(current.last_verified_inbound_at)}</dd>
     </dl>

     <div className="wli-window">
      <small>Safe sending window remaining</small>
      <strong>{windowOpen?countdown(left):'00:00:00'}</strong>
      <p>{windowOpen?'Free-form window active.':'Approved template required.'}</p>
     </div>

     <dl>
      <dt>Recipient dispatch usage</dt>
      <dd>{current.daily_used} used · {data?.control.recipient_limit_enabled?`${Math.max(0,data.control.recipient_daily_limit-current.daily_used)} remaining`:'No application limit'} · Reset {time(data?.dayReset??null)} IST</dd>
      <dt>Planned content retention (not enforced)</dt>
      <dd>{data?.inbox.retention_days} days</dd>
     </dl>

     <Link href={whatsappPageHref('whatsapp-live-contacts')}
      prefetch={false} className="wcom-link">Contacts <CommandIcon name="arrow" size={16}/></Link>
    </>:<p className="wwa-empty">No customer selected.</p>}

    <div className="wli-privacy">
     <CommandIcon name="security" size={20}/>
     <div>
      <strong>Restricted workspace</strong>
      <p>Owner access. Encrypted message storage.
      Full numbers require owner access.</p>
     </div>
    </div>
    </>}
   </aside>
  </div>
  {panel==='templates'&&current&&(staff?browseTemplates:current.recipient_id)&&!error&&<TemplatePicker wide={staff?wide:undefined} mappings={data?.templates??[]} blocked={staff?(thread?.pendingSender?'Unsaved sender — dispatch unavailable.':scope?.templateReason||(!canInitiate||sending||uncertain?'Dispatch unavailable.':'')):!canInitiate||sending||uncertain?'Dispatch unavailable.':templateReasons.join(' ')} sendFixed={sendMessage} contact={[current.name,current.phone].filter(Boolean).join(' · ')}
    key={selected+(current.recipient_id??'')} conversationId={selected} recipientId={current.recipient_id??''} close={()=>show('')} done={s=>{show('');notify(s);refresh()}}/>}
  {allowForward&&forwarded&&<Sheet title="Forward text" close={()=>setForward('')}>{cards?.filter(c=>c.id!==selected&&!c.unknown_id).map(c=><button key={c.id} onClick={()=>void forwardScoped(c)}>{c.name} · {c.phone}</button>)}</Sheet>}
  {actor&&staffStart&&panel==='new'&&!error&&<Sheet title="New conversation" close={()=>show('')}>
   <Picker directoryPage={(query,position,signal)=>chatContacts(actor,query,position,signal)} choose={async c=>{
    if(draft||pendingMedia||queue.length||sending||managing)throw Error('Finish or discard the current message first.');
    const id=await startChat(c.id,c.revision);
    setRecovery(undefined);setSearch('');setFilter('all');turn([]);selectConversation(id);show('');refresh();
   }}/>
  </Sheet>}
  {data?.advanced&&!error&&<>
   {panel==='new'&&<Sheet title="New conversation" close={()=>show('')}>{handoff?.phone&&<button onClick={()=>show('lead-contact')}>Verify or save {handoff.phone}</button>}<Picker initial={handoff?.phone??''} choose={async c=>{
    const id=c.conversationId||(await post({action:'start_thread',recipientId:c.id,revision:c.revision})).conversationId;
    setSearch('');setFilter('all');selectConversation(id);show('');
   }}/></Sheet>}
   {panel==='lead-contact'&&handoff?.phone&&<ContactDrawer initial="" prefill={handoff.phone} close={()=>show('new')} changed={()=>{refresh();show('new')}}/>}
  </>}
   {panel==='alerts'&&!error&&(data?.advanced||(thread||!!scope?.items.length)&&personal('notifications'))&&<Sheet title="Notification preferences" close={()=>show('')}>
    <p>Generic alerts while the inbox is updating. No message or contact details.</p>
    {['sound','browser'].map(k=><label key={k}><input type="checkbox" checked={pref(k)} disabled={loading} onChange={e=>preference(k,e.target.checked)}/>{k==='sound'?' Notification sounds':' Browser notifications'}</label>)}</Sheet>}
  {data?.advanced&&!error&&<>
   {panel==='quick'&&<Sheet title="Quick replies" close={()=>show('')}><QuickReplies insert={s=>{if(editor.current?.disabled){show('');notify('Free-form composer unavailable.');}else insert(s);}}/></Sheet>}
  </>}
   {(data?.advanced||staffCompose)&&!error&&panel==='emoji'&&<Sheet title="Emoji" close={()=>show('')}><Emoji recent={recent} insert={s=>{remember([s,...recent.filter(x=>x!==s)].slice(0,8));insert(s);}}/></Sheet>}
  {data?.advanced&&!error&&<>
   {forwarded&&current?.recipient_id&&<Forward key={forwarded.id} source={forwarded} chat={selected} recipient={current.recipient_id} price={data.unitCost} close={()=>setForward('')} done={()=>{setForward('');notify('Forward accepted for dispatch.');refresh();}}/>}
  </>}
  {task&&<Lifecycle task={task} close={()=>act(undefined)} done={m=>{notify(m);act(undefined);pick(undefined);if(task.op==='chat')setSelected('');refresh();}}/>}
  {notice&&<button className="wl-notice" title="Dismiss" onClick={()=>notify('')}>{notice} <CommandIcon name="wa-close" size={16}/></button>}
  {profileActive&&current&&<ContactDrawer initial={current.recipient_id??''} sender={current.unknown_id?current:undefined} delegated={!!staff} allConversations={wide} edit={edit} changed={()=>{setSearch('');setFilter('all');}} close={()=>{profileInteraction(false);refresh();}}/>}
 </section>;
}
function highlight(text:string|null,q:string){
 if(!text||!q)return text;
 const i=text.toLowerCase().indexOf(q);
 return i<0?text:<>{text.slice(0,i)}<mark>{text.slice(i,i+q.length)}</mark>{text.slice(i+q.length)}</>;
}
function ContactNotes({id,visible}:{id:string;visible:boolean}){
 const [notes,set]=useState('');
 useEffect(()=>{
  set('');if(!visible)return;
  const a=new AbortController();
  fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',signal:a.signal,body:JSON.stringify({action:'contact',recipientId:id})}).then(async r=>{
   if(!r.ok)return;const data=await r.json();if(!a.signal.aborted&&data.item.id===id)set(data.item.notes||'No internal notes');
  }).catch(()=>{});
  return()=>a.abort();
 },[id,visible]);
 return <p>Notes · {notes||'—'}</p>;
}
