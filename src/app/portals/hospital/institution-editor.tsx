'use client';
import {useRef,useState} from 'react';
import {choices,dates,fields,label,numbers,sections,validate,branchFields,steps,requiredFields} from '@/lib/institution';
import {specialities} from '@/lib/specialities';
import {Table} from '@/components/portal/ui';
import {Workflow,Summary,Difference,stage,useGuide} from '@/components/portal/workflow';
import {Attachments,useAttachments} from './attachments';
import type {Row} from './navigation';
export async function invoke(data:Row,section:string,task:string,extra:Row={},signal?:AbortSignal):Promise<Row>{
 const res=await fetch('/api/partner-connect',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...extra,op:'institution',task,section,membership:data.scope.id,binding:data.binding}),cache:'no-store',signal});
 const value=await res.json();if(!res.ok){const e=Error(value.error||'The hospital workspace is unavailable.');Object.assign(e,{status:res.status});throw e}return value;
}
export function display(v:any){
 if(v===null||v===undefined||v==='')return 'Not recorded';
 if(typeof v==='boolean')return v?'Yes':'No';
 if(/^\d{4}-\d\d-\d\d$/.test(String(v)))return new Date(v).toLocaleDateString('en-GB',{dateStyle:'medium',timeZone:'UTC'});
 return String(v).replaceAll('_',' ');
}
export function Compare({section,values,before}:{section:string;values:Row;before:Row}){
 return <Table headers={['Field','Current at proposal','Proposed']} rows={fields[section].filter(k=>String(values[k]??'')!==String(before?.[k]??'')).map(k=>[label(k),display(before?.[k]),display(values[k])])}/>;
}
const groups:Record<string,string[][]>={
 profile:[['Hospital identity','name branch_name group_name hospital_type established description'],['Location & contact','address locality city state postal_code country email phone website'],['Regional settings','jurisdiction zone currency']],
 legal:[['Legal identity','name trading_name country jurisdiction registration_authority registration_type registry_key'],['Ownership & authority','role parent starts ends representative']],
 groups:branchFields.map((keys,i)=>[steps[i],keys.join(' ')]),
 clinical:[['Department & scope','department action specialty subspecialties centre_of_excellence'],['Clinical services','services treatments emergency critical_care'],['Availability & contact','operating_hours department_contact']],
 capacity:[['Beds & rooms','beds icu_beds critical_care_beds operation_theatres rooms private_rooms shared_rooms'],['Facilities & equipment','diagnostics equipment technology emergency_facilities ambulance pharmacy supporting_facilities accessibility facilities rehabilitation'],['Measurement source','as_of source']],
 international:[['Patient coordination','international_department coordinators languages interpreters email phone whatsapp'],['Travel & stay','visa_invitations airport_assistance transportation accommodation'],['Patient support','international_payments dietary_support accessibility_support other_services']],
 representatives:[['Representative & role','name designation department category responsibilities'],['Contact channels','email country_code phone whatsapp channel'],['Directory settings','priority activity']],
 credentials:[['Credential & issuer','kind category issuer reference'],['Validity & renewal','issued_on valid_from expires_on renewal']],
 files:[['Document & action','category action'],['Caption & description','caption description']]
};
export function Editor({section,data,seed,exit}:{section:string;data:Row;seed:Row;exit:(saved?:boolean)=>void}){
 const [values,set]=useState<Row>(seed.values),[item,record]=useState<Row>(seed.item||{}),[busy,wait]=useState(false),[message,note]=useState(''),[dirty,mark]=useState(false);
 const [key]=useState(()=>crypto.randomUUID()),pending=useRef(false);
 const attachments=useAttachments({...data,page:'contact'},section,item,()=>send('save',true));
 const locked=busy||!!attachments.batch.pending;
 const parts=groups[section],required=(requiredFields[section]||'').split(' '),files=attachments.batch.files;
 const docs=(data.test||data.scope.rights.includes('upload'))&&values.action!=='Remove';
 const stages=parts.map(([title,fields])=>{
  const keys=fields.split(' '),missing=keys.find(k=>required.includes(k)&&!String(values[k]??'').trim());
  const subset=Object.fromEntries(keys.map(k=>[k,String(values[k]??'').trim()]));
  const problem=missing?`Enter ${label(missing)}.`:['groups','representatives'].includes(section)&&keys.includes('phone')&&!values.email&&!values.phone?'Enter email or phone.':validate(section,subset,false);
  const started=Object.values(subset).some(Boolean);
  return stage(title,problem,started,!started&&!problem);
 });
 const fileError=section==='files'&&(values.action==='Remove'?!!files.length:!files.length)?'Check the files for this action.':docs&&attachments.blocked?'Finish or resolve the file transfers.':undefined;
 stages.push(stage('Supporting documents',fileError,!!files.length,!docs||!files.length),stage('Final review & submission',validate(section,values,true)));
 const guide=useGuide(stages,!!seed.item?.feedback||seed.item?.state==='Correction',seed.item?.feedback,!!seed.item?.id),step=guide.index;
 function change(key:string,value:string){set({...values,[key]:value});mark(true);note('');guide.reset()}
 async function send(task:string,keep=false):Promise<Row|undefined>{
  const submit=task==='submit',manifest=attachments.batch.files.map(f=>f.id);
  const problem=validate(section,values,submit);
  if(section==='files'&&!values.category){note('Choose a category before saving or attaching files.');return}
  if(problem){note(problem);return}
  if(submit&&section==='files'&&(values.action==='Remove'?manifest.length:!manifest.length)){note('Check the files for this action.');return}
  if(pending.current)return;pending.current=true;wait(true);note('');
  try{
   const result=await invoke(data,section,task,{id:item.id,rev:item.rev,requestKey:key,stamp:seed.stamp,values,manifest});
   mark(false);record(result);if(!keep)exit(true);return result;
  }catch(e){note(e instanceof Error?e.message:'Save unavailable.')}finally{pending.current=false;wait(false)}
 }
 const keys=parts[step]?.[1].split(' ')||[];
 return <Workflow title={sections[section]} reference={`${data.test?'TEST · ':''}${item.id?item.id.slice(0,8)+' · R'+item.rev:'New request'}`} state={item.state||'Draft'} steps={guide.states} index={step} go={guide.move} close={()=>exit(!!item.id)} dirty={dirty} busy={locked} feedback={seed.item?.feedback} error={message||guide.message} footer={guide.actions(locked,keep=>!dirty&&keep&&item.id?Promise.resolve(item):send('save',keep),()=>void send('submit'))}>
 <p>{[data.scope.name,data.scope.branch_name,seed.hospital].filter(Boolean).join(' · ')}</p>
 {step<parts.length&&<fieldset className="wf-grid" disabled={locked}>{keys.map(k=>{
  const options=choices[section+'.'+k]||choices[k],val=String(values[k]??'');
  const attrs={value:val,onChange:(e:React.ChangeEvent<HTMLInputElement|HTMLSelectElement|HTMLTextAreaElement>)=>change(k,e.target.value)};
  return <label key={k}>{label(k)}{k==='specialty'?<select multiple size={6} value={val.split(',').map(x=>x.trim())} onChange={e=>change(k,Array.from(e.target.selectedOptions,x=>x.value).join(','))}>{specialities.map(s=><option key={s.slug} value={s.slug}>{s.name}</option>)}</select>:options?<select {...attrs} disabled={section==='files'&&k==='category'&&!!item.id}><option value="">Select</option>{options.filter(o=>section!=='files'||k!=='action'||(values.ref?o!=='Add':o==='Add')).map(o=><option key={o}>{o}</option>)}</select>:['description','address','facilities','services','responsibilities','other_services'].includes(k)?<textarea {...attrs} rows={4}/>:<input {...attrs} type={dates.includes(k)?'date':numbers.includes(k)?'number':k==='email'?'email':'text'} min={numbers.includes(k)?0:undefined}/>}</label>
 })}</fieldset>}
 {step===parts.length&&(docs?<Attachments c={{data,attachments,busy,draft:{item}}}/>:<p>No supporting upload applies to this request.</p>)}
 {guide.final&&<><h4>Current register</h4><Summary values={seed.before} keys={fields[section]}/>{parts.map(([title,group],i)=><div className="wf-card" key={title}><button onClick={()=>guide.move(i)}>Edit · {title}</button><Difference before={seed.before} after={Object.fromEntries(group.split(' ').map(k=>[k,values[k]]))} caption="Current"/></div>)}<button onClick={()=>guide.move(parts.length)}>Supporting documents · {files.length}</button>{files.map((f:Row)=><p key={f.id}>{f.filename||f.name}</p>)}{guide.review}</>}
 </Workflow>
}
