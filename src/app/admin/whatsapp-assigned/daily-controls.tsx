'use client';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import type {CommandActor} from '../command-navigation';
import {permitsCommunication,type CommunicationAction as Key} from '../../../lib/admin/communication-access';
import {estimate,type InputField} from '../../../lib/admin/whatsapp-template-messaging';
import {parseBudgetInput} from '../../../lib/admin/whatsapp-live-budget-model';
import {OUTBOUND_MIME,outboundMime,outboundLimit} from '../../../lib/admin/whatsapp-outbound-media';
type Thread={id:string;reference:string;assigned?:boolean;revision?:number};
import {blank,editable,languages,type Draft} from '../../../lib/admin/whatsapp-template-builder';
type Template={id:string;name:string;revision:number;version:number;body:string;fields:InputField[];enabled:boolean};
type Contact={id:string;reference:string;category:string;revision:number;phone_suffix:string;consent_state:string;archived:boolean};
type Metrics={revision:number;outbound:boolean;daily:number;personal:number;personalEnabled:boolean;dailyEnabled:boolean;cap:number;month:string;used:number;reservations:number;enforced:boolean};
const values=(e:FormEvent<HTMLFormElement>)=>{e.preventDefault();return Object.fromEntries(new FormData(e.currentTarget));};
export function DailyControls({staff,page,thread}:{staff:CommandActor;page:string;thread?:Thread}){
 const can=(key:Key)=>!['whatsapp-inbox.reply','whatsapp-inbox.attach','whatsapp-inbox.initiate'].includes(key)&&permitsCommunication(staff,key);
 const [query,search]=useState(''),[offset,pageOffset]=useState(0),[archived,archive]=useState(false);
 const [profile,inspect]=useState<{id:string;revision:number|null;fields:Record<string,string>|null}>(),[drafts,load]=useState<Draft[]>([]);
 const [busy,setBusy]=useState(false),[notice,note]=useState(''),[templates,show]=useState<Template[]>([]),[contacts,list]=useState<Contact[]>([]),[control,controls]=useState<Metrics>(),[budget,cost]=useState<Metrics>(),[reports,report]=useState<{dispatch_day:string;status:string;n:number}[]>([]),[media,files]=useState<{id:string;mime:string;size:number}[]>([]),[people,users]=useState<{id:string;display_name:string}[]>([]);
 const running=useRef<AbortController|null>(null),[hold,freeze]=useState(false);
 useEffect(()=>()=>running.current?.abort(),[]);
 const assignment=thread?.assigned?'whatsapp-inbox.reassign':'whatsapp-inbox.assign';
 async function run(key:Key,input:object={},mutate=false){
  if(running.current||!can(key)||mutate&&!confirm('Confirm this live operational change?'))return;
  const ac=new AbortController();running.current=ac;setBusy(true);note('');let submitted=false;
  const post=async(extra:object={})=>{
   const r=await fetch('/api/welmity-whatsapp-assigned',{method:'POST',credentials:'same-origin',cache:'no-store',signal:ac.signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({id:thread?.id,revision:thread?.revision,all:can('whatsapp-inbox.all'),confirm:mutate,query,...input,...extra,key})});
   if(!r.ok)throw Error();return r;
  };
  try{
   if(key==='whatsapp-inbox.download'){
    const url=URL.createObjectURL(await (await post()).blob());const link=document.createElement('a');link.href=url;link.download='WhatsApp-attachment';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);return;
   }
   if(key==='whatsapp-inbox.attach'){
    const file='file' in input?input.file:null;
    if(!thread||!(file instanceof File)||!outboundMime(file.type)||!file.size||file.size>outboundLimit(file.type))throw Error();
    if(!confirm(`Upload ${file.name} for ${thread.reference}? Sending requires a separate confirmation.`))return;
    const upload=await fetch(`/api/welmity-whatsapp-assigned?conversation=${thread.id}&scope=${can('whatsapp-inbox.all')?'all':'assigned'}`,{method:'POST',cache:'no-store',credentials:'same-origin',headers:{'Content-Type':file.type},body:file,signal:ac.signal});
    if(!upload.ok)throw Error();input={request:(await upload.json()).request};
   }
   if(key==='whatsapp-inbox.attach'||key==='whatsapp-inbox.reply'||key==='whatsapp-inbox.initiate'&&'template' in input){
    const v=await (await post({phase:'review'})).json();
    if(ac.signal.aborted||document.hidden||!confirm(`Send now to ${thread?.reference}?\n${estimate(v.price)}\n\n${v.text}`))return;
    submitted=true;freeze(true);const receipt=await (await post({phase:'send',request:v.request,ticket:v.ticket,expires:v.expires,confirm:true})).json();
    note(`Submission: ${receipt.outcome}. Refresh history and verify delivery before sending again.`);return;
   }
   const result=await (await post()).json();
   if(mutate){note(key==='whatsapp-live-templates.submit'?'Reload drafts to verify submission. Do not retry an uncertain outcome.':'Saved. Refresh to check current values.');users([]);list([]);show([]);load([]);inspect(undefined);controls(undefined);cost(undefined);return;}
   switch(key){
    case 'whatsapp-operations.budget':cost(result);break;
    case 'whatsapp-operations.controls':controls(result);break;
    case 'whatsapp-operations.analytics':report(result);break;
    case 'whatsapp-live-contacts.view':case 'whatsapp-live-contacts.restore':archive(key==='whatsapp-live-contacts.restore');pageOffset('offset' in input?Number(input.offset):0);inspect(undefined);list(result);break;
    case 'whatsapp-live-contacts.profile':inspect(result);break;
    case 'whatsapp-live-templates.author':load(result);break;
    case 'whatsapp-inbox.media':files(result);break;
    case 'whatsapp-inbox.assign':case 'whatsapp-inbox.reassign':users(result);break;
    default:show(result);
   }
   if(Array.isArray(result)&&!result.length)note('No eligible records.');
  }catch{if(!ac.signal.aborted)note(submitted?'Outcome unknown. Do not retry. Ask the owner to reconcile.':'Unavailable. Check current access, release controls, recent sign-in and record revision.');}
  finally{running.current=null;setBusy(false);}
 }
 const button=(k:Key,text:string,input:object={})=>can(k)&&<button type="button" className="wa-secondary" onClick={()=>void run(k,input)}>{text}</button>;
 return <section className="wc-home"><article className="wk-panel"><h2>{thread?'Conversation actions':page==='whatsapp-operations'?'Operations Control':page==='whatsapp-live-contacts'?'Operational contacts':'Approved Utility templates'}</h2>
 {notice&&<p role="status">{notice}</p>}<fieldset disabled={busy}>
 {thread&&<>{can('whatsapp-inbox.reply')&&<form onSubmit={e=>void run('whatsapp-inbox.reply',values(e))}><label>Service reply<textarea name="text" required maxLength={1600}/></label><button disabled={hold}>Review reply</button></form>}
  {can('whatsapp-inbox.attach')&&<form onSubmit={e=>void run('whatsapp-inbox.attach',values(e))}><label>Local media · up to 4 MiB<input required name="file" type="file" accept={OUTBOUND_MIME.join(',')}/></label><button disabled={hold}>Upload and review</button></form>}
  {button('whatsapp-inbox.media','List attachments')}{thread.revision!==undefined&&can(assignment)&&<><input type="search" placeholder="Find eligible staff" maxLength={120} value={query} onChange={e=>{search(e.target.value);users([])}}/>{button(assignment,thread.assigned?'Reassign':'Assign')}</>}
 {!!people.length&&<form onSubmit={e=>void run(assignment,values(e),true)}><select name="dest" aria-label="Eligible staff" required><option value="">Select staff</option>{people.map(p=><option key={p.id} value={p.id}>{p.display_name}</option>)}</select><button>Confirm assignment</button></form>}
 {media.map(m=><p key={m.id}>{m.mime} · {m.size} bytes {button('whatsapp-inbox.download','Download',{attachment:m.id})}</p>)}</>}
 {page==='whatsapp-operations'&&<><p>Changes require sign-in within ten minutes. Increases require a preapproved monthly ceiling. Resuming affects global outbound traffic.</p>
 {control&&!control.outbound&&can('whatsapp-operations.resume')&&<button onClick={()=>run('whatsapp-operations.resume',{revision:control.revision},true)}>Resume outbound</button>}
 {budget?.enforced&&can('whatsapp-operations.increase_budget')&&<form onSubmit={e=>void run('whatsapp-operations.increase_budget',{revision:budget.revision,month:budget.month,cap:parseBudgetInput(String(values(e).cap),1000000000,budget.cap+1)},true)}><label>Higher monthly cap ₹<input name="cap" required inputMode="decimal"/></label><button>Increase within approval</button></form>}
 {button('whatsapp-operations.controls','Review controls')}{button('whatsapp-operations.budget','Review budget')}{button('whatsapp-operations.analytics','Dispatch report · 31 IST days')}
 {control&&<div key={control.revision}><p>Outbound switch: {control.outbound?'On':'Off'} · Daily {control.dailyEnabled?control.daily:'off'} · Per recipient {control.personalEnabled?control.personal:'off'}</p>
 {can('whatsapp-operations.stop')&&<button disabled={!control.outbound} onClick={()=>run('whatsapp-operations.stop',{revision:control.revision},true)}>Emergency stop outbound</button>}
 {can('whatsapp-operations.limits')&&<form onSubmit={e=>void run('whatsapp-operations.limits',{revision:control.revision,...values(e)},true)}><label>Daily<input required name="daily" type="number" min={1} max={control.daily} defaultValue={control.daily}/></label><label>Per recipient<input required name="personal" type="number" min={1} max={control.personal} defaultValue={control.personal}/></label><button>Enable and tighten limits</button></form>}</div>}
 {budget&&<><p>{budget.month} · {budget.reservations} reservations · {estimate(budget.used)} / ₹{budget.cap/10000} · Enforcement {budget.enforced?'on':'off'}</p>{budget.enforced&&can('whatsapp-operations.reduce_budget')&&<form onSubmit={e=>void run('whatsapp-operations.reduce_budget',{revision:budget.revision,month:budget.month,cap:parseBudgetInput(String(values(e).cap),budget.cap-1)},true)}><label>Lower cap ₹<input required name="cap" inputMode="decimal"/></label><button>Reduce cap</button></form>}</>}
 {reports.map(x=><p key={x.dispatch_day+x.status}>{x.dispatch_day} · {x.status}: {x.n}</p>)}</>}
 {page==='whatsapp-live-contacts'&&<><label>Reference, last digits, category or consent<input type="search" maxLength={120} value={query} onChange={e=>{search(e.target.value);list([]);inspect(undefined);pageOffset(0)}}/></label>{button('whatsapp-live-contacts.view','Search active contacts')}
 {can('whatsapp-live-contacts.enroll')&&<form onSubmit={e=>void run('whatsapp-live-contacts.enroll',values(e),true)}><label>Real E.164 number<input required name="phone" type="tel"/></label><select aria-label="Category" name="category"><option>general</option><option>partner</option><option>patient</option></select><button>Register without consent</button></form>}
 {button('whatsapp-live-contacts.restore','List archived contacts')}
 {[-200,200].map(delta=><button key={delta} disabled={delta<0?!offset:contacts.length<200} onClick={()=>void run(archived?'whatsapp-live-contacts.restore':'whatsapp-live-contacts.view',{offset:offset+delta})}>{delta<0?'Previous':'Next'}</button>)}
 {contacts.map(c=>{
 const ref={id:c.id,revision:c.revision},toggle=c.archived?'whatsapp-live-contacts.restore':'whatsapp-live-contacts.archive';
 const actions:Key[]=c.consent_state==='granted'?['whatsapp-live-contacts.withdraw']:c.consent_state==='not_recorded'?['whatsapp-live-contacts.grant','whatsapp-live-contacts.decline']:['whatsapp-live-contacts.reinstate'];
 return <details key={c.id+':'+c.revision}><summary>{c.reference} · {c.category} · ••••{c.phone_suffix} · {c.consent_state}</summary>
 {can(toggle)&&<button onClick={()=>run(toggle,ref,true)}>{c.archived?'Restore':'Archive'}</button>}
 {!c.archived&&<>{button('whatsapp-live-contacts.profile','Business profile',ref)}
  {c.consent_state==='granted'&&can('whatsapp-live-contacts.start')&&<button onClick={()=>run('whatsapp-live-contacts.start',ref,true)}>Start new thread in Inbox (no send)</button>}
 {profile?.id===c.id&&<form key={profile.revision} onSubmit={e=>void run('whatsapp-live-contacts.edit',{...ref,profileRevision:profile.revision,fields:values(e)},true)}>{['displayName','organization','language','country'].map(k=><label key={k}>{k}<input required={k==='displayName'} name={k} readOnly={!can('whatsapp-live-contacts.edit')} defaultValue={profile.fields?.[k]}/></label>)}{can('whatsapp-live-contacts.edit')&&<button>Save profile</button>}</form>}
 {actions.filter(can).map(k=><form key={k} onSubmit={e=>void run(k,{...ref,...values(e)},true)}><select name="source" aria-label="Evidence source">{['written_consent','direct_whatsapp_opt_in','web_form_opt_in'].map(s=><option key={s}>{s}</option>)}</select><label>Evidence reference<input name="evidence" required/></label><label>Obtained (IST)<input name="date" required type="date"/></label><label><input required type="checkbox"/>I verified this evidence and any new opt-in is later than the prior refusal or withdrawal.</label><button>Record consent decision: {k.split('.')[1]}</button></form>)}</>}</details>})}</>}
 {page==='whatsapp-live-templates'&&<>{button('whatsapp-live-templates.view','Load configured Utility templates')}{button('whatsapp-live-templates.author','My Utility drafts',{action:'list'})}
 {can('whatsapp-live-templates.author')&&[undefined,...drafts].map(d=><details key={d?d.id+d.revision:'new'}><summary>{d?`${d.form.name} · ${d.state} · ${d.outcome}`:'New Utility text draft'}</summary>
 <form onSubmit={e=>{const f=values(e);void run('whatsapp-live-templates.author',{action:'save',id:d?.id,revision:d?.revision,form:{...blank(),...f}},true);}}><fieldset disabled={!!d&&!editable(d)}><label>Name<input required name="name" defaultValue={d?.form.name}/></label><select aria-label="Language" name="language" defaultValue={d?.form.language}>{Object.entries(languages).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select><label>Fixed text (no variables or private data)<textarea required name="body" defaultValue={d?.form.body}/></label><button>Save draft</button></fieldset></form>
 {d&&editable(d)&&can('whatsapp-live-templates.submit')&&<button onClick={()=>run('whatsapp-live-templates.submit',{action:'submit',id:d.id,revision:d.revision,name:d.form.name},true)}>Submit saved revision for provider approval</button>}</details>)}</>}
 {templates.map(t=>{const k=t.enabled?'whatsapp-live-templates.disable':'whatsapp-live-templates.enable';return <details key={t.id+':'+t.version}><summary>{t.name} · {t.enabled?'Enabled':'Disabled'}</summary><pre>{t.body}</pre>{thread?<form onSubmit={e=>void run('whatsapp-inbox.initiate',{template:t.id,revision:t.revision,version:t.version,values:values(e)})}>{t.fields.map(f=><label key={f.key}>{f.label} ({f.type})<input required name={f.key} maxLength={256}/></label>)}<button disabled={hold}>Review message</button></form>:can(k)&&<button onClick={()=>run(k,{id:t.id,revision:t.revision,version:t.version},true)}>{t.enabled?'Disable':'Enable'} live use</button>}</details>})}
 </fieldset></article></section>;
}