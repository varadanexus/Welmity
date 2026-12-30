'use client';
import {useSnapshotRead} from './use-safe-refresh';
import {useEffect,useState} from 'react';
import type {DocumentAuthority,DocumentResource} from '../../lib/admin/document-operation-access';

export type DriveChange={op:string;kind:string;id?:string;generation:string|null;revision:number;ends:string|null;department?:string|null;child?:string|null};
type Props={subject?:Person;stage?:(change:DriveChange)=>void};
type Person={id:string;name:string};
type Item=Person&{department:string|null;child:string|null;assignment?:DocumentResource;selectable:boolean;effective:string[]};
type Result={scope:DocumentAuthority;revision:number;eligible:boolean;options:string[];operations:string[];items:Item[]};
const kinds={folder:'Department',subfolder:'Subfolder',document:'Document',incoming:'Incoming mailbox',outgoing:'Sending mailbox'};
const expiry=(value:string|null)=>value?new Date(value).toLocaleString():'No expiry';
async function request<T>(body:object,signal?:AbortSignal):Promise<T>{
 const r=await fetch('/api/welmity-admin',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',cache:'no-store',body:JSON.stringify({action:'drive-access',...body}),signal});
 const data=await r.json();if(!r.ok)throw Error(data.error||'Document access unavailable.');return data;
}
function useCatalog<T>(body:object|null){
 const key=JSON.stringify(body),[result,set]=useState<{key:string;data?:T;error?:string}>();
 useSnapshotRead(silent=>{if(key==='null')return;const ac=new AbortController();
  const timer=setTimeout(()=>{void request<T>(JSON.parse(key),ac.signal).then(data=>{if(!ac.signal.aborted)set({key,data})}).catch(e=>{if(silent)return;if(!ac.signal.aborted)set({key,error:e.message})})},220);
  return()=>{clearTimeout(timer);ac.abort()};
 },[key],'documents',true);
 return result?.key===key?result:undefined;
}
export default function DocumentAccessPanel({subject,stage}:Props){
 const [open,toggle]=useState(false);
 return <details className="wk-panel" onToggle={e=>toggle(e.currentTarget.open)}><summary>Employee document access</summary>{open&&<Editor subject={subject} stage={stage}/>}</details>;
}
function Editor({subject,stage}:Props){
 const [name,find]=useState(''),[peoplePage,peopleOffset]=useState(0),[employee,pick]=useState(subject?.id??'');
 const [kind,type]=useState('folder'),[query,search]=useState(''),[offset,page]=useState(0),[revision,reload]=useState(0);
 const [busy,lock]=useState(false),[notice,note]=useState(''),[until,date]=useState('');
 const people=useCatalog<{items:Person[]}>(subject?null:{op:'people',query:name,offset:peoplePage});
 const result=useCatalog<Result>(employee?{op:'inspect',employee,kind,query,offset,refresh:revision}:null);
 const data=result?.data,s=data?.scope,person=subject??people?.data?.items.find(x=>x.id===employee);
 function reset(id=''){pick(id);page(0);date('');search('');note('');reload(n=>n+1)}
 async function change(op:string,row?:Item|DocumentResource,form?:FormData){
  if(!s||!data||!person||busy)return;
  const mode=form?.get('mode'),ends=op==='scope'?String(form?.get('expiry')||''):op==='grant'?until:'';
  if(stage&&row){
   const prior='kind' in row?row:row.assignment;
   const until=ends?new Date(ends).toISOString():null;
   const same=op==='grant'&&prior?.active&&(prior.ends?new Date(prior.ends).toISOString():null)===until;
   stage({op:same?'undo':op,kind:'kind' in row?row.kind:kind,id:row.id,department:row.department,child:row.child,ends:until,generation:s.generation,revision:data.revision});
   if(same){note('Assignment unchanged.');return}
   note('Pending employee save.');return;
  }
  const label=row?('name' in row?row.name:row.id):String(mode);
  if(!confirm(`${person.name} · ${op}: ${label}\n${mode==='none'?'All document and mailbox assignments will be removed.':op==='revoke'?'Inherited access may still apply.':ends?'Until '+ends:'No expiry'}\nConfirm this change?`))return;
  lock(true);note('');try{
   await request({op,employee,kind:row&&'kind' in row?row.kind:kind,id:row?.id,department:row?.department,child:row?.child,mode,operations:op==='scope'?(mode==='none'?[]:data?.options):undefined,ends:ends?new Date(ends).toISOString():null,generation:s.generation,revision:data.revision,confirm:true});
   date('');note('Saved.');reload(n=>n+1);
  }catch(e){note((e as Error).message)}finally{lock(false)}
 }
 return <fieldset disabled={busy}><p>Access stays within approved storage policy. Scope changes require recent authentication.</p>
 {subject?<strong>{subject.name}</strong>:<>
 <label>Find employee<input type="search" maxLength={120} value={name} onChange={e=>{find(e.target.value);peopleOffset(0);reset()}}/></label>
 <select aria-label="Employee" value={employee} onChange={e=>reset(e.target.value)}><option value="">Choose employee</option>{people?.data?.items.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select>
 <button type="button" disabled={!peoplePage} onClick={()=>{peopleOffset(peoplePage-50);reset()}}>Previous employees</button><button type="button" disabled={people?.data?.items.length!==50} onClick={()=>{peopleOffset(peoplePage+50);reset()}}>Next employees</button>
 </>}
 <p role="status">{people?.error||result?.error||notice}</p>
 {data&&s&&<><p>{s.mode} · {s.active?'Active':'Inactive'} · {expiry(s.ends)} · Available page actions: {data.operations.join(', ')||'none'}</p>
 {!stage&&<form key={employee+String(s.generation)} onSubmit={e=>{e.preventDefault();void change('scope',undefined,new FormData(e.currentTarget))}}>
 <label>Resource scope<select name="mode" defaultValue={s.mode}><option value="none">No access — clear assignments</option><option value="assigned">Assigned only</option><option value="full">Full authorized workspace</option></select></label>
 <label>Workspace expiry (local, optional)<input type="datetime-local" name="expiry" defaultValue={s.ends?new Date(Date.parse(s.ends)-new Date(s.ends).getTimezoneOffset()*60000).toISOString().slice(0,16):''}/></label>
 <p>Page actions are managed in Employee access. This selection only sets the storage boundary.</p>

 <button className="wa-primary">Save access</button></form>}
 <p>Departments include their subfolders. Individual files do not grant destination access. Mailboxes must match the employee’s active primary address.</p>
 <select aria-label="Resource type" value={kind} onChange={e=>{type(e.target.value);page(0);search('');date('')}}>{Object.entries(kinds).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select>
 <input type="search" aria-label="Search resources" placeholder="Search resources" maxLength={120} value={query} onChange={e=>{search(e.target.value);page(0)}}/>
 <label>Assignment expiry (local, blank clears)<input type="datetime-local" value={until} onChange={e=>date(e.target.value)}/></label>
 {data.items.map(x=><p key={x.id}><strong>{x.name}</strong> · {x.assignment?`${x.assignment.active?'Assigned':'Inactive'} · ${expiry(x.assignment.ends)}`:'No direct assignment'} · Effective policy: {x.effective.join(', ')||'none'} <button type="button" disabled={(!s.active&&(!stage||s.generation!==null))||!x.selectable||!data.eligible} onClick={()=>void change('grant',x)}>{x.assignment?'Update assignment':'Assign'}</button>{x.assignment&&<button type="button" onClick={()=>void change('revoke',x)}>Revoke</button>}</p>)}
 {!data.items.length&&<p>No matching resources.</p>}<button type="button" disabled={!offset} onClick={()=>page(offset-50)}>Previous</button><button type="button" disabled={data.items.length<50} onClick={()=>page(offset+50)}>Next</button>
 <details><summary>Direct assignments ({s.resources.length})</summary>{s.resources.map(x=><p key={x.kind+x.id}>{x.kind} · {x.id} · {expiry(x.ends)} <button type="button" onClick={()=>void change('revoke',x)}>Revoke</button></p>)}</details></>}
 </fieldset>;
}