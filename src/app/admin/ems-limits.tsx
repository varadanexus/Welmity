'use client';
import {useSnapshotRead} from './use-safe-refresh';
import {useEffect,useState} from 'react';
import {emsAreas,emsOptions,type Limit} from '../../lib/admin/ems-access';
type Row=Record<string,unknown>;
type Result={scope:Limit|null;items:{id:string;name:string}[]};
export default function EmsLimits({rows,request}:{rows:Row[];request:(path:string,b:Row,signal?:AbortSignal)=>Promise<Result>}){
 const [employee,select]=useState(''),[workspace,choose]=useState('cms'),[filter,find]=useState('');
 const employees=rows.filter(r=>!r.is_owner&&!r.qa_account);
 return <details className="wa-panel"><summary>Operational record access</summary>
  <p>Explicit limits override role defaults. Without a limit, only Owner-reviewed catalog roles can access ordinary registers. Sensitive records and linked records require their own access.</p>
 <input type="search" placeholder="Find employee" value={filter} onChange={e=>{find(e.target.value);select('')}}/>
 <select aria-label="Employee" value={employee} onChange={e=>select(e.target.value)}><option value="">Select employee</option>{employees.filter(r=>String(r.display_name).toLowerCase().includes(filter.toLowerCase())).map(r=><option key={String(r.id)} value={String(r.id)}>{String(r.display_name)} · {String(r.role_name)} · {String(r.id).slice(0,8)}</option>)}</select>
 <select aria-label="Operational register" value={workspace} onChange={e=>choose(e.target.value)}>{Object.keys(emsAreas).map(k=><option key={k} value={k}>{k.replaceAll('-',' ')}</option>)}</select>
 {employees.some(r=>r.id===employee)&&<Editor key={employee+workspace} {...{employee,workspace,request}}/>}</details>;
}
function Editor({employee,workspace,request}:{employee:string;workspace:string;request:(path:string,b:Row,signal?:AbortSignal)=>Promise<Result>}){
 const [draft,set]=useState<Limit>(),[items,list]=useState<Result['items']>([]),[query,search]=useState(''),[offset,page]=useState(0),[busy,wait]=useState(false),[message,note]=useState(''),[version,reload]=useState(0);
 useSnapshotRead(silent=>{
  const ac=new AbortController();if(!silent)list([]);
  const timer=setTimeout(()=>{request('',{action:'ems-access',op:'read',employee,workspace,offset,query},ac.signal).then(v=>{
   if(ac.signal.aborted)return;
   set(d=>d??v.scope??{generation:'',mode:'none',active:false,ends:null,resources:[],operations:[]});list(v.items);
  }).catch(()=>{if(silent)return;if(!ac.signal.aborted)note('Access unavailable. Refresh and check the EMS proposal.')})},200);
  return()=>{clearTimeout(timer);ac.abort()};
 },[employee,workspace,query,offset,version,request],'staff',true);
 if(!draft)return <p>{message||'Loading access…'}</p>;
 const d=draft;
 function toggle(k:'resources'|'operations',id:string){set({...d,[k]:d[k].includes(id)?d[k].filter(x=>x!==id):[...d[k],id]})}
 async function save(){
  if(!confirm(`Replace ${workspace} access for the selected employee?`))return;
  wait(true);
  try{const v=await request('',{action:'ems-access',op:'save',employee,workspace,confirm:true,generation:d.generation||null,mode:d.mode,ends:d.mode==='none'?null:d.ends,resources:d.mode==='assigned'?d.resources:[],operations:d.mode==='none'?[]:d.operations.filter(k=>d.mode==='full'||!['create','purge'].includes(k)),query,offset});set(v.scope??undefined);list(v.items);note('Saved.')}
  catch{note('Not saved. Refresh and check sign-in age, expiry and assignments.')}finally{wait(false)}
 }
 return <fieldset disabled={busy}><legend>{d.active?'Stored access active':'No active stored access'}</legend>
 <select aria-label="Scope" value={d.mode} onChange={e=>set({...d,mode:e.target.value as Limit['mode']})}>{['none','assigned','full'].map(x=><option key={x}>{x}</option>)}</select>
 {d.mode!=='none'&&<><label>Expires (UTC, optional)<input type="datetime-local" value={d.ends?new Date(d.ends).toISOString().slice(0,16):''} onChange={e=>set({...d,ends:e.target.value?e.target.value+'Z':null})}/></label>
 {emsOptions(workspace).filter(k=>d.mode==='full'||!['create','purge'].includes(k)).map(k=><label key={k}><input type="checkbox" checked={d.operations.includes(k)} onChange={()=>toggle('operations',k)}/>{k} </label>)}</>}
 {d.mode==='assigned'&&<><p>Assigned: {d.resources.map(id=><button type="button" key={id} onClick={()=>toggle('resources',id)}>{id} ×</button>)}</p>
 <input type="search" placeholder="Find record or ID" value={query} onChange={e=>{search(e.target.value);page(0)}}/>
 {items.map(x=><p key={x.id}><label><input type="checkbox" checked={d.resources.includes(x.id)} onChange={()=>toggle('resources',x.id)}/>{x.name} · {x.id}</label></p>)}
 <button type="button" disabled={!offset} onClick={()=>page(offset-50)}>Previous</button><button type="button" disabled={items.length<50} onClick={()=>page(offset+50)}>Next</button></>}
 <button type="button" onClick={()=>void save()}>Save access</button><p role="status">{message}</p></fieldset>;
}