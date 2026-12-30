'use client';
// WELMITY safe background synchronization
import {useState,type FormEvent} from 'react';
import {hospitalFields,type HospitalField} from '../../lib/admin/hospital-fields';
import './hospital.css';
import RecordModal,{recordFormId} from './record-modal';
import {useRegisterActions,RecordLifecycle} from './register-authority';
import {reviewAction,statusChoices} from '../../lib/admin/ems-access';
type Row=Record<string,unknown>;
type Props={module:string;rows:Row[];options:Row[];write:boolean;verify:boolean;publish:boolean;request:(path?:string,body?:Row)=>Promise<unknown>;refresh:()=>void};
const val=(r:Row,k:string)=>String(r[k]??'');
const keyFor=(m:string,r:Row)=>val(r,m==='hospitals'?'slug':'id');
const date=(x:unknown)=>typeof x==='string'?x.slice(0,10):'';
const labels:Record<string,string>={hospitals:'Hospital / branch', 'hospital-credentials':'Credential', 'hospital-commercial':'Commercial record'};
function populate(module:string,row:Row|null,opts:Row[]){const d:Row={};for(const f of hospitalFields[module]){const v=row?.[f.key]??(f.key==='reminder_days'?30:undefined);d[f.key]=f.kind==='date'?date(v):f.kind==='number'?(v==null?'':Number(v)):f.kind==='hospital'?(v??opts[0]?.id??''):f.kind==='select'?(f.options?.includes(String(v))?v:f.options?.[0]??''):Array.isArray(v)?v.join(', '):v??'';}return d}
function Field({field,value,options,locked,disabled,change}:{field:HospitalField;value:unknown;options:Row[];locked:boolean;disabled:boolean;change:(v:unknown)=>void}){const f=field;
 if(f.key==='category'||f.key==='issuer'){
  const values=f.key==='category'?['Clinical establishment registration','NABH','NABL','JCI','ISO 9001','Blood bank licence','Pharmacy licence','Fire safety certificate','Biomedical waste authorization','Radiology licence']:['NABH','NABL','Joint Commission International','State Health Department','State Pollution Control Board','Atomic Energy Regulatory Board','State Drugs Control Department'];
  return <label>{f.label}{f.required?' *':' · Optional'}<input list={'hd-'+f.key} placeholder="Search or enter another value" maxLength={f.max} required={f.required} disabled={disabled} value={String(value??'')} onChange={e=>change(e.target.value)}/><datalist id={'hd-'+f.key}>{values.map(v=><option key={v} value={v}/>)}</datalist></label>
 }
 return <label className={f.kind==='textarea'?'wh-span':''}>{f.label}{f.required?' *':''}{f.kind==='textarea'?<textarea value={String(value??'')} rows={3} maxLength={f.max} required={f.required} disabled={disabled} onChange={e=>change(e.target.value)}/>:f.kind==='select'||f.kind==='hospital'?<select value={String(value??'')} disabled={disabled||locked} required={f.required} onChange={e=>change(e.target.value)}>{f.kind==='hospital'?<><option value="">Select hospital</option>{options.map(o=><option key={val(o,'id')} value={val(o,'id')}>{val(o,'name')}</option>)}</>:f.options?.map(o=><option key={o} value={o}>{o.replaceAll('_',' ')}</option>)}</select>:<input type={f.kind==='date'?'date':f.kind==='number'?'number':'text'} value={String(value??'')} maxLength={f.max} min={f.kind==='number'?f.key==='reminder_days'?1:0:undefined} max={f.kind==='number'?(f.key==='commission_percent'?100:f.key==='reminder_days'?365:100000):undefined} step={f.kind==='number'?(f.key==='commission_percent'?0.0001:1):undefined} disabled={disabled} readOnly={locked} required={f.required} onChange={e=>change(f.kind==='number'?(e.target.value===''?'':Number(e.target.value)):e.target.value)}/>} {f.hint&&<small>{f.hint}</small>}</label>}
