'use client';
import {useEffect,useState} from 'react';
import PermissionMatrix from './permission-matrix';
import {assignable,selection} from '../../lib/admin/staff-access';
const emailKey=(k:string)=>(k.startsWith('email-')||k.startsWith('page:email/'))&&!k.startsWith('email-accounts.assign');
const same=(a:string[],b:string[])=>a.length===b.length&&a.every(k=>b.includes(k));
type Box={id:string;name:string;alias:boolean;business:boolean;assigned:boolean};
type Mail={items:Box[];wide:boolean;version:string|null};
import DocumentAccessPanel,{type DriveChange} from './document-access-panel';
import {permissionName} from '../../lib/admin/staff-access';

type Person={id:string;name:string;preset:string};
type Thread={id:string;label:string;suffix:string|null;assigned:boolean;revision:number};
type Review={version:string;mailVersion?:string;permissions:string[];owner:boolean;allowed?:string[];mail?:Mail;threads:boolean;documents:boolean};
type Request=(path:string,body:Record<string,unknown>,signal?:AbortSignal)=>Promise<unknown>;

export default function EmployeeAccess({request}:{request:Request}){
 const [people,setPeople]=useState<Person[]>([]),[employee,pick]=useState('');
 const [review,setReview]=useState<Review>(),[draft,edit]=useState<string[]>([]);
 const [threads,list]=useState<Thread[]>([]),[after,page]=useState('');
 const [busy,lock]=useState(false),[error,warn]=useState(''),[notice,notify]=useState('');
 useEffect(()=>{
  const ac=new AbortController();
  const op=employee?'inspect':'people';
  void request('',{action:'employee-access',op,employee},ac.signal).then(v=>{
   if(ac.signal.aborted)return;
   if(!employee)setPeople((v as {people:Person[]}).people);
   else{const data=v as Review;setReview(data);edit(data.permissions)}
  }).catch(e=>{if(!ac.signal.aborted)warn(e instanceof Error?e.message:'Employee access unavailable. Refresh to retry.')});
  return()=>ac.abort();
 },[employee,request]);
 const [members,setMembers]=useState<Record<string,Thread>>({});
 const [boxes,setBoxes]=useState<string[]>([]),[wide,setWide]=useState<boolean>(),[pool,setPool]=useState<string[]>([]);
 const [others,setOthers]=useState<Record<string,Review>>({});
 async function include(id:string){
  if(others[id]){setOthers(old=>{const next={...old};delete next[id];return next});return;}
  lock(true);warn('');try{const v=await request('',{action:'employee-access',op:'inspect',employee:id}) as Review;
   if(!v.mail)throw Error('Cannot manage this employee.');setOthers(old=>({...old,[id]:v}));
  }catch(e){warn((e as Error).message)}finally{lock(false)}
 }
 const [drive,stage]=useState<DriveChange[]>([]);
 function clear(){stage([]);setOthers({});setPool([]);setMembers({});setBoxes([]);setWide(undefined);list([]);page('')}
 const items=review?.mail?.items??[],enabled=draft.some(k=>emailKey(k)&&k.startsWith('email-'));
 const entire=enabled&&(wide??review?.mail?.wide??false);
 const ids=enabled&&!entire?items.filter(x=>x.assigned!==boxes.includes(x.id)).map(x=>x.id):[];
 const business=items.filter(x=>x.business!==pool.includes(x.id)).map(x=>x.id);
 function differs(v:Review){return !!v.mail&&(v.mail.wide!==entire||!same(v.mail.items.filter(x=>x.assigned).map(x=>x.id),ids)||!same(v.permissions.filter(emailKey),draft.filter(emailKey)));}
 const group=Object.entries(others).filter(([,v])=>differs(v)).map(([id,v])=>({id,version:v.version,mailVersion:v.mailVersion}));
 const mailChange=!!review?.mail&&(differs(review)||group.length>0||pool.length>0);
 const toggle=(old:string[],id:string)=>old.includes(id)?old.filter(k=>k!==id):[...old,id];

 const delta=review?[...new Set([...draft,...review.permissions])].filter(k=>draft.includes(k)!==review.permissions.includes(k)):[];
 const campaignEdit=delta.some(k=>k.startsWith('whatsapp-campaigns.')||k==='page:whatsapp/whatsapp-campaigns.open')&&draft.includes('whatsapp-campaigns.view');

 const dirty=drive.length>0||delta.length>0||mailChange||Object.keys(members).length>0;
 async function submit(op:'save'|'threads',cursor=''){
  if(!review||busy||op==='save'&&!dirty)return;
  if(op==='save'&&!confirm('Save changes for the selected employee?'+(group.length?'\nReplace Email permissions and address selections for: '+group.map(x=>people.find(p=>p.id===x.id)?.name).join(', '):'')+(mailChange?'\nEmail: '+(!enabled?'No Access':entire?'Entire Inbox':items.filter(x=>ids.includes(x.id)).map(x=>x.name).join(', ')||'No assigned addresses'):'')+(pool.length?'\nChange the business list for ALL Entire Inbox users.':'')+(campaignEdit?'\nCampaigns: grant selected actions across all campaigns.':'')+'\nDocument changes: '+drive.length+' · Conversations: '+Object.keys(members).length+'\n'+delta.map(k=>(draft.includes(k)?'+ ':'− ')+permissionName(k)).join('\n')))return;
  lock(true);warn('');notify('');
  try{
   const result=await request('',{action:'employee-access',employee,op,confirm:true,
    ...(op==='save'?{version:review.version,mailVersion:review.mailVersion,permissions:draft,...(mailChange?{delegation:{wide:entire,ids,pool:business},group}:{}),boxes:[],drive,threads:Object.values(members).map(t=>({chat:t.id,revision:t.revision,add:!t.assigned}))}:{after:cursor})});
   if(op==='save'){
    const data=result as Review;setReview(data.mail?data:{...data,mail:review.mail,mailVersion:review.mailVersion});edit(data.permissions);clear();notify('Employee permissions saved.');
   }else{list((result as {items:Thread[]}).items);page(cursor)}
  }catch(e){warn(e instanceof Error?e.message:'Access changed. Refresh and review again.')}
  finally{lock(false)}
 }
 return <section className="wr-card" id="employee-access">
  <h2>Employee access</h2>
  <label>Employee <select value={employee} disabled={busy} onChange={e=>{
   if(dirty&&!confirm('Discard unsaved employee changes?'))return;
   pick(e.target.value);setReview(undefined);clear();warn('');notify('');
  }}><option value="">Select employee</option>{people.map(p=><option key={p.id} value={p.id}>{p.name} · {p.preset}</option>)}</select></label>
  {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
  {review&&<><PermissionMatrix key={employee} owner={review.owner} allowed={review.allowed} assigned={1} disabled={busy} value={draft} baseline={review.permissions} onChange={edit}/>
   <fieldset disabled={busy}><legend>Inbox assignments</legend>
    {review.mail&&<><h3>Email delegation</h3>
     <details><summary>Apply the same Email settings to additional employees ({Object.keys(others).length})</summary>
      <p>Replaces only their Email page actions and address selections. Other permissions stay unchanged.</p>
      {people.filter(p=>p.id!==employee).map(p=><label key={p.id}><input type="checkbox" checked={!!others[p.id]} onChange={()=>void include(p.id)}/>{p.name}</label>)}
     </details>
     <p>Full Access includes all supported Email actions. For Custom Access, select individual Email actions in the permission matrix above.</p>
     <button type="button" onClick={()=>edit(selection(draft,assignable.filter(emailKey),true))}>Full Access</button>
     <button type="button" onClick={()=>{edit(selection(draft,assignable.filter(emailKey),false));setBoxes([]);setWide(false)}}>No Access</button>
     <label>Email scope <select disabled={!enabled} value={entire?'all':'assigned'} onChange={e=>setWide(e.target.value==='all')}><option value="assigned">Assigned Only</option><option value="all">Entire Inbox</option></select></label>
     {!items.length&&<p>Connect and verify a mailbox in Email Accounts first.</p>}
     <p>Primary addresses include the whole mailbox. Alias selections show only matching messages. Leave private addresses unchecked.</p>
     {items.map(x=><label key={x.id}><input type="checkbox" disabled={!enabled||entire} checked={entire?business.includes(x.id):ids.includes(x.id)} onChange={()=>setBoxes(old=>toggle(old,x.id))}/>{x.name} · {x.alias?'Verified alias':'Whole mailbox'}</label>)}
     <details open={entire}><summary>Business addresses for Entire Inbox · all employees with this scope</summary>
      <p>Only explicitly listed addresses are included. Direct assignments never expand this list.</p>
      {items.map(x=><label key={x.id}><input type="checkbox" checked={business.includes(x.id)} onChange={()=>setPool(old=>toggle(old,x.id))}/>{x.name} · {x.alias?'Alias':'Whole mailbox'}</label>)}
     </details></>}

    {review.threads&&!draft.includes('whatsapp-inbox.all')&&<details><summary>WhatsApp conversations</summary>
     <button onClick={()=>void submit('threads')}>Load conversations</button>
     {threads.slice(0,50).map(t=><div key={t.id}>{t.label} · …{t.suffix} · {t.id.slice(0,8)} <button onClick={()=>setMembers(old=>{const next={...old};if(next[t.id])delete next[t.id];else next[t.id]=t;return next})}>{!!members[t.id]!==t.assigned?'Remove assignment':'Assign'}</button></div>)}
     {threads.length>50&&<button onClick={()=>void submit('threads',threads[49].id)}>Next 50</button>}
    </details>}
   </fieldset>
   {review.documents&&draft.includes('document_ops.list')&&<fieldset disabled={busy}>
    <DocumentAccessPanel key={employee+review.version} subject={people.find(p=>p.id===employee)} stage={change=>stage(old=>[...old.filter(x=>x.kind!==change.kind||x.id!==change.id),...(change.op==='undo'?[]:[change])])}/>
    {drive.map(x=><p key={x.kind+String(x.id)}>{x.op} · {x.kind} · {x.id} <button onClick={()=>stage(old=>old.filter(y=>y!==x))}>Undo</button></p>)}
   </fieldset>}
   <button className="wr-primary" disabled={busy||!dirty} onClick={()=>void submit('save')}>Save employee access</button>
  </>}
 </section>;
}