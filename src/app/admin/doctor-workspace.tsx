'use client';
// WELMITY safe background synchronization: keep the modal on its reviewed record.
import {useState,type FormEvent} from 'react';
import ProviderRemoval from './provider-removal';
import {doctorFields,type DoctorField} from '../../lib/admin/doctor-fields';
import './hospital.css';
import RecordModal,{recordFormId} from './record-modal';
import {useRegisterActions,RecordLifecycle} from './register-authority';
import {reviewAction,statusChoices} from '../../lib/admin/ems-access';
type Row=Record<string,unknown>;
type Props={removable?:boolean;afterRemoval:()=>void;module:string;rows:Row[];options:Row[];write:boolean;verify:boolean;publish:boolean;request:(path?:string,body?:Row)=>Promise<unknown>;refresh:()=>void};
const val=(r:Row,k:string)=>String(r[k]??'');
const labels:Record<string,string>={doctors:'Doctor','doctor-credentials':'Credential','doctor-affiliations':'Affiliation','doctor-schedules':'Schedule','doctor-commercial':'Commercial record'};
function fieldValue(f:DoctorField,r:Row|null,options:Row[]){const v=r?.[f.key];if(f.kind==='date')return typeof v==='string'?v.slice(0,10):'';if(f.kind==='time')return typeof v==='string'?v.slice(0,5):'';if(f.kind==='number'||f.kind==='decimal')return v==null?'':Number(v);if(f.kind==='doctor'||f.kind==='hospital')return v??options.find(o=>o.type===f.kind)?.id??'';if(f.kind==='select')return f.options?.includes(String(v))?v:f.options?.[0]??'';return Array.isArray(v)?v.join(', '):v??''}
function Detail({module:m,row,options,request,refresh,close,...access}:Omit<Props,'rows'>&{row:Row|null;close:()=>void}){
 const can=useRegisterActions(m),master=m==='doctors',evidence=m==='doctor-credentials'||m==='doctor-affiliations';
 const decisions=['confirmed','rejected','archived'].filter(v=>can(reviewAction(v))&&(row?.status!=='archived'||can('restore')&&v!=='archived'));
 const write=access.write&&can(row?'edit':'create')&&(!evidence||row?.status!=='archived'||can('restore'))&&(m!=='doctor-commercial'||can('financial'));
 const verify=evidence?decisions.length>0:can('verify'),publish=master&&can('publish'),unpublish=master&&can('unpublish');
 const [form,setForm]=useState<Row>(()=>Object.fromEntries(doctorFields[m].map(f=>[f.key,fieldValue(f,row,options)])));
 const [error,setError]=useState(''),[busy,setBusy]=useState(false),[dirty,setDirty]=useState(false),[reviewed,setReviewed]=useState(false),[note,setNote]=useState(''),[decision,setDecision]=useState(decisions[0]??'');
 async function submit(operation:'draft'|'review'|'verify'|'publish'|'unpublish',extra:Row={}){
  if(busy||!(operation==='draft'?write:row&&!dirty&&(operation==='unpublish'?unpublish:reviewed&&(operation==='publish'?publish:verify))))return;
  setError('');setBusy(true);
  try{await request('',{...extra,action:'save',module:m,operation,edit:!!row,...(row?{id:row.id,slug:row.slug,version:row.version}:{})});close();refresh()}
  catch(e){setError((e as Error).message)}finally{setBusy(false)}
 }
 function save(e:FormEvent){e.preventDefault();void submit('draft',form)}
 return <RecordModal title={row?String(row.name??row.title??row.reference??row.doctor_name??labels[m]):`Create ${labels[m].toLowerCase()}`} eyebrow={row?'Record details':'New record'} busy={busy} close={close} write={write} saveLabel={row?'Save changes':'Create draft'} error={error}>
  {row&&<div className="wh-record-status"><span>Version {val(row,'version')}</span><span>{master?row.verified_version===row.version?'Current draft verified':'Review required':val(row,'status')}</span>{master&&<><span>{row.live?row.published_version===row.version?'Live · current version':'Live · previous version':'Not live'}</span>{row.current_credentials!=null&&<span>{val(row,'current_credentials')} current registrations</span>}</>}</div>}
  <form id={recordFormId} className="wa-form wh-form" onSubmit={save}>{doctorFields[m].map(f=>{
   const locked=!!row&&(f.key==='slug'||f.kind==='doctor'),numeric=f.kind==='number'||f.kind==='decimal';
   const change=(v:unknown)=>{setForm(x=>({...x,[f.key]:v}));setDirty(true);setReviewed(false)};
   const attrs={value:String(form[f.key]??''),disabled:busy||!write||locked,required:f.required};
   return <label key={f.key} className={f.kind==='textarea'?'wh-wide':undefined}>{f.label}
    {f.kind==='textarea'?<textarea {...attrs} maxLength={f.max} onChange={e=>change(e.target.value)}/>:
     f.kind==='select'?<select {...attrs} onChange={e=>change(e.target.value)}>{statusChoices(f.key,f.options,row?.status,can).map(v=><option key={v}>{v}</option>)}</select>:
     f.kind==='doctor'||f.kind==='hospital'?<select {...attrs} onChange={e=>change(e.target.value)}>{options.filter(o=>o.type===f.kind).map(o=><option key={val(o,'id')} value={val(o,'id')}>{val(o,'name')}</option>)}</select>:
     <input {...attrs} type={numeric?'number':f.kind??'text'} maxLength={f.max} step={f.kind==='decimal'?'0.01':undefined} onChange={e=>change(numeric&&e.target.value!==''?Number(e.target.value):e.target.value)}/>}
   </label>
  })}</form>
  {!master&&!evidence&&<RecordLifecycle module={m} row={row} request={request} refresh={refresh} close={close} disabled={busy||dirty}/>}
  {row&&(master||evidence)&&(verify||publish||unpublish)&&<div className="wh-review">
   <h3>{master?'Verification & publication':'Evidence review'}</h3>
   {dirty&&<p>Save changes before reviewing this version.</p>}
   {(verify||publish)&&<label className="wh-check"><input type="checkbox" checked={reviewed} disabled={busy||dirty} onChange={e=>setReviewed(e.target.checked)}/>I have independently reviewed the current record and supporting evidence.</label>}
   {master&&verify&&<label className="wh-note">Verification notes (required)<textarea value={note} maxLength={1000} disabled={busy} onChange={e=>setNote(e.target.value)}/></label>}
   {evidence&&verify&&<label>Decision<select value={decision} disabled={busy} onChange={e=>{setDecision(e.target.value);setReviewed(false)}}>{decisions.map(s=><option key={s}>{s}</option>)}</select></label>}
   <div className="wa-actions">
    {verify&&<button type="button" className="wa-secondary" disabled={busy||dirty||!reviewed||master&&!note.trim()} onClick={()=>void (master?submit('verify',{reviewed,note}):submit('review',{reviewed,status:decision}))}>{master?'Verify draft':'Save review'}</button>}
    {master&&publish&&<button type="button" className="wa-primary" disabled={busy||dirty||!reviewed||row.verified_version!==row.version} onClick={()=>void submit('publish',{reviewed})}>Publish</button>}
    {master&&unpublish&&row.live===true&&<button type="button" className="wa-secondary" disabled={busy||dirty} onClick={()=>{if(window.confirm('Unpublish this doctor profile?'))void submit('unpublish')}}>Unpublish</button>}
   </div>
  </div>}
 </RecordModal>
}
export default function DoctorWorkspace(props:Props){
 const [checked,pick]=useState<string[]>([]);
 const {module:m,rows,options}=props,can=useRegisterActions(m),create=props.write&&can('create');
 const [search,setSearch]=useState(''),[filter,setFilter]=useState('all'),[selection,setSelection]=useState<string|null>(null);
 const master=m==='doctors',key=(r:Row)=>val(r,master?'slug':'id'),chosen=rows.find(r=>key(r)===selection);
 const filtered=rows.filter(r=>[r.name,r.doctor_name,r.hospital_name,r.reference,r.kind,r.city,r.title,r.day,r.mode].map(String).join(' ').toLowerCase().includes(search.toLowerCase())&&(filter==='all'||(master?(filter==='live'?r.live===true:r.verified_version!==r.version):filter==='expired'?r.expired===true:filter==='due in 30 days'?r.expiring===true:r.status===filter)));
 const eligible=master||options.some(x=>x.type==='doctor')&&(m!=='doctor-affiliations'||options.some(x=>x.type==='hospital'));
 const filters=master?['live','review']:['doctor-affiliations','doctor-credentials'].includes(m)?['pending','confirmed','rejected','archived','expired','due in 30 days']:[...new Set([...rows.map(r=>val(r,'status')).filter(Boolean),...(m==='doctor-commercial'?['expired','due in 30 days']:[])])];
 return <div className="wh-workspace" data-welmity-editing={selection!==null?'true':'false'}>
  <div className="wh-stats"><div><small>Loaded records</small><strong>{rows.length}</strong></div><div><small>{master?'Published':'Active / confirmed'}</small><strong>{rows.filter(r=>master?r.live===true:['active','confirmed'].includes(String(r.status))&&r.expired!==true).length}</strong></div><div><small>{master?'Review needed':'Expired'}</small><strong>{rows.filter(r=>master?r.verified_version!==r.version:r.expired===true).length}</strong></div></div>
  <p className="wc-info">{master?'Doctor master — independent review and current medical registration required for publication.':m==='doctor-credentials'?'Private professional evidence references; no file uploads.':m==='doctor-affiliations'?'Link doctors to registered hospital branches; independently review affiliation evidence.':m==='doctor-schedules'?'Internal recurring consultation availability in IST. Not a booking system.':'Restricted commercial register. Fees and commissions remain private.'} No patient information.</p>
  <div className="wa-panel"><div className="wa-toolbar"><label className="wa-search">⌕ <input aria-label="Search doctor records" placeholder="Search name, city or reference" value={search} onChange={e=>{pick([]);setSearch(e.target.value)}}/></label>
   <select className="wh-filter" aria-label="Filter records" value={filter} onChange={e=>{pick([]);setFilter(e.target.value)}}><option value="all">All records</option>{filters.map(s=><option key={s}>{s}</option>)}</select><span>{filtered.length} of {rows.length} · up to 500</span>
   {master&&props.removable&&<ProviderRemoval page="doctors" keys={filtered.map(key).filter(k=>checked.includes(k))} request={props.request} complete={()=>{pick([]);props.afterRemoval()}}/>}
   {create&&<button className="wa-primary" disabled={!eligible} onClick={()=>setSelection('__new__')}>＋ Add {labels[m].toLowerCase()}</button>}
  </div>
  {create&&!eligible&&<p className="wc-info">An accessible doctor{m==='doctor-affiliations'?' and hospital':''} is required to create this record.</p>}
  <div className="wa-table-wrap"><table className="wa-table"><thead><tr><th>Doctor</th><th>{master?'City':labels[m]}</th><th>Status</th><th>{master?'Publication':'Validity'}</th><th>Actions</th></tr></thead>
   <tbody>{filtered.map(r=><tr key={key(r)}><td>{master&&props.removable&&<input type="checkbox" aria-label={'Select '+val(r,'name')} checked={checked.includes(key(r))} onChange={e=>pick(e.target.checked?[...checked,key(r)]:checked.filter(k=>k!==key(r)))}/>} {val(r,master?'name':'doctor_name')}</td><td>{master?val(r,'city'):[r.hospital_name,r.kind,r.title,r.reference,r.day,r.mode].filter(Boolean).join(' · ')}</td><td>{master?r.verified_version===r.version?'Verified':'Review required':val(r,'status')}</td><td>{master?r.live?'Live':'Not live':r.expired?'Expired':val(r,'expires_on').slice(0,10)||'—'}</td><td><button className="wa-secondary" onClick={()=>setSelection(key(r))}>{can('edit')?'Edit':'View'}</button></td></tr>)}</tbody>
  </table>{!filtered.length&&<p className="wa-small">No matching records.</p>}</div></div>
  {(chosen||selection==='__new__'&&create&&eligible)&&<Detail key={selection} {...props} row={chosen??null} close={()=>setSelection(null)}/>}
 </div>
}
