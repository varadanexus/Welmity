'use client';
import {useState} from 'react';
import type {CommandActor} from './command-navigation';
import Icon from './command-icons';
import {blank,wallTime,templateTitle,type Entry,type Draft} from '../../lib/admin/whatsapp-campaign';
import {Modal,Pages,request,Select,useData} from './whatsapp-campaign-controls';
import Editor from './whatsapp-campaign-editor';
import {money} from './whatsapp-campaign-review';
import CampaignReport from './whatsapp-campaign-report';
import './whatsapp-live-templates.css';
import './whatsapp-campaigns.css';

const tabs=['All Campaigns','Drafts','Scheduled','Active','Paused','Completed','Failed','Cancelled'];
const audience=(r:Entry)=>r.groups?`${r.groups} group snapshots${r.direct?' + direct':''}`:r.count?'Direct':'Not set';
const stamp=(v:string)=>new Date(v).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'})+' IST';
const initial={query:'',category:'',start:'',end:'',sort:'Recent'};
const target=(r:Entry)=>({id:r.id,revision:r.revision});
export default function Campaigns({actor}:{actor:CommandActor}){
 const owner=actor.is_owner&&!actor.qa_account&&!actor.must_change_password;
 const [group,groups]=useState(false),[status,tab]=useState(tabs[0]),[filter,set]=useState(initial),[page,go]=useState(0);
 const [row,select]=useState<Entry>(),[draft,edit]=useState<Draft>(),[busy,lock]=useState(false),[error,warn]=useState(''),[notice,tell]=useState('');
 const {data,state,reload}=useData<{items:Entry[];matches:number;total:number;counts:Record<string,number>;usage:string}>(owner?{op:'list',group,status,...filter,page}:null,owner&&!group&&!draft);
 const change=(f:Partial<typeof filter>)=>{set({...filter,...f});go(0)};
 function choose(s:string,g=false){groups(g);tab(s);go(0);set(initial);tell('');warn('')}
 function refresh(message:string){select(undefined);edit(undefined);tell(message);go(0);reload()}
 async function action(op:string){
  if(!row||busy)return;
  const name=op==='rename'?window.prompt('Campaign name',row.name):undefined;
  if(name===null||op==='delete'&&!window.confirm(`Delete unpublished draft “${row.name}”? This cannot be undone.`))return;
  const lifecycle=['pause','resume','cancel'].includes(op);
  if(lifecycle&&!window.confirm(`${op.toUpperCase()} “${row.name}”? ${op==='resume'?'Eligible recipients may receive messages.':'Messages already submitted cannot be recalled.'}`))return;
  lock(true);warn('');
  try{
   if(op==='read'||op==='review'){
    const r=await request<{draft:Draft}>({op:'read',group,id:row.id});select(undefined);edit(op==='review'?{...r.draft,step:5}:r.draft);
   }else{
    await request({op,group,target:target(row),name,review:lifecycle?row.review_id:undefined,confirm:op==='delete'||lifecycle?true:undefined});
    refresh(op==='duplicate'?'Copy saved.':op==='delete'?'Unpublished draft deleted.':'Changes saved.');
   }
  }catch(e){warn((e as Error).message)}finally{lock(false)}
 }
 const active=Object.entries(filter).filter(([key,v])=>v&&v!==initial[key as keyof typeof initial]);
 const show=(r:Entry)=>{warn('');select(r)};
 if(!owner)return <p role="alert">Campaign access unavailable.</p>;
 return <section className="wc-home wlt wcm">
  <header><div><small><Icon name="whatsapp" size={17}/> WELMITY · WHATSAPP BUSINESS</small><h1>{group?'Audience Groups':'Campaigns'}</h1>
   <p>{group?'Organize reusable, static selections from Contacts.':'Create, organize and monitor WhatsApp campaigns.'}</p></div>
   {owner&&<div className="wlt-actions"><button onClick={()=>choose(group?tabs[0]:'All groups',!group)}><Icon name={group?'whatsapp-campaigns':'contact-directory'} size={17}/>{group?'Campaigns':'Audience Groups'}</button>
    <button className="wlt-primary" onClick={()=>edit(blank)}><Icon name="wa-new" size={17}/>{group?'Create Group':'Create Campaign'}</button></div>}</header>
  {owner&&<>{!group&&<div className="wlt-metrics">{['Total campaigns',...tabs.slice(1,7),'Estimated expenditure'].map((label,i)=><button key={label} aria-pressed={i<7&&status===tabs[i]} data-status={i===1?'pending':i===5?'approved':''}
   onClick={()=>i===7?tell('All campaign reservations, including failed attempts. Provider-confirmed charges unavailable.'):choose(tabs[i])}>
   <Icon name={['whatsapp-campaigns','documents','schedules','wa-reply','campaign-excluded','campaign-check','alerts','audit'][i]}/><span>{label}</span><strong>{!data?'—':i===7?money(Number(data.usage)):i===0?data.total:data.counts[label]??0}</strong></button>)}</div>}
  <p className="wlt-meta">{group?'Group edits never expand saved drafts automatically.':'Active = queued or running, excluding paused. Completed includes partial failures. Estimates include failed attempts, not confirmed charges.'}</p>
  {notice&&<p role="status" className="wlt-meta">{notice}</p>}
  <section className="wlt-panel">
   <nav className="wlt-tabs" aria-label={group?'Group status':'Campaign status'}>{(group?['All groups','Current','Archived']:tabs).map(s=><button key={s} aria-pressed={status===s} onClick={()=>{tab(s);go(0)}}>{s}</button>)}</nav>
   <div className="wcm-fields"><label>Search<input type="search" placeholder={group?'Find groups':'Name, reference or tag'} value={filter.query} maxLength={100} onChange={e=>change({query:e.target.value})}/></label>
    {!group&&<Select label="Category" value={filter.category} options={['UTILITY','MARKETING']} change={category=>change({category})}/>}
    {(['start','end'] as const).map(k=><label key={k}>{k==='start'?'Updated from':'Through'} (UTC)<input type="date" value={filter[k]} onChange={e=>change({[k]:e.target.value})}/></label>)}
    <Select required label="Sort" options={['Recent','Oldest','Name']} value={filter.sort} change={sort=>change({sort})}/>
    <button onClick={()=>choose(group?'All groups':tabs[0],group)}>Clear filters</button></div>
   {!!active.length&&<p className="wlt-meta">{active.map(([k,v])=>`${k}: ${v}`).join(' · ')}</p>}{state}
   {data&&<>{!data.items.length?<div className="wcm-empty"><Icon name={group?'contact-directory':'whatsapp-campaigns'} size={32}/><h3>{active.length?'No matching results':group?'No groups in this view':tabs.indexOf(status)>1?'No '+status.toLowerCase()+' campaigns':'No campaigns yet'}</h3><p>{group?'Create a group or adjust the filters.':'Create a draft or adjust the filters.'}</p></div>:
    <table><thead><tr>{[group?'Group name':'Campaign name',group?'Description':'Template','Audience','Recipients','Status','Scheduled','Updated','Actions'].map(h=><th key={h}>{h}</th>)}</tr></thead>
     <tbody>{data.items.map(r=><tr key={r.id}><td><button className="wlt-row" onClick={()=>show(r)}><b>{r.name}</b>{!group&&r.reference&&<small>{r.reference}</small>}<span className="wlt-status">{r.category||'Static group'}</span><small className="wcm-stamp">Updated {stamp(r.updated_at)}{r.intended_at&&<><br/>{r.state?'Scheduled':'Preference'}: {stamp(r.intended_at)}</>}</small></button></td>
      <td className="wcm-title" title={r.template}>{group?r.description||'—':templateTitle(r.template)}</td><td>{group?'Contacts':audience(r)}</td>
      <td>{r.count.toLocaleString('en-IN')}</td><td><span className="wlt-status">{group?r.archived?'Archived':'Current':r.state?.replaceAll('_',' ')||'Draft'}</span></td><td>{r.intended_at?(r.state?'':'Preference: ')+stamp(r.intended_at):'—'}</td><td>{stamp(r.updated_at)}</td>
     <td><button aria-label={'Actions: '+r.name} aria-haspopup="dialog" onClick={()=>show(r)}><Icon name="wa-more"/></button></td></tr>)}</tbody></table>}
    <Pages count={data.matches} page={page} size={15} go={go}/></>}
  </section>
  </>}
  {owner&&row&&<Modal title="Details & actions" close={()=>{if(!busy)select(undefined)}}><h2>{row.name}</h2><p>{row.description}</p>
   <span className="wlt-status">{row.category||'Static group'}</span> <span className="wlt-status">{group?row.archived?'Archived':'Current':row.state?.replaceAll('_',' ')||'Draft'}</span>
   <section className="wcm-info"><h3><Icon name="users"/> {row.count.toLocaleString('en-IN')} recipients</h3>
    {!group&&<><p>{audience(row)} · {row.reference||'No internal reference'}</p><strong>{templateTitle(row.template)}</strong><small>{row.template}</small>
    <p><Icon name="schedules"/> {row.intended_at?wallTime(Date.parse(row.intended_at),row.zone!).replace('T',' ')+' '+row.zone+(row.state?'':' · preference only'):'After authorization'}</p>
    <p>{row.state?'Reserved estimate: '+money(Number(row.units)):!row.count||!row.template?'Audience or template incomplete':'Review eligibility and cost before launch'}</p></>}
    {row.created_at&&<small>Created {stamp(row.created_at)}</small>}<small>Updated {stamp(row.updated_at)} · Revision {row.revision}</small></section>
   <fieldset disabled={busy}>{!row.archived&&!row.state&&<button className="wlt-primary" onClick={()=>action('read')}>{group?'Edit group':'Edit draft'}</button>}
    <button onClick={()=>action('duplicate')}>{group?'Duplicate group':'Duplicate as draft'}</button>
    {group?<button onClick={()=>action(row.archived?'restore':'archive')}>{row.archived?'Restore group':'Archive group'}</button>:row.state?['scheduled','queued','running','paused'].includes(row.state)&&<><button onClick={()=>action(row.state==='paused'?'resume':'pause')}>{row.state==='paused'?'Resume':'Pause'}</button><button className="wcm-danger" onClick={()=>action('cancel')}>Cancel campaign</button></>:<><button onClick={()=>action('rename')}>Rename</button><button onClick={()=>action('review')}>View review</button><section className="wcm-delete"><small>Permanent action · unpublished drafts only</small><button className="wcm-danger" onClick={()=>action('delete')}>Delete unpublished draft</button></section></>}</fieldset>
   {error&&<p role="alert">{error}</p>}{row.state&&<CampaignReport target={target(row)}/>}</Modal>}
  {owner&&draft&&<Editor group={group} initial={draft} close={saved=>saved?refresh(typeof saved==='string'?`Campaign ${saved}.`:group?'Group saved.':'Draft saved. Nothing was scheduled or sent.'):edit(undefined)}/>}
 </section>;
}