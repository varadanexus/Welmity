'use client';
import {useEffect,useRef,useState} from 'react';
import {addresses,dates,invalid,labels,limit,page,sections,stages,type Fields} from '../../lib/admin/outreach-fields';
import {canRead,moduleHref,type CommandActor} from './command-navigation';
import {useRegisterActions} from './register-authority';
import {changed} from './use-safe-refresh';
import {useOutreachTransfer} from './outreach-transfer';
import type {Call,Result} from './hospital-outreach';
type Option={id:string;name:string;organization?:string;revision?:number};
function Finder({kind,call,pick}:{kind:string;call:Call;pick:(o:Option)=>void}){
 const [query,search]=useState(''),[items,list]=useState<Option[]>([]),[error,say]=useState('');
 const read=useRef(call);read.current=call;
 const [attempt,retry]=useState(0);
 useEffect(()=>{let live=true;const t=setTimeout(()=>void read.current({op:'lookup',kind,q:query}).then(v=>{if(live){list(v.rows as unknown as Option[]);say('')}},e=>{if(live)say(e.message)}),300);return()=>{live=false;clearTimeout(t)}},[kind,query,attempt]);
 return <div className="op-tools"><input placeholder={'Find '+kind} maxLength={120} value={query} onChange={e=>{list([]);say('');search(e.target.value)}}/><select aria-label={kind} value="" onChange={e=>{const o=items.find(x=>x.id===e.target.value);if(o)pick(o)}}><option value="">Select {kind}</option>{items.map(o=><option key={o.id} value={o.id}>{o.name} {o.organization}</option>)}</select>{error&&<>{error} <button type="button" onClick={()=>retry(n=>n+1)}>Retry lookup</button></>}</div>;
}
function History({id,call}:{id:string;call:Call}){
 const [offset,more]=useState(0),[page,set]=useState<Result&{more?:boolean}>(),[error,say]=useState(''),[attempt,retry]=useState(0);
 const read=useRef(call);read.current=call;
 useEffect(()=>{
  let live=true;
  void read.current({op:'history',id,offset}).then(v=>{if(live)set(v)},e=>{if(live)say(e.message||'History unavailable.')});
  return()=>{live=false};
 },[id,offset,attempt]);
 function move(next:number){set(undefined);say('');more(next)}
 if(error)return <p role="alert">{error} <button type="button" onClick={()=>{say('');retry(n=>n+1)}}>Retry history</button></p>;
 if(!page)return <p role="status">Loading history…</p>;
 return <><h3>Communication & revision log</h3>{page.events.map(r=><details key={r.revision}><summary>v{r.revision} · {r.event} · {r.actor||'Restricted'} · {new Date(r.happened).toLocaleString()} · {r.fields.status}</summary><p>{r.note}</p>{Object.entries(r.fields).map(([k,v])=><p key={k}><b>{labels[k]}:</b> {v}</p>)}</details>)}
 <button type="button" disabled={!offset} onClick={()=>move(offset-20)}>Newer</button><button type="button" disabled={!page.more} onClick={()=>move(offset+20)}>Older</button></>;
}
const templates=[['Introduction','Partnership enquiry · {hospital}','Dear {contact},\n\nCould you direct us to the partnerships team at {hospital} in {city}? We would like to discuss international patient coordination.\n\nRegards,\n{employee}'],['Meeting','Meeting with {hospital}','Hello {contact},\n\nWould your team be available to discuss patient referrals and coordination at {campus}? Please suggest a time.\n\n{employee}'],['Follow-up','Following up · {hospital}','Hello {contact}, I am following up about our partnership enquiry for {hospital}. Is there a preferred next step? — {employee}']];
export default function Profile({id,actor,call,busy,lock,done}:{id:string;actor:CommandActor;call:Call;busy:boolean;lock:(b:boolean)=>void;done:(message:string)=>void}){
 const fresh=id==='New',can=useRegisterActions(page),[data,set]=useState<Result>(),[f,edit]=useState<Fields>({status:stages[0]}),[message,say]=useState(''),[tab,choose]=useState('Campus'),[distinct,confirm]=useState(false),[lead,link]=useState<Option>(),[contact,select]=useState<Option>(),[template,pick]=useState(0),[recipient,to]=useState(''),[phone,number]=useState('');
  const handoff=useOutreachTransfer(actor),read=useRef(call);read.current=call;
  const [attempt,retry]=useState(0);
  useEffect(()=>{if(fresh)return;let live=true;void read.current({op:'detail',id}).then(v=>{if(live){set(v);edit(v.item.fields);say('')}},e=>{if(live)say(e.message||'Prospect unavailable.')});return()=>{live=false}},[id,fresh,attempt]);
 const item=data?.item,closed=item?.archived||!!item?.hospital,writable=!closed&&can(fresh?'create':'edit'),eligible=['Interested','Meeting scheduled','Negotiation'].includes(item?.fields.status||''),active=!fresh&&!closed;
 const emails=addresses([item?.fields.email,item?.fields.deskEmail,data?.contact?.email].join(' '));
 const phones=[item?.fields.phone,item?.fields.deskPhone,data?.contact?.phone].filter(Boolean) as string[];
 const vars:Fields={hospital:f.name,city:f.city,campus:f.campus||f.name,contact:f.person||data?.contact?.name||'Partnerships team',employee:actor.display_name};
 const [,subject,content]=templates[template].map(s=>s.replace(/\{(\w+)\}/g,(_,k:string)=>vars[k]||''));
 async function run(op:string,rest:Record<string,unknown>={}){
  if(busy)return;lock(true);say('');try{
   const result=await call({op,id,revision:item?.revision,distinct,...rest});
   if(op==='convert'&&result.hospital){changed('hospitals');done('');set({...data!,item:{...item!,revision:item!.revision+1,hospital:result.hospital,fields:{...item!.fields,status:'Converted'}}});edit({...f,status:'Converted'});say('Registration draft created. Open it below.');return}
   done('Prospect saved.');
  }catch(e){say((e as Error).message)}finally{lock(false)}
 }
  if(!fresh&&!data)return <p role="status">{message?<>{message} <button onClick={()=>{say('');retry(n=>n+1)}}>Retry</button></>:'Opening prospect…'}</p>;
 const tabs=[...Object.keys(sections),...(!fresh?['Team','Activity','Communicate','Registration','History']:[])];
 const dirty=!!item&&JSON.stringify(f)!==JSON.stringify(item.fields)||!!contact;
 const options=Object.entries(sections[tab]||{});
 return <><h2>{f.name||'Hospital campus'}</h2><p>{f.city} · {f.status} · {item?.employee||'Unassigned'} {item&&` · Revision ${item.revision}`}</p>
 <div className="op-tools">{tabs.map(k=><button aria-pressed={k===tab} key={k} onClick={()=>choose(k)}>{k}</button>)}</div>
 <fieldset disabled={busy}>
 {options.length>0&&<div className="op-grid">{options.map(([k,title])=><label key={k}>{title}{!writable?<span>{f[k]||'Unknown'}</span>:k==='status'?<select value={f.status} onChange={e=>edit({...f,status:e.target.value})}>{stages.slice(0,-1).map(s=><option key={s}>{s}</option>)}</select>:dates.includes(k)||limit(k)<=150?<input type={dates.includes(k)?'date':'text'} maxLength={limit(k)} value={f[k]||''} onChange={e=>edit({...f,[k]:e.target.value})}/>:<textarea maxLength={limit(k)} value={f[k]||''} onChange={e=>edit({...f,[k]:e.target.value})}/>}</label>)}</div>}
 {tab==='Representatives'&&item&&<><h3>Contact Directory</h3><p>{contact?contact.name:data?.contact?.name||'No visible link'}</p>{writable&&data?.directory&&<><Finder kind="contact" call={call} pick={select}/><button onClick={()=>select({id:'',name:'Remove link on save'})}>Unlink</button></>}</>}
 {tab==='Team'&&<><p>Relationship manager · {item?.employee||'No visible assignment'}</p>{active&&can('assign')&&!dirty&&<><Finder call={call} kind="manager" pick={o=>void run('assign',{employee:o.id})}/><button onClick={()=>void run('assign')}>Remove assignment</button></>}</>}
 {tab==='Activity'&&active&&can('communicate')&&!dirty&&<form onSubmit={e=>{e.preventDefault();void run('interaction',Object.fromEntries(new FormData(e.currentTarget)))}}><h3>Log activity · does not send</h3><div className="op-grid"><label>Type<select name="kind">{['Call','Meeting','Email','WhatsApp','Internal note','Follow-up'].map(k=><option key={k}>{k}</option>)}</select></label><label>Next reminder<input type="date" name="next"/></label><label>Outcome<textarea required name="note" maxLength={2000}/></label></div><button>Record activity</button></form>}
 {tab==='Communicate'&&<>{active&&can('communicate')&&item?.fields.status!=='Not interested'&&!dirty?<><p>Confirm identity and channel permission first. Imported details are not consent. Nothing is sent from this page.</p>
 <select aria-label="Template" value={template} onChange={e=>pick(Number(e.target.value))}>{templates.map(([name],i)=><option key={name} value={i}>{name}</option>)}</select><h3>{subject}</h3><p style={{whiteSpace:'pre-wrap'}}>{content}</p>
 <div className="op-tools">{canRead(actor,'email-compose')&&emails.length>0&&<><select value={recipient||emails[0]} onChange={e=>to(e.target.value)}>{emails.map(v=><option key={v}>{v}</option>)}</select><button onClick={()=>handoff('email-compose',{to:recipient||emails[0],subject,content})}>Compose in Zoho Mail</button></>}
 {canRead(actor,'whatsapp-inbox')&&phones.length>0&&<><input aria-label="Conversation search" placeholder={phones[0]} value={phone} onChange={e=>number(e.target.value)}/><button onClick={()=>handoff('whatsapp-inbox',{phone:phone||phones[0]})}>Find WhatsApp conversation</button><button onClick={()=>void navigator.clipboard.writeText(content).then(()=>say('Message copied.'),()=>say('Copy unavailable.'))}>Copy message</button></>}</div></>:<p>Available for open, saved prospects with communication access.</p>}</>}
 {tab==='Registration'&&<>{item?.hospital?<><h3>Linked hospital</h3>{canRead(actor,'hospital-partnerships')&&<p><a href={moduleHref('hospital-partnerships')+'&hospital='+encodeURIComponent(item.hospital)}>Open partnerships →</a></p>}{canRead(actor,'hospitals')&&<a href={moduleHref('hospitals')+'&hospital='+encodeURIComponent(item.hospital)}>Continue hospital registration →</a>}</>:<><p>Save an interested, meeting or negotiation stage and a registration description or clinical focus. Claims remain unverified. No partnership, portal or listing will be activated.</p>
 {active&&eligible&&can('convert')&&!dirty&&<><p>Optional CRM hospital lead · {lead?.name||'Not linked'}</p>{canRead(actor,'leads-hospitals')&&<Finder kind="lead" call={call} pick={link}/>}
 <form onSubmit={e=>{e.preventDefault();void run('convert',{confirm:true,lead:lead?.id,leadRevision:lead?.revision})}}><label><input required type="checkbox"/> Confirm registration draft for this campus</label><button className="hd-primary">Convert to Hospital Registration</button></form></>}</>}</>}
  {['Activity','History'].includes(tab)&&<History key={id} id={id} call={call}/>}
 </fieldset>
 <footer><p role="status">{message||dirty&&'Save changes before a separate action.'}</p>
 {(writable||tab==='Registration'&&active&&can('convert'))&&<label><input type="checkbox" checked={distinct} onChange={e=>confirm(e.target.checked)}/> Reviewed similar entries; distinct campus</label>}
 {writable&&<button disabled={busy} className="hd-primary" onClick={()=>{const reason=invalid(f);if(reason)say(reason);else void run(fresh?'create':'save',{fields:f,contact:contact?.id})}}>Save prospect</button>}
 {can('archive')&&!fresh&&<button disabled={busy||dirty} onClick={()=>void run('archive')}>{item?.archived?'Restore':'Archive'}</button>}</footer></>;
}