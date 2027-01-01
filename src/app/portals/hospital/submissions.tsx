'use client';
import {useState,useEffect,type ReactNode} from 'react';
import {Ticket,Fields,RegisterDialog} from '@/components/portal/register';
import {Summary,Difference} from '@/components/portal/workflow';
import {Evidence,externalFiles} from '@/components/portal/support-files';
import {stamp} from '@/components/portal/ui';
import {describe,validShape,type WindowChange} from '@/lib/schedule-request';
import {sections} from '@/lib/institution';
import {area} from './dashboard';
import {canEdit,nameOf,statusLabel,type Row} from './navigation';
import type {Portal} from './use-portal';
import {Compare,invoke} from './institution-editor';

type Props={c:Portal;rows:Row[];section?:string;resume?:(x:Row)=>void;withdraw?:(x:Row)=>void};
const category=(x:Row,s?:string)=>s?sections[s]:x.payload?.change_type||area(x.area);
const subject=(x:Row,s?:string)=>x.payload?.subject||x.payload?.document_title||x.payload?.caption||x.payload?.name||x.payload?.department||category(x,s);
function Hours({x,compact=false}:{x:Row;compact?:boolean}){
 const p=x.payload||{},windows:Row[]=p.schedule_context?.windows||[];
 const proposed=validShape(p.changes)?p.changes.map((w:WindowChange)=>describe(w,windows)):[p.proposal];
 const before=windows.length?windows.map(w=>`${w.day} ${w.start_time}–${w.end_time} ${w.zone} · ${w.mode} · ${w.duration_minutes} min`):[x.baseline?.consultation_hours||'No hours captured'];
 const show=(lines:string[])=>lines.slice(0,compact?2:40).join('\n')+(compact&&lines.length>2?`\n+ ${lines.length-2} more`:'');
 return <Fields items={{'Existing hours':show(before),'Proposed hours':show(proposed)}}/>;
}
function Snapshot({x,section}:{x:Row;section?:string}){
 const {changes,schedule_context,...values}=x.payload||{};
 const schedule=values.change_type==='Schedule change';
 return <div className="rg-list">
  {x.baseline&&<><h3>Information captured at submission</h3><Summary values={x.baseline}/></>}
  {schedule&&<Hours x={x}/>}
  <h3>Proposed information</h3>
  {section?<><Summary values={values}/><Compare section={section} before={x.baseline} values={values}/></>:<Difference before={x.baseline} after={values}/>}
  {x.feedback&&<div className="wf-alert"><b>EMS feedback</b><p>{x.feedback}</p></div>}
 </div>;
}
export function Submissions({c,rows,section,resume,withdraw}:Props){
 const d=c.data!,g=d.scope;
 const [selected,select]=useState<Row>();
 const close=()=>select(undefined);
 return <div className="rg-list">
  {rows.map(x=>{
   const p=x.payload||{},summary=p.reason||p.proposal||p.action||p.message||p.responsibility||p.request||p.appointment||p.description||p.designation;
   return <Ticket key={x.id} title={subject(x,section)} category={`${d.test?'TEST · ':''}${category(x,section)}`} state={statusLabel(x.state)} action="View details" open={()=>select(x)}>
    <Fields items={{Request:x.id,Revision:x.rev,'Doctor / hospital':x.baseline?.name||p.new_doctor_name||p.name||(g&&nameOf(g)),Branch:p.branch_name||g?.branch_name,'Latest activity':stamp(x.happened),Feedback:x.feedback?'Available':'None'}}/>
    {p.change_type==='Schedule change'?<Hours x={x} compact/>:summary&&<p>{String(summary).slice(0,180)}</p>}
   </Ticket>;
  })}
  {selected&&<SubmissionDetails {...{c,section,resume,withdraw,selected,close}}/>}
 </div>;
}
function SubmissionDetails({c,section,resume,withdraw,selected,close}:Omit<Props,'rows'>&{selected:Row;close:()=>void}){
 const d=c.data!,g=d.scope,source=selected.area||d.page;
 const [history,set]=useState<Row[]>(),[error,fail]=useState(''),[attempt,retry]=useState(0),[offset,page]=useState(0);
 useEffect(()=>{
  const ac=new AbortController();fail('');
  async function load(){
   let rows:Row[];
   if(section)rows=(await invoke(d,section,'read',{id:selected.id,historyOffset:offset},ac.signal)).history;
   else{
    const res=await fetch('/api/partner-connect',{method:'POST',signal:ac.signal,cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({op:'read',page:source,submission:selected.id,membership:g?.id,binding:d.binding})});
    const r=await res.json();if(!res.ok||r.binding!==d.binding)throw Error(r.error||'Access changed.');rows=r.revisions;
   }
   if(!Array.isArray(rows)||!rows.length||rows.some(x=>x.id!==selected.id))throw Error('Refresh the register to see this request.');
   if(!ac.signal.aborted)set(rows);
  }
  load().catch(e=>{if(!ac.signal.aborted)fail(e instanceof Error?e.message:'Unable to load details.')});return()=>ac.abort();
 },[selected.id,d.binding,g?.id,section,source,attempt,offset]);
 const x=history?.[0],editable=section?!!resume:source===d.page&&canEdit(source,g)&&c.active!=='history'&&!(d.test&&source==='doctors'&&!x?.payload?.ems_link);
 const evidence=(r:Row):ReactNode=>section||source==='contact'?<Evidence send={externalFiles(d)} ticket={r.id} rev={r.rev}/>:source==='files'&&r.file_revision&&d.page==='files'?<div>{[true,false].map(preview=><button key={String(preview)} onClick={()=>c.run('file',{id:r.id,rev:r.file_revision,preview})}>{preview?'Preview':'Download'} PDF</button>)}</div>:null;
 const move=(n:number)=>{set(undefined);page(n)};
 return <RegisterDialog title={subject(selected,section)} caption={`${d.test?'TEST · ':''}${category(selected,section)} · ${selected.id}`} busy={c.busy} close={close} footer={<>
  {offset>0&&<button onClick={()=>move(offset-20)}>Newer revisions</button>}
  {section&&history&&history.length>20&&offset<10000&&<button onClick={()=>move(offset+20)}>Older revisions</button>}
  {x&&!offset&&<>
   {!section&&source!==d.page&&<button onClick={()=>{close();void c.go(source,{status:x.state})}}>Open register</button>}
   {editable&&['Correction','Draft'].includes(x.state)&&<button className="wf-primary" onClick={()=>{close();if(resume)resume(x);else c.start(x)}}>{x.state==='Draft'?'Continue Draft':'Resume Correction'}</button>}
   {withdraw&&(x.state==='Correction'||x.state==='Submitted'&&!x.reviewed)&&<button onClick={()=>{close();withdraw(x)}}>Withdraw</button>}
  </>}
 </>}>
  {error?<div role="alert">{error} <button onClick={()=>retry(v=>v+1)}>Retry</button></div>:!x?<p role="status">Loading authorized request…</p>:<>
   {!offset&&<><Fields items={{Status:statusLabel(x.state),Revision:x.rev,Workspace:g?nameOf(g):'Applicant','Latest activity':stamp(x.happened)}}/><Snapshot x={x} section={section}/>{evidence(x)}</>}
   <h3>Revision & activity history{!section?' · latest 20':''}</h3>
   {history?.slice(0,20).map(r=><details key={r.rev}><summary>R{r.rev} · {statusLabel(r.state)} · {stamp(r.happened)}</summary><Snapshot x={r} section={section}/>{evidence(r)}</details>)}
   {c.error&&<p role="alert">{c.error}</p>}
  </>}
 </RegisterDialog>;
}