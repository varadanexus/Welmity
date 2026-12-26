'use client';
import {useState} from 'react';
import {permitsCommunication,type CommunicationAction} from '../../lib/admin/communication-access';
import {CampaignRights,useCampaignRights} from './whatsapp-campaign-controls';
import CampaignOperations from './whatsapp-campaign-operations';
import {Collaborators} from './campaign-delegated-operations';
import type {CommandActor} from './command-navigation';
import Icon from './command-icons';
import {blank,filters,wallTime,templateTitle,type Entry,type Draft,type Contact,type Option} from '../../lib/admin/whatsapp-campaign';
import {Preferences,CampaignGrant} from './whatsapp-campaign-preferences';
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
type AssignedRun={id:string;name:string;version:string;due:string;state:string;outcomes:Record<string,number>|null};
function AssignedRuns({actor}:{actor:CommandActor}){
 const {data,state,reload}=useData<{items:AssignedRun[]}>({op:'assignedRuns',action:'view'},true);
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 async function stop(row:AssignedRun,action:'pause'|'cancel'){
  if(busy||!confirm(`${action.toUpperCase()} ${row.name}? Already submitted messages cannot be recalled.`))return;
  setBusy(true);setError('');
  try{await request({op:'assignedRuns',action,id:row.id,version:row.version,confirm:true});}
  catch(e){setError((e as Error).message)}finally{setBusy(false);reload()}
 }
 return <section className="wc-home wlt wcm"><header><h1>Assigned campaigns</h1><button disabled={busy} onClick={reload}>Refresh</button></header>
 {state}{error&&<p role="alert">{error}</p>}{data&&!data.items.length&&<p>No assigned runs.</p>}
 {data?.items.map(row=>{const active=['queued','running','scheduled'].includes(row.state);return <article className="wk-panel" key={row.id}>
 <h2>{row.name}</h2><p>{row.state} · {stamp(row.due)}</p>
 {row.outcomes&&<p>{Object.entries(row.outcomes).map(([k,n])=>`${k}: ${n}`).join(' · ')}</p>}
 {active&&permitsCommunication(actor,'whatsapp-campaigns.pause')&&<button disabled={busy} onClick={()=>void stop(row,'pause')}>Pause</button>}
 {(active||row.state==='paused')&&permitsCommunication(actor,'whatsapp-campaigns.cancel')&&<button disabled={busy} onClick={()=>void stop(row,'cancel')}>Cancel</button>}
 </article>})}</section>;
}
export default function Campaigns({actor}:{actor:CommandActor}){
 const can=(action:string)=>permitsCommunication(actor,`whatsapp-campaigns.${action}` as CommunicationAction);
 return can('view')?<CampaignRights.Provider value={can}>{actor.is_owner&&<CampaignAccess/>}<Register actor={actor}/></CampaignRights.Provider>:<p role="alert">Campaign access unavailable.</p>;
}
type Choice={id:string;name:string;expires?:string;generation?:string;available?:boolean;assigned?:boolean};
function CampaignAccess(){
 const [expanded,open]=useState(false),[name,find]=useState(''),[employee,pick]=useState(''),[query,search]=useState(''),[kind,type]=useState('campaign'),[offset,page]=useState(0),[expires,date]=useState(''),[busy,lock]=useState(false),[error,warn]=useState('');
 const [personOffset,persons]=useState(0);
 const op='authority';const people=useData<{items:Choice[]}>(expanded?{op,mode:'people',query:name,offset:personOffset}:null);
 const {data,state,reload}=useData<{items:Choice[];workspace:{generation:string|null;full_workspace:boolean;full_actions:string[];expires:string};rights:string[];effective:string[]}>(expanded&&employee?{op,mode:'inspect',employee,query,kind,offset}:null);
 const w=data?.workspace;
 const fullScope=(k:string)=>!!(w?.full_workspace||w?.full_actions?.includes(k));
 async function save(mode:string,row?:Choice,form?:FormData){
  if(busy||!data||!confirm(`Confirm ${mode} for ${people.data?.items.find(x=>x.id===employee)?.name}? Workspace changes may hold active runs. Full access overrides individual assignments.`))return;
  lock(true);warn('');try{await request({op,mode,employee,kind,resource:row?.id,generation:row?.generation,version:w?.generation,full:form?.getAll('full'),workspaceWide:form?.has('wide'),expires:['grant','workspace'].includes(mode)?new Date(expires).toISOString():undefined,confirm:true});reload()}catch(e){warn((e as Error).message)}finally{lock(false)}
 }
 return <details className="wk-panel" onToggle={e=>open(e.currentTarget.open)}><summary>Campaign workspace access</summary><fieldset disabled={busy}>
 {people.state}<input placeholder="Find employee or email" maxLength={160} value={name} onChange={e=>{find(e.target.value);pick('');persons(0)}}/><select aria-label="Employee" value={employee} onChange={e=>{pick(e.target.value);date('');page(0);search('')}}><option value="">Choose employee</option>{people.data?.items.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select>
 <button disabled={!personOffset} onClick={()=>{persons(personOffset-100);pick('')}}>Previous employees</button><button disabled={people.data?.items.length!==100} onClick={()=>{persons(personOffset+100);pick('')}}>Next employees</button>
 {state}{error&&<p role="alert">{error}</p>}{employee&&data&&<><p>{w?.expires?'Workspace ends '+stamp(w.expires):'No access'} · Current authorized actions: {data.effective.join(', ')||'none'}</p>
 <label>New expiry (local time)<input type="datetime-local" value={expires} onChange={e=>date(e.target.value)}/></label>
  <form key={employee+String(w?.generation)} onSubmit={e=>{e.preventDefault();void save('workspace',undefined,new FormData(e.currentTarget))}}><label><input type="checkbox" name="wide" defaultChecked={w?.full_workspace}/>Full workspace for all current and future permitted operations</label><p>Otherwise only checked operations have full scope. Leave all unchecked for assigned only. Scope never grants operation permissions.</p>
 {data.rights.map(k=><label key={k}><input type="checkbox" name="full" value={k} defaultChecked={w?.full_actions?.includes(k)}/>{k.replaceAll('_',' ')} </label>)}<button disabled={!expires}>Save workspace</button></form>
 {w?.generation&&<><button onClick={()=>save('remove')}>Revoke workspace and assignments</button><select aria-label="Resource type" value={kind} onChange={e=>{type(e.target.value);page(0);search('')}}>{['campaign','recipient','group','template'].map(k=><option key={k}>{k}</option>)}</select><input placeholder="Search name or reference" value={query} onChange={e=>{search(e.target.value);page(0)}}/>
 <p>Full workspace: {data.effective.filter(fullScope).join(', ')||'none'} · Assigned only: {data.effective.filter(k=>!fullScope(k)).join(', ')||'none'}</p>
 {data.items.map(x=><p key={x.id}>{x.name} · {x.assigned?'Assigned':x.generation?'Expired':'Not assigned'} {x.expires&&stamp(x.expires)} · Effective scope: {x.available&&data.effective.filter(k=>x.assigned||fullScope(k)).join(', ')||'none'} <button disabled={!x.available||!expires||!data.effective.includes('view')||new Date(expires)>new Date(w.expires)} onClick={()=>save('grant',x)}>{x.generation?'Update expiry':'Assign'}</button>{x.generation&&<button onClick={()=>save('revoke',x)}>Revoke</button>}</p>)}<button disabled={!offset} onClick={()=>page(offset-100)}>Previous</button><button disabled={data.items.length<100} onClick={()=>page(offset+100)}>Next</button></>}</>}</fieldset></details>;
}
function ResourcePicker({contacts}:{contacts:boolean}){
 const [page,go]=useState(0),[query,search]=useState(''),[selected,pick]=useState('');
 const {data,state}=useData<{items:(Contact|Option)[];count:number}>(contacts?{op:'contactDirectory',group:false,category:'MARKETING',filters:{...filters,query},page}:{op:'templates',group:false,page,query,language:'',category:'',kind:'',status:''});
 const row=data?.items.find(x=>x.id===selected);
 return <section><label>Find {contacts?'recipient':'campaign template'}<input value={query} maxLength={100} onChange={e=>{search(e.target.value);go(0);pick('')}}/></label>{state}{data&&<>{data.items.map(x=><button key={x.id} onClick={()=>pick(x.id)}>{x.name} · {'suffix' in x?x.suffix:x.language}</button>)}<Pages count={data.count} page={page} size={contacts?20:12} go={go}/></>}
 {row&&('revision' in row?<CampaignGrant key={row.id} id={row.id} revision={row.revision}/>:<Preferences key={row.id} id={row.id}/>)}</section>;
}
function Register({actor}:{actor:CommandActor}){
 const can=useCampaignRights();
 const owner=actor.is_owner&&!actor.qa_account&&!actor.must_change_password;
 const [group,groups]=useState(false),[status,tab]=useState(tabs[0]),[filter,set]=useState(initial),[page,go]=useState(0);
 const [row,select]=useState<Entry>(),[draft,edit]=useState<Draft>(),[busy,lock]=useState(false),[error,warn]=useState(''),[notice,tell]=useState('');
 const {data,state,reload}=useData<{items:Entry[];matches:number;total:number;counts:Record<string,number>;usage:string}>({op:'list',group,status,...filter,page},!group&&!draft);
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
    const body={op,group,target:target(row),name,review:lifecycle?row.review_id:undefined,confirm:op==='delete'||lifecycle?true:undefined};
    const preview=await request<{reviewToken?:string;remaining:number;units:number}>(body);
    if(op==='resume'&&preview?.reviewToken){
     if(!confirm(`Authorization hold · ${preview.remaining} queued recipients · ${money(preview.units)}. Approve unchanged reviewed content and resume only these queued recipients?`))return;
     await request({...body,reviewToken:preview.reviewToken});
    }
    refresh(op==='duplicate'?'Copy saved.':op==='delete'?'Unpublished draft deleted.':'Changes saved.');
   }
  }catch(e){warn((e as Error).message)}finally{lock(false)}
 }
 const active=Object.entries(filter).filter(([key,v])=>v&&v!==initial[key as keyof typeof initial]);
 const show=(r:Entry)=>{warn('');select(r)};
 return <section className="wc-home wlt wcm">
  <header><div><small><Icon name="whatsapp" size={17}/> WELMITY · WHATSAPP BUSINESS</small><h1>{group?'Audience Groups':'Campaigns'}</h1>
   <p>{group?'Organize reusable, static selections from Contacts.':'Create, organize and monitor WhatsApp campaigns.'}</p></div>
   <div className="wlt-actions">{can('audience')&&<button onClick={()=>choose(group?tabs[0]:'All groups',!group)}><Icon name={group?'whatsapp-campaigns':'contact-directory'} size={17}/>{group?'Campaigns':'Audience Groups'}</button>}
    {can(group?'group_create':'create')&&<button className="wlt-primary" onClick={()=>edit(blank)}><Icon name="wa-new" size={17}/>{group?'Create Group':'Create Campaign'}</button>}</div></header>
  {!owner&&can('controls')&&<details><summary>Campaign controls</summary><CampaignOperations prerequisites={false}/></details>}
  {!owner&&can('preferences')&&<details><summary>Consent and suppression</summary><ResourcePicker contacts/></details>}
  {!owner&&(can('enable')||can('disable'))&&<details><summary>Campaign template authorizations</summary><ResourcePicker contacts={false}/></details>}
  {!owner&&can('emergency')&&!can('controls')&&<button onClick={async()=>{if(confirm('Stop all campaigns?'))try{await request({op:'emergency',group:false,confirm:true});tell('Campaign processing stopped.')}catch(e){tell((e as Error).message)}}}>Emergency stop</button>}
  <>{!group&&can('analytics')&&<div className="wlt-metrics">{['Total campaigns',...tabs.slice(1,7),'Estimated expenditure'].map((label,i)=><button key={label} aria-pressed={i<7&&status===tabs[i]} data-status={i===1?'pending':i===5?'approved':''}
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
  </>
  {row&&<Modal title="Details & actions" close={()=>{if(!busy)select(undefined)}}><h2>{row.name}</h2><p>{row.description}</p>
   {!group&&['assign','reassign','unassign'].some(can)&&<Collaborators target={target(row)} changed={reload}/>}
   <span className="wlt-status">{row.category||'Static group'}</span> <span className="wlt-status">{group?row.archived?'Archived':'Current':row.state?.replaceAll('_',' ')||'Draft'}</span>
   <section className="wcm-info"><h3><Icon name="users"/> {row.count.toLocaleString('en-IN')} recipients</h3>
    {!group&&<><p>{audience(row)} · {row.reference||'No internal reference'}</p><strong>{templateTitle(row.template)}</strong><small>{row.template}</small>
    <p><Icon name="schedules"/> {row.intended_at?wallTime(Date.parse(row.intended_at),row.zone!).replace('T',' ')+' '+row.zone+(row.state?'':' · preference only'):'After authorization'}</p>
    <p>{row.state?can('analytics')?'Reserved estimate: '+money(Number(row.units)):row.state:!row.count||!row.template?'Audience or template incomplete':'Review eligibility and cost before launch'}</p></>}
    {row.created_at&&<small>Created {stamp(row.created_at)}</small>}<small>Updated {stamp(row.updated_at)} · Revision {row.revision}</small></section>
   <fieldset disabled={busy}>{!row.archived&&!row.state&&(group?can('group_edit'):['edit','recipients','sources','template','timing','map','override'].some(can))&&<button className="wlt-primary" onClick={()=>action('read')}>{group?'Edit group':'Edit draft'}</button>}
    {can(group?'group_duplicate':'duplicate')&&<button onClick={()=>action('duplicate')}>{group?'Duplicate group':'Duplicate as draft'}</button>}
    {group?can(row.archived?'group_restore':'group_archive')&&<button onClick={()=>action(row.archived?'restore':'archive')}>{row.archived?'Restore group':'Archive group'}</button>:row.state?['scheduled','queued','running','paused'].includes(row.state)&&<>{can(row.state==='paused'?'resume':'pause')&&<button onClick={()=>action(row.state==='paused'?'resume':'pause')}>{row.state==='paused'?'Resume':'Pause'}</button>}{can('cancel')&&<button className="wcm-danger" onClick={()=>action('cancel')}>Cancel campaign</button>}</>:<>{can('rename')&&<button onClick={()=>action('rename')}>Rename</button>}{can('review')&&<button onClick={()=>action('review')}>View review</button>}{can('delete')&&<button className="wcm-danger" onClick={()=>action('delete')}>Delete unpublished draft</button>}</>}</fieldset>
    {error&&<p role="alert">{error}</p>}{owner&&row.state==='paused'&&row.review_id&&<button onClick={async()=>{try{
     const body={op:'reauthorize',group:false,id:row.id,target:target(row),review:row.review_id,confirm:true};
     const preview=await request<{reviewToken:string;remaining:number;units:number}>(body);
     if(!preview.reviewToken||!confirm(`Reauthorize ${row.name} · revision ${row.revision} · ${preview.remaining} queued recipients · ${money(preview.units)}? This does not resume or retry submissions.`))return;
     await request({...body,reviewToken:preview.reviewToken});refresh('Authorization hold cleared. Run remains paused.');
    }catch(e){warn((e as Error).message)}}}>Review authorization hold</button>}{row.state&&['analytics','reports','delivery'].some(can)&&<CampaignReport target={target(row)}/>}</Modal>}
  {draft&&<Editor group={group} initial={draft} close={saved=>saved?refresh(typeof saved==='string'?`Campaign ${saved}.`:group?'Group saved.':'Draft saved. Nothing was scheduled or sent.'):edit(undefined)}/>}
 </section>;
}