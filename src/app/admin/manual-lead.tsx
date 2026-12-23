'use client';
import {useEffect,useRef,useState} from 'react';
import {Choice,Zone,countries} from '../../components/choice';
import Phone from '../../components/country-phone-input';
import {leadGroups,entities,services,origins} from '../../lib/lead-groups';
import Icon from './command-icons';
type Group=keyof typeof entities;
type Props={initial?:Group;ready:boolean;owners:{id:string;display_name:string}[];busy:boolean;error:string;close:()=>void;create:(fields:Record<string,string>,token:string)=>void};
export default function ManualLead({initial,ready,owners,busy,error,close,create}:Props){
 const dialog=useRef<HTMLDialogElement>(null),dirty=useRef(false),[token]=useState(()=>crypto.randomUUID());
 const [selections,remember]=useState<Record<string,string>>({});
 const [group,setGroup]=useState<Group|''>(initial??''),[mobile,phone]=useState(''),[whatsapp,wa]=useState(''),[due,schedule]=useState('');
 useEffect(()=>{const d=dialog.current!;d.showModal();return()=>d.close()},[]);
 function cancel(){if(!busy&&(!dirty.current||confirm('Discard this unsaved lead?')))close()}
 const field=(key:string,label:string,max=100,type='text')=><label>{label}<input type={type} name={key} maxLength={max}/></label>;
 const options=(key:string,label:string,items:string[])=><label>{label}<select name={key} required {...(key==='entity'||key==='service'?{value:selections[group+':'+key]??items[0],onChange:(e:React.ChangeEvent<HTMLSelectElement>)=>{const v=e.target.value;remember(old=>({...old,[group+':'+key]:v}))}}:{})}>{items.map(v=><option key={v}>{v}</option>)}</select></label>;
 return <dialog ref={dialog} aria-label="Add Lead" className="lead-detail-modal" onCancel={e=>{e.preventDefault();cancel()}}><form className="lead-modal-shell" autoComplete="off" onInput={()=>dirty.current=true} onChange={()=>dirty.current=true} onSubmit={e=>{
  e.preventDefault();if(!ready||busy||!confirm('Create a real lead with this contact evidence?'))return;
  const fields=Object.fromEntries(new FormData(e.currentTarget)) as Record<string,string>;
  create({...fields,mobile,whatsapp,due:due?new Date(due).toISOString():''},token)
 }}><header className="lead-modal-header"><h2>Add Lead</h2><button type="button" className="lead-modal-close" aria-label="Cancel creation" onClick={cancel}><Icon name="lead-x" size={22}/></button></header>
 {!ready&&<p role="status">Preview only · Saving requires the manual intake migration.</p>}{error&&<p role="alert">{error}</p>}
 <div className="lead-body"><fieldset className="lead-edit-form" disabled={busy}>
 <h3>Classification</h3><label>Lead category<select name="group" required value={group} onChange={e=>setGroup(e.target.value as Group)}><option value="">Select category</option>{Object.keys(entities).map(g=><option key={g} value={g}>{leadGroups[g as Group]}</option>)}</select></label>
 {group&&<div key={group}>{options('entity','Entity type',entities[group])}</div>}
 <h3>Contact</h3>{field('name','Individual or contact person')}{field('organization','Organization',180)}{field('designation','Designation')}
 <label>Country<Choice name="country" label="Country" required options={countries}/></label>{field('city','City')}{field('address','Address',300)}
 <Phone patient label="Mobile" value={mobile} onChange={v=>{dirty.current=true;phone(v)}}/><Phone patient label="WhatsApp · if different" value={whatsapp} onChange={v=>{dirty.current=true;wa(v)}}/>{field('email','Email',254,'email')}{field('language','Preferred language',50)}{options('method','Preferred method',['phone','whatsapp','email'])}{field('time','Preferred local time',5,'time')}<label>Time zone<Zone name="timezone" date={due}/></label>
 <h3>Enquiry</h3>{group&&<div key={'service'+group}>{options('service','Service',services[group])}</div>}
 {field('description','Enquiry description',600)}{group&&field('requirements',({patients:'Treatment or consultation needs',hospitals:'Facilities, services and accreditation',referrals:'Referral region and support needed',concierge:'Destination, dates and assistance',others:'Additional information'})[group],500)}
 {options('source','Source',origins)}{field('sourceDetail','Source description',200)}
 <h3>Workflow</h3>{options('status','Initial status',['new','contacted'])}{options('priority','Priority',['normal','high','urgent'])}
 <label>Coordinator<select name="assigned"><option value="">Unassigned</option>{owners.map(o=><option value={o.id} key={o.id}>{o.display_name}</option>)}</select></label>
 <label>Next follow-up · {Intl.DateTimeFormat().resolvedOptions().timeZone}<input type="datetime-local" value={due} onChange={e=>schedule(e.target.value)}/></label>{field('note','Internal note · no clinical details',1000)}
 <h3>Contact permission · never grants marketing consent</h3>{options('permission','Permission for service contact',['unknown','declined','granted'])}{field('consentSource','Consent source',120)}{field('evidence','Evidence, date and recording reference',500)}
 </fieldset></div><footer className="lead-footer"><button type="button" onClick={cancel}>Cancel</button><button className="lead-primary" disabled={!ready||busy}>Create Lead</button></footer></form></dialog>
}
