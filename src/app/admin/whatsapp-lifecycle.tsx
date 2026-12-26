'use client';
import {useEffect,useRef,useState} from 'react';
import {fields,type Field} from '../../lib/admin/whatsapp-export';
import {protect,renderFile} from '../../lib/admin/whatsapp-report';
import PasswordField from '../../components/password-field';
import './whatsapp-lifecycle.css';
import CommandIcon from './command-icons';
export type Task={op:string;ids:string[];chat?:string;title?:string;filter?:string;query?:string};
export function More({children,label}:{children:React.ReactNode;label:string}){
 const [show,set]=useState(false);
 const trigger=useRef<HTMLButtonElement>(null);
 return <span className="wl-menu" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))set(false);}} onKeyDown={e=>{
  if(e.key==='Escape'&&show){e.stopPropagation();set(false);trigger.current?.focus();return;}
  if(!['ArrowUp','ArrowDown','Home','End'].includes(e.key))return;
  e.preventDefault();const root=e.currentTarget;const key=e.key;set(true);
  requestAnimationFrame(()=>{
   const items=Array.from(root.querySelectorAll<HTMLElement>(':scope > span > :is(button:enabled,a[href])'));
   const i=items.indexOf(document.activeElement as HTMLElement),n=items.length;
   const next=key==='Home'?0:key==='End'?n-1:key==='ArrowUp'?(i<=0?n-1:i-1):(i+1)%n;
   items[next]?.focus();
  });
 }}><button ref={trigger} type="button" aria-expanded={show} aria-label={label} title={label} onClick={()=>set(!show)}><CommandIcon name="wa-more"/></button>
 {show&&<span role="group" aria-label={label} onClick={()=>{set(false);trigger.current?.focus();}}>{children}</span>}</span>;
}
export function toggleId(ids:string[],id:string){return ids.includes(id)?ids.filter(x=>x!==id):[...ids,id];}
function save(data:Uint8Array,name:string){
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([data.slice()],{type:'application/octet-stream'}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
const titles:Record<string,string>={remove:'Delete contacts',remove_chat:'Delete contacts and chats',archive:'Archive contacts',unarchive:'Restore archived contacts',archive_chat:'Archive conversation',open_chat:'Reopen conversation',chat:'Delete conversation',clear:'Clear chat',messages:'Delete selected messages',bin:'Recycle Bin',restore:'Restore items',purge:'Permanent deletion'};
const date=(s:string)=>new Date(s).toLocaleString();
type Entry={id:string;kind:string;actor:string;amount:number;created:string;expires:string;suffix:string;recoverable:boolean;cleared:boolean;state:string;storage:string};
export function Lifecycle({task,close,done}:{task:Task;close:()=>void;done:(message:string)=>void}){
 const dialog=useRef<HTMLDialogElement>(null),abort=useRef<AbortController|null>(null);
 const [op,choose]=useState(task.op),[ids,pick]=useState(task.ids),[error,report]=useState(''),[busy,progress]=useState('');
 const chat=!!task.chat,exporting=op==='export',bin=task.op==='bin';
 const [format,change]=useState(chat?'pdf':'xlsx'),[scope,limit]=useState(ids.length?'selected':chat?'entire':'filtered');
 const [columns,check]=useState<string[]>(['name','phone','email']),[preview,set]=useState<{count:number;rows:Record<string,string>[]} >();
 const [items,load]=useState<Entry[]>([]),[dependencies,review]=useState<string[]>([]),[days,period]=useState(30);
 const [typed,type]=useState(''),[locked,encrypt]=useState(false);
 async function request(payload:object,signal:AbortSignal){
  const res=await fetch('/api/welmity-whatsapp-live',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'lifecycle',...payload}),signal});
  const data=await res.json();if(!data.ok)throw Error(data.error||'Operation failed.');return data;
 }
 useEffect(()=>{
  const el=dialog.current!;el.showModal();const a=new AbortController();
  if(bin||task.op==='remove')request({op:bin?'bin':'review',ids:task.ids},a.signal).then(d=>{
   if(bin){load(d.items);period(d.days);}else review(d.items.map((i:{name:string;link:string;consent:string;chat:boolean})=>[i.name,i.link?'Linked: '+i.link:'No directory link',i.consent,i.chat?'Conversation':''].filter(Boolean).join(' · ')));
  }).catch(e=>{if(!a.signal.aborted)report(e.message);});
  return()=>{a.abort();abort.current?.abort();el.close();};
 },[task,bin]);
 const destructive=['remove','remove_chat','clear','messages','chat','purge'].includes(op),required='DELETE '+ids.length;
 const purgeBlocked=op==='purge'&&(!ids.length||!ids.every(id=>items.some(i=>i.id===id&&i.state==='recoverable'&&!i.recoverable&&i.cleared)));
 async function run(form:HTMLFormElement,mode='apply'){
  if(purgeBlocked)return;
  if(busy)return;const a=new AbortController();abort.current=a;report('');progress('Checking permissions…');
  try{
   const v=Object.fromEntries(new FormData(form)),password=String(v.password||'');
   if(mode==='unlock'){
    const file=v.file as File;if(!file?.name.endsWith('.wlm')||file.size>49*1024*1024)throw Error('Select a protected .wlm file.');
    const plain=await protect(new Uint8Array(await file.arrayBuffer()),password,true);a.signal.throwIfAborted();
    const name=file.name.slice(0,-4);if(!/\.(csv|xlsx|vcf|pdf|txt|zip|json)$/i.test(name))throw Error('Invalid filename.');save(plain,name);return;
   }
   if(exporting&&locked&&password.length<12)throw Error('Use at least 12 characters.');
   const data=await request({op:mode==='period'?'period':op,ids:mode==='period'?[]:ids,chat:task.chat,scope,format,fields:columns,query:task.query,filter:task.filter,preview:mode==='preview',from:v.from,to:v.to,delivery:!!v.delivery,details:!!v.details,attachments:!!v.attachments,days,confirm:destructive&&(ids.length>1||op==='purge')?typed:required,reason:v.reason||'housekeeping'},a.signal);
   if(mode==='preview'){set(data);return;}
   if(exporting){progress('Preparing '+format.toUpperCase()+'…');let file=await renderFile(data,a.signal);if(locked){progress('Encrypting…');file=await protect(file,password);}a.signal.throwIfAborted();save(file,data.name+(locked?'.wlm':''));}
   done(exporting?`Download prepared · ${data.count} records`:op==='purge'?'Scope restricted. Retained records and external files are not erased.':'Changes saved.');
  }catch(e){if(!a.signal.aborted)report(e instanceof Error?e.message:'Operation unavailable.');}finally{progress('');}
 }
 return <dialog className="wl-panel" ref={dialog} onCancel={close} aria-label={titles[op]||'Export'}>
 <header><div><small>WELMITY · WHATSAPP</small><h2>{exporting?chat?'Export chat':'Export contacts':titles[op]}</h2></div><button onClick={close}>Close</button></header>
 <form onSubmit={e=>{e.preventDefault();void run(e.currentTarget);}} onChange={()=>set(undefined)}><fieldset disabled={!!busy}>
 {task.title&&<strong>{task.title}</strong>}
 {exporting&&<><div className="wl-grid"><label>Format<select value={format} onChange={e=>change(e.target.value)}>{(chat?['pdf','txt','json','zip']:['xlsx','csv','vcf']).map(x=><option key={x} value={x}>{x.toUpperCase()}</option>)}</select></label>
 <label>Scope<select value={scope} onChange={e=>limit(e.target.value)}>{!!ids.length&&<option value="selected">Selected ({ids.length})</option>}{chat?<><option value="entire">Entire conversation</option><option value="range">Date range · UTC</option></>:!ids.length&&<><option value="filtered">Current results</option><option value="all">All contacts</option></>}</select></label></div>
 {scope==='range'&&<div className="wl-grid"><label>From<input type="date" name="from" required/></label><label>Through<input type="date" name="to" required/></label></div>}
 {chat?<><label><input type="checkbox" defaultChecked name="details"/> Include contact details</label><label><input type="checkbox" name="delivery" defaultChecked/> Delivery status</label><label><input type="checkbox" disabled={format!=='zip'} key={format} defaultChecked={format==='zip'} name="attachments"/> Include files (ZIP only · 24 MiB)</label></>:<><h3>Fields</h3><div className="wl-grid">{Object.keys(fields).map(k=><label key={k}><input type="checkbox" checked={columns.includes(k)} onChange={()=>check(toggleId(columns,k))}/>{fields[k as Field]}</label>)}</div>
 <button type="button" onClick={e=>run(e.currentTarget.form!,'preview')}>Preview export</button>{preview&&<section><b>{preview.count} contacts</b>{preview.rows.map((r,i)=><p key={i}>{Object.values(r).join(' · ')}</p>)}</section>}</>}
 <label><input type="checkbox" checked={locked} onChange={e=>encrypt(e.target.checked)}/> Password protection · AES-256 (.wlm)</label>
 {locked&&<><PasswordField label="Export password" autoComplete="new-password" name="password" placeholder="12+ characters" maxLength={undefined}/><details><summary>Unlock an existing export locally</summary><input type="file" name="file" accept=".wlm"/><button type="button" onClick={e=>run(e.currentTarget.form!,'unlock')}>Unlock</button></details></>}
 </>}
 {task.op==='remove'&&<><p>Only WhatsApp details will be hidden. Other modules, consent evidence, accounting and audit records remain. Withdraw granted consent separately first.</p>{dependencies.map((d,i)=><small key={i}>{d}</small>)}<select aria-label="Deletion scope" value={op} onChange={e=>choose(e.target.value)}><option value="remove">Keep conversation as unsaved</option><option value="remove_chat">Recycle contact and conversation</option><option value="archive">Archive instead</option></select></>}
 {bin&&<>{op==='bin'&&<><label>Recovery days · future deletions<input type="number" min={1} max={365} value={days} onChange={e=>period(+e.target.value)}/></label><button type="button" onClick={e=>run(e.currentTarget.form!,'period')}>Save period</button></>}
 {items.filter(i=>op==='bin'||ids.includes(i.id)).map(i=><label className="wl-item" key={i.id}>{op==='bin'&&<input type="checkbox" checked={ids.includes(i.id)} disabled={i.state!=='recoverable'} onChange={()=>pick(toggleId(ids,i.id))}/>}<span><b>{i.kind} · •••• {i.suffix||'private'} · {i.amount} records</b><br/>{date(i.created)} by {i.actor}<br/>Expires {date(i.expires)} · {i.recoverable?'Restorable':i.state==='recoverable'?'Recovery expired':i.state}<br/>{i.storage?'External storage: '+i.storage:i.cleared?'Policy reviewed':'Retained pending policy clearance'}</span></label>)}
 {op==='bin'&&<div className="wl-actions"><button type="button" disabled={!ids.length} onClick={()=>choose('restore')}>Restore selected</button><button type="button" className="wl-danger" disabled={!ids.length} onClick={()=>choose('purge')}>Permanently delete</button><button type="button" disabled={!items.some(i=>i.state==='recoverable')} onClick={()=>{pick(items.filter(i=>i.state==='recoverable').map(i=>i.id));choose('purge');}}>Empty Recycle Bin</button></div>}</>}
 {(op==='bin'||op==='purge')&&<p>Permanent deletion is unavailable until recovery expires and each item has valid independent compliance clearance. Owner sign-in alone is not approval.</p>}
 {op==='purge'&&<p>Sign in within five minutes. Linked contacts, holds, disputes and unsettled dispatches block removal. Profile details are removed; message content is restricted pending maintenance. Accounting, evidence, backups and external files may remain.</p>}
 {destructive&&op!=='purge'&&<p>Move to Recycle Bin in WELMITY only. This will not delete anything from the recipient’s WhatsApp. {op==='clear'?'Contact, consent and thread remain.':op==='chat'?'The contact stays saved. New messages can reopen this thread.':''}</p>}
 {!exporting&&op!=='bin'&&<label>Reason<select name="reason">{['housekeeping','privacy','duplicate','requested','mistake'].map(r=><option key={r}>{r}</option>)}</select></label>}
 {destructive&&(ids.length>1||op==='purge')&&<label>Type {required}<input autoComplete="off" value={typed} onChange={e=>type(e.target.value)}/></label>}
 {op!=='bin'&&<button disabled={purgeBlocked||(task.op==='remove'&&!dependencies.length)||(destructive&&(ids.length>1||op==='purge')&&required!==typed)} className={destructive?'wl-danger':'wl-main'}>{exporting?'Download':`Confirm · ${ids.length}`}</button>}
 </fieldset></form>
 {busy&&<p role="status">{busy} <progress/>{exporting&&<button onClick={()=>{abort.current?.abort();close();}}>Cancel</button>}</p>}{error&&<p role="alert">{error}</p>}
 </dialog>;
}
