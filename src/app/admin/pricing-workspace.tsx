'use client';
// WELMITY safe background synchronization
import {useState,type FormEvent} from 'react';
import {pricingFields as allPricingFields} from '../../lib/admin/pricing-fields';
import {statusChoices} from '../../lib/admin/ems-access';
import './hospital.css';
import Modal,{recordFormId} from './record-modal';
import {RecordLifecycle} from './register-authority';
import './pricing.css';
import {useRegisterActions} from './register-authority';
type Row=Record<string,unknown>;type Props={module:string;rows:Row[];options:Row[];write:boolean;request:(path?:string,body?:Row)=>Promise<unknown>;refresh:()=>void};
const val=(r:Row,k:string)=>String(r[k]??'');const money=(r:Row,k:string)=>r[`${k}_min`]==null?'Not set':`${val(r,'currency')} ${Number(r[`${k}_min`]).toLocaleString('en-IN',{maximumFractionDigits:2})} – ${Number(r[`${k}_max`]).toLocaleString('en-IN',{maximumFractionDigits:2})}`;
function Edit({module:m,row,options,write,request,refresh,close}:{module:string;row:Row|null;options:Row[];write:boolean;request:Props['request'];refresh:()=>void;close:()=>void}){
 const allows=useRegisterActions(m);
 write=allows(row?'edit':'create')&&allows('financial');
 const pricingFields={[m]:allPricingFields[m].map(f=>f.key==='status'?{...f,options:statusChoices(f.key,f.options,row?.status,allows)}:f)};
 const [data,setData]=useState<Row>(()=>Object.fromEntries(pricingFields[m].map(f=>[f.key,f.kind==='date'?val(row??{},f.key).slice(0,10):row?.[f.key]??(f.kind==='select'?f.options?.[0]??'':'')])));const [busy,setBusy]=useState(false);const [error,setError]=useState('');
 async function save(e:FormEvent){e.preventDefault();if(!write)return;setBusy(true);setError('');try{await request('',{...data,action:'save',module:m,operation:'save',edit:!!row,id:row?.id,version:row?.version});close();refresh()}catch(e){setError((e as Error).message)}finally{setBusy(false)}}
 const [dirty,mark]=useState(false);
 return <Modal title={row?val(row,'title'):m==='packages'?'Create service package':'Create treatment price'} eyebrow={row?'Internal record':'New internal record'} busy={busy} close={close} write={write} saveLabel={row?'Save changes':'Create record'} error={error}>
  <form id={recordFormId} className="wa-form wh-form" onChange={()=>mark(true)} onSubmit={save}>{pricingFields[m].map(f=>{
   const attrs={required:f.required,disabled:!write||busy,value:val(data,f.key),onChange:(e:{target:{value:string}})=>{const v=e.target.value;setData(d=>({...d,[f.key]:v}))}};
   return <label key={f.key} className={f.kind==='textarea'?'wh-span':''}>{f.label}{f.required?' *':''}
    {f.kind==='textarea'?<textarea rows={3} maxLength={f.max} {...attrs}/>:['select','hospital','treatment'].includes(f.kind??'')?<select {...attrs}>{f.kind==='select'?f.options?.map(o=><option key={o}>{o}</option>):<><option value="">Select {f.kind}</option>{options.filter(o=>o.kind===f.kind).map(o=><option key={val(o,'id')} value={val(o,'id')}>{val(o,'name')} · {val(o,'id')}</option>)}</>}</select>:<input type={f.kind==='date'?'date':'text'} inputMode={f.kind==='amount'?'decimal':undefined} pattern={f.kind==='amount'?'[0-9]{1,10}(\\.[0-9]{1,2})?':undefined} maxLength={f.kind==='amount'?13:f.max} {...attrs}/>}
    {f.hint&&<small>{f.hint}</small>}</label>
  })}</form>
  {allows('financial')&&<RecordLifecycle module={m} row={row} request={request} refresh={refresh} close={close} disabled={busy||dirty}/>}
 </Modal>
}
export default function PricingWorkspace({module:m,rows,options,write,request,refresh}:Props){const [query,setQuery]=useState('');const [filter,setFilter]=useState('all');const [selected,setSelected]=useState<string|null>(null);const row=rows.find(r=>r.id===selected);const price=m==='treatment-pricing';const filtered=rows.filter(r=>[r.title,r.treatment_name,r.hospital_name,r.status,r.currency].map(String).join(' ').toLowerCase().includes(query.trim().toLowerCase())&&(filter==='all'||(filter==='expired'?r.expired===true:r.status===filter)));
 const allows=useRegisterActions(m);
 write=allows('create')&&allows('financial');
 return <div className="wh-workspace" data-welmity-editing={selected!==null?'true':'false'}><div className="wh-stats"><div><small>Loaded records</small><strong>{rows.length}</strong></div><div><small>Active / not expired</small><strong>{rows.filter(r=>r.status==='active'&&!r.expired).length}</strong></div><div><small>Expired</small><strong>{rows.filter(r=>r.expired).length}</strong></div></div><p className="wc-info">{price?'Restricted costing register. Hospital rates and indicative patient estimates remain internal.':'Service packages are internal planning records; not a public price, booking or payment system.'} No patient information. Nothing is published.</p><div className="wa-panel wh-list"><div className="wa-toolbar"><label className="wa-search">⌕ <input placeholder="Search title, treatment or hospital" value={query} onChange={e=>setQuery(e.target.value)}/></label><select className="wh-filter" aria-label="Filter by status" value={filter} onChange={e=>setFilter(e.target.value)}>{['all','draft','active','archived','expired'].map(v=><option key={v}>{v}</option>)}</select><span>{filtered.length} of {rows.length} · up to 500</span>{write&&<button className="wa-primary" onClick={()=>setSelected('__new__')}>＋ Add {price?'price':'package'}</button>}</div><div className="wa-table-scroll"><table><thead><tr><th>Title</th><th>Treatment</th>{price&&<><th>Hospital</th><th>Hospital cost</th></>}<th>Indicative fee</th><th>Status</th><th>Action</th></tr></thead><tbody>{filtered.map(r=><tr key={val(r,'id')}><td>{val(r,'title')}</td><td>{val(r,'treatment_name')||'—'}</td>{price&&<><td>{val(r,'hospital_name')}</td><td>{money(r,'cost')}</td></>}<td>{money(r,'estimate')}</td><td>{val(r,'status')}{r.expired===true&&<small className="wh-expired wh-sub">Expired</small>}</td><td><button className="wa-text" onClick={()=>setSelected(val(r,'id'))}>{write?'Open / edit':'View'} →</button></td></tr>)}{!filtered.length&&<tr><td colSpan={price?7:5} className="wa-empty">No matching records.</td></tr>}</tbody></table></div></div>{(selected==='__new__'&&write||row)&&<Edit key={`${m}:${selected}:${row?.version??0}`} module={m} row={row??null} options={options} write={write} request={request} refresh={refresh} close={()=>setSelected(null)}/>}</div>
}
