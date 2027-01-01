'use client';
import {useEffect,useState} from 'react';
import {moduleHref,partnerPages} from './command-navigation';
import useSafeRefresh from './use-safe-refresh';
import './partner-desk.css';
import {label,permissions} from '@/lib/partner';
import {sections} from '@/lib/institution';
import {Evidence,type Send} from '@/components/portal/support-files';
import {Modal} from '@/components/portal/ui';
type Row=Record<string,any>;
type Request=(path?:string,body?:Record<string,unknown>,signal?:AbortSignal)=>Promise<unknown>;
const show=(v:any):string=>v==null?'—':Array.isArray(v)?v.map(show).join(', '):typeof v==='object'?Object.entries(v).map(([k,x])=>label(k)+': '+show(x)).join(' · '):String(v);
const requestCategory=(v:string)=>label(String(v||'request').replace(/^Hospital:/,''));
function Comparison({now,before}:{now:Row;before?:Row}){const keys=Object.keys(now).filter(k=>!['ref','ems_link','affiliation_id','record_version','site'].includes(k)),changed=keys.filter(k=>JSON.stringify(now[k])!==JSON.stringify(before?.[k])),same=keys.filter(k=>!changed.includes(k));const table=(keys: string[])=><table style={{width:'100%',tableLayout:'fixed',overflowWrap:'anywhere'}}><thead><tr><th>Field</th><th>Previous</th><th>New</th></tr></thead><tbody>{keys.map(k=><tr key={k}><td>{label(k)}</td><td>{show(before?.[k])}</td><td>{show(now[k])}</td></tr>)}</tbody></table>;return <>{changed.length?table(changed):<p>No changed fields in this revision.</p>}{same.length>0&&<details><summary>Show unchanged fields ({same.length})</summary>{table(same)}</details>}</>}
const stamp=(v:string)=>new Date(v).toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'short'});
const roles:Record<string,string[]>={'Profile editor':['profile','propose'],'User coordinator':['users','manage'],'Document coordinator':['files','upload'],'Doctor coordinator':['doctors','invite'],'Reporting viewer':['reports']};
type RequestGroup={key:string;name:string;branch:string;rows:Row[]};
function groupRequests(rows:Row[]):RequestGroup[]{const groups:Record<string,RequestGroup>={};for(const x of rows){const key=String(x.site||x.name||x.branch_name||x.email||x.id);const group=groups[key]??(groups[key]={key,name:String(x.name||'Hospital request'),branch:String(x.branch_name||'All branches'),rows:[]});group.rows.push(x)}return Object.values(groups).map(g=>({...g,rows:g.rows.sort((a,b)=>String(b.happened).localeCompare(String(a.happened)))}))}
export default function PartnerDesk({request,page,denied}:{request:Request;page:string;denied:()=>void}){
 const users=page==='partner-users',home=page==='partner-connect',comms=page==='partner-communications';
 const initial=users?'register':home?'dashboard':comms?'communications':'requests';
 const [data,set]=useState<Row>({}),[scope,select]=useState<Row>({}),[rights,grant]=useState<string[]>([]),[member,choose]=useState<Row>({}),[email,address]=useState(''),[reason,explain]=useState(''),[distinct,check]=useState(false),[busy,wait]=useState(false),[msg,note]=useState(''),[q,search]=useState(''),[filter,filterBy]=useState(comms?'':'Submitted'),[offset,move]=useState(0);
 const [last,remember]=useState<Row>({op:initial,filter:comms?'':'Submitted'});
 const [section,category]=useState(''),[hospital,branch]=useState('');
 const row=data.item,test=scope.test||member.test,oldPractice=data.test&&row?.area==='doctors'&&!row.payload?.ems_link;
  const requestGroups=groupRequests(data.rows??[]);
 const read=(params:Row,signal?:AbortSignal)=>request('',{action:'partner-desk',...params},signal) as Promise<Row>;
 const evidence:Send=(params,signal)=>read({...params,op:'supportFile'},signal);
 async function retention(apply=false){
  if(busy||apply&&!confirm('Quarantine up to 25 eligible draft-only registrations older than 30 days? No Drive content will be deleted.'))return;
  wait(true);try{const r=await read({op:apply?'retentionApply':'retentionReview'});note(r.held?'Retention rules or holds require separate review.':`${r.count} draft-only attachments ${apply?'quarantined':'eligible for quarantine'}.`)}catch(e){failure(e)}finally{wait(false)}
 }
 function failure(e:unknown){
  if([401,403].includes((e as Row)?.status)){set({});choose({});select({});denied()}
  note(e instanceof Error?e.message:'Request failed. Reload before retrying.');
 }
 useEffect(()=>{
  const ac=new AbortController();wait(true);
  read({op:initial,filter:comms?'':'Submitted'},ac.signal).then(r=>{if(!ac.signal.aborted)set(r)}).catch(e=>{if(!ac.signal.aborted)failure(e)}).finally(()=>{if(!ac.signal.aborted)wait(false)});
  return ()=>ac.abort();
 },[page]);
 const editing=!!(row||scope.site||scope.organization||member.id||data.key||reason||email||distinct);
 useSafeRefresh(async(ok,signal)=>{
  try{const r=await read(last,signal);if(ok())set(r)}catch(e){if(ok()&&[401,403].includes((e as Row)?.status))failure(e);else throw e}
 },!busy&&!editing&&!data.done&&last.op!=='queue','partner:'+page,60000);
 async function call(op:string,extra:Row={}){
  if(busy)return;
  const write=['grant','testGrant','change','gate','decide','rotate','invite','removeMobile','signout'].includes(op);
  if(write&&reason.trim().length<4){note('Enter an audit reason of at least four characters.');return}
  if(write&&!confirm(`Confirm ${op} ${extra.state??''} for ${extra.email||member.email||data.email||extra.site||extra.id}?`))return;
  wait(true);note('');
  try{
   const params={op,q,filter,...(op==='requests'?{hospital,section}:{}),...extra};
   const r=await read(write?{...params,reason,distinct}:params);
   if(op==='evidence'){
    const bytes=Uint8Array.from(atob(r.data),x=>x.charCodeAt(0));
    const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
    if(digest!==r.digest)throw Error('Version integrity mismatch.');
    const link=document.createElement('a');link.href=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));link.download='unreviewed-submission.pdf';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);return;
   }
   set(write?{...r,done:true}:r);check(false);choose({});address('');grant([]);explain('');move(extra.offset??0);
   select(op==='scope'?extra.practice?{site:r.testSite,test:true}:{site:extra.site,organization:extra.organization,test:!!extra.site&&r.testSite===extra.site}:{});
   if(extra.practice&&!r.testSite)note('The designated synthetic hospital is unavailable. No grant issued.');
   if(!write)remember(params);
   if(write)note(r.sent?'Invitation accepted by the email service. Delivery not verified.':r.intake?'Accepted for intake: '+r.intake:'Recorded. Return to the register to refresh.');
  }catch(e){failure(e)}finally{wait(false)}
 }
 const decision=(state:string)=>call('decide',{state,id:row.id,rev:row.rev});
 const list=(offset=0)=>call(initial,{offset});
 const edit=(m:Row)=>{choose(m);grant(m.rights);address(m.email);explain('');note('')};
 const activity=<section><h2>Recent activity</h2>{!data.events?.length&&<p>No activity recorded.</p>}{data.events?.map((x:Row,i:number)=><details key={i}><summary>{x.test?'TEST · ':''}{x.operation} · {x.actor} · {stamp(x.at_time)}</summary>{x.scope} {show(x.detail)}</details>)}</section>;
 return <div className="pd" data-welmity-editing={editing?'true':'false'}>
 <header><small>HOSPITAL MANAGEMENT / OWNER</small><h1>{partnerPages[page]}</h1><nav>{Object.entries(partnerPages).map(([id,name])=><a key={id} aria-current={page===id?'page':undefined} href={moduleHref(id)}>{name}</a>)}</nav></header>
 <p role="status">{busy?'Retrieving records…':msg}</p>
 <fieldset disabled={busy}>
 {home?<>{'accounts' in data&&<><div className="pd-grid">{Object.entries({'Portal accounts':data.accounts,'Activated':data.activated,'Eligible for access':data.live,'Pending requests':data.pending,'Test accounts':data.tests,'Practice requests':data.practicePending}).map(([k,v])=><article key={k}>{k}<strong>{String(v)}</strong></article>)}</div>
 <section><h2>Hospital applications</h2>{['Draft','Submitted','Correction','Approved','Declined'].map(k=><span key={k}>{k} · {data.applications?.[k]??0}</span>)}<h2>Operational memberships</h2>{['active','pending','suspended','expired','revoked'].map(k=><span key={k}>{label(k)} · {data.access?.[k]??0}</span>)}<p>Access eligibility includes invitations. Test accounts and practice requests are counted separately.</p></section>{activity}</>}<button onClick={()=>list()}>Refresh dashboard</button></>:<>
 <section className="pd-tools"><label>{users?'User, hospital or branch':'Email, site or request type'}<input type="search" maxLength={100} value={q} onChange={e=>search(e.target.value)}/></label>
 {!users&&<label>Status<select value={filter} onChange={e=>filterBy(e.target.value)}>{['Submitted','Correction','Approved','Declined',''].map(k=><option key={k} value={k}>{k||'All non-draft'}</option>)}</select></label>}
 {initial==='requests'&&<><label>Hospital or branch<input value={hospital} onChange={e=>branch(e.target.value)}/></label><label>Category & section<select value={section} onChange={e=>category(e.target.value)}><option value="">All requests</option>{['registration','profile','doctors','users','files','contact'].map(k=><option key={k}>{k}</option>)}{Object.entries(sections).filter(([k])=>k!=='preview').map(([k,v])=><option key={k} value={'Hospital:'+k}>{v}</option>)}</select></label><b>{data.pending??'—'} pending</b></>}
 <button onClick={()=>list()}>{users?'Search register':'Find requests'}</button>
 {!comms&&<button onClick={()=>call('scope')}>Find access scopes</button>}
 {users&&<button className="pd-go" onClick={()=>call('scope',{q:'',practice:true})}>Create test user</button>}
 {comms&&<><button onClick={()=>call('queue')}>Authentication delivery status</button><button onClick={()=>retention()}>Review stale draft files</button><button onClick={()=>retention(true)}>Quarantine stale draft files</button></>}</section>
 {comms&&<p>Portal contact requests and approved doctor invitations only. Record feedback on the request. No direct chat or bulk messaging.</p>}
 {data.key&&<aside>Share once via a separate secure channel with the verified recipient. Activate with First-time user at /login. <code>{data.key}</code><button onClick={()=>set({done:true})}>Clear key</button></aside>}
 {data.done&&<button onClick={()=>list()}>Return to {users?'register':'requests'}</button>}
 {data.waControl&&<section><h2>WhatsApp authentication · {data.waControl}</h2><p>Provider: {data.waProvider} · Shared limits apply. Acceptance is not delivery.</p>{data.waHistory?.map((x:Row,i:number)=><p key={i}>{stamp(x.created)} · {x.purpose} · {x.outcome} {x.error_code&&`Twilio ${x.error_code}`}</p>)}</section>}
  {('register' in data||('rows' in data&&!data.waControl))&&!member.id&&<section className="pd-register"><div className="pd-section-head"><div><small className="pd-kicker">AUTHORIZED REGISTER</small><h2>{users?'Users by hospital and branch':comms?'Hospital communications':'Hospital applications and requests'}</h2><p>{users?'Select a person to review role, scope, status and expiry.':comms?'Requests and support interactions only; secure messaging is not active.':'Select a hospital entry to review its request history and permitted decision actions.'}</p></div></div>
 {!(data.register??data.rows)?.length&&<p>No matching records.</p>}
  {users?(data.register??[]).map((x:Row)=><article className="pd-register-row" key={x.id}>{x.test&&<span className="pd-test">TEST · Practice account</span>}<div><button className="pd-record-title" onClick={()=>edit(x)}>{x.name}</button><small>{x.email}</small></div><div className="pd-row-meta"><span>{x.branch_name||'Organization access'}</span><span>{label(x.status)}</span><span>{x.eligible?'Eligible':'No current access'}</span><span>{x.expires_at?`Expires ${stamp(x.expires_at)}`:'No expiry recorded'}</span><b className={`pd-state pd-state-${String(x.status).toLowerCase()}`}>{x.activated?'Activated':'Awaiting activation'}</b></div></article>):requestGroups.sort((a,b)=>Number(b.rows.some(x=>['Submitted','Correction'].includes(x.state)))-Number(a.rows.some(x=>['Submitted','Correction'].includes(x.state)))).map(g=><article className="pd-hospital-card" key={g.key}><div className="pd-register-row"><div><strong className="pd-record-title">{g.name}</strong><small>{g.branch} · {g.rows.length} request{g.rows.length===1?'':'s'}</small></div><div className="pd-row-meta"><span>{g.rows.filter(x=>x.state==='Submitted').length} requiring action</span><span>{g.rows.filter(x=>x.state==='Correction').length} corrections</span><span>Latest {stamp(g.rows[0]?.happened)}</span></div></div><div className="pd-request-list">{g.rows.map((x:Row)=><div className="pd-request-item" key={x.id}><div><button className="pd-record-title" onClick={()=>call('detail',{id:x.id})}>{x.test&&<span className="pd-test">TEST</span>} {requestCategory(x.area)} <small>Request {x.id.slice(0,8)} · R{x.rev}</small></button><small>{x.email} · {stamp(x.happened)}</small></div><b className={`pd-state pd-state-${String(x.state).toLowerCase()}`}>{x.state}</b></div>)}</div></article>)}
 {offset>0&&<button onClick={()=>list(offset-25)}>Previous</button>}{(data.register??data.rows)?.length===25&&<button onClick={()=>list(offset+25)}>Next</button>}</section>}
 {!users&&data.events&&!data.waControl&&activity}
 {(row||member.id||data.sites||scope.site||scope.organization)&&<label>Reason · decision feedback is visible to the sender<textarea maxLength={500} value={reason} onChange={e=>explain(e.target.value)}/></label>}
  {row&&<Modal title={`${row.hospitalName||row.name||'Hospital request'} · ${row.payload?.change_type||requestCategory(row.area)}`} close={()=>set({...data,item:undefined,history:undefined})} footer={<div className="pd-modal-actions">{row.state==='Submitted'&&!oldPractice&&<>{!row.reviewer&&!(data.test&&row.area==='doctors')&&<button onClick={()=>decision('Review')}>Start review</button>}{(data.test?['Correction','Declined']:['Correction','Declined',...(data.test?[]:['Approved'])]).map(x=><button key={x} onClick={()=>decision(x)}>{x}</button>)}</>}{row.area==='doctors'&&!row.payload?.change_type&&row.state==='Approved'&&!data.test&&<button onClick={()=>call('invite',{id:row.id,rev:row.rev})}>Send invitation</button>}</div>}>
  {data.test&&row.area==='doctors'&&<section><h3>TEST · {row.payload?.subject}</h3><p>{oldPractice?'Historical TEST request · Read only':'EMS practice link only. Return for correction or decline. No invitation will be sent.'}</p>{row.baseline&&<p style={{whiteSpace:'pre-line'}}>{[row.baseline.name,row.baseline.designation,row.baseline.department,row.baseline.consultation_hours].filter(Boolean).join(' · ')}</p>}{row.state==='Submitted'&&!oldPractice&&<label>Feedback to practice user · at least 4 characters<textarea maxLength={500} value={reason} onChange={e=>explain(e.target.value)}/></label>}</section>}
  {!data.test&&row.area==='doctors'&&row.payload?.change_type&&<section><h3>Record when proposed · {row.baseline?.name}</h3><p>{[row.baseline?.designation,row.baseline?.department,row.baseline?.starts_on,row.baseline?.expires_on].filter(Boolean).join(' · ')}</p><p style={{whiteSpace:'pre-line'}}>{row.baseline?.consultation_hours}</p><p>Apply approved changes separately in Doctor Management → {row.payload.change_type==='Schedule change'?'Consultation & Availability':'Hospital Affiliations'}. Check both parties’ evidence and current eligibility. Approval here does not confirm an affiliation or activate hours.</p><label>Decision feedback to sender<textarea maxLength={500} value={reason} onChange={e=>explain(e.target.value)}/></label></section>}
  <div className="pd-modal-summary"><h3>{data.test?'TEST · ':''}{row.hospitalName||row.name||'Hospital request'}</h3><div className="pd-row-meta"><span>{row.branch_name||'All branches'}</span><span>{row.hospital_reference||row.hospital_id||'Hospital reference unavailable'}</span><b className={`pd-state pd-state-${String(row.state).toLowerCase()}`}>{label(row.state)}</b></div><p>{data.email}</p></div><details><summary>Technical details</summary><p>Request {row.id} · Revision {row.rev} · Area {row.area}</p></details>{row.feedback&&<div className="pd-feedback"><strong>Decision feedback</strong><p>{row.feedback}</p></div>}<Comparison now={row.payload} before={row.baseline||data.history?.[1]?.payload}/>
 {(row.area==='contact'||row.area.startsWith('Hospital:'))&&<Evidence send={evidence} ticket={row.id} rev={row.rev}/>}
 {data.preview?.map((x:Row)=><p key={x.slug}>{x.resume?'Exact match · reuse '+x.resume:x.candidate?'Possible duplicate. Review the existing register first.':'No matching registration found.'}{x.candidate&&!x.resume&&<label><input type="checkbox" checked={distinct} onChange={e=>check(e.target.checked)}/>Confirmed distinct branch</label>}</p>)}
 {data.test?<p>Practice only. Return for correction or decline. No approval or downstream action.</p>:<p>Approval accepts a request for processing, not verification or publication. Registration reuses or creates an intake draft. Apply all other approved changes separately in the authoritative EMS workspace.</p>}
  {row.state==='Submitted'&&row.area.startsWith('Hospital:')&&<aside>{data.test?'Practice only · no Register changes.':'Approval applies supported Register fields. Branch intake, legal corrections and existing contact edits require separate Register reconciliation.'}{row.area==='Hospital:representatives'&&<label><input type="checkbox" checked={distinct} onChange={e=>check(e.target.checked)}/>Business directory entry checked and authorized</label>}</aside>}
  {data.history.map((x:Row,i:number)=><details key={x.rev}><summary>R{x.rev} · {x.state} · {x.reviewer||data.email} · {stamp(x.happened)}</summary><p>{x.feedback}</p><Comparison now={x.payload} before={data.history[i+1]?.payload}/>{(row.area==='contact'||row.area.startsWith('Hospital:'))&&<Evidence send={evidence} ticket={x.id} rev={x.rev}/>}{row.area==='files'&&x.state==='Submitted'&&<button onClick={()=>call('evidence',{id:x.id,rev:x.rev})}>Download unreviewed PDF</button>}</details>)}
  </Modal>}
 {last.op==='scope'&&!scope.site&&!scope.organization&&<section><h2>Access scopes</h2>
 <p>Search by hospital, branch or organization above. Only registered genuine sites can enable operational access.</p>
 {data.sites?.map((s:Row)=><article key={s.site}><strong>{s.name} · {s.branch_name}</strong> {s.registration} · {s.provenance} · {s.portal}
 {s.provenance==='genuine'&&<>{['enabled','suspended','revoked'].map(state=><button key={state} disabled={s.portal==='revoked'||s.portal===state||(state==='enabled'&&s.registration!=='registered')} onClick={()=>call('gate',{site:s.site,rev:s.revision,state})}>{state==='revoked'?'Revoke permanently':state}</button>)}
 {users&&s.portal==='enabled'&&s.registration==='registered'&&<button onClick={()=>call('scope',{site:s.site})}>Assign branch</button>}</>}
 {users&&s.site===data.testSite&&<button onClick={()=>call('scope',{practice:true})}>Create test user</button>}</article>)}
 {data.organizations?.map((o:Row)=><article key={o.id}>{o.kind} · {o.name} {users&&<button onClick={()=>call('scope',{organization:o.id})}>Assign organization</button>}</article>)}
 {!users&&<a href={moduleHref('partner-users')}>Manage individual access →</a>}</section>}
 {users&&(member.id||scope.site||scope.organization)&&<section><h2>{test?'TEST · Synthetic hospital':member.id?'Manage membership':'Provision individual access'}</h2>
 <p>{member.name||scope.site||scope.organization} {member.branch_name}</p>
 {test?<aside>Seven days only. Use a dedicated, accessible mailbox. Real authentication and OTP costs apply. Synthetic dashboard, profile proposals, TEST doctor requests, contact requests and account settings only. No genuine hospital access or publication. Suspension ends access without renewal.</aside>:<p>Individual grants last 180 days. Organization access never includes branches. For an existing user, grant another scope with the same independently verified address.</p>}
 {member.id&&<p>{member.email} · {member.status} · expires {stamp(member.expires_at)} · {member.activated?`Activated ${stamp(member.activated)} · password set ${stamp(member.changed)}`:'Activation pending'} · {member.sessions} live sessions · {member.mobile?`${member.mobile} · ${member.verified?'verified':'unverified'}`:'No mobile'}</p>}
 {!member.id&&<label>{test?'Dedicated test mailbox':'Independently verified work email'}<input type="email" autoComplete="off" maxLength={254} value={email} onChange={e=>address(e.target.value)}/></label>}
 {!test&&member.status!=='revoked'&&<><h3>Role presets</h3><p>Choose a starting set, then adjust individual rights. Executed text requires contracts and files.</p>
 {Object.entries(roles).map(([name,keys])=><button key={name} onClick={()=>grant(keys)}>{name}</button>)}
 <div className="pd-rights">{permissions.map(k=><label key={k}><input type="checkbox" checked={rights.includes(k)} onChange={e=>grant(e.target.checked?[...rights,k]:rights.filter(x=>x!==k))}/>{label(k)}</label>)}</div></>}
 {member.id?member.status!=='revoked'&&<>{(test?['suspended','revoked']:['active','suspended','revoked']).map(state=><button key={state} disabled={state==='suspended'&&member.status==='suspended'} onClick={()=>call('change',{id:member.id,rev:member.revision,state,rights})}>{state==='active'?'Update / reinstate / renew':state==='suspended'?'Suspend':'Revoke permanently'}</button>)}
 <p>All scopes: reset removes password and mobile and requires activation with a new key. Removing a mobile also ends sessions. Never enter passwords or codes in the reason.</p>
 <button onClick={()=>call('rotate',{id:member.id,rev:member.revision})}>{member.activated?'Reset credentials':'Replace invitation key'}</button>
 <button onClick={()=>call('signout',{id:member.id,rev:member.revision})}>Revoke sessions</button>
 {member.mobile&&<button onClick={()=>call('removeMobile',{id:member.id,rev:member.revision,mobile:member.mobile})}>Remove mobile</button>}</>:
 <button className="pd-go" disabled={!email.trim()} onClick={()=>call(test?'testGrant':'grant',{...scope,email,rights})}>{test?'Issue test access key':'Provision individual access'}</button>}
 <button onClick={()=>list()}>Back to register</button></section>}
 </>}
 </fieldset></div>
}
