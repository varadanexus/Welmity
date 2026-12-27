'use client';
import {useEffect,useRef,useState} from 'react';
import {post,Sheet} from './whatsapp-experience';
import {Preview} from './whatsapp-template-editor';
import {displayTemplate,estimate,personalize,validValue,type Choice} from '../../lib/admin/whatsapp-template-messaging';
import './whatsapp-live-templates.css';
import './whatsapp-template-picker.css';

type Options={items:Choice[];name:string;phone:string;price:number};
type Review={ticket:string;requestId:string;expires:number;rendered:string};
const usable=(t:Choice)=>t.enabled&&!t.reason;
const filters={category:'Category',language:'Language',kind:'Content type'};
type Mapping={purpose:string;revision:number};
export async function scopedMessage(id:string,all:boolean,fields:object,file?:File,signal?:AbortSignal){
 const suffix=file?'?'+new URLSearchParams({conversation:id,scope:all?'all':'assigned'}):'';
 const r=await fetch('/api/welmity-whatsapp-assigned'+suffix,{method:'POST',credentials:'same-origin',cache:'no-store',signal,headers:{'Content-Type':file?.type||'application/json'},body:file??JSON.stringify({...fields,id,all})});
 if(!r.ok){
  if('phase' in fields&&fields.phase==='options')throw Error((await r.json().catch(()=>null))?.error||'Template catalogue read failed.');
  throw Error('Messaging unavailable. Check eligibility and any pending submission before retrying.');
 }
 return r.json();
}
type Props={conversationId:string;recipientId:string;close:()=>void;done:(s:string)=>void;wide?:boolean;
 mappings:Mapping[];blocked:string;contact:string;sendFixed:(mapping:Mapping)=>void};
