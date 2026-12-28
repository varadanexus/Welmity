'use client';
import {useEffect,useRef,useState,useLayoutEffect} from 'react';
import {createPortal} from 'react-dom';
import type {Desk} from './mail-desk';
import ZohoDrivePicker,{type DriveMailRow} from './zoho-drive-picker';
import {fillTemplate} from '../../lib/admin/mail-composer-library';
import {cleanRich,escaped} from '../../lib/admin/mail-rich';
import {formattedMail} from '../../lib/admin/mail-composer-format.mjs';
import {brandedMail,messageContent} from '../../lib/admin/mail-brand';
export type Composition={branded:boolean;designation:string;id:string;revision:number;mailbox:string;to:string;cc:string;bcc:string;subject:string;content:string;plain:boolean;when:string;template:string;intent:string;original:string;folder:string;quote:string;missing:boolean;includeFiles?:boolean;legacy?:boolean};
function Chips({label,value,change}:{label:string;value:string;change:(v:string)=>void}){
 const parts=value.split(','),tail=parts.pop()!;
 return <label className="md-chips">{label}{parts.map((x,i)=><button type="button" key={i} title="Remove recipient" onClick={()=>change([...parts.filter((_,j)=>j!==i),tail].join(','))}>{x} ×</button>)}<input value={tail} onChange={e=>change([...parts,e.target.value.replace(/;/g,',')].join(','))} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();if(tail.trim())change(value+',')}}} onBlur={()=>{if(tail.trim())change(value+',')}}/></label>;
}
const emails=(v:string)=>v.split(',').map(x=>x.trim()).filter(Boolean).join(',');
type Template={id:string;subject:string;body:string};
export default function Composer({desk:d,seed,close,page}:{desk:Desk;seed:Partial<Composition>;close:()=>void;page:string}){
 const prefs=d.session.settings;
 const [v,set]=useState<Composition>(()=>({branded:true,designation:prefs.designation??'',id:crypto.randomUUID(),revision:0,mailbox:d.box.id,to:'',cc:'',bcc:'',subject:'',content:'',plain:!!prefs.plain,when:'',template:'',intent:'new',original:'',folder:'inbox',quote:'',missing:false,...seed}));
 const [preview,showPreview]=useState(false);
 const sender=d.session.boxes.find(x=>x.id===v.mailbox),signature=prefs.signature||sender?.signature||'';
 const autoSignature=prefs.signatureOn&&signature?(v.plain?'\n\n'+signature:'<br><br>'+escaped(signature)):'';
 const content=messageContent(v.content,v.quote,v.plain);
 const rendered=preview?(v.branded?brandedMail(v.subject,v.content,!v.plain,sender?.address??'',{name:d.session.displayName,designation:v.designation,quote:v.quote}):v.plain?`<div style="white-space:pre-wrap">${escaped(content)}</div>`:cleanRich(content)):'';
 const [size,resize]=useState('normal'),[files,attach]=useState<File[]>([]),[drive,docs]=useState<DriveMailRow[]>([]),[note,warn]=useState(''),[busy,lock]=useState(false),[templates,list]=useState<Template[]>(),[q,filter]=useState(''),[terminal,stop]=useState(false);
 const editor=useRef<HTMLDivElement>(null),revision=useRef(v.revision),saving=useRef(Promise.resolve()),sent=useRef(false),last=useRef('');
 const [target,mount]=useState<HTMLElement|null>(null);
 const inline=v.intent==='reply'&&size==='normal'&&page==='inbox'&&v.mailbox===d.box.id;
 useLayoutEffect(()=>{if(!inline){mount(null);return}const sync=()=>{const el=document.getElementById('md-inline');mount(el?.dataset.message===v.original?el:null)};sync();const watcher=new MutationObserver(sync);watcher.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['data-message']});return()=>watcher.disconnect()},[inline,v.original]);
 useLayoutEffect(()=>{if(editor.current&&!v.plain&&editor.current.innerHTML!==v.content)editor.current.innerHTML=cleanRich(v.content)},[v.plain,target,size]);
 useEffect(()=>{const restore=()=>resize('normal'),prevent=(e:BeforeUnloadEvent)=>{if(!sent.current){e.preventDefault();e.returnValue=true}};window.addEventListener('mail-restore',restore);window.addEventListener('beforeunload',prevent);return()=>{window.removeEventListener('mail-restore',restore);window.removeEventListener('beforeunload',prevent)}},[]);
 function patch(p:Partial<Composition>){set(old=>({...old,...p}))}
 const value={branded:v.branded,designation:v.designation,includeFiles:!!v.includeFiles,to:v.to,cc:v.cc,bcc:v.bcc,subject:v.subject,content:v.content,when:v.when,template:v.template,quote:v.quote,plain:v.plain,folder:v.folder,intent:v.intent,original:v.original,missing:v.missing||!!(files.length+drive.length)};
 function save(){const key=JSON.stringify([v.mailbox,value]);return saving.current=saving.current.catch(()=>{}).then(async()=>{
  if(sent.current||last.current===key)return;
  const row=await d.call('save',{mailbox:v.mailbox,id:v.id,revision:revision.current,value,legacy:v.legacy});revision.current=row.revision;last.current=key;
  d.invalidate('drafts');if(prefs.notify)warn('Draft saved.');
 })}
 const error=(e:unknown)=>warn((e as Error).message);
 useEffect(()=>{if(!busy&&!terminal&&(v.subject||v.content||v.to||v.cc||v.bcc||v.when)){const timer=setTimeout(()=>save().catch(error),2400);return()=>clearTimeout(timer)}},[v,files,drive,busy,terminal]);
 async function submit(action:string){if(sent.current||busy)return;
  if(action==='discard'&&!confirm('Discard this composition and its saved draft?'))return;
  if(action==='close'&&(files.length||drive.length)&&!confirm('Save text and close? You will need to reattach files.'))return;
  lock(true);warn('');let started=false;
  try{
   if(action==='discard'){await saving.current.catch(()=>{});if(revision.current)await d.call('discard',{mailbox:v.mailbox,id:v.id,revision:revision.current,legacy:v.legacy});sent.current=true;d.invalidate('drafts');close();return}
   if(action==='save'||action==='close'){if(v.subject||v.content||v.to||v.cc||v.bcc||v.when||revision.current)await save();if(action==='close')close();else warn('Draft saved · files stay in this tab.');return}
   if(v.missing&&!v.includeFiles&&!confirm('Original files are not included automatically. Send with only the files listed here?'))return;
   const later=action==='schedule',at=Date.parse(v.when+':00+05:30');if(later&&(!Number.isFinite(at)||at<Date.now()+120000||at>Date.now()+30*86400000))throw Error('Choose an IST time 2 minutes to 30 days ahead.');
   if(!emails(v.to)||!v.subject.trim()||!content.trim()||content.length>12000||/\{\{[^}]*\}\}/.test(v.subject+v.content))throw Error('Check recipients, subject, placeholders and body (12,000 characters including formatting and quote).');
   if(!confirm(`${later?'Schedule for '+v.when+' IST':'Send now'} from ${d.session.boxes.find(x=>x.id===v.mailbox)?.address}?`))return;
   await save();started=true;
   const res=await d.call('send',{branded:v.branded,designation:v.designation,quote:v.branded?v.quote:undefined,mailbox:v.mailbox,intent:v.intent,folder:v.folder,original:v.original,includeFiles:!!v.includeFiles,draft:v.id,revision:revision.current,legacy:v.legacy,rich:!v.plain,drive:drive.length?drive.map(({id,revision})=>({id,revision})):undefined,message:{mailboxId:v.mailbox,id:crypto.randomUUID(),replyId:v.intent==='reply'?v.original:null,to:emails(v.to),cc:emails(v.cc),bcc:emails(v.bcc),subject:v.subject,content,confirmed:true,schedule:later?new Date(at).toISOString():undefined}},undefined,files);
   d.invalidate('scheduled','history','sent','drafts');
   if(res.result==='accepted'){sent.current=true;close();d.warn(later?'Zoho accepted the schedule request. Verify pending status in Zoho.':'Accepted by Zoho. Delivery not confirmed.');return}
   if(res.result==='unknown'){stop(true);warn('Outcome uncertain. Verify in Zoho before any new submission.');return}
   warn(res.rateNotice||'Not accepted. Check the address, files and schedule. Draft retained.');
  }catch(e){if(started&&!(e as any).status)stop(true);error(e)}finally{lock(false)}
 }
 function insert(content:string){patch({content});if(editor.current)editor.current.innerHTML=cleanRich(content)}
 function layout(branded:boolean){
  if(v.branded===branded)return;
  if(autoSignature){
   if(!branded&&!v.content.endsWith(autoSignature))insert(v.content+autoSignature);
   if(branded&&v.content.endsWith(autoSignature))insert(v.content.slice(0,-autoSignature.length));
  }
  patch({branded});
 }
 function command(key:string,val?:string){editor.current?.focus();document.execCommand(key,false,val);patch({content:cleanRich(editor.current?.innerHTML??'')})}
 const template=templates?.find(x=>x.id===v.template);
 function apply(){if(!template||(v.content||v.subject)&&!confirm('Replace subject and message with this template?'))return;const t=fillTemplate({...template,content:template.body,category:'',name:''},{recipient:emails(v.to),sender:d.session.boxes.find(x=>x.id===v.mailbox)?.address??'',subject:v.subject});patch({subject:t.subject});insert(v.plain?t.content:formattedMail(t.content))}
 const ui=<section className={'md-compose '+(target?'inline':size)} aria-label="Compose email">
 <header><strong>{v.subject||'New message'}</strong><button title="Minimize" aria-label="Minimize" onClick={()=>resize('mini')}>−</button><button title="Maximize or restore" aria-label="Maximize or restore" onClick={()=>resize(size==='normal'?'max':'normal')}>□</button><button disabled={busy} title="Save and close" aria-label="Save and close" onClick={()=>submit('close')}>×</button></header>
 <fieldset hidden={size==='mini'} disabled={busy}>
 <label>From <select disabled={v.intent!=='new'||!!v.legacy} value={v.mailbox} onChange={async e=>{const mailbox=e.target.value;lock(true);try{await saving.current;if(revision.current){if(!confirm('Keep your existing draft and start a copy under this address?'))return;revision.current=0;last.current='';patch({id:crypto.randomUUID(),revision:0})}patch({mailbox})}catch(e){error(e)}finally{lock(false)}}}>{d.session.boxes.map(x=><option key={x.id} value={x.id}>{x.address}</option>)}</select></label>
 {(['to','cc','bcc'] as const).map(k=>k==='bcc'&&v.intent==='reply'?null:<Chips key={k} label={k.toUpperCase()} value={v[k]} change={x=>patch({[k]:x})}/>)}
 <input className="md-subject" aria-label="Subject" placeholder="Subject" maxLength={200} value={v.subject} onChange={e=>patch({subject:e.target.value})}/>
 <div className="md-tools md-layout" role="group" aria-label="Email layout">
  <button aria-pressed={v.branded} onClick={()=>layout(true)}>Branded Email</button>
  <button aria-pressed={!v.branded} onClick={()=>layout(false)}>Plain Email</button>
  <button aria-expanded={preview} onClick={()=>showPreview(!preview)}>{preview?'Hide preview':'Live preview'}</button>
 </div>
 {v.branded&&<label className="md-signatory">{d.session.displayName} · Designation <input maxLength={100} placeholder="Team Member" value={v.designation} onChange={e=>patch({designation:e.target.value})}/></label>}
 <div className="md-tools"><button onClick={()=>{if(!v.plain&&!confirm('Convert to plain text? Formatting and images will be removed.'))return;patch({plain:!v.plain,content:v.plain?escaped(v.content):editor.current?.innerText??''})}}>{v.plain?'Use rich text':'Plain text'}</button>
 {!v.plain&&<>{Object.entries({bold:'B',italic:'I',underline:'U',insertUnorderedList:'• List',insertOrderedList:'1. List',justifyLeft:'Left',justifyCenter:'Center',justifyRight:'Right'}).map(([key,text])=><button key={key} title={key} aria-label={key} onMouseDown={e=>e.preventDefault()} onClick={()=>command(key)}>{text}</button>)}<select aria-label="Font" onChange={e=>command('fontName',e.target.value)}>{['Arial','Georgia','monospace'].map(x=><option key={x}>{x}</option>)}</select>
 <button onClick={()=>{const url=prompt('HTTPS link for selected text');if(url&&/^https:\/\/[^<>"'\s\\]+$/.test(url))command('createLink',url)}}>Link</button>
 {d.session.upload&&<label>Inline image<input type="file" accept="image/png,image/jpeg" onChange={e=>{const f=e.target.files?.[0];if(!f)return;if(f.size>6000||!['image/jpeg','image/png'].includes(f.type))return warn('Inline images: JPEG/PNG up to 6 KB within the message limit. Attach larger images.');const reader=new FileReader();reader.onload=()=>command('insertImage',String(reader.result));reader.readAsDataURL(f)}}/></label>}</>}
 {signature&&<button onClick={()=>insert(v.content+(v.plain?'\n'+signature:'<br>'+escaped(signature)))}>Signature</button>}
 <button onClick={()=>templates?list(undefined):d.call('templates').then(x=>list(x.rows)).catch(error)}>Templates</button></div>
 {templates&&<div><input placeholder="Find template" value={q} onChange={e=>filter(e.target.value)}/><select aria-label="Template" value={v.template} onChange={e=>patch({template:e.target.value})}><option value="">Choose template</option>{templates.filter(t=>(t.subject+t.body).toLowerCase().includes(q.toLowerCase())).map(t=><option key={t.id} value={t.id}>{t.subject}</option>)}</select>{template&&<><pre>{template.body}</pre><button onClick={apply}>Insert template</button></>}</div>}
 {v.plain?<textarea aria-label="Message" rows={8} value={v.content} onChange={e=>patch({content:e.target.value})}/>:<div className="md-editor" role="textbox" aria-label="Message" aria-multiline contentEditable={!busy} ref={editor} onDrop={e=>e.preventDefault()} onPaste={e=>{e.preventDefault();command('insertText',e.clipboardData.getData('text/plain'))}} onInput={e=>patch({content:cleanRich(e.currentTarget.innerHTML)})}/>}
 {v.quote&&<details><summary>Quoted original</summary><pre>{v.quote}</pre></details>}
 {preview&&<iframe title="Outgoing email preview" sandbox="" referrerPolicy="no-referrer" srcDoc={'<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;background:#fff;color:#111">'+rendered+'</body></html>'}/>}
 {v.missing&&v.intent==='forward'&&d.can('email-compose.attach')?<label><input type="checkbox" checked={!!v.includeFiles} onChange={e=>patch({includeFiles:e.target.checked})}/> Include original PDF, JPEG or PNG attachments · up to 3 files, 6 MiB combined</label>:v.missing&&<p>Reattach original files before sending if required.</p>}
 {d.session.upload&&<label>Attach PDF, PNG or JPEG · 4 MiB total<input type="file" multiple accept=".pdf,.png,.jpg,.jpeg" onChange={e=>{const next=files.concat(Array.from(e.target.files??[]));e.target.value='';if(next.length+drive.length>3||next.reduce((n,f)=>n+f.size,0)>4194304)return warn('Maximum three files and 4 MiB local uploads.');attach(next)}}/></label>}
 {files.map((x,i)=><button key={i} onClick={()=>attach(files.filter((_,j)=>i!==j))}>{x.name} ×</button>)}
 {d.session.drive&&<ZohoDrivePicker selected={drive} onChange={docs} disabled={busy}/>}
 <div role="status">{busy?'Working…':note}</div><div className="md-tools">
 <button className="primary" disabled={terminal||!d.can(v.intent==='reply'?'email-inbox.reply':v.intent==='forward'?'email-compose.forward':'email-compose.send')} onClick={()=>submit('send')}>Send now</button>
 {d.can('email-scheduled.send')&&v.intent!=='reply'&&<><label>IST <input type="datetime-local" value={v.when} onChange={e=>patch({when:e.target.value})}/></label><button disabled={terminal||!v.when} onClick={()=>submit('schedule')}>Schedule</button></>}
 <button onClick={()=>submit('save')}>Save draft</button><button disabled={!!revision.current&&!d.can('email-drafts.trash')&&!d.can('email-compose.send')} onClick={()=>submit('discard')}>Discard</button></div></fieldset></section>;
 return target?createPortal(ui,target):ui;
}
