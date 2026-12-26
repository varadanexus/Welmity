'use client';
import {useState} from 'react';
import {Modal,request,useCampaignRights,useData} from './whatsapp-campaign-controls';
import type {Source} from '../../lib/admin/whatsapp-campaign';
type Person={id:string;name:string;generation:string|null;eligible:boolean};
export function Collaborators({target,changed}:{target:Source;changed:()=>void}){
 const can=useCampaignRights(),{data,state,reload}=useData<{people:Person[]}>({op:'collaborators',group:false,target});
 const [employee,set]=useState(''),[busy,lock]=useState(false),[error,warn]=useState('');
 async function save(op:string,prior?:Person){
  if(busy||!confirm(`${op.toUpperCase()} campaign access? Removing a participant can stop remaining sends.`))return;
  lock(true);warn('');try{
   await request({op,group:false,target,employee:op==='unassign'?undefined:employee,previous:prior?.id,generation:prior?.generation,confirm:true});set('');changed();
  }catch(e){warn((e as Error).message)}finally{lock(false);reload()}
 }
 return <details><summary>Campaign assignments</summary>{state}{error&&<p role="alert">{error}</p>}{data&&<fieldset disabled={busy}>
 {(can('assign')||can('reassign'))&&<label>Eligible employee<select value={employee} onChange={e=>set(e.target.value)}><option value="">Choose employee</option>{data.people.filter(p=>!p.generation&&p.eligible).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
 {can('assign')&&<button disabled={!employee} onClick={()=>save('assign')}>Assign</button>}
 {data.people.filter(p=>p.generation).map(p=><p key={p.id}>{p.name} {can('reassign')&&<button disabled={!employee} onClick={()=>save('reassign',p)}>Replace</button>} {can('unassign')&&<button onClick={()=>save('unassign',p)}>Revoke</button>}</p>)}
 </fieldset>}</details>;
}
import {managementRequest} from './campaign-management-request';
import CampaignReviewGate from './campaign-review-gate';
type Run={id:string;name:string;state:string;updated_at:string;held_at:string|null;reason:string|null};
export default function CampaignOperations({permissions,owner}:{permissions:string[];owner:boolean}){
 const [rows,list]=useState<Run[]|null>(null),[message,note]=useState(''),[busy,wait]=useState(false);
 const [query,search]=useState(''),[selected,select]=useState('');const run=rows?.find(r=>r.id===selected);
 const allows=(op:string)=>owner||permissions.includes('campaign_ops.'+op);
 async function invoke(op:string,row?:Run){
  if(busy)return;const mutation=op==='pause'||op==='cancel';if(mutation&&!window.confirm(`${op.toUpperCase()} ${row?.name}? Already submitted messages cannot be recalled.`))return;
  wait(true);note('');try{const request=async(action:string)=>{return (await managementRequest({action:'campaign-operator',op:action,...(action==='view'?{}:{id:row?.id}),...(mutation&&action!=='view'?{expected:row?.updated_at,confirm:true}:{})})).result;};const result=await request(op);if(op==='reports')note(Object.entries(result).map(([k,v])=>`${k}: ${v}`).join(' · ')||'No jobs recorded.');else list(op==='view'?result:await request('view'));}catch(e){list(null);note((e as Error).message)}finally{wait(false)}
 }
 return <section className="wlt-panel"><h2>Shared campaigns</h2><p>Search your latest 100 accessible runs by name. The scoped list does not include references or unpublished drafts.</p><div className="wcm-fields"><label>Find campaign<input type="search" value={query} onChange={e=>search(e.target.value)} placeholder="Campaign name"/></label><button disabled={busy} onClick={()=>void invoke('view')}>Load shared campaigns</button></div><p role="status">{message}</p>{rows&&<>{rows.filter(r=>r.name.toLowerCase().includes(query.trim().toLowerCase())).map(r=><button className="wlt-row" key={r.id} onClick={()=>{note('');select(r.id)}}><b>{r.name}</b><small>{r.state} · {new Date(r.updated_at).toLocaleString()}</small></button>)}{!rows.some(r=>r.name.toLowerCase().includes(query.trim().toLowerCase()))&&<p>No matching shared runs.</p>}</>}
 {run&&<Modal title={run.name} close={()=>{if(!busy)select('')}}><CampaignReviewGate target={run} owner={false} permissions={permissions}/>{run.held_at&&<p>Authorization hold · {run.reason}</p>}<fieldset disabled={busy}>{(['reports','pause','cancel'] as const).filter(k=>allows(k)&&(k==='reports'||['queued','running','scheduled'].includes(run.state)||k==='cancel'&&run.state==='paused')).map(k=><button key={k} onClick={()=>void invoke(k,run)}>{k==='reports'?'Delivery counts':k==='pause'?'Pause campaign':'Cancel campaign'}</button>)}</fieldset><p role="status">{message}</p></Modal>}</section>;
}