export function Detail({module,row,options,write,verify,publish,request,refresh,onClose,history}:{history?:React.ReactNode;module:string;row:Row|null;options:Row[];write:boolean;verify:boolean;publish:boolean;request:Props['request'];refresh:()=>void;onClose:()=>void}){const [form,setForm]=useState<Row>(()=>populate(module,row,options));const [busy,setBusy]=useState(false);const [message,setMessage]=useState('');const [reviewed,setReviewed]=useState(false);const [note,setNote]=useState('');const [reviewStatus,setReviewStatus]=useState('confirmed');const [dirty,setDirty]=useState(false);const m=module;const isMaster=m==='hospitals',credential=m==='hospital-credentials';const existing=row!==null;
 const allows=useRegisterActions(m);
 const decisions=['confirmed','rejected','archived'].filter(v=>allows(reviewAction(v))&&(row?.status!=='archived'||allows('restore')&&v!=='archived'));
 const decision=decisions.includes(reviewStatus)?reviewStatus:decisions[0];
 verify=credential?!!decision:allows('verify');publish=isMaster&&allows('publish');
 write=allows(existing?'edit':'create')&&(m!=='hospital-commercial'||allows('financial'))&&(!credential||row?.status!=='archived'||allows('restore'));
 async function submit(operation:string,extra:Row={}){
  if(busy||!(operation==='draft'?write:existing&&!dirty&&(operation==='unpublish'?allows('unpublish'):reviewed&&(operation==='review'?decisions.includes(String(extra.status)):operation==='verify'?verify:operation==='publish'&&publish))))return setMessage('Operation not permitted.');
  setBusy(true);setMessage('');try{await request('',{...extra,action:'save',module:m,operation,edit:existing,...(existing?{id:row.id,slug:row.slug,version:row.version}:{})});onClose();refresh()}catch(e){setMessage((e as Error).message)}finally{setBusy(false)}}
 function save(e:FormEvent){e.preventDefault();void submit('draft',form)}
 return <RecordModal title={row?String(row.name??row.title??row.reference):`Create ${labels[m].toLowerCase()}`} eyebrow={row?'Record details':'New record'} busy={busy} close={()=>{if(!dirty||window.confirm('Discard unsaved changes?'))onClose()}} write={write} saveLabel={row?'Save changes':'Create draft'} error={message}>
  {row&&<div className="wh-record-status"><span>Version {val(row,'version')}</span><span>{isMaster?row.verified_version===row.version?'Current draft verified':'Review required':val(row,'status')}</span>
   {isMaster&&<><span>{row.live?row.published_version===row.version?'Live · current version':'Live · previous approved version':'Not live'}</span>{row.current_credentials!=null&&<span>{val(row,'current_credentials')} current credentials</span>}</>}{row.expired===true&&<span className="wh-expired">Expired</span>}</div>}
  {credential&&!write&&row?<dl className="hd-facts">{hospitalFields[m].map(f=><div key={f.key}><dt>{f.label}</dt><dd>{f.kind==='hospital'?val(row,'hospital_name'):String(form[f.key]??'')||'Not recorded'}</dd></div>)}</dl>:<form id={recordFormId} className="wa-form wh-form" onSubmit={save}>{hospitalFields[m].map(f=><Field key={f.key} field={f.key==='status'?{...f,options:statusChoices(f.key,f.options,row?.status,allows)}:f} value={form[f.key]} options={options} disabled={!write||busy} locked={existing&&(f.key==='slug'||f.kind==='hospital')} change={v=>{setDirty(true);setReviewed(false);setForm(old=>({...old,[f.key]:v}))}}/>)}</form>}
  {m==='hospital-commercial'&&<RecordLifecycle module={m} row={row} request={request} refresh={refresh} close={()=>{if(!dirty||window.confirm('Discard unsaved changes?'))onClose()}} disabled={busy||dirty}/>}
  {row&&(isMaster||credential)&&<div className="wh-review"><h3>{isMaster?'Verification & publication':'Credential review'}</h3>
   {isMaster&&<p>Only public listing fields and approved infrastructure details are published. Editing the master or credentials invalidates draft approval; the previous published snapshot remains live until replaced or unpublished.</p>}
   {!!row.verification_note&&<p>Last review: {val(row,'verification_note')}</p>}
   {(verify||publish)&&<label className="wh-check"><input type="checkbox" checked={reviewed} onChange={e=>setReviewed(e.target.checked)} disabled={dirty||busy}/>I have reviewed institutional identity, public copy, evidence and confidentiality.</label>}
   {verify&&isMaster&&<label className="wh-note">Verification notes (required)<textarea value={note} maxLength={1000} onChange={e=>setNote(e.target.value)} disabled={busy}/></label>}
   {credential&&verify&&<label>Decision<select value={decision} disabled={dirty||busy} onChange={e=>{setReviewStatus(e.target.value);setReviewed(false)}}>{decisions.map(v=><option key={v}>{v}</option>)}</select></label>}
   {credential&&decision==='archived'&&<label>Suspension reason (leave blank for archive)<input value={note} maxLength={400} onChange={e=>setNote(e.target.value)}/></label>}<div className="wa-actions">
    {verify&&<button className="wa-secondary" disabled={dirty||busy||!reviewed||isMaster&&!note.trim()} onClick={()=>void (isMaster?submit('verify',{reviewed,note}):submit('review',{reviewed,status:decision,suspension_reason:decision==='archived'?note:''}))}>{isMaster?'Verify draft':'Save review'}</button>}
    {publish&&<button className="wa-primary" disabled={dirty||busy||!reviewed||row.verified_version!==row.version} onClick={()=>void submit('publish',{reviewed})}>Publish</button>}
    {isMaster&&row.live===true&&allows('unpublish')&&<button className="wa-secondary" disabled={dirty||busy} onClick={()=>{if(window.confirm('Unpublish this hospital profile?'))void submit('unpublish')}}>Unpublish</button>}
   </div></div>}
 {history}
 </RecordModal>
}
