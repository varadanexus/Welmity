'use client';
import {useEffect,useState} from 'react';
import {choices,dates,fields,label,numbers,sections,validate} from '@/lib/institution';
import {specialities} from '@/lib/specialities';
import {Modal,Table} from '@/components/portal/ui';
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
export function Editor({section,data,seed,exit}:{section:string;data:Row;seed:Row;exit:()=>void}){
 const [values,set]=useState<Row>(seed.values),[item,record]=useState<Row>(seed.item||{}),[step,move]=useState(0),[busy,wait]=useState(false),[message,note]=useState(''),[dirty,mark]=useState(false);
  const last=2,review=step===1,final=step===last;
 const attachments=useAttachments({...data,page:'contact'},section,item,()=>send('save',true));
 const locked=busy||!!attachments.batch.pending;
 useEffect(()=>{function warn(e:BeforeUnloadEvent){if(dirty||locked)e.preventDefault()}window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn)},[dirty,locked]);
 function change(key:string,value:string){set({...values,[key]:value});mark(true);note('')}
 async function send(task:string,keep=false):Promise<Row|undefined>{
  const submit=task==='submit',manifest=attachments.batch.files.map(f=>f.id);
  const problem=validate(section,values,submit);
  if(section==='files'&&!values.category){note('Choose a category before saving or attaching files.');return}
  if(problem){note(problem);return}
  if(submit&&section==='files'&&(values.action==='Remove'?manifest.length:!manifest.length)){note('Check the files for this action.');return}
  wait(true);note('');
  try{
   const result=await invoke(data,section,task,{id:item.id,rev:item.rev,stamp:seed.stamp,values,manifest});
   mark(false);record(result);if(!keep)exit();return result;
  }catch(e){note(e instanceof Error?e.message:'Save unavailable.')}finally{wait(false)}
 }
  const keys=fields[section];
  const stage=step===0?'Enter or update information':step===1?'Review details and supporting documents':'Submit for WELMITY review';
  return <Modal title={sections[section]} close={()=>{if(!locked&&(!dirty||confirm('Discard unsaved edits?')))exit()}}>
 <div className="hi-body" key={step}>
  <small>Step {step+1} of 3 · {stage}</small><progress max={3} value={step+1}/>
 {item.feedback&&<p>{item.feedback}</p>}
  {step===0&&<fieldset className="hi-grid" disabled={locked}>{keys.map(k=>{
  const options=choices[section+'.'+k]||choices[k],val=String(values[k]??'');
  const attrs={value:val,onChange:(e:React.ChangeEvent<HTMLInputElement|HTMLSelectElement|HTMLTextAreaElement>)=>change(k,e.target.value)};
  return <label key={k}>{label(k)}{k==='specialty'?<select multiple size={6} value={val.split(',').map(x=>x.trim())} onChange={e=>change(k,Array.from(e.target.selectedOptions,x=>x.value).join(','))}>{specialities.map(s=><option key={s.slug} value={s.slug}>{s.name}</option>)}</select>:options?<select {...attrs} disabled={section==='files'&&k==='category'&&!!item.id}><option value="">Select</option>{options.filter(o=>section!=='files'||k!=='action'||(values.ref?o!=='Add':o==='Add')).map(o=><option key={o}>{o}</option>)}</select>:['description','address','facilities','services','responsibilities','other_services'].includes(k)?<textarea {...attrs} rows={4}/>:<input {...attrs} type={dates.includes(k)?'date':numbers.includes(k)?'number':k==='email'?'email':'text'} min={numbers.includes(k)?0:undefined}/>}</label>
 })}</fieldset>}
  {review&&<><Compare section={section} values={values} before={seed.before}/>{(data.test||data.scope.rights.includes('upload'))&&values.action!=='Remove'&&<Attachments c={{data,attachments,busy,draft:{item}}}/>}<p>{attachments.batch.files.length} files · Review only. No automatic registration, verification or publication.</p></>}
  {final&&<p>Final step: submit this reviewed request to WELMITY. Submission does not approve, verify or publish the information.</p>}
  </div><footer>{message&&<p role="alert">{message}</p>}<div className="ep-tools">{step>0&&<button disabled={locked} onClick={()=>move(step-1)}>Back</button>}<button disabled={locked} onClick={()=>send('save')}>Save draft</button>{final?<button disabled={locked||attachments.blocked} onClick={()=>send('submit')}>Submit for review</button>:<button disabled={locked} onClick={()=>move(step+1)}>Continue</button>}</div></footer></Modal>
}
