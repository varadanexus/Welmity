'use client';
import {useState} from 'react';
import {Badge,Card,Modal,Table,Timeline,stamp} from '@/components/portal/ui';
import {forms,label} from '@/lib/partner';
import {Identity,Managers,area} from './dashboard';
import {canEdit,statusLabel,nameOf,type Row} from './navigation';
import type {Portal} from './use-portal';
import {Attachments} from './attachments';
import {Evidence,externalFiles} from '@/components/portal/support-files';
type Props={c:Portal};
const hidden=/^(id|slug|rev|revision|version|section_revision|sha256|site|doctor|principal|organization|digest|affiliation_id|record_version|more_hours|ems_link)$/;
const display=(v:any):string=>v==null||v===''?'Not provided':Array.isArray(v)?v.map(display).join(', '):typeof v==='object'?Object.entries(v).filter(([k])=>!hidden.test(k)).map(([k,x])=>label(k)+': '+display(x)).join('\n'):typeof v==='boolean'?v?'Yes':'No':/^\d{4}-\d\d-\d\d(T|$)/.test(String(v))?stamp(String(v)):String(v).replace(/[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}/gi,'Private reference');
function Facts({row,keys}:{row:Row;keys?:string[]}){return <dl className="ep-fields">{(keys||Object.keys(row)).filter(k=>!hidden.test(k)).map(k=><div key={k}><dt>{label(k)}</dt><dd>{['registration','partnership','listing','status'].includes(k)?statusLabel(row[k]):display(row[k])}</dd></div>)}</dl>}
const rights:Record<string,string>={profile:'Read hospital profile',propose:'Propose profile changes',doctors:'View affiliations and schedules',invite:'Request invitations, affiliation and schedule changes',users:'View hospital users',manage:'Request access changes',files:'View private documents',upload:'Submit documents',reports:'Read activity reports',contracts:'View agreements'};
const operations:Record<string,string>={logout:'Signed out',everywhere:'All sessions ended',settings:'Display name updated',file:'Private document accessed',agreement:'Executed agreement accessed',Draft:'Draft saved',Submitted:'Request submitted','activate requested':'Activation code requested','reset requested':'Password recovery requested','signin requested':'Sign-in code requested'};
function activity(rows:Row[]=[]){return <Timeline items={(rows||[]).map(x=>({title:operations[x.operation]||label(String(x.operation||'Account activity').replaceAll('_',' ')),date:x.at_time}))}/>}
function Account({c}:Props){
 const d=c.data!,g=d.scope,s=d.security||{},id=c.active;
 const value=c.draft?.values.display??d.display??'',edit=c.editName;
 const identity=<Card title="Protected identity"><Facts row={{registered_email:d.email,email_verification:s.activated?'Verified during activation':g?'Unavailable':'Email code sign-in',verified_mobile:s.mobile||'No verified number shown',verified_on:s.verified,access:g?'Hospital representative':'Applicant',workspace:g?nameOf(g):'Registration'}}/></Card>;
 const access=g&&<Card title="My access"><Badge>{d.test?'TEST · Active':'Active membership'}</Badge><p>{nameOf(g)} · Ends {stamp(g.expires_at)}</p><div className="ep-tools">{g.rights.map((x:string)=><Badge key={x}>{rights[x]||label(x)}</Badge>)}</div><p>Permissions are assigned by WELMITY. Access to an organization does not grant branch access.</p></Card>;
 const profile=<Card title="Personal information"><form className="ep-stack" onSubmit={e=>{e.preventDefault();void c.run('settings',{display:value})}}><label>Display name<input maxLength={90} value={value} onChange={e=>edit(e.target.value)}/></label><button disabled={c.busy} className="ep-primary">Save display name</button><small>Professional designation and photo editing are not available.</small></form></Card>;
 const sessions=<Card title="Current session"><Facts row={{status:'Signed in',idle_deadline:s.idle,session_limit:s.expires,password_last_set:s.changed}}/><p>30 minutes of inactivity or eight hours maximum.</p><button disabled={c.busy} onClick={()=>c.run('everywhere')}>Sign out all sessions</button></Card>;
 return <div className="ep-stack">{g&&<div className="ep-tools">{Object.entries({me:'My profile',rights:'My permissions',account:'Account security',sessions:'Session history'}).map(([k,t])=><button key={k} aria-pressed={id===k} onClick={()=>c.go(k)}>{t}</button>)}</div>}
 <div className="ep-grid">{(id==='me'||!g)&&profile}{!['sessions','rights'].includes(id)&&identity}{['account','rights'].includes(id)&&access}{['account','sessions'].includes(id)&&sessions}
 {g&&id==='account'&&<Card title="Verification & recovery"><div className="ep-stack"><a href="/login?security=password">Change password</a><small>Confirm your current password and the code sent to your registered email.</small><a href="/login?security=mobile">Verify or replace WhatsApp mobile</a></div></Card>}</div>
 {['account','sessions'].includes(id)&&<Card title="Recent account activity">{activity(d.activity)}</Card>}</div>;
}
const hints:Record<string,string>={authority:'I confirm I am authorized to represent this hospital.',country:'Country · two-letter code',request:'Access change · add, change or remove',responsibility:'Responsibilities and reason',appointment:'Appointment type and proposed dates',schedule:'Consultation hours and time zone',professional_email:'New doctor work email',website:'Website · HTTPS (optional)'};
const create:Record<string,string>={registration:'Start free application',profile:'Propose changes',doctors:'Request invitation',files:'Submit private PDF',contact:'New request',users:'Request access change'};
function Composer({c}:Props){
 const d=c.data!,p=d.page,{item,values,file}=c.draft;
 const [step,setStep]=useState(1);
 const change=p==='doctors'&&values.change_type;
 if(p==='contact'&&c.attachments.batch.hidden)return <button onClick={()=>c.attachments.patch({hidden:false})}>Continue request · {c.attachments.batch.pending?'Uploading':'Draft'}</button>;
 const next=()=>setStep(x=>Math.min(3,x+1));
 return <Modal title={(d.test?'TEST · ':'')+(change|| (item.id?`Continue · ${item.state}`:create[p]))} close={()=>{if(p==='contact'&&c.attachments.batch.pending)c.attachments.patch({hidden:true});else if(!c.busy&&(!c.draft.dirty||confirm('Discard unsaved changes?')))c.close()}} footer={<><small>Step {step} of 3 · {step===1?'Enter or update information':step===2?'Review your proposal':'Submit for WELMITY review'}</small>{p==='doctors'&&<button disabled={c.busy} onClick={()=>void c.run('save')}>Save draft</button>}{step>1&&<button type="button" onClick={()=>setStep(x=>x-1)}>Back</button>}{step<3?<button type="button" className="ep-primary" onClick={next}>Continue</button>:<button disabled={c.busy||p==='contact'&&c.attachments.blocked} className="ep-primary" onClick={()=>void c.run('submit')}>Submit for review</button>}</>}>
 {c.error&&<div className="ep-notice" role="alert">{c.error}</div>}{item.feedback&&<p>{item.feedback}</p>}
 {d.test&&p==='doctors'?<p className="ep-notice">TEST · Use fictional details only. No emails, appointments or live changes. EMS can return or decline this request.</p>:<p>Do not include patient details. WELMITY reviews submissions separately from verification and publication.</p>}
 {step===1&&<><p className="ep-status">Step 1 · Enter or update information</p>{p==='profile'&&d.current&&<details><summary>Compare with current information</summary><Facts row={d.current}/></details>}
 {p==='doctors'&&!change&&<p>{values.doctor?item.selected||values.subject||'Existing doctor selected':'Enter a new doctor below, or close and search the directory first.'} {values.doctor&&!d.test&&<button type="button" onClick={()=>c.change({doctor:'',subject:''})}>Use a new doctor</button>}</p>}
 {change&&<><h3>Record when selected</h3><Facts row={item.baseline}/><h3>Proposed change</h3>
 <p>{change==='Schedule change'?'Specify the window to add, replace or stop. Include weekday, times, time zone, consultation mode, duration, end date and any exceptions.':'Describe the change to designation, department, appointment dates or status. Confirmation still requires both parties or an authorized EMS exception.'}</p>
 <div className="ep-stack">{['effective_date','proposal','reason'].map(k=><label key={k}>{label(k)} *{k==='effective_date'?<input type="date" value={values[k]||''} onChange={e=>c.change({[k]:e.target.value})}/>:<textarea rows={4} maxLength={k==='proposal'?2000:500} value={values[k]||''} onChange={e=>c.change({[k]:e.target.value})}/>}</label>)}</div></>}
 <form onSubmit={e=>{e.preventDefault();next()}}><fieldset disabled={c.busy} className="ep-stack"><div className="ep-fields">{(change?[]:forms[p]).map((k,i)=>{
  if(k==='doctor'||d.test&&p==='doctors'&&k==='professional_email'||values.doctor&&['new_doctor_name','professional_email'].includes(k))return null;
  const long=['description','message','schedule','responsibility'].includes(k),optional=['branch_name','website','renewal_date','state','hospital_type'].includes(k);
  return <div key={k} className={long||p==='contact'||k==='authority'?'ep-full':''}>
   {p==='registration'&&[0,3,12].includes(i)&&<h3>{i===0?'Representative':i===3?'Hospital & branch':'Authority'}</h3>}
   <label>{hints[k]||label(k)}{optional?'':' *'}{k==='authority'?<input type="checkbox" required checked={values[k]==='Confirmed'} onChange={e=>c.change({[k]:e.target.checked?'Confirmed':''})}/>:long?<textarea rows={5} required={!optional} value={values[k]??''} onChange={e=>c.change({[k]:e.target.value})}/>:<input type={k==='renewal_date'?'date':k.endsWith('email')?'email':'text'} required={!optional} value={values[k]??''} onChange={e=>c.change({[k]:k==='country'?e.target.value.toUpperCase():e.target.value})}/>}</label></div>
 })}</div>
 {p==='files'&&<label>PDF · up to 512 KiB<input type="file" required={!file} accept="application/pdf" onChange={e=>c.change({},e.target.files?.[0])}/>{file?.name}</label>}
  {p==='contact'&&<Attachments c={c}/>}</fieldset></form></>}
  {step===2&&<div className="ep-stack">{change&&<><h3>Record when selected</h3><Facts row={item.baseline}/></>}<p className="ep-status">Step 2 · Review proposed information</p><Facts row={values}/>{p==='contact'&&<p>{c.attachments.batch.files.length} supporting file(s) attached.</p>}</div>}
  {step===3&&<div className="ep-stack"><p className="ep-status">Step 3 · Submit for WELMITY review</p><p>Review the information above, then select Submit for review. Submission does not approve, verify or publish the information.</p>{item.feedback&&<div className="ep-notice">Sender-visible feedback from WELMITY will be shared with your hospital representatives.</div>}</div>}
 </Modal>;
}
function Pager({c,more,size=25}:{c:Portal;more:boolean;size?:number}){
 const key=size===25&&c.data?.scope?'requestsOffset':'offset',offset=c.query[key]||0;
 return <div className="ep-tools">{offset>0&&<button onClick={()=>c.go(c.active,{...c.query,[key]:Math.max(0,offset-size)})}>Previous</button>}<small>Page {1+Math.floor(offset/size)}</small>{more&&offset+size<=10000&&<button onClick={()=>c.go(c.active,{...c.query,[key]:offset+size})}>Next</button>}</div>;
}
function Doctors({c}:Props){
 const d=c.data!, rows:Row[]=d.affiliations||[], hours=c.active==='schedules', register=c.active==='doctors', edit=canEdit('doctors',d.scope);
 const kind=hours?'Schedule change':'Affiliation change';
 return <Card title={hours?'Consultation schedules':register?'Branch doctor register':d.test?'TEST affiliations':'Confirmed affiliations'} action={edit&&<button onClick={()=>c.go('invite')}>Invite doctors</button>}>
  <p>{d.test?(hours?'TEST · Current and upcoming EMS schedules for planning only. No bookings.':'TEST · Current EMS practice links only. No professional verification, booking or publication.'):hours?'Active weekly windows and dated exceptions in local time. These are not bookable slots.':'Confirmed relationships at this branch only. A confirmed relationship does not imply public listing.'}</p>
  <form className="ep-tools" key={c.active+String(c.query.doctorFilter||'')} onSubmit={e=>{e.preventDefault();void c.go(c.active,{doctorFilter:new FormData(e.currentTarget).get('term')})}}>
   <input name="term" type="search" aria-label="Search branch doctors" placeholder="Name, role or department" maxLength={100} defaultValue={c.query.doctorFilter}/><button>Search</button><button type="button" onClick={()=>c.go(c.active,{})}>Clear</button>
  </form>
  {!rows.length&&<p>{d.test?'No matching TEST affiliations. Check the search terms or ask the Owner to save a current TEST affiliation in EMS for this branch.':'No confirmed affiliations found. Check the branch and search terms.'}{edit&&!d.test?' To add a doctor, request an invitation.':''}</p>}
  <div className="ep-grid">{rows.map(x=><article className="ep-stack" key={x.affiliation_id}>
   <h3>{x.name}</h3><div>{[x.designation,x.department].filter(Boolean).join(' · ')}</div>
   <div><Badge>{d.test?`TEST · ${x.reference}`:x.professionally_eligible?'Eligible for consultations':'Not currently eligible'}</Badge></div>
   <small>{d.test?x.upcoming?'Upcoming practice affiliation':'Practice affiliation':'Confirmed'} · {x.starts_on||'Start not recorded'} – {x.expires_on||'Open ended'}</small>
   {hours&&<><div style={{whiteSpace:'pre-line'}}>{x.consultation_hours||(d.test?'No current TEST windows. Save a window for this affiliation version in EMS.':'No active consultation windows.')}</div>{x.more_hours&&<p>Showing the first 40 windows. Contact WELMITY to review the full schedule.</p>}</>}
   <div className="ep-tools">{register?['affiliations','schedules'].map(id=><button key={id} onClick={()=>c.go(id,{doctorFilter:x.name})}>{id==='schedules'?'View schedule':'View affiliation'}</button>):edit&&(!hours||(d.test||x.professionally_eligible)&&!x.more_hours)&&<button className="ep-primary" onClick={()=>c.start({baseline:x,payload:{change_type:kind,affiliation_id:x.affiliation_id,record_version:x.record_version,subject:`${kind} · ${x.name}`}})}>Request {kind.toLowerCase()}</button>}</div>
  </article>)}</div><Pager c={c} size={40} more={rows.length===40}/>
  <p>{d.test?'TEST · Practice requests appear below. These records never change live data.':'Requests appear below. WELMITY reviews them before making any changes in Doctor Management.'}</p>
 </Card>;
}
function Register({c}:Props){
 const d=c.data!,p=d.page,a=c.active,g=d.scope,rows:Row[]=d.requests||[],editable=canEdit(p,g)&&a!=='history';
 const cards=Object.values(rows.reduce<Record<string,Row[]>>((all,x)=>{(all[x.id]??=[]).push(x);return all},{})).map(history=>history.sort((x,y)=>Number(y.rev||0)-Number(x.rev||0))).map(history=>({latest:history[0],history}));
 const existing=p==='doctors'&&(d.test||a!=='invite')||['profile','registration'].includes(p)&&rows.some(x=>['Draft','Submitted','Correction'].includes(x.state));
 const actions=a==='actions',updates=a==='notifications';
 return <Card title={actions?'Outstanding actions & submissions':updates?'Latest request updates':p==='contact'?'Communication register':'My submissions'} action={editable&&!existing&&<button className="ep-primary" onClick={()=>c.start()}>{create[p]}</button>}>
 {g&&<form className="ep-tools" onSubmit={e=>{e.preventDefault();const form=new FormData(e.currentTarget);void c.go(a,{filter:form.get('filter'),status:form.get('status')})}}>
 <input aria-label="Search requests" type="search" maxLength={100} name="filter" defaultValue={c.query.filter} placeholder="Search requests and feedback"/><select aria-label="Request status" name="status" defaultValue={c.query.status}><option value="">All statuses</option>{['Draft','Submitted','Correction','Approved','Declined'].map(s=><option key={s} value={s}>{statusLabel(s)}</option>)}</select><button>Apply</button><button type="button" onClick={()=>c.go(a,{})}>Clear</button></form>}
 {actions&&<p>Filter by Correction for returned submissions, or Draft to continue unfinished work.</p>}
 {updates&&<p>These are your request updates. Announcements and secure messaging are not yet available.</p>}
  {!cards.length&&<p>No matching submissions.</p>}
  {cards.map(({latest:x,history})=><details key={x.id} open={x.state==='Correction'}><summary><Badge>{d.test?'TEST · ':''}{statusLabel(x.state)}</Badge> {display(x.payload?.subject||x.payload?.document_title||area(x.area))} · {stamp(x.happened)} · {x.rev?'Revision '+x.rev:history.length+' updates'}</summary>
  {x.feedback&&<p className="ep-notice">{x.feedback}</p>}{x.payload&&<Facts row={x.payload}/>}{x.baseline&&<><h3>Information when proposed</h3><Facts row={x.baseline}/></>}
  <div className="ep-tools">{x.payload&&d.test&&p==='doctors'&&!x.payload.ems_link?<small>TEST · Historical practice request · Read only</small>:x.payload&&editable&&['Correction','Draft'].includes(x.state)&&<button onClick={()=>c.start(x)}>{x.state==='Draft'?'Continue draft':'Resume correction'}</button>}
  {x.payload&&g&&<button onClick={()=>c.history(x.id,x.rev)}>View revision history</button>}
  {p==='contact'&&<Evidence send={externalFiles(d)} ticket={x.id} rev={x.rev}/>}
  {!x.payload&&<button onClick={()=>c.go(x.area==='doctors'&&g.rights.includes('invite')?'invite':x.area,{status:x.state})}>Open register</button>}
  {p==='files'&&x.file_revision&&[true,false].map(preview=><button key={String(preview)} onClick={()=>c.run('file',{id:x.id,rev:x.file_revision,preview})}>{preview?'Preview':'Download'} PDF</button>)}</div></details>)}
  <Pager c={c} more={cards.length===25}/>
 {c.timeline&&<Modal title={d.test?'TEST · Request history':'Request history · latest 20 updates'} close={()=>c.historyRows(null)}>{c.timeline.map((x,i)=><div key={i}><Timeline items={[{title:statusLabel(x.state),date:x.happened,note:x.feedback}]}/>{p==='contact'&&<Evidence send={externalFiles(d)} ticket={c.historyId} rev={x.rev}/>}</div>)}</Modal>}
 </Card>;
}
export default function Workspace({c}:Props){
 const d=c.data!,p=d.page,g=d.scope,id=c.active,members:Row[]=d.members||[];
 if(p==='account')return <Account c={c}/>;
 return <div className="ep-stack">
 {['profile','partnership','groups'].includes(id)&&<Identity d={d}/>}
 {id==='partnership'&&<Card title="Partnership status"><Facts row={{partnership:d.overview?.partnership,listing:d.overview?.listing}}/>{g.rights.includes('contracts')&&<button onClick={()=>c.go('contracts')}>Executed agreements</button>}</Card>}
 {id==='profile'&&<Card title="Current hospital record"><small>Proposals below do not change this record until approved. Public release is separate.</small>{d.current?<div className="ep-grid">{[['Hospital identity','name','branch_name','hospital_type'],['Location','address','city','state','country'],['About the hospital','website','description']].map(([h,...keys])=><div key={h}><h3>{h}</h3><Facts row={d.current} keys={keys}/></div>)}</div>:<p>Current profile unavailable.</p>}</Card>}
 {id==='preview'&&<Card title="Current public version">{d.published?<Facts row={d.published}/>:<p>No released profile.</p>}</Card>}
 {p==='groups'&&<><Card title="Authorized locations"><div className="ep-tools">{d.scopes.map((s:Row)=><button key={s.id} onClick={()=>c.switchTo(s.id)}>{nameOf(s)}</button>)}</div><p>Branch access requires a separate membership.</p></Card><Card title="Organization relationships"><Table headers={['Name','Type','Country','Relationship']} rows={(d.links||[]).map((x:Row)=>[x.name,x.kind,x.country,x.role])}/></Card></>}
 {['clinical','capacity','international'].includes(p)&&<Card title="Hospital information">{!d.details||Array.isArray(d.details)&&!d.details.length?<p>No details available.</p>:(Array.isArray(d.details)?d.details:[d.details]).map((x:Row,i:number)=><Facts key={i} row={x}/>)}</Card>}
 {p==='credentials'&&<Card title="Credential register"><Table headers={['Type','Category','Issuer','Status','Expiration','Renewal']} rows={(d.credentials||[]).map((x:Row)=>[x.kind,x.category,x.issuer,<Badge>{x.status}</Badge>,stamp(x.expires_on),x.alert])}/><Pager c={c} size={40} more={d.credentials?.length===40}/></Card>}
 {p==='doctors'&&id!=='invite'&&<Doctors c={c}/>}
 {id==='invite'&&<Card title={d.test?'TEST · Simulate an invitation':'Find an eligible doctor'}><form className="ep-tools" onSubmit={e=>{e.preventDefault();void c.go(id,{q:new FormData(e.currentTarget).get('doctor')})}}><input name="doctor" aria-label="Doctor name" defaultValue={c.query.q} placeholder="At least three letters" required minLength={3}/><button>Search</button></form>{d.test?<p>Choose a TEST doctor linked to this branch in EMS. No email or message is sent.</p>:<p>Select a published doctor or use Request invitation below for a new doctor. Only WELMITY can release the email. Neither registration nor affiliation is automatic.</p>}{(d.test||c.query.q)&&!d.matches?.length&&<p>{d.test?'No matching EMS practice links at this branch.':'No eligible matches.'}</p>}{d.matches?.map((x:Row)=><button key={x.slug} onClick={()=>c.start({selected:x.name,payload:{doctor:x.slug}})}>{d.test?'TEST · ':''}{x.name} · {x.city}</button>)}{d.test&&<Pager c={c} size={40} more={d.matches?.length===40}/>}</Card>}
 {p==='users'&&<Card title="Active memberships"><p>Requests require WELMITY approval and do not grant permissions directly.</p><Table headers={['Registered email','Permissions','Expires']} rows={members.map(x=>[x.email,x.rights.map((k:string)=>rights[k]||label(k)).join(', '),stamp(x.expires_at)])}/><Pager c={c} size={40} more={members.length===40}/></Card>}
 {p==='files'&&<p>Private PDF submissions only. Photo management is not yet available.</p>}
 {(p==='contracts'||p==='files'&&g.rights.includes('contracts'))&&<Card title="Executed agreements"><Table headers={['Agreement','Type','Effective','Expires','Renewal','Status','Terms']} rows={(d.agreements||[]).map((x:Row)=>[display(x.reference),x.agreement_type,stamp(x.effective),stamp(x.expires),stamp(x.renewal),x.alert||x.phase,g.rights.includes('files')?<button onClick={()=>c.run('agreement',{page:'contracts',reference:x.reference,rev:x.revision})}>Review text</button>:'Restricted'])}/>{p==='contracts'&&<Pager c={c} size={30} more={d.agreements?.length===30}/>}</Card>}
 {['manager','contact'].includes(id)&&<Managers d={d} go={c.go}/>}
 {p==='contact'&&<p>Requests are routed by WELMITY. Do not share patient information. Secure messaging is not active.</p>}
 {p==='reports'&&<Card title="My activity"><p>Operational statistics are not yet available.</p>{activity(d.activity)}</Card>}
 {id!=='manager'&&id!=='partnership'&&(forms[p]||['dashboard','reports'].includes(p))&&<Register c={c}/>}
 {c.draft&&canEdit(p,g)&&<Composer c={c}/>}
 </div>;
}