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
type Props={conversationId:string;recipientId:string;close:()=>void;done:(s:string)=>void;
 mappings:Mapping[];blocked:string;contact:string;sendFixed:(mapping:Mapping)=>void};
export function TemplatePicker({conversationId,recipientId,close,done,mappings,blocked,contact,sendFixed}:Props){
 const [options,load]=useState<Options>(),[error,warn]=useState(''),[search,find]=useState('');
 const [filter,setFilter]=useState({category:'',language:'',kind:''}),[item,select]=useState<Choice>();
 const [values,set]=useState<Record<string,string>>({}),[review,confirm]=useState<Review>(),[busy,lock]=useState(false);
 const running=useRef(false),panel=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  const controller=new AbortController();
  post({action:'template_options',conversationId,recipientId},controller.signal).then(load).catch(e=>{if(!controller.signal.aborted)warn(e.message)});
  return ()=>controller.abort();
 },[conversationId,recipientId]);
 useEffect(()=>{panel.current?.focus();panel.current?.closest('dialog')?.scrollTo(0,0)},[item,review]);
 const keys=Object.keys(filters) as (keyof typeof filters)[];
 // Only the verified Inbox mappings authorize fixed sends, never a catalogue purpose alone.
 const catalogue=options?.items??[];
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
  if(!item||!message||running.current||!options)return;
  running.current=true;lock(true);warn('');
  const fields={conversationId,recipientId,values,templateId:item.id,revision:item.revision,version:item.version};
  try{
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
   {(options||error)&&<><div className="wtp-recipient"><strong>{options?`${options.name||'Saved contact'} · ${options.phone}`:contact}</strong>{options&&<span>Consent granted · {estimate(options.price)}</span>}</div>
   {!item?<>
    <input type="search" aria-label="Search templates" placeholder="Search templates" value={search} onChange={e=>find(e.target.value)}/>
    <div className="wtp-filters">{keys.map(k=><label key={k}>{filters[k]}<select value={filter[k]} onChange={e=>setFilter({...filter,[k]:e.target.value})}><option value="">All</option>{[...new Set([...fixed,...dynamic].map(t=>t[k]))].map(v=><option key={v}>{v}</option>)}</select></label>)}</div>
    {!list.length&&!operational.length&&<p>No matching templates.</p>}
    {operational.map(t=><button key={t.mapping.purpose} className="wtp-choice wtp-fixed" disabled={!!blocked} onClick={()=>sendFixed(t.mapping)}>
     <strong>{t.name}</strong><span>Verified operational template · No variables</span><small>{blocked||'Confirm before sending'}</small></button>)}
    {options&&list.map(t=><button className="wtp-choice" key={t.id} disabled={!usable(t)} onClick={()=>{
     set(Object.fromEntries(t.fields.map(f=>[f.key,f.type==='contact'?options.name||'':''])));select(t);warn('');
    }}><strong>{t.name}</strong><span>{t.category} · {t.language} · {t.kind} · Variables: {t.fields.length}</span>
     <span>{t.body.slice(0,100)}{t.body.length>100?'…':''}</span>
     <small>{t.reason||(t.enabled?'Enabled for messaging':'Disabled for messaging')}{t.lastUsed?' · Recently used':''}{t.purpose?' · '+t.purpose.replaceAll('_',' '):''}</small></button>)}
   </>:<>
    <h3>{item.name}</h3><span>{item.language} · {item.category} · Enabled for messaging</span>
    <div className="wtp-grid">
     {!review&&item.fields.length>0&&<fieldset disabled={busy}>{item.fields.map(f=><label key={f.key}>{f.label}{f.type==='time'?' · IST (UTC+05:30)':f.type==='tel'?' · Include +country code':''}
      <input type={f.type==='contact'?'text':f.type} required autoComplete="off" maxLength={256} value={values[f.key]} onChange={e=>set({...values,[f.key]:e.target.value})}/>
      {values[f.key]&&!validValue(f.type,values[f.key])&&<small role="alert">Check this value.</small>}</label>)}</fieldset>}
     <div><h4>Personalized preview</h4><Preview body={review?.rendered??message?.rendered??item.body.replace(/\{\{(\d+)\}\}/g,(token,key)=>{
      const f=item.fields.find(x=>x.key===key);return f&&validValue(f.type,values[key])?values[key]+(f.type==='time'?' IST (UTC+05:30)':''):token;
     })} header="" footer="" buttons={[]}/>{!message&&<p>Complete all fields. Maximum 1,024 rendered characters.</p>}</div>
    </div>
    <div className="wtp-footer"><button disabled={busy} onClick={()=>{warn('');if(review)confirm(undefined);else{select(undefined);set({})}}}>{review?'Edit':'Back'}</button>
     <button key={String(!!review)} className="wtp-submit" disabled={busy||!message} onKeyDown={e=>{if(e.repeat)e.preventDefault()}} onClick={submit}>{busy?'Checking…':review?'Send Template':'Review message'}</button></div>
   </>}</>}
  </div>
 </Sheet>;
}