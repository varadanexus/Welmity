'use client';
import {useEffect,useState} from 'react';
import {Choice} from '../../components/choice';
type Row=Record<string,unknown>;
type Request=(path:string,b:Row,signal?:AbortSignal)=>Promise<Row>;
type Employee={id:string;name:string;role_id:string;active:boolean;inactive_reason:string;revision:string};
type Scope={version:string;ops:string[];people:Employee[];roles:{name:string;id:string;approved:boolean;archived:boolean}[]};
type Invitation={id:string;user_id:string;status:string;expires_at:string};
async function invitation(body:Row,signal?:AbortSignal){
 const r=await fetch('/api/welmity-admin-invitation',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal});
 const data=await r.json();if(!r.ok)throw Error(data.error||'Invitation unavailable.');return data;
}
export default function StaffLifecyclePanel({request,owner}:{request:Request;owner:boolean}){
 const [scope,setScope]=useState<Scope|null>(null),[records,setRecords]=useState<Invitation[]|null>(null),[busy,wait]=useState(false),[error,fail]=useState(''),[notice,notify]=useState(''),[revision,refresh]=useState(0);
 const [query,search]=useState(''),[role,select]=useState('');
 useEffect(()=>{
  const ac=new AbortController(),signal=ac.signal;setScope(null);setRecords(null);fail('');select('');
  void(async()=>{try{
   const s=await request('',{action:'business-admin',module:'users',op:'inspect'},signal) as unknown as Scope;
   if(signal.aborted)return;setScope(s);
   if(s.ops.includes('invite')){
    const result=await invitation({action:'status',version:s.version},signal);
    if(!Array.isArray(result.rows))throw Error('Invitation status unavailable.');
    if(!signal.aborted)setRecords(result.rows);
   }
  }catch(e){if(!signal.aborted)fail((e as Error).message)}})();return()=>ac.abort();
 },[revision,owner,request]);
 async function change(op:string,person?:Employee,fields:Row={}){
  if(!scope||busy||!window.confirm(`${op} · ${person?.name??fields.email}?`))return;
  wait(true);notify('');
  try{
   const body={...fields,version:scope.version,confirm:true};
   if(['invite','issue','cancel','reissue'].includes(op)){
    const result=await invitation({...body,action:op,userId:person?.id});
    notify(op==='cancel'?'Invitation cancelled.':result.delivery==='accepted'?'Email accepted by provider. Account remains inactive until completion.':'Delivery failed. Reissue for the existing inactive employee; do not create another account.');
   }else{
    await request('',{...body,action:'business-admin',module:'users',op,employee:person?.id,revision:person?.revision});window.location.reload();
   }
  }catch(e){notify((e as Error).message+' Review current status before retrying.')}finally{wait(false);refresh(n=>n+1)}
 }
 const allowed=(op:string)=>scope?.ops.includes(op);
 const options=scope?.roles.filter(r=>r.approved&&!r.archived).map(r=>({value:r.id,label:r.name}))??[];
 return <section className="wa-panel" aria-label="Staff lifecycle"><h3>Staff invitations and lifecycle</h3>
 {notice&&<p role="status">{notice}</p>}{error&&<p role="alert">{error}</p>}
 <button type="button" disabled={busy} onClick={()=>refresh(n=>n+1)}>Refresh status</button>
 {scope&&<><p>Current authority: {scope.ops.join(', ')||'Read only'}</p>
 {records&&allowed('invite')&&<form className="wa-toolbar" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void change('invite',undefined,{role,name:f.get('name'),email:f.get('email')})}}>
 <label>Employee name<input required name="name" maxLength={100}/></label><label>Work email<input required type="email" name="email" maxLength={254}/></label>
 <Choice required label="Approved role" options={options} value={role} onChange={select}/><button disabled={busy||!role}>Create and invite · 72 hours</button></form>}
 <input type="search" aria-label="Find employee or role" placeholder="Find employee or role" value={query} onChange={e=>search(e.target.value)}/>
 <div className="wa-table-scroll"><table className="sa-table"><thead><tr><th>Employee</th><th>Role</th><th>Invitation</th><th>Lifecycle</th></tr></thead><tbody>
 {scope.people.map(p=>{
  const current=options.find(r=>r.value===p.role_id)?.label,i=records?.find(x=>x.user_id===p.id),pending=!p.active&&p.inactive_reason==='invited';
  if(!`${p.name} ${current}`.toLowerCase().includes(query.trim().toLowerCase()))return null;
  return <tr key={p.id}><td>{p.name} · {p.active?'Active':p.inactive_reason}</td><td>{current}
  {!pending&&allowed('assign')&&!busy&&<Choice label={`Assign role for ${p.name}`} options={options} value={p.role_id} onChange={role=>{if(role&&role!==p.role_id)void change('assign',p,{role})}}/>}</td>
  <td>{i&&<p>{i.status} · Expiry: {new Date(i.expires_at).toLocaleString()}</p>}
  {pending&&records&&allowed('invite')&&<><button disabled={busy} onClick={()=>void change(i?'reissue':'issue',p,{id:i?.id})}>{i?'Reissue':'Issue'} invitation</button>
  {i&&['accepted','pending','failed'].includes(i.status)&&<button disabled={busy} onClick={()=>void change('cancel',p,{id:i.id})}>Cancel invitation</button>}</>}</td>
  <td>{(p.active?['suspend','deactivate']:p.inactive_reason==='suspended'?['activate']:[]).concat(pending?[]:['rotate'],['revoke']).filter(allowed).map(op=><button key={op} disabled={busy} onClick={()=>void change(op,p)}>{op==='rotate'?'Require password change':op==='revoke'?'End sessions':op}</button>)}</td></tr>;
 })}</tbody></table></div></>}</section>;
}