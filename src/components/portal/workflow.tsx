'use client';
import {useEffect,useId,useRef,useState,type ReactNode} from 'react';
import {label} from '@/lib/partner';
import './workflow.css';

export type Stage={title:string;status:string;problem?:string};
type Props={title:string;reference:string;state:string;steps:Stage[];index:number;go:(i:number)=>void;close:()=>void;busy?:boolean;dirty?:boolean;feedback?:string;error?:string;footer:ReactNode;children:ReactNode};
export function Workflow({title,reference,state,steps,index,go,close,busy,dirty,feedback,error,footer,children}:Props){
 const ref=useRef<HTMLDialogElement>(null),panel=useRef<HTMLDivElement>(null),id=useId();
 const applicable=steps.filter(x=>x.status!=='Not applicable'),done=applicable.filter(x=>['Completed','Reviewed'].includes(x.status)).length;
 useEffect(()=>{
  const node=ref.current!,root=document.documentElement,prior=root.style.overflow,trigger=document.activeElement;
  node.showModal();root.style.overflow='hidden';
  return()=>{node.close();root.style.overflow=prior;if(trigger instanceof HTMLElement&&trigger.isConnected)trigger.focus({preventScroll:true})};
 },[]);
 useEffect(()=>{if(panel.current){panel.current.scrollTop=0;panel.current.focus({preventScroll:true})}ref.current?.querySelector('nav [aria-current]')?.scrollIntoView({block:'nearest',inline:'nearest'})},[index]);
 useEffect(()=>{if(!dirty)return;const leave=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=true};window.addEventListener('beforeunload',leave);return()=>window.removeEventListener('beforeunload',leave)},[dirty]);
 const dismiss=()=>{if(!busy&&(!dirty||confirm('Discard unsaved changes? Saved revisions will remain available.')))close()};
 return <dialog ref={ref} className="wf" aria-labelledby={id} onCancel={e=>{e.preventDefault();dismiss()}}>
  <div className="wf-top"><div><small>WELMITY · {reference}</small><h2 id={id}>{title}</h2></div><strong>{state}</strong><button type="button" aria-label="Close request" disabled={busy} onClick={dismiss}>×</button></div>
  <div className="wf-body"><div className="wf-side"><div className="wf-meter">{done} of {applicable.length} complete<progress value={done} max={applicable.length||1} aria-label="Request progress"/></div>
   <nav aria-label="Request sections">{steps.map(({title,status},i)=><button type="button" key={title} disabled={busy} aria-current={index===i?'step':undefined} onClick={()=>go(i)}><b>{i+1}</b><span>{title}<small data-state={status}>{status}</small></span></button>)}</nav></div>
   <div className="wf-panel" tabIndex={-1} ref={panel}><h3>{steps[index]?.title}</h3>{feedback&&<div className="wf-alert"><b>EMS feedback</b><p>{feedback}</p></div>}{children}</div>
  </div><div className="wf-bottom">{error&&<div role="alert">{error}</div>}<div className="wf-actions">{footer}</div></div>
 </dialog>;
}

export function stage(title:string,problem?:string,started=false,na=false):Stage{
 return {title,problem,status:problem?started?'In progress':'Pending':na?'Not applicable':'Completed'};
}
export function useGuide(steps:Stage[],correction:boolean,feedback?:string,resume=false){
 const first=steps.findIndex(s=>s.problem),last=steps.length-1;
 const target=steps.findIndex(s=>feedback?.toLowerCase().startsWith(`[${s.title.toLowerCase()}]`));
 const [index,go]=useState(()=>correction&&target>=0?target:resume?(first>=0?first:last):0);
 const [confirmed,confirmReview]=useState(false);
 const [message,say]=useState('');
 const move=(i:number)=>{say('');go(i)};
 const final=index===last;
 const states=steps.map((s,i)=>({...s,status:correction&&!confirmed&&i===(target>=0?target:last)?'Needs correction':i===last?confirmed&&first<0?'Completed':final?'In progress':'Pending':s.status}));
 const problems=steps.map((s,i)=>s.problem?<p key={s.title}><button onClick={()=>move(i)}>{s.title}</button> {s.problem}</p>:null);
 return {index,move,final,states,reset:()=>{confirmReview(false);say('')},message,
  review:<>{first>=0?<div className="wf-alert"><b>Outstanding requirements</b>{problems}</div>:<label><input type="checkbox" checked={confirmed} onChange={e=>confirmReview(e.target.checked)}/> I have reviewed this request and any feedback.</label>}<p>Submission sends a revision to WELMITY for review only. It does not approve, verify, publish, activate or change the register.</p></>,
  actions:(busy:boolean,save:(keep:boolean)=>Promise<unknown>,submit:()=>void)=><>
   {index>0&&<button disabled={busy} onClick={()=>move(index-1)}>Back</button>}
   <button disabled={busy} onClick={()=>void save(false)}>Save Draft</button>
   {final?<button className="wf-primary" disabled={busy||first>=0||!confirmed} onClick={submit}>{correction?'Resubmit request':'Submit for review'}</button>:
   <button className="wf-primary" disabled={busy} onClick={async()=>{if(steps[index].problem){say(steps[index].problem!);return}if(index+1===last||await save(true))move(index+1)}}>{index+1===last?'Review & Submit':'Save & Continue'}</button>}
  </>};
}
const hidden=/^(id|version|revision|rev|ref|stamp|site|sha256|doctor|ems_link|record_version|affiliation_id|more_hours|branch_zone|target|digest|section_revision|slug|principal|organization|key|environment)$/;
type Row=Record<string,any>;
export function text(v:any):string{return v==null||v===''?'—':Array.isArray(v)?v.map(text).join('\n'):typeof v==='object'?Object.entries(v).filter(([k])=>!hidden.test(k)).map(([k,x])=>`${label(k)}: ${text(x)}`).join(' · '):String(v)}
export function Summary({values,keys=Object.keys(values||{})}:{values?:Row;keys?:string[]}){
 const visible=keys.filter(k=>!hidden.test(k)&&values?.[k]!=null&&values?.[k]!==''&&text(values?.[k])!=='');
 return visible.length?<dl className="wf-grid">{visible.map(k=><div key={k}><dt>{label(k)}</dt><dd>{text(values?.[k])}</dd></div>)}</dl>:<p>No recorded details for this section.</p>;
}
export function Difference({before,after,caption='Captured at submission'}:{before?:Row;after:Row;caption?:string}){
 const keys=Object.keys(after).filter(k=>!hidden.test(k)),changed=keys.filter(k=>text(before?.[k])!==text(after[k])),same=keys.filter(k=>!changed.includes(k));
 return <>{changed.length?<div className="wf-diff"><b>{caption}</b><b>Proposed</b>{changed.map(k=><div key={k}><strong>{label(k)}</strong><span>{text(before?.[k])}</span><mark>{text(after[k])}</mark></div>)}</div>:<p>No field changes.</p>}{same.length>0&&<details><summary>Unchanged fields ({same.length})</summary><Summary values={after} keys={same}/></details>}</>;
}