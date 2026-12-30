'use client';
import {useSnapshotRead} from './use-safe-refresh';
import {Fragment,useEffect,useState} from 'react';
import {legacyOwnerCatalog,name,request as organization,status} from './org-model';
import {moduleHref} from './command-navigation';
import {Choice} from '../../components/choice';
type Row=Record<string,unknown>;
type Request=(path:string,b:Row,signal?:AbortSignal)=>Promise<Row>;
type Employee={id:string;name:string;role_id:string;active:boolean;inactive_reason:string;revision:string;invitation_eligible:boolean;appointed?:boolean;appointmentRevision?:string|null};
type Scope={version:string;ops:string[];invitationReady:boolean;deliveryReady:boolean;people:Employee[];roles:{name:string;id:string;approved:boolean;archived:boolean}[]};
type Invitation={id:string;user_id:string;status:string;expires_at:string};
async function invitation(body:Row,signal?:AbortSignal){
 const r=await fetch('/api/welmity-admin-invitation',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal});
 const data=await r.json();if(!r.ok)throw Error(data.error||'Invitation unavailable.');return data;
}
export default function StaffLifecyclePanel({request,owner,rows,edit,profile,reload}:{request:Request;owner:boolean;rows:Row[];edit:(r:Row)=>void;profile:(r:Row)=>void;reload:()=>void}){
 const [scope,setScope]=useState<Scope|null>(null),[records,setRecords]=useState<Invitation[]|null>(null),[busy,wait]=useState(false),[error,fail]=useState(''),[notice,notify]=useState(''),[revision,refresh]=useState(0);
 const [query,search]=useState(''),[role,select]=useState(''),[roleFilter,filterRole]=useState(''),[dept,filterDept]=useState(''),[state,filterState]=useState(''),[page,turn]=useState(1),[menu,open]=useState(''),[qa,setQA]=useState(false),[adding,add]=useState(false);
 const [org,setOrg]=useState(new Map<string,{department:string;designation:string}>()),[orgError,setOrgError]=useState('');
 const [reviewAdmin,review]=useState('');
 useEffect(()=>{
  if(!owner)return;
  const ac=new AbortController();
  void (async()=>{
   const snapshot=await organization({op:'overview'},ac.signal);
   if(!snapshot.org||!snapshot.day)return;
   const catalog=await legacyOwnerCatalog('memberships',ac.signal);
   const labels=new Map<string,{department:string;designation:string}>();
   for(const m of catalog.memberships??[]){
    if(status(m,snapshot.day)!=='Active'||typeof m.user_id!=='string'||labels.has(m.user_id)&&!m.is_primary)continue;
    const position=catalog.positions?.find(p=>p.id===m.position_id);
    const department=catalog.departments?.find(d=>d.id===(m.department_id??position?.department_id));
    const designation=catalog.designations?.find(d=>d.id===position?.designation_id);
    labels.set(m.user_id,{department:department?name('departments',department,catalog):'',designation:designation?name('designations',designation,catalog):''});
   }
   if(!ac.signal.aborted)setOrg(labels);
  })().catch(()=>{if(!ac.signal.aborted)setOrgError('Organization labels unavailable.')});return()=>ac.abort();
 },[owner,revision]);
 useSnapshotRead(silent=>{
  const ac=new AbortController(),signal=ac.signal;if(!silent)setScope(null);if(!silent)setRecords(null);if(!silent)fail('');if(!silent)select('');
  void(async()=>{try{
   const s=await request('',{action:'business-admin',module:'users',op:'inspect'},signal) as unknown as Scope;
   if(signal.aborted)return;setScope(s);
    if(s.invitationReady&&s.ops.includes('invite')){
    const result=await invitation({action:'status',version:s.version},signal);
    if(!Array.isArray(result.rows))throw Error('Invitation status unavailable.');
    if(!signal.aborted)setRecords(result.rows);
   }
  }catch(e){if(silent)return;if(!signal.aborted)fail((e as Error).message)}})();return()=>ac.abort();
 },[revision,owner,request],'staff',!busy&&!adding&&!reviewAdmin);
 async function change(op:string,person?:Employee,fields:Row={}){
  const administrator=op==='appoint'||op==='withdraw';
  if(!scope||busy||(administrator?reviewAdmin!==scope.version+person?.id:!window.confirm(`${op} · ${person?.name??fields.email}?`)))return;
  review('');
  wait(true);notify('');
  try{
   const body={...fields,version:scope.version,confirm:true};
   if(['invite','issue','cancel','reissue'].includes(op)){
    const result=await invitation({...body,action:op,userId:person?.id});
    notify(op==='cancel'?'Invitation cancelled.':result.delivery==='accepted'?'Email accepted by provider. Account remains inactive until completion.':'Delivery failed. Reissue for the existing inactive employee; do not create another account.');
   }else{
     await request('',{...body,action:'business-admin',module:'users',op,employee:person?.id,revision:person?.revision});notify('Employee updated.');
   }
   add(false);open('');reload();
  }catch(e){notify((e as Error).message+' Review current status before retrying.')}finally{wait(false);refresh(n=>n+1)}
 }
 const allowed=(op:string)=>scope?.ops.includes(op);
 const choices=(invite:boolean)=>scope?.roles.filter(r=>!r.archived&&(r.approved||owner&&!invite)).map(r=>({value:r.id,label:r.name}))??[];
 const options=choices(true),assignable=choices(false);
 const directory=rows.filter(r=>Boolean(r.qa_account)===qa);
 const account=(r:Row)=>r.active?'Active':String(r.inactive_reason||'Inactive').replace(/^./,c=>c.toUpperCase());
 const filtered=directory.filter(r=>{
  const o=org.get(String(r.id));return (!roleFilter||r.role_name===roleFilter)&&(!dept||o?.department===dept)&&(!state||account(r)===state)&&[r.display_name,r.email,r.role_name,o?.designation,o?.department].join(' ').toLowerCase().includes(query.trim().toLowerCase());
 });
 const pages=Math.max(1,Math.ceil(filtered.length/20)),shown=Math.min(page,pages);
 const filter=(label:string,values:string[],value:string,set:(s:string)=>void)=><select aria-label={label} value={value} onChange={e=>{set(e.target.value);turn(1)}}><option value="">All {label}</option>{[...new Set(values.filter(Boolean))].sort().map(v=><option key={v}>{v}</option>)}</select>;
 return <section className="wr-roles" aria-label="Employee register"><div className="wr-card">
 <div className="wr-bar"><strong>{filtered.length} employees</strong>
 {owner&&<button onClick={()=>{setQA(!qa);open('');turn(1);filterDept('');filterRole('');filterState('');add(false)}}>{qa?'Employees':'QA accounts'}</button>}
 {owner&&<button className="wr-primary" onClick={()=>edit(qa?{qa_account:true}:{})}>{qa?'Create QA account':'Add employee'}</button>}
 {!qa&&scope?.deliveryReady&&records&&allowed('invite')&&options.length>0&&<button disabled={busy} onClick={()=>add(!adding)}>{adding?'Close invitation':owner?'Invite employee':'Add employee'}</button>}</div>
 {notice&&<p role="status">{notice}</p>}{error&&<p role="alert">{error}</p>}
 {orgError&&<p role="status">{orgError}</p>}{!scope&&!error&&<p role="status">Checking available actions…</p>}
 <div className="wr-bar"><input type="search" aria-label="Search employees" placeholder="Name, email, role or team" value={query} onChange={e=>{search(e.target.value);turn(1)}}/>
 {filter('roles',directory.map(r=>String(r.role_name??'')),roleFilter,filterRole)}{filter('departments',directory.map(r=>org.get(String(r.id))?.department??''),dept,filterDept)}{filter('statuses',directory.map(account),state,filterState)}
 </div>
 {adding&&scope?.deliveryReady&&records&&allowed('invite')&&<form className="wr-bar" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void change('invite',undefined,{role,name:f.get('name'),email:f.get('email')})}}>
 <label>Employee name<input required name="name" maxLength={100}/></label><label>Work email<input required type="email" name="email" maxLength={254}/></label>
  <Choice required label="Role" options={options} value={role} onChange={select}/><button disabled={busy||!role}>Create invitation · 72 hours</button></form>}
 <div className="wa-table-scroll"><table className="wr-staff"><thead><tr>{['Employee','Work email','Department','Designation','Role','Account','Email verification','Actions'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>
 {filtered.slice((shown-1)*20,shown*20).map(r=>{
  const id=String(r.id),p=scope?.people.find(x=>x.id===id),i=records?.find(x=>x.user_id===id),pending=p?.inactive_reason==='invited',o=org.get(id);
  return <Fragment key={id}><tr><td>{String(r.display_name??'Restricted')}</td><td>{String(r.email??'—')}</td><td>{o?.department||'—'}</td><td>{o?.designation||'—'}</td><td>{String(r.role_name??'—')}</td><td>{account(r)}{i&&<small>{i.status}</small>}</td><td>{r.email_verified===true?'Verified':r.email_verified===false?'Unverified':'—'}</td><td><button aria-expanded={menu===id} onClick={()=>open(menu===id?'':id)}>Actions</button></td></tr>
  {menu===id&&<tr><td className="wr-context" colSpan={8}><button onClick={()=>profile(r)}>Profile</button>
  {owner&&!r.is_owner&&<button onClick={()=>edit(r)}>Edit profile</button>}
  {owner&&!qa&&!r.is_owner&&scope&&p&&allowed('appoint')&&(p.appointed||p.active&&!pending)&&<>
   {reviewAdmin!==scope.version+id?<button disabled={busy} onClick={()=>review(scope.version+id)}>{p.appointed?'Remove Administrator':'Appoint Administrator'}</button>:
    <div className="wr-bar"><strong>{p.appointed?'Remove delegated Administrator access from':'Grant delegated Administrator access to'} {p.name}?</strong>
     <span>Business role unchanged. Administrator access includes business records, documents and campaign administration within applicable restrictions. Ownership cannot be transferred. Sign-in within 10 minutes required.</span>
     <button disabled={busy} onClick={()=>void change(p.appointed?'withdraw':'appoint',p,{appointmentRevision:p.appointmentRevision})}>Confirm {p.appointed?'removal':'appointment'}</button><button disabled={busy} onClick={()=>review('')}>Cancel</button></div>}
  </>}
  {owner&&!qa&&!r.is_owner&&<a href={moduleHref('org-memberships')+'&view=memberships'}>Manage department</a>}
  {p&&<>{!owner&&!pending&&allowed('rename')&&<form className="wr-bar" onSubmit={e=>{e.preventDefault();void change('rename',p,{name:new FormData(e.currentTarget).get('name')})}}><input name="name" required maxLength={100} aria-label="Employee name" defaultValue={p.name}/><button disabled={busy}>Update name</button></form>}
  {!pending&&allowed('assign')&&!busy&&assignable.some(x=>x.value!==p.role_id)&&<Choice label="Assign role" options={assignable} value={p.role_id} onChange={role=>{if(role&&role!==p.role_id)void change('assign',p,{role})}}/>}
  {i&&<span>Invitation: {i.status} · expires {new Date(i.expires_at).toLocaleString()}</span>}
  {pending&&p.invitation_eligible&&records&&allowed('invite')&&<>{scope?.deliveryReady&&<button disabled={busy} onClick={()=>void change(i?'reissue':'issue',p,{id:i?.id})}>{i?'Reissue':'Issue'} invitation</button>}{i&&['accepted','pending','failed'].includes(i.status)&&<button disabled={busy} onClick={()=>void change('cancel',p,{id:i.id})}>Cancel invitation</button>}</>}
  {(p.active?['suspend','deactivate']:p.inactive_reason==='suspended'?['activate']:[]).concat(pending?[]:['rotate'],['revoke']).filter(allowed).map(op=><button key={op} disabled={busy} onClick={()=>void change(op,p)}>{op==='rotate'?'Require password change':op==='revoke'?'End sessions':op.replace(/^./,c=>c.toUpperCase())}</button>)}</>}
  </td></tr>}</Fragment>;
 })}</tbody></table></div>{!filtered.length&&<p>No matching employees.</p>}
 <footer><button disabled={shown===1} onClick={()=>turn(shown-1)}>Previous</button>{shown} / {pages}<button disabled={shown===pages} onClick={()=>turn(shown+1)}>Next</button></footer></div></section>;
}