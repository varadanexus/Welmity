'use client';
import {useState} from 'react';
import {Workflow,Difference,Summary} from '@/components/portal/workflow';
import {Evidence,type Send} from '@/components/portal/support-files';
import {label} from '@/lib/partner';
import {sections} from '@/lib/institution';
import {describe,validShape,windowProblem} from '@/lib/schedule-request';
type Row=Record<string,any>;
type Props={data:Row;busy:boolean;error:string;close:()=>void;reason:string;explain:(v:string)=>void;distinct:boolean;check:(v:boolean)=>void;evidence:Send;call:(op:string,extra:Row)=>Promise<void>;decision:(state:string)=>void};
const stamp=(v?:string)=>v?new Date(v).toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'short'}):'Not recorded';
const names=['Request Overview','Hospital, Branch & Requester','Current Information','Proposed Changes','Supporting Documents','Validation & Review','Decision & Feedback','Revision & Activity History'];
function payload(v:Row={}){
 const {schedule_context,changes,...rest}=v;
 if(validShape(changes))rest.proposal=changes.map(w=>describe(w,schedule_context?.windows)).join('\n');
 return rest;
}
export function Review({data,busy,error,close,reason,explain,distinct,check,evidence,call,decision}:Props){
 const [index,select]=useState(0),[seen,mark]=useState<number[]>([0]);
 const [expanded,expand]=useState<Record<string,boolean>>({});
 const go=(i:number)=>{select(i);mark(list=>list.includes(i)?list:[...list,i])};
 const row=data.item,area:string=row.area,test=!!data.test,hospital=area.startsWith('Hospital:'),doctor=area==='doctors',file=area==='files',support=hospital||area==='contact';
 const value=row.payload,baseline=row.baseline,live=data.current,history:Row[]=data.history||[],submitted=history.find(x=>x.state==='Submitted'&&!x.reviewer);
 const title=value.change_type||sections[area.slice(9)]||label(area),practiceHistory=test&&doctor&&!value.ems_link;
 const editable=row.state==='Submitted'&&!practiceHistory,invitation=doctor&&!value.change_type&&row.state==='Approved'&&!test;
 const issue=data.stale?'The authoritative record changed. Check the register and request a fresh proposal.':validShape(value.changes)?windowProblem(value.changes,{...baseline,...value.schedule_context}):undefined;
 const missing=reason.trim().length<4;
 const steps=names.map((title,i)=>({title,status:i===4&&!file&&!support||i===2&&!baseline&&!live||i===6&&!editable&&!invitation?'Not applicable':i===5&&issue||i===6&&row.state==='Correction'?'Needs correction':i===3&&!seen.includes(i)&&Object.keys(payload(value)).some(k=>String(value[k]??'')!==String(baseline?.[k]??''))?'Changes detected':i===6&&missing?'Pending':seen.includes(i)?'Reviewed':'Pending'}));
 const decide=(action:string)=>{if(missing||index!==6){go(6);return}decision(action)};
 const docs=(x:Row)=>support?<Evidence send={evidence} ticket={row.id} rev={x.rev}/>:file&&x.state==='Submitted'?<button onClick={()=>call('evidence',{id:row.id,rev:x.rev})}>Download submitted PDF · R{x.rev}</button>:null;
 const footer=<>{index>0&&<button disabled={busy} onClick={()=>go(index-1)}>Back</button>}
  {index!==6&&(editable||invitation)?<button className="wf-primary" disabled={busy} onClick={()=>go(6)}>Decision & feedback</button>:<>
   {editable&&<>{!row.reviewer&&!(test&&doctor)&&<button disabled={busy||missing} onClick={()=>decide('Review')}>Start review</button>}
   <button disabled={busy||missing} onClick={()=>decide('Correction')}>Return for Correction</button><button disabled={busy||missing} onClick={()=>decide('Declined')}>Decline Request</button>
   {!test&&<button className="wf-primary" disabled={busy||missing||!!issue} onClick={()=>decide('Approved')}>Approve request</button>}</>}
   {invitation&&<button disabled={busy||missing} onClick={()=>call('invite',{id:row.id,rev:row.rev})}>Send invitation</button>}</>}
  {!editable&&!invitation&&<button onClick={close} disabled={busy}>Close review</button>}</>;
 return <Workflow title={title} reference={`${test?'TEST':'Live'} · ${row.id.slice(0,8)} · R${row.rev}`} state={row.state} steps={steps} index={index} go={go} busy={busy} dirty={!!reason||distinct} close={close} error={error} footer={footer}>
 {test&&<p className="wf-alert">TEST · {practiceHistory?'Historical practice request · read only.':'No approval, live changes or invitation delivery.'}</p>}
 {issue&&<p className="wf-alert">{issue}</p>}
 {index===0&&<><Summary values={{hospital:row.hospitalName||value.name,branch:row.branch_name||value.branch_name,requester:data.email,submitted:stamp(submitted?.happened),last_activity:stamp(row.happened),subject:value.subject||value.document_title,reason:value.reason,feedback:row.feedback}}/><details><summary>Technical references</summary>Request {row.id} · {area} · R{row.rev}</details><button onClick={()=>go(3)}>Compare proposed changes</button></>}
 {index===1&&<Summary values={{hospital:row.hospitalName||value.name,branch:row.branch_name||value.branch_name,hospital_reference:row.hospital_reference||row.hospital_id,requester:data.email,representative:value.representative,submitted:stamp(submitted?.happened)}}/>}
 {index===2&&<><h4>Captured with this proposal</h4><Summary values={baseline}/><h4>Current authoritative information</h4>{live?<Summary values={live}/>:<p>No current comparison available. Consult the authorized register.</p>}</>}
 {index===3&&<>{value.change_type==='Schedule change'&&<><h4>Consultation hours at submission</h4><p style={{whiteSpace:'pre-line'}}>{baseline?.consultation_hours||'No recorded hours'}</p></>}<Difference before={baseline} after={payload(value)}/>{history[1]&&<details><summary>Compare with previous request revision · R{history[1].rev}</summary><Difference before={payload(history[1].payload)} after={payload(value)} caption="Previous request"/></details>}</>}
 {index===4&&(support||file?docs(file?submitted||row:row):<p>No attached evidence channel for this category.</p>)}
 {(index===5||index===6)&&<>{index===5&&<><p>Check identity, scope, proposed values and evidence against the register. A decision checks the submitted revision again.</p><button onClick={()=>go(3)}>Review proposed fields</button></>}
 {data.preview?.map((x:Row,i:number)=><p key={i}>{x.resume?'Exact match · existing intake will be reused.':x.candidate?'Possible duplicate. Review the register first.':'No matching registration found.'}{x.candidate&&!x.resume&&<label><input type="checkbox" checked={distinct} onChange={e=>check(e.target.checked)}/>Confirmed distinct branch</label>}</p>)}
 {!test&&<p>{hospital?'Approval applies supported register fields. Branch intake, legal corrections and existing contact changes require separate reconciliation.':area==='registration'?'Approval creates or reuses an intake draft.':doctor?'Approval does not change affiliations or hours. Use Doctor Management separately.':'Approval accepts the request for processing only.'} No automatic verification or publication.</p>}
 {editable&&area==='Hospital:representatives'&&!test&&<label><input type="checkbox" checked={distinct} onChange={e=>check(e.target.checked)}/>Business directory entry checked and authorized</label>}
 {index===6&&<>{history.filter(x=>x.feedback).map(x=><p key={x.rev}>R{x.rev} · {x.reviewer||'Reviewer'} · {x.feedback}</p>)}{(editable||invitation)&&<label>Feedback / audit reason · at least four characters. Decision feedback is visible to the sender.<textarea rows={5} maxLength={500} value={reason} onChange={e=>explain(e.target.value)}/></label>}</>}
 </>}
 {index===7&&<><p>Latest {history.length} non-draft revisions · oldest first</p>{[...history].reverse().map((x,i,all)=><details key={x.rev} open={!!expanded[x.rev]} onToggle={e=>{const open=e.currentTarget.open;expand(old=>({...old,[x.rev]:open}))}}><summary>R{x.rev} · {x.state} · {x.reviewer||data.email} · {stamp(x.happened)}</summary><p>{x.feedback}</p>{expanded[x.rev]&&<><Difference after={payload(x.payload)} before={i?payload(all[i-1].payload):undefined} caption="Earlier revision"/>{docs(x)}</>}</details>)}</>}
 </Workflow>;
}