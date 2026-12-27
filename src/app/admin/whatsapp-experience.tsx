'use client';
import CommandIcon from './command-icons';
import {inrUnits} from '../../lib/admin/whatsapp-inr';
import {useEffect,useRef,useState,type ReactNode} from 'react';
import {AttachmentCards,type Attachment} from './whatsapp-attachment-cards';

export async function post(body:object,signal?:AbortSignal){
 const res=await fetch('/api/welmity-whatsapp-live',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal});
 const value=await res.json();
 if(!res.ok||!value.ok)throw Error(value.error||'Request unavailable.');
 return value;
}
export function Sheet({title,close,children,busy=false}:{title:string;close:()=>void;children:ReactNode;busy?:boolean}){
 const ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const node=ref.current!;node.showModal();return()=>node.close();},[]);
 return <dialog ref={ref} aria-label={title} className="wex" onCancel={e=>{e.preventDefault();if(!busy)close();}}>
  <header><strong>{title}</strong><button disabled={busy} onClick={close}>Close</button></header>{children}
 </dialog>;
}
export type Destination={id:string;name:string;phone:string;conversationId:string|null;revision:number;archived:boolean;consent:string};
export function impact(n:number,price?:number|null){
 return `${n} dispatch${n===1?'':'es'} · ${price==null?'estimate unavailable':'estimated '+inrUnits(price*n)} · subject to limits`;
}
export function Forward({source,chat,recipient,price,close,done}:{source:{id:string;text?:string|null;attachments?:Attachment[]};chat:string;recipient:string;price?:number|null;close:()=>void;done:()=>void}){
 const [dest,choose]=useState<Destination>(),[attachment,pick]=useState<Attachment>(),[allowed,authorize]=useState(false),[busy,lock]=useState(false),[notice,warn]=useState('');
 const running=useRef(false),requestId=useRef(crypto.randomUUID());
 const pdf=attachment?.mime==='application/pdf';
 async function send(){
  if(!dest||running.current)return;
  running.current=true;lock(true);
  const fields={requestId:requestId.current,recipientId:dest.id,conversationId:dest.conversationId,sourceChat:chat,forwardId:source.id,forwardAttachment:attachment?.id,authorizeDocument:allowed};
  let submitted=false;
  try{
   if(attachment)await post({...fields,action:'prepare_forward'});
   submitted=true;
   const result=await post({...fields,action:attachment?'send_outbound_attachment':'send_freeform',text:attachment?'':source.text});
   if(result.outcome!=='accepted')throw Error('Not confirmed.');
   done();
  }catch(e){warn((e as Error).message+(submitted?' Check dispatch history before retrying. Reference '+requestId.current:''));}finally{lock(false);}
 }
 return <Sheet title="Forward message" close={close} busy={busy}>
 {!dest?<Picker exclude={recipient} choose={async c=>choose(c)}/>:<><h3>To: {dest.name} · {dest.phone}</h3>
 <p>Requires an open service window. {impact(1,price)}</p>
 <fieldset disabled={busy||!!notice}>
 {source.text?.trim()&&source.text.length<=1600&&<button aria-pressed={!attachment} onClick={()=>pick(undefined)}>Text: {source.text}</button>}
 {source.attachments?.filter(a=>a.state==='ready').map(a=><button key={a.id} aria-pressed={a===attachment} onClick={()=>{pick(a);authorize(false);}}>File: {a.filename}</button>)}
 {attachment&&<AttachmentCards items={[attachment]} conversationId={chat}/>}
 {pdf&&<label><input type="checkbox" checked={allowed} onChange={e=>authorize(e.target.checked)}/> I authorize sharing this sensitive document with this recipient. Recent owner login required.</label>}
 <button disabled={pdf&&!allowed||!attachment&&(!source.text?.trim()||source.text.length>1600)} onClick={send}>Confirm forward</button></fieldset>
 <p role="status">{busy?'Processing…':notice}</p></>}
 </Sheet>;
}
type ContactPosition={offset:number;after?:string};
export function Picker({choose,exclude,initial='',directoryPage}:{directoryPage?:(query:string,position:ContactPosition,signal:AbortSignal)=>Promise<{items:Destination[];next?:ContactPosition;ready:boolean}>;initial?:string;choose:(c:Destination)=>Promise<void>;exclude?:string}){
 const [positions,track]=useState<ContactPosition[]>([{offset:0}]),[ready,enable]=useState(!directoryPage);
 const [query,set]=useState(initial),[page,go]=useState(0),[items,load]=useState<Destination[]>([]),[more,next]=useState(false),[error,warn]=useState(''),[busy,lock]=useState(false);
 useEffect(()=>{
  const a=new AbortController();load([]);warn('');next(false);
  if(directoryPage){
   enable(false);
   const clear=()=>{a.abort();load([]);next(false);enable(false);warn('Reopen New Chat to refresh access.');};
   const timer=setTimeout(()=>{
    if(document.hidden)return clear();
    void directoryPage(query,positions[page],a.signal).then(v=>{
     if(a.signal.aborted||document.hidden)return;
     const edge=v.next;
     load(v.items);enable(v.ready);next(!!edge);
     if(edge)track(old=>[...old.slice(0,page+1),edge]);
     if(!v.ready)warn('Starting a chat requires an active template messaging release.');
     else if(!v.items.length)warn(edge?'No eligible contacts on this page. Try Next.':'No matching contacts with consent.');
    }).catch(()=>{if(!a.signal.aborted)warn('Directory unavailable.');});
   },200);
   const hide=()=>{if(document.hidden){clearTimeout(timer);clear()}};
   document.addEventListener('visibilitychange',hide);
   return()=>{clearTimeout(timer);a.abort();document.removeEventListener('visibilitychange',hide)};
  }
  const timer=setTimeout(()=>post({action:'contacts',filter:'granted',page,query},a.signal).then(v=>{if(!a.signal.aborted){const matches:Destination[]=initial&&query===initial?v.items.filter((c:Destination)=>c.phone.replace(/\D/g,'')===initial.replace(/\D/g,'')):v.items;load(matches);next(v.more);if(!matches.length)warn('No matching authorized contacts. Verify the saved number and WhatsApp consent first.');else if(initial&&query===initial&&!v.more&&page===0&&matches.length===1&&matches[0].conversationId&&!matches[0].archived)void choose(matches[0]);}}).catch(()=>{if(!a.signal.aborted)warn('Directory unavailable.');}),200);
  return()=>{clearTimeout(timer);a.abort();};
 },[query,page]);
 return <><input aria-label="Find saved contact" placeholder="Search contacts with consent" maxLength={100} value={query} onChange={e=>{set(e.target.value);go(0);}}/>
 {items.filter(c=>!c.archived&&c.id!==exclude).map(c=><button key={c.id} className="wex-row" disabled={busy||!ready||!!exclude&&!c.conversationId} onClick={async()=>{
  lock(true);try{await choose(c);}catch(e){warn((e as Error).message);}finally{lock(false);}
 }}>{c.name} · {c.phone} <small>{c.conversationId?'Open chat':exclude?'Template required':'Start with approved template'}</small></button>)}
 {page>0&&<button onClick={()=>go(page-1)}>Previous</button>}{more&&<button onClick={()=>go(page+1)}>Next</button>}<p role="status">{error}</p></>;
}
type Quick={id?:string;revision?:number;title:string;shortcut:string;category:string;content:string;shared:boolean;mine?:boolean};
export function QuickReplies({insert}:{insert:(s:string)=>void}){
 const [items,set]=useState<Quick[]>([]),[edit,change]=useState<Quick>(),[query,search]=useState(''),[busy,lock]=useState(false),[error,warn]=useState('');
 async function run(op:string,item?:Quick){
  lock(true);warn('');
  try{
   if(item)await post({...item,action:'experience',op});
   set((await post({action:'experience',op:'list'})).items);change(undefined);
  }catch(e){warn((e as Error).message);}finally{lock(false);}
 }
 useEffect(()=>{void run('list');},[]);
 return <><p role="alert">{error}</p>{edit?<form onSubmit={e=>{e.preventDefault();void run('save',edit);}}>
  {(['title','shortcut','category'] as const).map((k,i)=><label key={k}>{k}<input required maxLength={[80,32,60][i]} value={edit[k]} onChange={e=>change({...edit,[k]:e.target.value})}/></label>)}
  <label>Message content<textarea required maxLength={1600} value={edit.content} onChange={e=>change({...edit,content:e.target.value})}/></label>
  <label><input type="checkbox" checked={edit.shared} onChange={e=>change({...edit,shared:e.target.checked})}/> Share with inbox owners</label>
  <button disabled={busy}>Save reply</button><button type="button" onClick={()=>change(undefined)}>Cancel</button>
 </form>:<><input aria-label="Search quick replies" placeholder="Search title, shortcut, category or text" value={query} onChange={e=>search(e.target.value)}/>
 <button disabled={busy} onClick={()=>change({title:'',shortcut:'',category:'',content:'',shared:false})}>Create quick reply</button>
 {items.filter(q=>[q.title,q.category,q.shortcut,q.content].join(' ').toLowerCase().includes(query.toLowerCase())).map(q=><section key={q.id}>
  <strong>{q.title}</strong> · {q.shortcut} · {q.category} · {q.shared?'Shared':'Personal'}<p>{q.content}</p>
  <button onClick={()=>insert(q.content)}>Insert</button>{q.mine&&<><button disabled={busy} onClick={()=>change(q)}>Edit</button><button disabled={busy} onClick={()=>{if(confirm('Delete quick reply?'))void run('delete',q);}}>Delete</button></>}
 </section>)}</>}</>;
}
const emoji=['🙂 smile','😀 happy','😂 laugh','😊 happy','👍 yes','👎 no','👋 hello','🙏 thanks','❤️ heart','✅ done','📅 calendar','📍 place','🕐 time','📞 phone','🎉 celebrate','👏 clap','💬 chat','📝 note','⭐ star','🌷 flower','🤝 handshake','👌 ok','💙 blue heart','😔 sad','🤗 hug','👀 eyes','🔔 bell','⏳ wait','✔️ check','❓ question'];
export function Emoji({insert,recent}:{insert:(s:string)=>void;recent:string[]}){
 const [q,set]=useState('');
 return <><input aria-label="Search emoji" value={q} placeholder="Search emoji" onChange={e=>set(e.target.value)}/>
 {!q&&!!recent.length&&<section>Recent {recent.map(s=><button key={s} onClick={()=>insert(s)}>{s}</button>)}</section>}
 {emoji.filter(s=>s.includes(q.toLowerCase())).map(s=><button title={s} aria-label={s} key={s} onClick={()=>insert(s.split(' ')[0])}>{s.split(' ')[0]}</button>)}</>;
}
export function Recorder({pick}:{pick:(f:File[])=>void}){
 const [status,set]=useState(''),rec=useRef<MediaRecorder|null>(null),mounted=useRef(true);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;rec.current?.stream.getTracks().forEach(t=>t.stop());};},[]);
 async function start(){
  const mimeType='audio/ogg;codecs=opus';
  if(!window.MediaRecorder?.isTypeSupported(mimeType))return set('This browser cannot record Ogg/Opus. Attach an Ogg/Opus or MP3 file.');
  let stream:MediaStream|undefined;
  try{
   set('Requesting microphone…');stream=await navigator.mediaDevices.getUserMedia({audio:true});
   if(!mounted.current){stream.getTracks().forEach(t=>t.stop());return;}
   const recorder=rec.current=new MediaRecorder(stream,{mimeType}),parts:Blob[]=[];
   let size=0,failed=false;
   recorder.ondataavailable=e=>{parts.push(e.data);size+=e.data.size;if(size>4194304&&recorder.state==='recording')recorder.stop();};
   recorder.onerror=()=>{failed=true;recorder.stream.getTracks().forEach(t=>t.stop());};
   recorder.onstop=()=>{
    recorder.stream.getTracks().forEach(t=>t.stop());rec.current=null;
    if(!mounted.current)return;
    if(failed||!size||size>4194304)return set('Recording failed or exceeded 4 MiB.');
    set('');pick([new File(parts,'Voice.ogg',{type:'audio/ogg'})]);
   };
   recorder.start(500);set('Recording');
  }catch{stream?.getTracks().forEach(t=>t.stop());set('Microphone unavailable.');}
 }
 return <>{status==='Recording'?<button className="wa-secondary" title="Stop recording" aria-label="Stop recording" onClick={()=>rec.current?.stop()}><CommandIcon name="wa-stop"/></button>:<button className="wa-secondary" disabled={status.startsWith('Requesting')} onClick={start} title="Record voice message" aria-label="Record voice message"><CommandIcon name="wa-mic"/></button>}<small role="status">{status}</small></>;
}
export function Gallery({chat,revision}:{chat:string;revision:number}){
 const [open,toggle]=useState(false),[messages,load]=useState<{occurredAt:string;attachments:Attachment[]}[]>([]),[status,setStatus]=useState('');
 useEffect(()=>{
  if(!open)return;
  const ac=new AbortController();
  async function read(){
   const all=[];let page=0;
   do{
    const result=await post({action:'experience',op:'gallery',conversationId:chat,page:page++},ac.signal);
    if(ac.signal.aborted)return;
    all.push(...result.items);
    if(!result.more)break;
   }while(!ac.signal.aborted);
   load(all);setStatus(all.length?'':'No available attachments.');
  }
  read().catch(()=>{if(!ac.signal.aborted){load([]);setStatus('Gallery unavailable.');}});
  return()=>ac.abort();
 },[chat,open,revision]);
 const [q,set]=useState('');
 const items=messages.flatMap(m=>(m.attachments??[]).filter(a=>a.state==='ready'&&a.filename?.toLowerCase().includes(q.toLowerCase())).map(a=>({a,date:m.occurredAt})));
 return <details onToggle={e=>{toggle(e.currentTarget.open);if(!e.currentTarget.open)load([]);}}><summary>Media &amp; Documents</summary><input aria-label="Find attachment" placeholder="Search conversation files" value={q} onChange={e=>set(e.target.value)}/><small>{status}</small>
 {Object.entries({Images:'image/',Documents:'application/',Audio:'audio/',Videos:'video/'}).map(([label,prefix])=><section key={label}><strong>{label}</strong>
 {items.filter(x=>x.a.mime.startsWith(prefix)).map(({a,date})=><div key={a.id}><small>{new Date(date).toLocaleString()}</small><AttachmentCards items={[a]} conversationId={chat}/></div>)}</section>)}</details>;
}