export function TemplatePicker({conversationId,recipientId,close,done,mappings,blocked,contact,sendFixed,wide}:Props){
 const [options,load]=useState<Options>(),[error,warn]=useState(''),[search,find]=useState('');
 const [filter,setFilter]=useState({category:'',language:'',kind:''}),[item,select]=useState<Choice>();
 const [values,set]=useState<Record<string,string>>({}),[review,confirm]=useState<Review>(),[busy,lock]=useState(false);
 const running=useRef(false),panel=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  const controller=new AbortController();
  if(wide!==undefined){load(undefined);select(undefined);confirm(undefined);warn('')}
  const options=wide===undefined?post({action:'template_options',conversationId,recipientId},controller.signal):
   scopedMessage(conversationId,wide,{key:'whatsapp-inbox.initiate',phase:'options'},undefined,controller.signal).then(v=>{
    if(!Array.isArray(v?.items))throw Error('Template catalogue unavailable. Refresh and try again.');
    return {items:v.items as Choice[],name:'',phone:contact,price:-1};
   });
  options.then(v=>{if(!controller.signal.aborted)load(v)}).catch(e=>{if(!controller.signal.aborted)warn(e.message)});
  return ()=>controller.abort();
 },[conversationId,recipientId,wide,contact]);
 useEffect(()=>{panel.current?.focus();panel.current?.closest('dialog')?.scrollTo(0,0)},[item,review]);
 const keys=Object.keys(filters) as (keyof typeof filters)[];
 // Only the verified Inbox mappings authorize fixed sends, never a catalogue purpose alone.
 const catalogue=(options?.items??[]).map(t=>wide!==undefined&&blocked?{...t,reason:[t.reason,blocked].filter(Boolean).join(' · ')}:t);
 const fixed=mappings.map(mapping=>{
  const match=catalogue.find(t=>t.purpose===mapping.purpose);
  return {mapping,name:displayTemplate(mapping.purpose),category:match?.category??'Operational',
   language:match?.language??'—',kind:match?.kind??'Fixed',alias:match?.name??''};
 });
 const matches=(t:Pick<Choice,'category'|'language'|'kind'|'name'>,extra:string)=>
  keys.every(k=>!filter[k]||filter[k]===t[k])&&`${t.name} ${extra}`.toLowerCase().includes(search.trim().toLowerCase());
 const operational=fixed.filter(t=>matches(t,t.alias));
 const dynamic=catalogue.filter(t=>!mappings.some(m=>m.purpose===t.purpose));
 const list=dynamic.filter(t=>matches(t,t.body))
  .sort((a,b)=>Number(usable(b))-Number(usable(a))||(b.lastUsed??'').localeCompare(a.lastUsed??'')||a.name.localeCompare(b.name));
 const message=item&&personalize(item.body,item.fields,values);
 async function submit(){
  if(!item||!message||running.current||!options||wide!==undefined&&blocked)return;
  running.current=true;lock(true);warn('');
  const fields={conversationId,recipientId,values,templateId:item.id,revision:item.revision,version:item.version};
  try{
   if(wide!==undefined){
    const v=await scopedMessage(conversationId,wide,{key:'whatsapp-inbox.initiate',template:item.id,values,revision:item.revision,version:item.version,phase:review?'send':'review',confirm:!!review,ticket:review?.ticket,request:review?.requestId,expires:review?.expires});
    if(review){done(v.outcome==='accepted'?'Template accepted.':v.outcome==='failed'?'Template not submitted.':'Template outcome uncertain. Reconcile before resending.');return}
    if(v.text!==message.rendered||!Number.isSafeInteger(v.price))throw Error('Review changed. Reopen the picker.');
    load({...options,price:v.price});confirm({ticket:v.ticket,requestId:v.request,expires:v.expires,rendered:v.text});return;
   }
   if(!review){
    const v=await post({...fields,action:'template_review'});
    if(v.rendered!==message.rendered||v.price!==options.price||v.name!==options.name||v.phone!==options.phone)throw Error('Recipient, estimate or content changed. Reopen the picker.');
    confirm(v);return;
   }
   const {ticket,requestId,expires}=review;
   const v=await post({...fields,action:'template_send',ticket,requestId,expires,confirm:true});
   done(v.outcome==='uncertain'?'Template outcome uncertain. Reconcile before resending.':v.outcome==='failed'?`Template failed · ${v.reason??v.status??'not submitted'}`:`Template · ${v.status??v.outcome}`);
  }catch(e){
   if(review)done(`Check dispatch ${review.requestId} before retrying. ${(e as Error).message}`);
   else warn((e as Error).message);
  }finally{running.current=false;lock(false)}
 }
 return <Sheet title={review?'Review template':item?'Personalize template':'Choose an approved template'} close={close} busy={busy}>
  <div className="wtp" ref={panel} tabIndex={-1}>
   {error&&<p role="alert">{error}</p>}
   {!options&&!error&&<p role="status">Checking messaging availability…</p>}
   {(options||error)&&<><div className="wtp-recipient"><strong>{options&&wide===undefined?`${options.name||'Saved contact'} · ${options.phone}`:contact}</strong>{options&&options.price>=0&&<span>Consent granted · {estimate(options.price)}</span>}</div>
   {!item?<>
    <input type="search" aria-label="Search templates" placeholder="Search templates" value={search} onChange={e=>find(e.target.value)}/>
    <div className="wtp-filters">{keys.map(k=><label key={k}>{filters[k]}<select value={filter[k]} onChange={e=>setFilter({...filter,[k]:e.target.value})}><option value="">All</option>{[...new Set([...fixed,...dynamic].map(t=>t[k]))].map(v=><option key={v}>{v}</option>)}</select></label>)}</div>
    {options&&!error&&!list.length&&!operational.length&&<p>No matching templates.</p>}
    {operational.map(t=><button key={t.mapping.purpose} className="wtp-choice wtp-fixed" disabled={!!blocked} onClick={()=>sendFixed(t.mapping)}>
     <strong>{t.name}</strong><span>Verified operational template · No variables</span><small>{blocked||'Confirm before sending'}</small></button>)}
    {options&&list.map(t=><button className="wtp-choice" key={t.id} disabled={!usable(t)} onClick={()=>{
     set(Object.fromEntries(t.fields.map(f=>[f.key,f.type==='contact'?options.name||'':''])));select(t);warn('');
    }}><strong>{t.name}</strong><span>{t.category} · {t.language} · {t.kind} · Variables: {t.fields.length}</span>
     <span>{t.body.slice(0,100)}{t.body.length>100?'…':''}</span>
     <small>{t.reason||(t.enabled?'Enabled for messaging':'Disabled for messaging')}{t.lastUsed?' · Recently used':''}{t.purpose?' · '+t.purpose.replaceAll('_',' '):''}</small></button>)}
   </>:<>
    <h3>{item.name}</h3><span>{item.language} · {item.category} · {wide!==undefined&&blocked?blocked:'Enabled for messaging'}</span>
    <div className="wtp-grid">
     {!review&&item.fields.length>0&&<fieldset disabled={busy}>{item.fields.map(f=><label key={f.key}>{f.label}{f.type==='time'?' · IST (UTC+05:30)':f.type==='tel'?' · Include +country code':''}
      <input type={f.type==='contact'?'text':f.type} required autoComplete="off" maxLength={256} value={values[f.key]} onChange={e=>set({...values,[f.key]:e.target.value})}/>
      {values[f.key]&&!validValue(f.type,values[f.key])&&<small role="alert">Check this value.</small>}</label>)}</fieldset>}
     <div><h4>Personalized preview</h4><Preview body={review?.rendered??message?.rendered??item.body.replace(/\{\{(\d+)\}\}/g,(token,key)=>{
      const f=item.fields.find(x=>x.key===key);return f&&validValue(f.type,values[key])?values[key]+(f.type==='time'?' IST (UTC+05:30)':''):token;
     })} header="" footer="" buttons={[]}/>{!message&&<p>Complete all fields. Maximum 1,024 rendered characters.</p>}</div>
    </div>
    <div className="wtp-footer"><button disabled={busy} onClick={()=>{warn('');if(review)confirm(undefined);else{select(undefined);set({})}}}>{review?'Edit':'Back'}</button>
     <button key={String(!!review)} className="wtp-submit" disabled={busy||!message||wide!==undefined&&!!blocked} onKeyDown={e=>{if(e.repeat)e.preventDefault()}} onClick={submit}>{busy?'Checking…':review?'Send Template':'Review message'}</button></div>
   </>}</>}
  </div>
 </Sheet>;
}