'use client';
import {changed} from './use-safe-refresh';
import Link from 'next/link';
import OperationalPolicy from './operational-policy';
import {RegisterAuthority,useRegisterActions} from './register-authority';
import {allowedPage as allowsSummaryPage,summaryPages} from '../../lib/admin/page-policy';
import AdministrationOverview from './administration-overview';
import OrganizationWorkspace from './organization-workspace';
import {usePathname} from 'next/navigation';
import {securityItems} from './command-navigation';
// WELMITY safe background synchronization
import useSafeRefresh from './use-safe-refresh';
import {pauseLeadReuse} from './lead-cache';
import {useEffect,useState,useRef,type FormEvent,type ReactNode} from 'react';
import {modules,permissions,registers} from '../../lib/admin/modules';
import CountryPhoneInput from '../../components/country-phone-input';
import OtpLoginForm from './otp-login-form';
import CmsEditor from './cms-editor';
import ClinicalDesk from './clinical-desk';
import SearchDesk from './search-desk';
import TranslationDesk from './translation-desk';

import HospitalDesk from './hospital-desk';
import DoctorDesk from './doctor-desk';
import DoctorOperations from './doctor-operations';
import loadOutreach from 'next/dynamic';
const Outreach=loadOutreach(()=>import('./hospital-outreach'));
const PartnerDesk=loadOutreach(()=>import('./partner-desk'));
const DoctorAdministration=loadOutreach(()=>import('./doctor-administration'));
import {partnerPages,doctorPortalPages} from './command-navigation';
const Partnerships=loadOutreach(()=>import('./hospital-partnerships'));
const Agreements=loadOutreach(()=>import('./agreement-desk'));
import DoctorWorkspace from './doctor-workspace';
import {orgAllows} from '../../lib/admin/org-grants';
import {organizationPages} from '../../lib/admin/organization-pages';
import StaffForm from './staff-form';
import PasswordField from '../../components/password-field';
import PasswordForm from '../../components/password-form';
import {register as orgRegister} from '../../lib/admin/organization';
import StaffRegister from './staff-register-authoritative';
import PermissionMatrix from './permission-matrix';
import EmployeeAccess from './employee-access';
import TestPortalWorkspace from './test-portal-workspace';
import OperationsWorkspace from './operations-workspace';
import {isOperationsModule} from '../../lib/admin/operations-fields';
import PricingWorkspace from './pricing-workspace';
import {isPricingModule} from '../../lib/admin/pricing-fields';
import {isDoctorModule} from '../../lib/admin/doctor-fields';
import {isHospitalModule} from '../../lib/admin/hospital-fields';
import './cms.css';
import './navigation.css';
import CommandShell from './command-shell';
import CommandHome from './command-home';
import Leads,{CaseTable,CaseDetail} from './leads';
import {localTime} from './lead-draft';
import {LeadTransfer,CallRecord} from './lead-handoff';
import AmityCommand from './amity-command';
import {canRead,departments,departmentFor,canOpenDepartment} from './command-navigation';
import {isCommunicationWorkspace} from '../../lib/admin/communications-foundation';
import CommunicationsOverview from './communications-overview';
import WhatsAppDashboard from './whatsapp-dashboard';
import ContactDirectory from './contact-directory';
import DocumentWorkspace from './document-workspace';
import EmailWorkspace from './email-workspace';
import {clearMailSession} from './zoho-mail-cache';
import {clearLeadSession,bindLeadSession} from './lead-cache';
import {canWriteDirectory} from '../../lib/admin/contact-directory';
import {getWorkspaceCache,loadWorkspaceCache,workspaceCacheKey,clearWorkspaceCache,setWorkspaceCache} from './workspace-cache';
type Actor={ownerCard?:import('./owner-profile').OwnerCard;removalPages?:string[];emsRevision?:string;leadScope:string;id:string;email:string;display_name:string;role_name:string;is_owner:boolean;permissions:string[];must_change_password:boolean;document_read?:boolean;whatsapp_staff_read?:boolean;qa_account?:boolean};
type QueueCase={id:string;coordinator:string;version:string;stage:string;due_at:string|null;review_at:string|null;next_action:string|null;reviewable:boolean};
function CaseQueue({permissions}:{permissions:string[]}){
 const update=permissions.includes('cases.update'),stageAccess=update||permissions.includes('cases.stage'),closeAccess=update||permissions.includes('cases.close'),reviewAccess=update||permissions.includes('cases.review');
 const [fields,setFields]=useState<Record<string,string>>({});
 const [query,search]=useState(''),[stage,filter]=useState(''),[offset,go]=useState(0),[selected,select]=useState(''),[advanced,toggle]=useState(false);
 const dialog=useRef<HTMLDialogElement>(null);
 const [data,setData]=useState<{rows:QueueCase[];more:boolean;owners?:{id:string;display_name:string}[];history?:{case_id:string;previous_name:string|null;new_name:string;reason:string;created_at:string}[]}|null>(null);
 const [error,setError]=useState(''),[busy,setBusy]=useState(false),[revision,refresh]=useState(0);
 useEffect(()=>{
  const ac=new AbortController();
  setData(null);setFields({});setError('');select('');go(0);
  request('',{action:'leads',op:'case-queue'},ac.signal).then(v=>{if(!ac.signal.aborted)setData(v)}).catch(()=>{if(!ac.signal.aborted)setError('Case queue unavailable.')});
  return()=>ac.abort();
 },[revision]);
 async function change(row:QueueCase,op:string,fields:Record<string,unknown>={}){
  if(busy||!confirm(op==='case-review'?'Confirm that continued case coordination is necessary?':op==='case-reassign'?'Reassign only this case, leaving the lead unchanged?':`Change this case to ${fields.stage}? Closure is final.`))return;
  setBusy(true);setData(null);setFields({});select('');
  try{await request('',{action:'leads',op,id:row.id,version:row.version,confirm:true,...fields});refresh(n=>n+1)}
  catch(e){setError((e instanceof Error?e.message:'Change not confirmed.')+' Refresh to check current access and case status.')}
  finally{setBusy(false)}
 }
 const rows=(data?.rows??[]).map(r=>({id:r.id,title:r.id.slice(0,8).toUpperCase(),stage:r.stage,due:r.due_at,next:r.next_action,coordinator:data?.owners?.find(o=>o.id===r.coordinator)?.display_name})).filter(r=>(!stage||r.stage===stage)&&[r.title,r.stage,r.next,r.coordinator].join(' ').toLowerCase().includes(query.toLowerCase()));
 useEffect(()=>{if(selected&&dialog.current&&!dialog.current.open)dialog.current.showModal()},[selected]);
 return <section className="wa-panel">
  <form className="lead-controls" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);search(String(f.get('search')??'').trim());filter(String(f.get('stage')??''));go(0)}}><div className="lead-filter-bar"><label className="lead-search">Search cases<input name="search" placeholder="Case reference, coordinator or next action" maxLength={254}/></label><button>Apply filters</button><button type="button" aria-expanded={advanced} onClick={()=>toggle(x=>!x)}>{advanced?'Hide':'Show'} advanced filters</button></div><div hidden={!advanced}><label>Stage<select name="stage"><option value="">Any</option>{[...new Set(data?.rows.map(x=>x.stage))].map(s=><option key={s} value={s}>{pretty(s)}</option>)}</select></label></div></form>
  {error?<p role="alert">{error}</p>:!data?<p role="status">Loading cases…</p>:<CaseTable rows={rows.slice(offset,offset+25)} offset={offset} go={go} total={rows.length} open={id=>{const row=data.rows.find(r=>r.id===id);if(row){setFields({caseOwner:row.coordinator,caseStage:row.stage,caseNext:row.next_action??'',caseDue:localTime(row.due_at)});select(id)}}}/>}
  {data&&data.rows.filter(r=>r.id===selected).map(row=><dialog key={row.id} ref={dialog} className="lead-detail-modal" aria-label="Patient case" onClose={()=>{select('');setFields({})}}><div className="lead-modal-shell"><header className="lead-modal-header"><strong>Patient case</strong><button type="button" onClick={()=>dialog.current?.close()}>Close</button></header><article className="lead-body">
   <h2>Coordination · {row.id.slice(0,8).toUpperCase()}</h2>
   <CaseDetail stage={row.stage} owner={row.coordinator} next={row.next_action} due={row.due_at} owners={data.owners} busy={busy} stageAccess={stageAccess} closeAccess={closeAccess}
    bind={(stageAccess||closeAccess||!!data.owners)&&row.reviewable?k=>({value:fields[k]??'',onChange:e=>{const v=e.target.value;setFields(old=>({...old,[k]:v}))}}):undefined}
    commit={kind=>{if(!row.reviewable)return;if(kind==='reassign'){if(data.owners?.some(o=>o.id===fields.caseOwner))void change(row,'case-reassign',{coordinator:fields.caseOwner,reason:fields.caseReason});return}
     const closed=['completed','cancelled'].includes(fields.caseStage);void change(row,'case-transition',{stage:fields.caseStage,next:closed?null:fields.caseNext,due:!closed&&fields.caseDue?new Date(fields.caseDue).toISOString():null})}}>
   {row.review_at&&<p>Review: {new Date(row.review_at).toLocaleString()}</p>}
   {data.history&&<details><summary>Assignment history</summary>{data.history.filter(h=>h.case_id===row.id).map((h,i)=><p key={i}>{new Date(h.created_at).toLocaleString()} · {h.previous_name??'Initial'} → {h.new_name} · {h.reason}</p>)}</details>}
   {reviewAccess&&row.reviewable&&<button disabled={busy} onClick={()=>change(row,'case-review')}>Record necessity review</button>}
   </CaseDetail>
  </article></div></dialog>)}{data?.more&&<p>Search and filters cover the first 100 cases.</p>}
 </section>;
}
type Row=Record<string,unknown>;type Field={key:string;label:string;kind?:'select'|'textarea'|'checkbox'|'password'|'number';options?:[string,string][];required?:boolean};
const opts=(a:string[]):[string,string][]=>a.map(x=>[x,x]);
const value=(r:Row,k:string)=>String(r[k]??'');
async function request(path='',body?:Row,signal?:AbortSignal){const r=await fetch('/api/welmity-admin'+path,{credentials:'same-origin',cache:'no-store',signal,...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});if((body||path)&&[401,403].includes(r.status))window.dispatchEvent(new Event('ems:denied'));const v=await r.json();if(!r.ok)throw Object.assign(new Error(v.error??'Request failed'),{status:r.status});if(body&&['staff-duty','staff-access-layers','ems-access'].includes(String(body.action))&&['save','apply','change','revoke','grant'].includes(String(body.op)))changed('access');if(body?.action==='provider-removal'&&body.op==='delete')clearWorkspaceCache();if(body&&['save','business-admin','staff-term','staff-revoke-sessions','password','logout'].includes(String(body.action))){clearWorkspaceCache();changed(body.action==='save'?String(body.module??''):'access')}return v;}
const cols:Record<string,string[]>={treatments:['name','category','slug','published','sort_order'],hospitals:['name','city','slug','verified_at','published'],doctors:['name','city','slug','verified_at','published'],users:['display_name','username','email','email_verified','role_name','active','qa_account','qa_status','qa_mfa_exempt','last_login_at','session_active','created_at','qa_created_by','mobile_e164','mobile_verified','must_change_password'],roles:['name','permissions','is_owner'],audit:['created_at','actor','action','module','target']};
const pretty=(k:string)=>k.replaceAll('_',' ').replace(/^./,c=>c.toUpperCase());
function Cell({v,k}:{v:unknown;k:string}){if(k==='email_verified'||k==='mobile_verified')return <span className={'wa-pill '+(v===true?'wa-on':'')}>{v===true?'Verified':'Not verified'}</span>;if(typeof v==='boolean')return <span className={'wa-pill '+(v?'wa-on':'')}>{v?'Yes':'No'}</span>;if(k.endsWith('_at')&&typeof v==='string')return <>{new Date(v).toLocaleString()}</>;if(Array.isArray(v))return <>{v.length} permissions</>;return <>{String(v??'—')}</>}
const registerInfo:Record<string,string>={cms:'Edit, review and publish public website content.',packages:'Manage internal service packages and indicative fees.', 'treatment-pricing':'Restricted hospital costing and indicative patient estimate register.',media:'Track approved asset references and captions. File upload and private medical storage are not enabled.',seo:'Manage draft page metadata proposals. Publishing to public pages is not connected.',enquiries:'Synthetic enquiry workflow only. Do not enter real patient names, contact details or health information.',cases:'Synthetic case tracking only. No clinical records or medical documents.',referrals:'Synthetic referral tracking only. No patient or partner personal information.',settings:'Administrative settings proposals. These records do not change application configuration.'};
function fields(m:string,roles:Row[]):Field[]{if(m==='treatments')return [{key:'slug',label:'Slug',required:true},{key:'name',label:'Display name',required:true},{key:'category',label:'Category',kind:'select',options:opts(['Medical','Surgical','Wellness'])},{key:'icon',label:'Icon',kind:'select',options:opts(['heart','shield','bone','digest','brain','eye','spark','people'])},{key:'description',label:'Description',kind:'textarea',required:true},{key:'questions',label:'Questions for consultation',kind:'textarea',required:true},{key:'sort_order',label:'Sort order',kind:'number'},{key:'published',label:'Published on website',kind:'checkbox'}];if(m==='hospitals'||m==='doctors')return [{key:'slug',label:'Slug',required:true},{key:'name',label:'Verified provider name',required:true},{key:'city',label:'City in India',required:true},{key:'description',label:'Profile description',kind:'textarea',required:true},{key:'specialty_slugs',label:'Specialty slugs (comma separated)'},{key:'website',label:'Official HTTPS website'},{key:'verified',label:'I have independently verified the provider credentials',kind:'checkbox'},{key:'published',label:'Publish on website',kind:'checkbox'}];if(m==='users')return [{key:'display_name',label:'Display name',required:true},{key:'email',label:'Email address',required:true},{key:'username',label:'Username (optional, 3–40 characters)'},{key:'mobile_e164',label:'Mobile number (optional, unverified)'},{key:'role_id',label:'Assigned role',kind:'select',options:roles.map(r=>[value(r,'id'),value(r,'name')])},{key:'password',label:'Temporary password (leave blank to keep existing)',kind:'password'},{key:'lifecycle',label:'Account lifecycle',kind:'select',options:opts(['invited','active','suspended','deactivated'])},{key:'qa_account',label:'QA account (new accounts only; leave disabled pending acceptance)',kind:'checkbox'},];if(m==='roles')return [{key:'name',label:'Role name',required:true}];return [{key:'title',label:'Record title',required:true},{key:'status',label:'Status',kind:'select',options:opts(['draft','active','archived'])},{key:'detail',label:'Non-sensitive notes',kind:'textarea'}]}
function initial(m:string,row:Row|null,roles:Row[]){const d:Row={};for(const f of fields(m,roles)){if((m==='media'||m==='seo')&&row?.detail_editable===false&&f.key==='detail')continue;d[f.key]=row?.[f.key]??(f.kind==='checkbox'?false:f.kind==='number'?0:f.kind==='select'?f.options?.[0]?.[0]??'':'')}if(m==='users'){d.password='';d.lifecycle=row?(row.active?'active':row.inactive_reason??'suspended'):'invited';if(!row)d.role_id='';}if(m==='hospitals'||m==='doctors'){d.verified=Boolean(row?.verified_at);d.specialty_slugs=Array.isArray(row?.specialty_slugs)?row.specialty_slugs.join(', '):''}if(m==='roles'){d.permissions=row?.permissions??[];if(row?.id)d.expectedRole={name:row.name,permissions:row.permissions,assigned:row.assigned_count,version:row.assignment_version};}if(row?.id)d.id=row.id;return d}
function Modal({title,close,children,wide=false}:{title:string;close:()=>void;children:ReactNode;wide?:boolean}){const ref=useRef<HTMLDialogElement>(null);useEffect(()=>{const el=ref.current;el?.showModal();return()=>{el?.close()}},[]);return <dialog ref={ref} className={"wa-modal"+(wide?" wa-role-modal":"")} onCancel={e=>{e.preventDefault();close()}}><header><h2>{title}</h2><button onClick={close} aria-label="Close dialog">×</button></header><PasswordForm newCredential>{children}</PasswordForm></dialog>}
function Editor({module,row,roles,close,saved}:{module:string;row:Row|null;roles:Row[];close:()=>void;saved:()=>void}){const [data,setData]=useState<Row>(()=>initial(module,row,roles));const [busy,setBusy]=useState(false);const [error,setError]=useState('');const set=(k:string,v:unknown)=>setData(d=>({...d,[k]:v}));async function save(e:FormEvent){e.preventDefault();if(module==='users'&&!window.confirm(`Confirm changes to ${data.display_name??data.name}? Access changes take effect on the next authorized request.`))return;setBusy(true);setError('');try{await request('',{...data,...(module==='users'?{active:data.lifecycle==='active',inactive_reason:data.lifecycle==='active'?null:data.lifecycle}:{}),action:'save',module,edit:!!row?.id});saved();}catch(e){setError((e as Error).message)}finally{setBusy(false)}}return <Modal title={`${row?.id?'Edit':'Create'} · ${modules.find(m=>m[0]===module)?.[1]}`} close={close}><form className="wa-form" onSubmit={save}>{module==='users'&&!data.qa_account?<StaffForm data={data} roles={roles} editing={!!row?.id} disabled={busy} set={set}/>:fields(module,roles).filter(f=>!(row?.detail_editable===false&&(module==='media'||module==='seo')&&f.key==='detail')).map(f=>f.key==='mobile_e164'?<div key={f.key}><CountryPhoneInput value={value(data,f.key)} onChange={v=>set(f.key,v)} disabled={busy} label={f.label}/><small>Contact only. Mobile OTP login is not enabled.</small></div>:<label key={f.key} className={f.kind==='checkbox'?'wa-check':''}>{f.kind==='checkbox'?<><input type="checkbox" checked={Boolean(data[f.key])} onChange={e=>set(f.key,e.target.checked)}/>{f.label}</>:<>{f.label}{f.kind==='select'?<select value={value(data,f.key)} onChange={e=>set(f.key,e.target.value)} required>{f.key==='role_id'&&<option value="">Choose a role</option>}{f.options?.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select>:f.kind==='textarea'?<textarea rows={4} maxLength={2000} value={value(data,f.key)} onChange={e=>set(f.key,e.target.value)} required={f.required}/>:f.kind==='password'?<PasswordField label="" newCredential required={f.required} value={value(data,f.key)} onChange={e=>set(f.key,e.target.value)}/>:f.kind==='number'?<input type="number" value={value(data,f.key)} onChange={e=>set(f.key,Number(e.target.value))} required={f.required}/>:<input value={value(data,f.key)} onChange={e=>set(f.key,e.target.value)} required={f.required}/>}</>}</label>)}{error&&<p className="wa-error" role="alert">{error}</p>}<button className="wa-primary" disabled={busy}>{busy?'Saving…':'Save changes'}</button></form></Modal>}

import {ordinaryCatalogs,statusChoices} from '../../lib/admin/ems-access';
function CatalogRows({module:m,rows,roles,refresh,creating,dismiss}:{module:string;rows:Row[];roles:Row[];refresh:()=>void;creating:boolean;dismiss:()=>void}){
 const can=useRegisterActions(m),guide=m==='treatments',columns=cols[m]??['title','status',...(can('detail')?['detail']:[]),'updated_at'];
 const [query,search]=useState(''),[editing,open]=useState<Row|null>(),[busy,wait]=useState(false),[error,note]=useState('');
 const [data,set]=useState<Row>({});
 const visible=rows.filter(r=>Object.values(r).some(v=>String(v).toLowerCase().includes(query.trim().toLowerCase())));
 function edit(row:Row|null){const d=initial(m,row,roles);if(!guide&&(!can('detail')||row?.detail_editable===false))delete d.detail;set(d);open(row);note('')}
 useEffect(()=>{if(creating&&can('create'))edit(null)},[creating]);
 function close(){open(undefined);dismiss();note('')}
 async function submit(payload:Row){
  if(busy)return;wait(true);note('');
  try{await request('',{...payload,action:'save',module:m});close();refresh()}catch(e){note((e as Error).message)}finally{wait(false)}
 }
 return <div className="wa-panel" data-welmity-editing={editing!==undefined||busy?'true':'false'}>
  <div className="wa-toolbar"><label className="wa-search">⌕ <input placeholder="Search records" value={query} onChange={e=>search(e.target.value)}/></label><span>{visible.length} of {rows.length}</span></div>
  {error&&editing===undefined&&<p className="wa-error" role="alert">{error}</p>}
  <div className="wa-table-scroll"><table><thead><tr>{columns.map(k=><th key={k}>{pretty(k)}</th>)}<th>Action</th></tr></thead>
  <tbody>{visible.map(r=>{
   const op=guide?r.published?'unpublish':'publish':r.status==='archived'?'restore':'archive';
   const editable=can('edit')&&(guide?!r.published||can('publish'):r.status==='active'?can('activate'):r.status!=='archived'||can('archive'));
   return <tr key={String(r.slug??r.id)}>{columns.map(k=><td key={k}><Cell k={k} v={r[k]}/></td>)}<td>
    {editable&&<button className="wa-text" disabled={busy} onClick={()=>edit(r)}>Edit</button>}
    {can(op)&&<button className="wa-text" disabled={busy} onClick={()=>void submit({operation:op,edit:true,id:r.id,slug:r.slug,expected:guide?r.published:r.status,updated:r.updated_at})}>{pretty(op)}</button>}
   </td></tr>})}{!visible.length&&<tr><td className="wa-empty" colSpan={columns.length+1}>No matching records.</td></tr>}</tbody></table></div>
  {editing!==undefined&&<Modal title={`${editing?'Edit':'Create'} · ${modules.find(x=>x[0]===m)?.[1]}`} close={()=>{if(!busy)close()}}>
   <form className="wa-form" onSubmit={e=>{e.preventDefault();if(can(editing?'edit':'create'))void submit({...data,edit:!!editing})}}>
    {fields(m,roles).filter(f=>Object.hasOwn(data,f.key)&&f.key!=='published').map(f=>{
     const change=(v:unknown)=>set(d=>({...d,[f.key]:v}));const v=value(data,f.key);
     return <label key={f.key}>{f.label}{f.kind==='select'?<select required value={v} onChange={e=>change(e.target.value)}>{f.options?.filter(([key])=>statusChoices(f.key,[key],editing?.status,can).length).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select>:
      f.kind==='textarea'?<textarea rows={4} maxLength={2000} required={f.required} value={v} onChange={e=>change(e.target.value)}/>:<input type={f.kind==='number'?'number':'text'} readOnly={!!editing&&f.key==='slug'} required={f.required} value={v} onChange={e=>change(f.kind==='number'?Number(e.target.value):e.target.value)}/>}</label>
    })}
    {guide&&!editing&&can('publish')&&<label className="wa-check"><input type="checkbox" checked={!!data.published} onChange={e=>set({...data,published:e.target.checked})}/>Published on website</label>}
    {error&&<p className="wa-error" role="alert">{error}</p>}<button className="wa-primary" disabled={busy}>Save</button>
   </form></Modal>}
 </div>
}
import {permissionName} from '../../lib/admin/staff-access';
function RoleAudit(){
 const [roles,set]=useState<ReviewedRole[]>([]),[id,pick]=useState(''),[events,history]=useState<string[]>([]);
 useEffect(()=>{const ac=new AbortController();void request('',{action:'business-admin',module:'roles',op:'inspect'},ac.signal).then(v=>{if(!ac.signal.aborted)set(v.roles)}).catch(()=>{if(!ac.signal.aborted)history(['Role register unavailable.'])});return()=>ac.abort()},[]);
 useEffect(()=>{if(!id)return;const ac=new AbortController();history(['Loading…']);void request('',{action:'role-history',id},ac.signal).then(v=>{if(!ac.signal.aborted)history(v.events.map((e:{created_at:string;added:string[]|null;removed:string[]|null})=>new Date(e.created_at).toLocaleString()+' · '+(e.added&&e.removed?'Added: '+(e.added.map(permissionName).join(', ')||'none')+' · Removed: '+(e.removed.map(permissionName).join(', ')||'none'):'Change recorded')))}).catch(()=>{if(!ac.signal.aborted)history(['History unavailable.'])});return()=>ac.abort()},[id]);
 return <details className="wa-panel"><summary>Role history</summary><label>Role <select value={id} onChange={e=>{history([]);pick(e.target.value)}}><option value="">Choose a role</option>{roles.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></label>{events.map((v,i)=><p key={i}>{v}</p>)}{id&&!events.length&&<p>No recorded changes.</p>}</details>;
}
type ReviewedRole={id:string;name:string;permissions:string[];approved:boolean;archived:boolean;assigned_count:number;occupied:boolean;manageable:boolean;role_reads:boolean;catalog_defaults:boolean;limits?:{display_name:string;permission:string}[]};
function RoleEditor({owner,manage}:{owner:boolean;manage:boolean}){
 const [review,setReview]=useState<{version:string;ops:string[];allowed:string[];roles:ReviewedRole[];cutover:boolean}>();
 const [id,pick]=useState(''),[name,setName]=useState(''),[permissions,setPermissions]=useState<string[]>([]);
 const [error,setError]=useState(''),[busy,setBusy]=useState(false),[reload,retry]=useState(0),[message,notify]=useState('');
 const preferred=useRef('');
 const role=review?.roles.find(r=>r.id===id),op=role?'edit':'create';
 const dirty=name!==(role?.name??'')||permissions.length!==(role?.permissions.length??0)||permissions.some(k=>!role?.permissions.includes(k));
 const writable=!!review?.ops.includes(op)&&!role?.archived&&(owner||!role||role.manageable&&role.approved&&(!role.occupied||'editAssigned' in role&&role.editAssigned===true));
 const [reviewing,showReview]=useState(false),[useCatalog,chooseCatalog]=useState(false),[useReads,chooseReads]=useState(false);
 const additions=permissions.filter(k=>!role?.permissions.includes(k));
 const reads=permissions.filter(k=>['whatsapp-live-contacts.view','whatsapp-inbox.all','whatsapp-inbox.assigned'].includes(k));
 const eligibleReads=owner&&review?.cutover===true&&!role?.role_reads&&reads.length>0;
 const reviewReads=eligibleReads&&(useReads||reads.some(k=>additions.includes(k)));
 const catalogs=ordinaryCatalogs.filter(m=>permissions.includes(m+'.read'));
 const eligibleCatalogs=owner&&review?.cutover===true&&!role?.catalog_defaults&&catalogs.length>0;
 const reviewCatalogs=eligibleCatalogs&&(useCatalog||catalogs.every(m=>additions.includes(m+'.read')));
 const canSave=dirty||reviewReads||reviewCatalogs||owner&&!!role&&!role.approved;
 const changes=[...(role&&!role.approved?['Activate this role for assigned employees']:[]),
  ...(reviewReads?['WhatsApp: enable '+[reads.includes('whatsapp-inbox.all')?'all eligible conversations':reads.includes('whatsapp-inbox.assigned')?'assigned conversations only':'',reads.includes('whatsapp-live-contacts.view')?'active contacts':''].filter(Boolean).join(' and ')]:[]),
  ...(reviewCatalogs?['All records where no individual limit exists: '+catalogs.map(pretty).join(', ')]:[]),
   ...(role?.permissions??[]).filter(k=>k.endsWith('.selected')&&!permissions.includes(k)&&permissions.includes(k.split('.')[0]+'.read')).map(k=>'Restore legacy operation limits: '+permissionName(k)),
   ...['pages.explicit','document_ops.explicit'].filter(k=>role?.permissions.includes(k)&&!permissions.includes(k)).map(k=>k==='pages.explicit'?'Remove selected-page limits across modules':'Allow all document operations permitted by folder policy'),
  ...additions.filter(k=>!['pages.explicit','document_ops.explicit'].includes(k)&&!(reviewReads&&reads.includes(k))&&!(reviewCatalogs&&catalogs.some(m=>k===m+'.read'))&&(
    /^(users|roles|staff_|security|campaign_ops|document_ops|whatsapp-|email-|workspace_summary|amity_enterprise)/.test(k)||/\.(view_all|view_assigned|export|download|assign|approve|publish|delete|erase)$/.test(k)||!!role?.occupied&&(k.startsWith('page:')||k.endsWith('.read'))
  )).map(k=>k==='whatsapp-inbox.all'?'WhatsApp Inbox · All authorized conversations':k==='leads.view_all'?'Leads · All authorized records':k==='cases.view_all'?'Patient coordination · All authorized records':permissionName(k))];
 function reset(r?:ReviewedRole){pick(r?.id??'');setName(r?.name??'');setPermissions(r?.permissions??[]);setError('');chooseCatalog(false);chooseReads(false);showReview(false)}
 function switchRole(r?:ReviewedRole){if(busy||dirty&&!confirm('Discard unsaved role changes?'))return;notify('');reset(r)}
 useEffect(()=>{
  const ac=new AbortController();
  const strings=(v:unknown):v is string[]=>Array.isArray(v)&&v.every(k=>typeof k==='string');
  void request('',{action:'business-admin',module:'roles',op:'inspect'},ac.signal).then(v=>{
   if(ac.signal.aborted)return;
   if(!v||typeof v.version!=='string'||!v.version||!strings(v.ops)||!strings(v.ordinary)||!Array.isArray(v.roles)||!v.roles.every((r:Row)=>r&&typeof r.id==='string'&&typeof r.name==='string'&&strings(r.permissions)&&typeof r.approved==='boolean'&&typeof r.archived==='boolean'&&typeof r.occupied==='boolean'&&Number.isInteger(r.assigned_count)))throw Error('Incomplete role review. Reload to continue.');
   const roles:ReviewedRole[]=v.roles;
   setReview({version:v.version,ops:v.ops,allowed:v.ordinary,roles,cutover:v.cutover===true});reset(roles.find(r=>r.id===preferred.current)||roles.find(r=>!r.archived&&r.manageable)||roles[0]);
  }).catch(e=>{if(!ac.signal.aborted)setError(e instanceof Error?e.message:'Role review unavailable.')});return()=>ac.abort();
 },[reload]);
 useEffect(()=>{if(!dirty)return;const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=''};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn)},[dirty]);
 function refresh(target=id){preferred.current=target;setReview(undefined);setError('');retry(n=>n+1)}
 async function submit(action:string,label:string,accepted=false){
  if(!review||busy||!review.ops.includes(action)||action===op&&!writable||action!==op&&dirty)return;
  const title=action==='duplicate'?prompt('Name for the copy',name.trim()+' copy')?.trim():name.trim();
  if(title===undefined)return;
  if(title.length<2||title.length>80){setError('Use 2–80 characters for the role name.');return}
  const adoptCatalog=action===op&&reviewCatalogs;
  if(action===op&&changes.length&&!accepted){showReview(true);return}
  if(action!==op&&!confirm(`${label}: ${title}?`))return;
  showReview(false);
  setBusy(true);setError('');notify('');try{
   const result=await request('',{action:'business-admin',module:'roles',op:action,role:id||undefined,name:title,permissions,version:review.version,confirm:true,reviewReads:action===op&&reviewReads,adoptCatalog});
   if(result.ok!==true)throw Error('Save not confirmed. Reload before retrying.');
   clearWorkspaceCache();clearLeadSession();clearMailSession();
   notify(`${action===op?'Changes saved':label+' completed'} · ${title}`);refresh(typeof result.id==='string'?result.id:id);
  }catch(e){setError(e instanceof Error?e.message:'Role change unavailable.')}finally{setBusy(false)}
 }
 const actionButton=(action:string,label:string)=>review?.ops.includes(action)?<button type="button" disabled={busy||dirty} onClick={()=>void submit(action,label)}>{label}</button>:null;
 return <main className="wr-roles">
  <header><div><small>Administration</small><h1>Access management</h1></div>{review?.ops.includes('create')&&<button type="button" disabled={busy} onClick={()=>switchRole()}>＋ Create role</button>}</header>
  {manage&&<EmployeeAccess request={request}/>}
  <h2>Role presets</h2>
  {message&&<p role="status">{message}</p>}
  {error&&<p className="wa-error" role="alert">{error} <button disabled={busy} onClick={()=>{if(!dirty||confirm('Discard this draft and reload?'))refresh()}}>Reload roles</button></p>}
  {!review&&!error&&<p role="status">Loading reviewed roles…</p>}
  {review&&<><section className="wr-card"><strong>Select role · {review.roles.length}</strong><div className="wr-chips">{review.roles.map(r=><button key={r.id} disabled={busy} aria-pressed={r.id===id} onClick={()=>{if(r.id!==id)switchRole(r)}}>{r.name} <b>{r.permissions.length}</b>{r.archived?<small>Archived</small>:!r.manageable&&<small>Read only</small>}</button>)}</div></section>
   {!role&&!writable?<p>No manageable roles in this scope.</p>:<section className="wr-card">
    <div className="wr-bar"><label>{role?'Role name':'New role'} <input required minLength={2} maxLength={80} disabled={!writable||busy} value={name} onChange={e=>setName(e.target.value)}/></label>
    {role?.manageable&&(role.archived?actionButton('restore','Restore'):<>{actionButton('duplicate','Duplicate')}{!role.occupied&&actionButton('archive','Archive')}</>)}</div>
    {owner&&<small>Appoint or remove an Administrator in Users → Actions. Copying a role never copies authority.</small>}
    {role?.limits?.filter(l=>permissions.includes(l.permission)).map((l,i)=><p key={i} role="alert">{l.display_name} · {permissionName(l.permission)} remains restricted during the individual exception. Review in Users → Profile.</p>)}
    <PermissionMatrix key={id} owner={owner} value={permissions} onChange={setPermissions} disabled={busy||!writable} roleId={id} baseline={role?.permissions} assigned={role?.assigned_count} allowed={writable?review.allowed:undefined}/>


    {reviewing&&<Modal title={'Review access · '+name} close={()=>showReview(false)}><p>{role?.assigned_count??0} assigned employees. Saving enables:</p><ul>{changes.map((v,i)=><li key={i}>{v}</li>)}</ul><div className="wr-bar"><button type="button" onClick={()=>showReview(false)}>Back</button><button type="button" className="wr-primary" onClick={()=>void submit(op,'Save changes',true)}>Confirm and save</button></div></Modal>}
    {writable&&<footer><span>{dirty?'Unsaved changes':canSave?'Review existing access':'No changes'} · {permissions.length} permissions</span><button disabled={busy||!dirty&&!useCatalog&&!useReads} onClick={()=>reset(role)}>Discard changes</button><button className="wr-primary" disabled={busy||!canSave} onClick={()=>void submit(op,'Save changes')}>{busy?'Saving…':'Save Changes'}</button></footer>}
   </section>}</>}
 </main>;
}
function AccessForm({actor,onDone,onLogout}:{actor:Actor|null;onDone:()=>void;onLogout:()=>void}){const [email,setEmail]=useState('');const [password,setPassword]=useState('');const [current,setCurrent]=useState('');const [busy,setBusy]=useState(false);const [error,setError]=useState('');async function submit(e:FormEvent){e.preventDefault();setError('');setBusy(true);try{await request('',actor?{action:'password',current,password}:{action:'login',identifier:email,password});setPassword('');setCurrent('');onDone()}catch(e){setError((e as Error).message)}finally{setBusy(false)}}if(!actor)return <OtpLoginForm onDone={onDone}/>;return <div className="wa-login"><div className="wa-login-side" role="region" aria-label="Administration introduction"><span>WELMITY / ADMINISTRATION</span><h1>Care without borders.<br/>Control with clarity.</h1><p>Authorized administration workspace for Welmity, a brand of Varada Nexus Private Limited.</p><div className="wa-login-orbit"/></div><main className="wa-login-panel"><img src="/brand/Welmity_Logo_Horizontal.webp" alt="Welmity" width={230}/><div className="wa-eyebrow">SECURE WORKSPACE</div><h2>{actor?'Change your password':'Welcome back'}</h2><p>{actor?'Choose a new password before using the console.':'Sign in using your administrator-provisioned account.'}</p><form className="wa-form" onSubmit={submit}>
 <PasswordField label="Current password" required value={current} disabled={busy} onChange={e=>setCurrent(e.target.value)}/>
 <PasswordField label="New password" newCredential required value={password} disabled={busy} onChange={e=>setPassword(e.target.value)}/>
 {error&&<p className="wa-error" role="alert">{error}</p>}
 <button type="submit" className="wa-primary" disabled={busy}>{busy?'Saving…':'Change password'}</button>
 <button className="wa-secondary" type="button" disabled={busy} onClick={onLogout}>Sign out</button>
 </form></main></div>;
}

export default function AdminConsole({workspaceId="command",initialPage:requestedPage="",passwordRequested=false,securityRoute=false,securityContent}:{workspaceId?:string;initialPage?:string;passwordRequested?:boolean;securityRoute?:boolean;securityContent?:ReactNode}={}){
 const pathname=usePathname();
 const [actor,setActor]=useState<Actor|null>(null),[loading,setLoading]=useState(true),[notice,setNotice]=useState(''),[changePassword,setChangePassword]=useState(false);
 useEffect(()=>{
  function profileSaved(e:Event){
   const {id,card}=(e as CustomEvent<{id:string;card:import('./owner-profile').OwnerCard}>).detail;
   setActor(old=>old?.is_owner&&old.id===id&&old.email===card.email?{...old,display_name:card.display_name,ownerCard:card}:old);
  }
  window.addEventListener('welmity:owner-profile',profileSaved);
  return()=>window.removeEventListener('welmity:owner-profile',profileSaved);
 },[]);
 const [mailRoute,showMail]=useState(requestedPage);
 const [searchRoute,showSearch]=useState(requestedPage);
 const initialPage=workspaceId==='email'?mailRoute:workspaceId==='search'?searchRoute:requestedPage;
 useEffect(()=>{
  if(workspaceId!=='search'||!actor)return;
  const sync=()=>showSearch(new URL(location.href).searchParams.get('page')||'');
  function click(e:MouseEvent){
   if(e.defaultPrevented||e.button||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey)return;
   const link=(e.target as Element)?.closest('a');if(!link||link.target||link.hasAttribute('download'))return;
   const url=new URL(link.href),id=url.searchParams.get('page');
   if(url.origin!==location.origin||url.pathname!==location.pathname||url.hash||id&&(!actor||departmentFor(id)?.id!=='search'||!canRead(actor,id)))return;
   e.preventDefault();if(url.href!==location.href)window.history.pushState(null,'',url);sync();
  }
  const revoke=()=>{clearWorkspaceCache();showSearch('');window.location.replace('/admin')};
  sync();window.addEventListener('popstate',sync);document.addEventListener('click',click,true);window.addEventListener('search-access-lost',revoke);
  return()=>{window.removeEventListener('popstate',sync);document.removeEventListener('click',click,true);window.removeEventListener('search-access-lost',revoke)};
 },[actor,workspaceId,requestedPage]);
 useEffect(()=>{if(workspaceId!=='email')return;
  let prior=location.href;
  const sync=()=>{const next=new URL(location.href).searchParams.get('page')||'';
   if(prior!==location.href&&!window.dispatchEvent(new CustomEvent('mail-leave',{cancelable:true,detail:'internal'}))){history.pushState(null,'',prior);return}
   if(prior!==location.href&&next!=='email-compose')window.dispatchEvent(new Event('mail-minimize'));
   prior=location.href;showMail(next)};sync();
  function click(e:MouseEvent){if(e.defaultPrevented||e.button||e.ctrlKey||e.shiftKey||e.altKey||e.metaKey)return;
   const link=(e.target as Element)?.closest('a');if(!link||link.target)return;const url=new URL(link.href);
   if(url.origin!==location.origin||url.pathname!==location.pathname||url.hash){if(!window.dispatchEvent(new Event('mail-leave',{cancelable:true}))){e.preventDefault();e.stopPropagation()}return}
   e.preventDefault();history.pushState(null,'',url);sync();if(url.searchParams.get('page')==='email-compose')window.dispatchEvent(new Event('mail-compose'));
  }
  window.addEventListener('popstate',sync);document.addEventListener('click',click,true);
  return()=>{window.removeEventListener('popstate',sync);document.removeEventListener('click',click,true)};
 },[workspaceId,requestedPage]);
 const sessionRequest=useRef<AbortController|null>(null),routeRef=useRef(workspaceId);routeRef.current=workspaceId;
 async function session(initial=true){
  sessionRequest.current?.abort();const ac=new AbortController();sessionRequest.current=ac;if(initial)setLoading(true);
   try{const v=await request('',undefined,ac.signal);if(ac.signal.aborted)return;if(!v.actor)throw Object.assign(Error('Sign in required.'),{status:401});if(actor&&JSON.stringify(actor)!==JSON.stringify(v.actor))clearLeadSession(actor.id);bindLeadSession(v.actor.leadScope);setActor(old=>JSON.stringify(old)===JSON.stringify(v.actor)?old:v.actor);setNotice('');}
   catch(e){if(ac.signal.aborted)return;if(actor)clearLeadSession(actor.id);clearMailSession();setActor(null);if(routeRef.current!=='command'&&(e as {status?:number}).status===401){window.location.replace('/admin');return;}if((e as {status?:number}).status!==401)setNotice((e as Error).message);}
  finally{if(!ac.signal.aborted&&sessionRequest.current===ac)setLoading(false);}
 }
 // One authenticated console for Command Centre and all management routes. The server still authorizes each data request.
 useEffect(()=>{let attached=true;queueMicrotask(()=>{if(attached)void session()});const clear=()=>clearLeadSession();window.addEventListener('pagehide',clear);
  return()=>{attached=false;sessionRequest.current?.abort();clear();window.removeEventListener('pagehide',clear)}},[]);
 useEffect(()=>{
  if(!actor)return;
  const ac=new AbortController();let pending=false;
  const expire=()=>{if(ac.signal.aborted)return;clearWorkspaceCache();clearLeadSession();clearMailSession();setActor(null);window.location.replace('/admin?sessionExpired=1')};
  async function check(){pauseLeadReuse();if(document.hidden||pending)return;pending=true;
   try{const v=await request('',undefined,ac.signal);if(ac.signal.aborted||document.hidden)return;
    if(!v.actor){expire();return}
    if(v.actor.id!==actor?.id){clearWorkspaceCache();clearLeadSession();clearMailSession();setActor(null);window.location.replace('/admin');return}
    if(JSON.stringify(v.actor)!==JSON.stringify(actor)){
     clearWorkspaceCache();clearLeadSession();clearMailSession();setActor(v.actor);
    }
    bindLeadSession(v.actor.leadScope);if(routeRef.current==='email')window.dispatchEvent(new Event('mail-verify'));
   }
   catch(e){if(ac.signal.aborted)return;const status=(e as {status?:number}).status;if(status===401)expire();else if(status===403){clearWorkspaceCache();clearLeadSession();clearMailSession();setActor(null);setNotice('Access unavailable. Refresh to check your current permissions.')}}finally{pending=false}}
  const channel=typeof BroadcastChannel==='undefined'?null:new BroadcastChannel('welmity-session');
  if(channel)channel.onmessage=expire;
  const updates=typeof BroadcastChannel==='undefined'?null:new BroadcastChannel('welmity-ems-invalidated');
  if(updates)updates.onmessage=e=>{if(typeof e.data!=='string')return;clearWorkspaceCache();window.dispatchEvent(new CustomEvent('ems:changed',{detail:e.data}))};
  const invalidate=(e:Event)=>{if((e as CustomEvent).detail==='access')void check()};
  window.addEventListener('ems:denied',check);window.addEventListener('ems:changed',invalidate);window.addEventListener('online',check);
  window.addEventListener('focus',check);document.addEventListener('visibilitychange',check);
  const timer=setInterval(check,30000);
  return()=>{ac.abort();updates?.close();window.removeEventListener('ems:denied',check);window.removeEventListener('ems:changed',invalidate);window.removeEventListener('online',check);channel?.close();clearInterval(timer);window.removeEventListener('focus',check);document.removeEventListener('visibilitychange',check)};
 },[actor]);
 useEffect(()=>{
  if(!actor||actor.must_change_password)return;
  const url=new URL(window.location.href);
  if(url.searchParams.has('sessionExpired')){
   url.searchParams.delete('sessionExpired');window.history.replaceState(null,'',url.pathname+url.search+url.hash);
  }
 },[actor,pathname]);
 useEffect(()=>{setChangePassword(false)},[workspaceId,initialPage]);
 useEffect(()=>{if(actor&&workspaceId==='command'&&passwordRequested){setChangePassword(true);window.history.replaceState(null,'','/admin');}},[actor?.id,workspaceId,passwordRequested]);
  async function logout(){clearWorkspaceCache();try{await request('',{action:'logout'});if(typeof BroadcastChannel!=='undefined'){const channel=new BroadcastChannel('welmity-session');channel.postMessage('logout');channel.close()}sessionRequest.current?.abort();if(actor)clearLeadSession(actor.id);clearMailSession();setActor(null);setChangePassword(false);window.location.replace('/admin');}catch(e){setNotice((e as Error).message)}}
 useSafeRefresh(async(mayApply,signal)=>{
  try{const v=await request('',undefined,signal);if(!mayApply())return;
   if(!v.actor||v.actor.id!==actor?.id||v.actor.must_change_password){clearLeadSession();setActor(null);window.location.replace('/admin');return;}
    if(JSON.stringify(v.actor)!==JSON.stringify(actor)&&actor){clearWorkspaceCache();clearLeadSession(actor.id);clearMailSession();}
    bindLeadSession(v.actor.leadScope);setActor(old=>JSON.stringify(old)===JSON.stringify(v.actor)?old:v.actor);
   }catch(e){if(!mayApply())return;const status=(e as {status?:number}).status;if(status===401||status===403){clearWorkspaceCache();clearLeadSession();clearMailSession();setActor(null);if(status===401)window.location.replace('/admin?sessionExpired=1');else setNotice('Access unavailable. Refresh to check your current permissions.');return;}throw e;}
 },!!actor&&!actor.must_change_password&&!changePassword&&!loading,'actor:'+(actor?.id??''),20000);
 if(loading&&workspaceId==='command')return <div className="cc-opening" role="status"><div>WELMITY · Central Command Centre</div><p>Verifying access…</p><div aria-hidden="true"><i/><i/><i/><i/></div></div>;
 if(loading)return <div className="wa-splash" role="status"><img src="/brand/Welmity_Logo_Horizontal.webp" alt="Welmity" width={280} style={{display:"block",maxWidth:"75vw",height:"auto",margin:"0 auto 16px"}}/><small>Opening administration…</small></div>;
 if(!actor||actor.must_change_password)return <>{notice&&<div className="wa-global-error" role="alert">{notice}</div>}<AccessForm actor={actor} onDone={()=>{setChangePassword(false);if(workspaceId!=='command')window.location.replace('/admin');else void session()}} onLogout={logout}/></>;
 if(changePassword)return <CommandShell actor={actor} workspace="account" page="password" onLogout={logout}><AccessForm actor={actor} onDone={()=>{setChangePassword(false);window.location.replace('/admin')}} onLogout={logout}/><div className="wc-home"><button className="wa-secondary" onClick={()=>setChangePassword(false)}>Cancel password change</button></div></CommandShell>;
  if(securityRoute){const item=securityItems.find(i=>i.href===pathname.replace(/\/$/,''));const allowed=item&&!actor.qa_account&&(!item.ownerOnly||actor.is_owner)&&allowsSummaryPage(actor,item.href.slice('/admin/'.length));return <CommandShell actor={actor} workspace="administration" page={item?.id??'__unavailable__'} onLogout={logout} onPassword={()=>setChangePassword(true)}>{allowed?securityContent:<section className="wc-home"><h1>Security page unavailable</h1><Link href="/admin" prefetch={false}>Return to Command Centre</Link></section>}</CommandShell>;}
  const validWorkspace=workspaceId==='command'||departments.some(d=>d.id===workspaceId&&d.id!=='security'&&canOpenDepartment(actor,d));
 const orgPage=workspaceId==='administration'&&initialPage==='org'&&actor.is_owner&&!actor.qa_account&&!actor.must_change_password;
 const validPage=!initialPage||orgPage||(departmentFor(initialPage)?.id===workspaceId&&canRead(actor,initialPage));
 if(!validWorkspace||!validPage)return <CommandShell actor={actor} workspace="command" page="__unavailable__" onLogout={logout} onPassword={()=>setChangePassword(true)}><section className="wc-home"><div className="wc-empty"><h1>Workspace not available</h1><p>This page is not assigned to your account.</p><Link href="/admin" prefetch={false}>Return to Command Centre →</Link></div></section></CommandShell>;
 const firstCommunicationPage=!actor.is_owner&&(workspaceId==='whatsapp'||workspaceId==='email')?departments.find(d=>d.id===workspaceId)?.pages.find(p=>canRead(actor,p)):undefined;
 const mailSummary=workspaceId==='email'&&actor.permissions.includes('workspace_summary.mail_counts')&&allowsSummaryPage(actor,summaryPages.email);
 const module=initialPage||(mailSummary?'':firstCommunicationPage)||'';
 const organization=organizationPages.find(p=>p.id===module);
 const view=organization?.sections.map(t=>t.replace(/^org_/,'')).find(t=>orgAllows(actor,t));
 // Key only the content by route and authorization, never the console/shell. Old private rows and drafts are never shown on a different register.
 const contentKey=JSON.stringify([actor.leadScope,actor.emsRevision,actor.id,actor.is_owner,actor.document_read,actor.whatsapp_staff_read,[...actor.permissions].sort(),workspaceId,module]);
 if(workspaceId==='email'&&!actor.qa_account&&!actor.must_change_password&&(module?canRead(actor,module):actor.is_owner||mailSummary))return <CommandShell actor={actor} workspace="email" page={module} onLogout={logout} onPassword={()=>setChangePassword(true)}><EmailWorkspace key={JSON.stringify([actor.id,actor.leadScope,actor.permissions,actor.emsRevision,actor.is_owner])} page={module} staff={actor.is_owner?undefined:actor}/></CommandShell>;
 if((view==='chart'||orgRegister(view))&&workspaceId==='administration'&&canRead(actor,module)&&!actor.qa_account)return <CommandShell actor={actor} workspace={workspaceId} page={module} onLogout={logout} onPassword={()=>setChangePassword(true)}><OrganizationWorkspace actor={actor} key={contentKey} initialView={view}/></CommandShell>;
  if(module==='roles'&&workspaceId==='administration')return <CommandShell actor={actor} workspace={workspaceId} page={module} onLogout={logout} onPassword={()=>setChangePassword(true)}><RoleEditor key={contentKey} owner={actor.is_owner} manage={actor.is_owner||actor.permissions.includes('roles.edit')}/></CommandShell>;
  if(orgPage)return <CommandShell actor={actor} workspace={workspaceId} page="org" onLogout={logout} onPassword={()=>setChangePassword(true)}><OrganizationWorkspace actor={actor} key={contentKey}/></CommandShell>;
  if(!module&&!actor.qa_account&&!actor.must_change_password&&(workspaceId==='email'||workspaceId==='amity-ai')&&allowsSummaryPage(actor,summaryPages[workspaceId])&&(actor.is_owner||(workspaceId==='email'?actor.permissions.includes('workspace_summary.mail_counts'):actor.permissions.some(k=>k==='workspace_summary.ai_config'||k==='amity_enterprise.pause'))))return <CommandShell actor={actor} workspace={workspaceId} onLogout={logout} onPassword={()=>setChangePassword(true)}>{notice&&<p role="alert" className="wa-error">{notice}</p>}{workspaceId==='email'?<EmailWorkspace key={contentKey} page="" staff={actor.is_owner?undefined:actor}/>:<AmityCommand key={contentKey} page="" owner={actor.is_owner} permissions={actor.permissions}/>}</CommandShell>;
  if(workspaceId==='administration'&&!module)return <CommandShell actor={actor} workspace={workspaceId} onLogout={logout} onPassword={()=>setChangePassword(true)}>{notice&&<p role="alert" className="wa-error">{notice}</p>}<AdministrationOverview key={contentKey} actor={actor}/>{actor.is_owner&&!actor.qa_account&&!actor.must_change_password&&<OperationalPolicy key={actor.id} area="staff" owner permissions={actor.permissions}/>}</CommandShell>;
 const cases=workspaceId==='patients'&&module==='patient-cases';
 const staff=actor.is_owner?undefined:actor;
 return <CommandShell actor={actor} workspace={workspaceId} page={module} onLogout={logout} onPassword={()=>setChangePassword(true)}>{notice&&<p role="alert" className="wa-error">{notice}</p>}
  <LeadTransfer key={actor.leadScope} actor={actor.is_owner?actor.id:''} page={module}>
   {workspaceId==='call-management'&&actor.is_owner&&<CallRecord/>}
   {(cases||workspaceId==='leads')&&canRead(actor,module)?<Leads owner={actor.is_owner&&!actor.qa_account} permissions={actor.permissions} key={contentKey} userId={actor.id} cases={cases} page={module} qa={actor.qa_account} scopedCases={cases&&staff?<CaseQueue permissions={actor.permissions}/>:undefined}/>:
    workspaceId==='search'&&(!module||canRead(actor,module))?<SearchDesk key={JSON.stringify([actor.id,actor.emsRevision,actor.is_owner,actor.must_change_password,actor.qa_account,actor.leadScope,[...actor.permissions].sort()])} actor={actor} page={module}/>:
    module==='translations'&&canRead(actor,module)?<TranslationDesk key={contentKey} request={request}/>:
    module==='clinical-editorial'&&canRead(actor,module)?<ClinicalDesk key={contentKey} request={request}/>:
    workspaceId==='amity-ai'&&(actor.is_owner||canRead(actor,module))?<AmityCommand key={contentKey} page={module} owner={actor.is_owner} lookupEnabled={actor.permissions.includes('amity-knowledge.lookup')}/>:
    workspaceId==='email'&&(actor.is_owner||module&&canRead(actor,module))?<EmailWorkspace key={contentKey} page={module} staff={staff}/>:
    workspaceId==='document-management'&&(actor.is_owner||canRead(actor,'documents-registry'))?<DocumentWorkspace key={contentKey} page={module||(!actor.is_owner?'documents-registry':'')} scoped={!!staff}/>:
    workspaceId==='contact-directory'?<ContactDirectory key={contentKey} page={module} owner={actor.is_owner} write={canWriteDirectory(actor)}/>:
    workspaceId==='whatsapp'&&(actor.is_owner||module&&canRead(actor,module))?<WhatsAppDashboard key={contentKey} actor={actor} page={module}/>:
    isCommunicationWorkspace(workspaceId)&&(actor.is_owner||workspaceId==='call-management'||workspaceId==='follow-up-centre')?<CommunicationsOverview key={contentKey} workspace={workspaceId} delegated={!actor.is_owner} leadPage={workspaceId==='follow-up-centre'?'leads-followups':canRead(actor,'leads-all')?'leads-all':'leads-mine'}/>:
    <RegisterAuthority.Provider value={actor}><WorkspaceContent key={contentKey} actor={actor} workspaceId={workspaceId} module={module} onAccessDenied={()=>void session(false)}/></RegisterAuthority.Provider>}
  </LeadTransfer></CommandShell>;
}
function RegisterSkeleton(){return <div className="wa-panel wc-register-skeleton" role="status" aria-live="polite"><div className="wc-register-loading-label"><span className="wc-loading-dot" aria-hidden="true"/>Retrieving records…</div><div className="wc-skeleton-head" aria-hidden="true"><span/><span/><span/><span/></div>{Array.from({length:5},(_,i)=><div className="wc-skeleton-row" key={i} aria-hidden="true"><span/><span/><span/><span/></div>)}</div>}
function WorkspaceContent({actor,workspaceId,module,onAccessDenied}:{actor:Actor;workspaceId:string;module:string;onAccessDenied:()=>void}){
 const agreements=module==='hospital-agreements'||module==='hospital-documents';
 const clinical=['doctor-credentials','doctor-expertise','doctor-affiliations','doctor-schedules'].includes(module);
 const partner=Object.hasOwn(partnerPages,module);
 const doctorPortal=Object.hasOwn(doctorPortalPages,module);
 const target=partner||doctorPortal||clinical||module==='doctors'||isHospitalModule(module)||module==='hospital-outreach'||module==='hospital-partnerships'||agreements?'':module;
 const [notice,setNotice]=useState(''),[cmsSelected,setCmsSelected]=useState(''),[rows,setRows]=useState<Row[]>([]),[roles,setRoles]=useState<Row[]>([]),[search,setSearch]=useState(''),[busy,setBusy]=useState(!!target),[loaded,setLoaded]=useState(false),[editor,setEditor]=useState<Row|null|undefined>(undefined);
 const [qaOnly,setQaOnly]=useState(false);
 const seq=useRef(0),pending=useRef<AbortController|null>(null),mounted=useRef(false);
const can=(p:string)=>actor.is_owner||actor.permissions.includes(p);const write=permissions.includes(`${module}.write`)&&can(`${module}.write`)&&(!['users','roles'].includes(module)||actor.is_owner);
 const cacheKey=workspaceCacheKey(actor.id,actor.leadScope,actor.permissions,workspaceId,target);
 async function load(m:string,background=false){
  if(!mounted.current||!m||m!==target)return;
  pending.current?.abort();const version=++seq.current;setNotice('');
  const cached=actor.is_owner&&getWorkspaceCache<{rows?:Row[];roles?:Row[]}>(cacheKey);
  if(cached&&!background){setRows(cached.value.rows??[]);setRoles(cached.value.roles??[]);setLoaded(true);setBusy(false);}
  else if(!cached&&!background)setBusy(true);
  try{const v=actor.is_owner?await loadWorkspaceCache(cacheKey,signal=>request('?module='+encodeURIComponent(m),undefined,signal),background):await request('?module='+encodeURIComponent(m));if(!mounted.current||version!==seq.current)return;setRows(v.rows??[]);setRoles(v.roles??[]);setLoaded(true);}
  catch(e){if(version!==seq.current||!mounted.current)return;const status=(e as {status?:number}).status;if(status===401){setRows([]);setRoles([]);setLoaded(false);window.location.replace('/admin?sessionExpired=1');return;}if(status===403||status===404){setRows([]);setRoles([]);setLoaded(false);onAccessDenied();}setNotice((e as Error).message);}
  finally{if(version===seq.current&&mounted.current)setBusy(false);}
 }
 // New register fetches are scoped to this mounted content instance; an old response cannot replace a new register.
 useEffect(()=>{mounted.current=true;if(target)void load(target);return()=>{mounted.current=false;seq.current++;pending.current?.abort()}},[target]);
 const syncState=useSafeRefresh(async(mayApply,signal)=>{
  const m=target;if(!m)return;const current=seq.current;
  try{const v=await request('?module='+encodeURIComponent(m),undefined,signal);if(!mayApply()||current!==seq.current||!mounted.current)return;
   setRows(old=>JSON.stringify(old)===JSON.stringify(v.rows??[])?old:v.rows??[]);
   setRoles(old=>JSON.stringify(old)===JSON.stringify(v.roles??[])?old:v.roles??[]);
   if(actor.is_owner)setWorkspaceCache(cacheKey,v);setLoaded(true);setNotice('');
  }catch(e){if(!mayApply()||current!==seq.current||!mounted.current)return;const status=(e as {status?:number}).status;if(status===401||status===403||status===404){setRows([]);setRoles([]);setLoaded(false);if(status===401){window.location.replace('/admin?sessionExpired=1');return;}setNotice((e as Error).message);onAccessDenied();return;}throw e;}
 },!busy&&editor===undefined&&!!target,workspaceId+':'+module+':'+actor.id);
 if(doctorPortal)return workspaceId==='doctors'&&canRead(actor,module)?<main className="wa-main"><div className="wa-content"><DoctorAdministration key={actor.id+module} page={module} request={request} denied={onAccessDenied}/></div></main>:null;
 if(partner)return canRead(actor,module)?<main className="wa-main"><div className="wa-content"><PartnerDesk key={actor.id+module} page={module} request={request} denied={onAccessDenied}/></div></main>:null;
 if(agreements)return <main className="wa-main"><div className="wa-content"><Agreements actor={actor} page={module} request={request} denied={onAccessDenied}/></div></main>;
 if(module==='hospital-partnerships')return <main className="wa-main"><div className="wa-content"><Partnerships actor={actor} request={request} denied={onAccessDenied}/></div></main>;
 if(module==='hospital-outreach')return <main className="wa-main"><div className="wa-content"><Outreach key={JSON.stringify([actor.id,actor.permissions])} actor={actor} request={request} denied={onAccessDenied}/></div></main>;
 if(isHospitalModule(module))return <main className="wa-main"><div className="wa-content"><HospitalDesk actor={actor} page={module} request={request} denied={onAccessDenied}/></div></main>;
 if(clinical&&canRead(actor,module))return <main className="wa-main"><div className="wa-content"><DoctorOperations key={JSON.stringify([module,actor.id,actor.permissions,(actor as {emsRevision?:string}).emsRevision])} page={module} request={request}/></div></main>;
 if(workspaceId==='doctors'&&(!module||module==='doctors')&&canRead(actor,'doctors'))return <main className="wa-main"><div className="wa-content"><DoctorDesk overview={!module} request={request}/></div></main>;
 if(!module)return <CommandHome key={JSON.stringify(actor)} actor={actor} workspace={workspaceId}/>;
const filtered=rows.filter(r=>(!qaOnly||r.qa_account===true)&&Object.values(r).map(String).join(' ').toLowerCase().includes(search.toLowerCase()));const columns=cols[module]??['title','status','detail','updated_at'];const selected=modules.find(m=>m[0]===module);
 if(loaded&&['treatments','media','seo','settings'].includes(module))return <main className="wa-main" data-welmity-sync={syncState}><div className="wa-content">
  {syncState==='stale'&&<p className="wa-small" role="status">Background updates unavailable. Showing last loaded records.</p>}
  <div className="wa-heading"><div><span className="wa-eyebrow">WELMITY / {selected?.[2]}</span><h1>{selected?.[1]}</h1><p>{registerInfo[module]??'Manage authorized records and review current status.'}</p></div>
  <div className="wa-actions">{write&&can(module+'.create')&&<button className="wa-primary" onClick={()=>setEditor(null)}>＋ Add record</button>}</div></div>
  {notice&&<p role="alert" className="wa-error">{notice}</p>}
  <CatalogRows key={module} module={module} rows={rows} roles={roles} creating={editor===null} dismiss={()=>setEditor(undefined)} refresh={()=>void load(module)}/>
 </div></main>;
 return <>
 {module==='audit'&&actor.is_owner&&loaded&&<RoleAudit/>}
<main className="wa-main" data-welmity-sync={syncState} data-welmity-editing={busy||editor!==undefined?'true':'false'}><div className="wa-content">{syncState==='stale'&&<p className="wa-small" role="status">Background updates unavailable. Showing last loaded records.</p>}<div className="wa-heading"><div><span className="wa-eyebrow">WELMITY / {selected?.[2]??'ACCESS'}</span><h1>{selected?.[1]??'No modules assigned'}</h1><p>{module==='dashboard'?'Your authorized workspace at a glance.':registerInfo[module]??'Manage authorized records and review current status.'}</p></div>{module&&<div className="wa-actions">{loaded&&write&&module!=='users'&&module!=='cms'&&!isHospitalModule(module)&&!isDoctorModule(module)&&!isPricingModule(module)&&!isOperationsModule(module)&&module!=='portal-accounts'&&<button className="wa-primary" onClick={()=>setEditor(null)}>＋ Add record</button>}</div>}</div>{notice&&<p role="alert" className="wa-error">{notice}</p>}{!loaded?(busy?<RegisterSkeleton/>:<div className="wa-panel" role="status">Records are not available. Automatic updates will retry.</div>):module==='users'||module==='roles'?<StaffRegister key={module} module={module} rows={rows} owner={actor.is_owner} refresh={()=>void load(module)} profileDelegate={!actor.is_owner&&can('staff_profile.rename')} sessionDelegate={!actor.is_owner&&can('staff_sessions.revoke')} edit={setEditor} request={request}/>:module==='cms'?<CmsEditor rows={rows} selected={cmsSelected} setSelected={setCmsSelected} write={write} publish={write&&can('cms.publish')} request={request} refresh={()=>void load(module)}/>:module==='portal-accounts'?<TestPortalWorkspace rows={rows} options={roles} write={write} request={request} refresh={()=>void load(module)}/>:isOperationsModule(module)?<OperationsWorkspace key={module} module={module} rows={rows} options={roles} write={write} request={request} refresh={()=>void load(module)}/>:isPricingModule(module)?<PricingWorkspace key={module} module={module} rows={rows} options={roles} write={write} request={request} refresh={()=>void load(module)}/>:isDoctorModule(module)?<DoctorWorkspace removable={actor.removalPages?.includes('doctors')} afterRemoval={()=>void load(module,true)} key={module} module={module} rows={rows} options={roles} write={write} verify={write&&can(`${module}.verify`)} publish={write&&can(`${module}.publish`)} request={request} refresh={()=>void load(module)}/>:module?<div className="wa-panel"><div className="wa-toolbar">{module==='users'&&actor.is_owner&&<label><input type="checkbox" checked={qaOnly} onChange={e=>setQaOnly(e.target.checked)}/> QA accounts only</label>}<label className="wa-search">⌕ <input placeholder="Search loaded records" value={search} onChange={e=>setSearch(e.target.value)}/></label><span>{filtered.length} of {rows.length} records · up to 500</span></div><div className="wa-table-scroll"><table><thead><tr>{columns.map(c=><th key={c}>{pretty(c)}</th>)}{write&&<th>Actions</th>}</tr></thead><tbody>{filtered.map((r,i)=><tr key={value(r,'id')||value(r,'slug')||i}>{columns.map(k=><td key={k}>{module==='roles'&&k==='permissions'&&r.is_owner?'Full access':<Cell v={r[k]} k={k}/>}</td>)}{write&&<td>{r.is_owner?<span>Protected</span>:<button className="wa-text" onClick={()=>setEditor(r)}>Edit →</button>}</td>}</tr>)}{!filtered.length&&<tr><td colSpan={columns.length+(write?1:0)} className="wa-empty">No matching records.</td></tr>}</tbody></table></div></div>:<div className="wa-panel">Ask the owner to assign module permissions.</div>}<div className="wa-footer">WELMITY · Development administration workspace · No live patient data</div></div></main>{editor!==undefined&&<Editor module={module} row={editor} roles={roles} close={()=>setEditor(undefined)} saved={()=>{clearWorkspaceCache();setEditor(undefined);void load(module)}}/>}</>}
