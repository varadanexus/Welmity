'use client';
import {useEffect,useRef,useState} from 'react';
import {filters,instant,steps,zones,type Draft,type Option} from '../../lib/admin/whatsapp-campaign';
import {Modal,Pages,request,Select,useData,useCampaignRights} from './whatsapp-campaign-controls';
import {CampaignGrant} from './whatsapp-campaign-preferences';
import Contacts,{type Result} from './whatsapp-campaign-contacts';
import {Preview} from './whatsapp-template-editor';
import Review from './whatsapp-campaign-review';

type Patch=(v:Partial<Draft>)=>void;
function Templates({d,update,item}:{d:Draft;update:Patch;item?:Option|null}){
 const can=useCampaignRights();
 const [filter,set]=useState({query:'',language:'',kind:'',category:d.category,status:''}),[page,go]=useState(0);
 const change=(v:Partial<typeof filter>)=>{go(0);set({...filter,...v})};
 const {data,state}=useData<{items:Option[];count:number;languages:string[];kinds:string[]}>({op:'templates',group:false,...filter,page});
 return <><div className="wcm-fields"><label>Search templates<input type="search" maxLength={100} value={filter.query} onChange={e=>change({query:e.target.value})}/></label>
  <Select label="Category" options={['UTILITY','MARKETING']} value={filter.category} change={category=>change({category})}/>
  <Select label="Language" options={data?.languages??[]} value={filter.language} change={language=>change({language})}/>
  <Select label="Content type" options={data?.kinds??[]} value={filter.kind} change={kind=>change({kind})}/>
  <Select label="Provider status" options={['approved','pending','paused','rejected','disabled']} value={filter.status} change={status=>change({status})}/></div>
  <div className="wcm-grid"><div>{state}{data&&<>{!data.items.length&&<p>No matching business templates. Check Templates for provider evidence.</p>}
   {data.items.map(t=>{const reason=t.category!==d.category?'Different campaign category':t.reason;return <button key={t.id} className="wcm-option" disabled={!!reason} aria-pressed={d.template?.id===t.id} onClick={()=>update({template:{id:t.id,revision:t.revision}})}>
    <strong>{t.name}</strong><small>{t.category} · {t.language} · {t.kind} · {t.variables} variables</small>
    <small>Provider: {t.status} · Individual grant: {t.individual?'enabled':'not enabled'}</small><small>{reason||'Draft selection only'}</small></button>})}
    <Pages count={data.count} page={page} size={12} go={go}/></>}</div>
   <aside>{item?<Preview body={item.body} header="" footer="" buttons={[]}/>:<p className="wcm-info">Choose a template for a WhatsApp preview.</p>}
    {d.template&&<button onClick={()=>update({template:null})}>Clear template</button>}
    {item&&(can('enable')||can('disable'))&&<CampaignGrant key={item.id} id={item.id} revision={item.revision}/>}
    <p>Campaign eligibility not assessed · Launch not authorized. Individual messaging grants never authorize campaigns.</p></aside></div></>;
}
export default function Editor({group,initial,close}:{group:boolean;initial:Draft;close:(saved:boolean|'scheduled'|'queued')=>void}){
 const can=useCampaignRights();
 const [d,set]=useState(initial),[dirty,mark]=useState(false),[error,warn]=useState(''),[busy,lock]=useState(false),[saved,record]=useState(false);
 const [later,schedule]=useState(!!initial.local),body=useRef<HTMLDivElement>(null),saving=useRef(false);
 const update:Patch=v=>{mark(true);warn('');set(prev=>({...prev,...v}))};
 const option=useData<{item:Option|null}>(d.template&&(can('template')||['review','approve','launch','schedule','map','override'].some(can))?{op:'option',group:false,id:d.template.id}:null);
 const item=option.data?.item,valid=item&&!item.reason&&item.revision===d.template?.revision&&item.category===d.category;
 const review=useData<Result>(d.step===5&&can('audience')?{op:'audience',group:false,draft:d,filters:{...filters,scope:'selected'},page:0,all:false}:null);
 const step=d.step;
 useEffect(()=>{body.current?.scrollTo(0,0);body.current?.focus()},[step]);
 useEffect(()=>{
  if(!dirty&&!busy)return;
  function protect(e:BeforeUnloadEvent){e.preventDefault();e.returnValue=''}
  window.addEventListener('beforeunload',protect);return()=>window.removeEventListener('beforeunload',protect);
 },[dirty,busy]);
 function leave(){if(!busy&&(!dirty||window.confirm('Discard unsaved changes?')))close(saved)}
 async function launch(review:string){
  if(busy||dirty||saving.current||group||d.step!==5)return;
  saving.current=true;lock(true);warn('');
  try{
   await request({op:'launch',group:false,target:{id:d.id,revision:d.revision},review,confirm:true});
   close(d.local?'scheduled':'queued');
  }catch(e){warn((e as Error).message+' Check campaign status before retrying.')}finally{saving.current=false;lock(false)}
 }
 function move(step:number){warn('');set({...d,step})}
 async function save(next=false,stay=false){
  if(saving.current)return;
  if(!d.name.trim()){move(0);warn('A name is required to save.');return}
  if(later&&(!d.local||!instant(d.local,d.zone)||Date.parse(instant(d.local,d.zone)!)<=Date.now())){move(4);warn('Choose a valid future time outside repeated or skipped hours.');return}
  saving.current=true;lock(true);warn('');
  try{
   const result=await request<{draft:Draft}>({op:'save',group,draft:{...d,step:next?step+1:step}});
   record(true);mark(false);if(next||stay)set(result.draft);else close(true);
  }catch(e){warn((e as Error).message)}finally{saving.current=false;lock(false)}
 }
 const scheduleText=d.local?`${d.local.replace('T',' ')} · ${d.zone}`:later?'Choose a time':'Immediately after future authorization';
  const missing=[!d.name.trim()&&'campaign name',can('audience')&&!review.data?.summary.unique&&'audience',!valid&&'current approved template',later&&(!d.local||Date.parse(instant(d.local,d.zone)??'')<=Date.now()||!instant(d.local,d.zone))&&'valid future time'].filter(Boolean);
 return <Modal editor title={group?d.id?'Edit group':'Create Group':d.id?'Edit draft':'Create Campaign'} close={leave}>
  <div className="wcm-body" tabIndex={-1} ref={body}><fieldset disabled={busy}>
   {!group&&<nav className="wlt-tabs" aria-label="Campaign progress">{steps.map((label,i)=><button key={label} aria-pressed={step===i} aria-current={step===i?'step':undefined} onClick={()=>move(i)}>{i+1}. {label}</button>)}</nav>}
   <h2>{group?'Group details':steps[step]}</h2>
   {step===0&&<fieldset disabled={!group&&!!d.id&&!can('edit')}><small>Internal planning only. Do not include clinical, passport, phone or other sensitive personal information.</small>
    <div className="wcm-grid"><label>{group?'Group name':'Campaign name'} *<input required maxLength={100} value={d.name} onChange={e=>update({name:e.target.value})}/></label>
    {!group&&<Select required label="Campaign category" value={d.category} options={['UTILITY','MARKETING']} change={category=>update({category,template:null})}/>}
    </div><label>Internal description<textarea rows={3} maxLength={400} value={d.description} onChange={e=>update({description:e.target.value})}/></label>
    {!group&&<><div className="wcm-grid"><label>Internal reference<input maxLength={64} value={d.reference} onChange={e=>update({reference:e.target.value})}/></label>
     <label>Internal tags<input maxLength={160} placeholder="Comma separated" value={d.tags} onChange={e=>update({tags:e.target.value})}/></label></div>
     <div className="wcm-info"><p>Utility campaigns are for appropriate transactional or requested updates.</p><p>Marketing campaigns require appropriate marketing consent and provider eligibility. General consent is not marketing permission.</p></div></>}
   </fieldset>}
   {(group||step===1)&&['audience','recipients','sources',...(group?['group_create','group_edit']:[])].some(can)&&<Contacts group={group} d={d} update={update}/>}
   {step>=2&&option.state}{step>=2&&d.template&&option.data&&!valid&&<p role="alert">Template unavailable or revised. Select another revision or clear the template.</p>}
   {step===2&&can('template')&&<Templates d={d} update={update} item={valid?item:null}/>}
     {step===3&&(!valid||dirty||!d.id)&&<div className="wcm-info"><h3>Variable mapping · {item?.name||'Select a template'}</h3>
      <p>{valid?'Save the draft to check eligibility and personalize template variables for each recipient.':'Choose an approved template in the Template step to personalize your campaign.'}</p></div>}
   {step===4&&can('timing')&&<><div className="wcm-grid"><Select required label="Timing preference" options={['After future authorization','Future date and time']} value={later?'Future date and time':'After future authorization'} change={v=>{schedule(v==='Future date and time');update({local:''})}}/>
    <Select required label="Time zone" options={zones} value={d.zone} change={zone=>update({zone})}/>
    {later&&<label>Local date and time<input type="datetime-local" value={d.local} onChange={e=>update({local:e.target.value})}/></label>}</div>
    <p className="wcm-info">{scheduleText} · Preference only. Saving will not schedule or send anything.</p></>}
   {step===5&&<><div className="wcm-info"><h3>{d.name||'Unnamed'} · {d.category}</h3>
    <p>{valid?`${item.name} · ${item.language} · ${item.variables} variables`:'No usable template'}</p>
    <p>{d.manual.filter(id=>!d.excluded.includes(id)).length} direct selections · {d.sources.length} source groups</p><p>{scheduleText}</p>
    <p>{missing.length?'Incomplete: '+missing.join(', '):'Draft fields complete'}</p>
     <small>Review confirmation does not schedule or send a message.</small></div>
     {can('audience')&&(dirty||!d.id||!valid)&&<Contacts review group={false} d={d} update={update}/>}</>}
    {(step===3||step===5)&&['review','approve','launch','schedule','map','override'].some(can)&&valid&&(dirty||!d.id?<button onClick={()=>save(false,true)}>Save and calculate eligibility</button>:<Review key={step} target={{id:d.id,revision:d.revision}} edit={step===3} launch={launch} timing={d.local?scheduleText:''} changed={revision=>{set({...d,revision});record(true)}}/>)}
  </fieldset></div>
  <footer>{error?<span role="alert">{error}</span>:<small>{busy?'Saving…':dirty?'Unsaved changes':d.id?`Saved · Revision ${d.revision}`:'Draft only'}</small>}
   {!group&&step>0&&<button disabled={busy} onClick={()=>move(step-1)}>Previous</button>}
    <button className={group||step===5?'wlt-primary':''} disabled={busy} onClick={()=>!group&&d.id&&!dirty&&step===5?close(true):save()}>{group?'Save Group':step===5?'Save Campaign Draft':'Save Draft'}</button>
   {!group&&step<5&&<button className="wlt-primary" disabled={busy} onClick={()=>save(true)}>Save &amp; Continue</button>}
  </footer>
 </Modal>;
}