'use client';
import {useSnapshotRead} from './use-safe-refresh';
import {useEffect,useRef,useState} from 'react';
import {validRoleSnapshot,validRolePlan,changeRolePlan} from '../../lib/admin/whatsapp-live-role-permissions-model';
import type {RolePlan,RoleSnapshot} from '../../lib/admin/whatsapp-live-role-permissions-model';
import './whatsapp-live-usage.css';
const endpoint='/api/welmity-whatsapp-live';
const scopes:[keyof RolePlan,string][]=[['readAssigned','Read assigned conversations'],['manageAssigned','Manage assigned conversations'],['sendTemplate','Send approved templates'],['sendFreeform','Send free-form replies']];
export default function WhatsAppLiveRolePermissions({reloadKey}:{reloadKey:number}){
 const [data,setData]=useState<RoleSnapshot|null>(null),[chosen,setChosen]=useState(''),[plan,setPlan]=useState<RolePlan|null>(null);
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[reload,setReload]=useState(0);
 const lock=useRef(false),mounted=useRef(false);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false}},[]);
 useSnapshotRead(silent=>{
  const ac=new AbortController();if(!silent)setData(null);if(!silent)setPlan(null);if(!silent)setChosen('');if(!silent)setLoading(true);if(!silent)setError('');
  fetch(endpoint+'?view=role_permissions',{credentials:'same-origin',cache:'no-store',signal:ac.signal}).then(async r=>{
   if(r.status===401||r.status===403)window.dispatchEvent(new Event('ems:denied'));if(!r.ok)throw Error();const v:unknown=await r.json();if(!validRoleSnapshot(v))throw Error();
   if(!ac.signal.aborted)setData(v);
  }).catch(()=>{if(silent)return;if(!ac.signal.aborted)setError('WhatsApp role register unavailable.')}).finally(()=>{if(!ac.signal.aborted)setLoading(false)});
  return()=>ac.abort();
 },[reload,reloadKey],'whatsapp',!chosen&&!plan);
 const current=data?.roles.find(r=>r.id===chosen);
 const changed=!!current&&!!plan&&(['assignable','readAssigned','manageAssigned','sendTemplate','sendFreeform'] as const).some(k=>plan[k]!==current[k]);
 function choose(id:string){if(changed&&!window.confirm('Discard unsaved role permission changes?'))return;setChosen(id);const r=data?.roles.find(x=>x.id===id);setPlan(r?{assignable:r.assignable,readAssigned:r.readAssigned,manageAssigned:r.manageAssigned,sendTemplate:r.sendTemplate,sendFreeform:r.sendFreeform}:null);}
 function toggle(key:keyof RolePlan,value:boolean){setPlan(p=>p?changeRolePlan(p,key,value):null);}
 async function save(){
  if(!current||!plan||!validRolePlan(plan)||!changed||loading||lock.current)return;
  if(!window.confirm('Save assignment eligibility and proposed scopes for '+current.name+'? Changing the plan invalidates any existing read approval.'))return;
  lock.current=true;setBusy(true);setError('');setNotice('');
  try{
   const r=await fetch(endpoint,{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'save_role_permissions',roleId:current.id,revision:current.revision,...plan})});
   const v=await r.json();if(!mounted.current)return;
   if(!r.ok||v.ok!==true||v.roleId!==current.id||!Number.isInteger(v.revision)){setData(null);setError('Role update not confirmed. Refresh first.');return;}
   setNotice('Role permissions saved. Any previous read approval is invalidated when the plan changes.');setReload(n=>n+1);
  }catch{if(mounted.current){setData(null);setError('Role update not confirmed. Refresh before retrying.');}}
  finally{lock.current=false;if(mounted.current)setBusy(false);}
 }
 async function approveRead(enabled:boolean){
  if(!current||changed||loading||lock.current||current.releaseVersion===undefined||current.revision<1||(enabled&&(!current.assignable||!current.readAssigned)))return;
  if(!window.confirm(enabled?'Approve read-only access for this role and its current revision?':'Revoke read approval for this role?'))return;
  lock.current=true;setBusy(true);setError('');setNotice('');
  try{
   const r=await fetch(endpoint,{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'release_staff_read',roleId:current.id,revision:current.revision,releaseVersion:current.releaseVersion,enabled})});
   const v=await r.json();if(!mounted.current)return;
   if(!r.ok||v.ok!==true||v.roleId!==current.id||!Number.isInteger(v.releaseVersion)){setData(null);setError('Read approval not confirmed. Refresh first.');return;}
   setNotice(enabled?'Role read approval recorded. Platform gates still apply.':'Role read approval revoked.');setReload(n=>n+1);
  }catch{if(mounted.current){setData(null);setError('Read approval not confirmed. Refresh first.');}}
  finally{lock.current=false;if(mounted.current)setBusy(false);}
 }
 return <section className="wk-panel wusage" id="whatsapp-live-role-permissions">
  <div className="wwa-heading-row"><div><h2>WhatsApp staff permissions</h2><p>Role-based assignment · Assigned staff read {data?.staffReadEnabled?'available':'OFF'}</p></div></div>
  {loading&&<p role="status">Loading roles…</p>}{error&&<p role="alert" className="wa-error">{error}</p>}{notice&&<p role="status" className="wwa-success">{notice}</p>}
  <p>Owner roles retain owner access. Other roles default to no assignment eligibility. Staff must also have an active account and completed password setup.</p>
  <div className="wwa-operations-table"><table><thead><tr><th>Role</th><th>Assignable</th><th>Proposed scopes</th><th>Read approved</th><th>Revision</th></tr></thead><tbody>{data?.roles.map(r=><tr key={r.id}><td>{r.name}</td><td>{r.assignable?'Yes':'No'}</td><td>{scopes.filter(([k])=>r[k]).length} / 4</td><td>{r.readReleased?'Yes':'No'}</td><td>{r.revision}</td></tr>)}</tbody></table></div>
  {data?.hasMore&&<p>Showing the first 200 non-owner roles.</p>}
  <label>Configure role<select value={chosen} disabled={loading||busy||!data} onChange={e=>choose(e.target.value)}><option value="">Select staff role</option>{data?.roles.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
  {plan&&current&&<div className="wusage-estimate"><label><input type="checkbox" checked={plan.assignable} disabled={busy} onChange={e=>toggle('assignable',e.target.checked)}/> Eligible for conversation assignment</label>
   <h3>Permission plan (management and sending remain inactive)</h3>
   {scopes.map(([key,label])=><div key={key}><label><input type="checkbox" checked={plan[key]} disabled={busy||!plan.assignable||(key!=='readAssigned'&&!plan.readAssigned)} onChange={e=>toggle(key,e.target.checked)}/> {label}</label></div>)}
   <p className="wcom-muted">Granting assignment does not authorize message reads, management or sending. Read access requires explicit approval and separate platform release switches. Management and sending remain owner-only. Revocation blocks new assignments; existing assignments are retained for owner review.</p>
   <button type="button" className="wwa-primary" disabled={busy||loading||!changed||!data} onClick={()=>void save()}>Save role permissions</button>
   <div><button type="button" className="wa-secondary" disabled={busy||loading||changed||current.releaseVersion===undefined||current.readReleased===true||!current.readAssigned||!current.assignable} onClick={()=>void approveRead(true)}>Approve assigned read</button> <button type="button" className="wa-secondary" disabled={busy||loading||changed||current.readReleased!==true} onClick={()=>void approveRead(false)}>Revoke assigned read</button></div>
   <p>Staff page: <a href="/admin/whatsapp-assigned">Assigned conversations</a>. Owner accounts use the existing Live Inbox.</p>
  </div>}
 </section>;
}
