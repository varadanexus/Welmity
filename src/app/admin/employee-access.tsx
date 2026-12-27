'use client';
import {Component,useEffect,useMemo,useState,type ErrorInfo,type ReactNode} from 'react';
import PermissionMatrix from './permission-matrix';
import {assignable,selection} from '../../lib/admin/staff-access';
const emailKey=(k:string)=>(k.startsWith('email-')||k.startsWith('page:email/'))&&!k.startsWith('email-accounts.assign');
const same=(a:string[],b:string[])=>a.length===b.length&&a.every(k=>b.includes(k));
type Box={id:string;name:string;alias:boolean;business:boolean;assigned:boolean;parent?:string;mailboxLabel?:string};
type Mail={items:Box[];wide:boolean;version:string|null};
import DocumentAccessPanel,{type DriveChange} from './document-access-panel';
import {permissionName} from '../../lib/admin/staff-access';

type Person={id:string;name:string;preset:string};
type Thread={id:string;label:string;suffix:string|null;assigned:boolean;revision:number};
type Review={version:string;mailVersion?:string|null;permissions:string[];owner:boolean;allowed?:string[];mail?:Mail|null;threads:boolean;documents:boolean};
type Request=(path:string,body:Record<string,unknown>,signal?:AbortSignal)=>Promise<unknown>;

type ReviewPayload={version?:unknown;mailVersion?:unknown;permissions?:unknown;owner?:unknown;allowed?:unknown;mail?:unknown;threads?:unknown;documents?:unknown};
function reviewPayload(value:unknown):Review{
 const v=value as ReviewPayload|null;
 if(!v||typeof v!=='object'||typeof v.version!=='string'||!v.version||!Array.isArray(v.permissions)||!v.permissions.every(k=>typeof k==='string')||typeof v.owner!=='boolean'||typeof v.threads!=='boolean'||typeof v.documents!=='boolean')throw Error('Incomplete Employee Access review. Refresh to retry.');
 if(v.allowed!==undefined&&v.allowed!==null&&(!Array.isArray(v.allowed)||!v.allowed.every(k=>typeof k==='string')))throw Error('Incomplete Employee Access authority. Refresh to retry.');
 if(v.owner===false&&(!Array.isArray(v.allowed)||!v.allowed.every(k=>typeof k==='string')))throw Error('Incomplete Employee Access authority. Refresh to retry.');
 if(v.mail!==undefined&&v.mail!==null){
  const mail=v.mail as Partial<Mail>|null;
  if(!mail||!Array.isArray(mail.items)||typeof mail.wide!=='boolean'||mail.version!==null&&typeof mail.version!=='string'||!mail.items.every(item=>item&&typeof item.id==='string'&&typeof item.name==='string'&&typeof item.alias==='boolean'&&typeof item.business==='boolean'&&typeof item.assigned==='boolean'))throw Error('Incomplete mailbox scope. Refresh to retry.');
  return {version:v.version,mail:{items:mail.items,wide:mail.wide===true,version:typeof mail.version==='string'?mail.version:null},mailVersion:typeof v.mailVersion==='string'?v.mailVersion:null,permissions:v.permissions as string[],owner:v.owner,allowed:v.allowed as string[]|undefined,threads:v.threads,documents:v.documents};
 }
 return {version:v.version,mail:null,mailVersion:typeof v.mailVersion==='string'?v.mailVersion:null,permissions:v.permissions as string[],owner:v.owner,allowed:v.allowed as string[]|undefined,threads:v.threads,documents:v.documents};
}

class EmployeeAccessBoundary extends Component<{children:ReactNode},{error:string|null}>{
 state={error:null as string|null};
 static getDerivedStateFromError(error:unknown){return {error:error instanceof Error?error.message:'Employee Access is unavailable. Refresh to retry.'};}
 componentDidCatch(_error:Error,_info:ErrorInfo){/* Keep a presentation failure local to this card. */}
 render(){return this.state.error?<section className="wr-card" role="alert"><h2>Employee access unavailable</h2><p>{this.state.error}</p><p>Refresh the page to retry. Other Administration tools remain available.</p></section>:this.props.children;}
}

function EmployeeAccessPanel({request}:{request:Request}){
 const [people,setPeople]=useState<Person[]>([]),[employee,pick]=useState('');
  const [employeeQuery,setEmployeeQuery]=useState('');
 const [review,setReview]=useState<Review>(),[draft,edit]=useState<string[]>([]);
 const [threads,list]=useState<Thread[]>([]),[after,page]=useState('');
 const [busy,lock]=useState(false),[error,warn]=useState(''),[notice,notify]=useState('');
 useEffect(()=>{
  const ac=new AbortController();
  const op=employee?'inspect':'people';
  void request('',{action:'employee-access',op,employee},ac.signal).then(v=>{
   if(ac.signal.aborted)return;
   if(!employee)setPeople((v as {people:Person[]}).people);
    else{const data=reviewPayload(v);setReview(data);edit(data.permissions)}
  }).catch(e=>{if(!ac.signal.aborted)warn(e instanceof Error?e.message:'Employee access unavailable. Refresh to retry.')});
  return()=>ac.abort();
 },[employee,request]);
 const [members,setMembers]=useState<Record<string,Thread>>({});
 const [boxes,setBoxes]=useState<string[]>([]),[wide,setWide]=useState<boolean>(),[pool,setPool]=useState<string[]>([]);
 const [others,setOthers]=useState<Record<string,Review>>({});
  const [mailQuery,setMailQuery]=useState('');
  const [openMailboxes,setOpenMailboxes]=useState<Record<string,boolean>>({});
 async function include(id:string){
  if(others[id]){setOthers(old=>{const next={...old};delete next[id];return next});return;}
   lock(true);warn('');try{const v=reviewPayload(await request('',{action:'employee-access',op:'inspect',employee:id}));
    if(!v.mail)throw Error('Mailbox settings are not configured for this employee.');setOthers(old=>({...old,[id]:v}));
  }catch(e){warn((e as Error).message)}finally{lock(false)}
 }
 const [drive,stage]=useState<DriveChange[]>([]);
 function clear(){stage([]);setOthers({});setPool([]);setMembers({});setBoxes([]);setWide(undefined);list([]);page('')}
  const items=review?.mail?.items??[],enabled=draft.some(k=>emailKey(k)&&k.startsWith('email-'));
  const mailboxGroups=useMemo(()=>{
   const groups=new Map<string,{key:string;name:string;address:string;items:Box[]}>();
   for(const item of items){
    const key=item.parent??item.name;
    const group=groups.get(key)??{key,name:item.mailboxLabel??key,address:key,items:[]};
    if(!item.alias)group.address=item.name;
    group.items.push(item);groups.set(key,group);
   }
   return [...groups.values()].sort((a,b)=>a.name.localeCompare(b.name));
  },[items]);
  const visibleMailboxes=useMemo(()=>{
   const q=mailQuery.trim().toLowerCase();
   if(!q)return mailboxGroups;
   return mailboxGroups.map(group=>({...group,items:group.items.filter(item=>[item.name,item.parent,group.name].some(v=>v?.toLowerCase().includes(q)))})).filter(group=>group.items.length||[group.name,group.address].some(v=>v.toLowerCase().includes(q)));
  },[mailQuery,mailboxGroups]);
  const visiblePeople=useMemo(()=>people.filter(p=>`${p.name} ${p.preset}`.toLowerCase().includes(employeeQuery.trim().toLowerCase())),[people,employeeQuery]);
 const entire=enabled&&(wide??review?.mail?.wide??false);
 const ids=enabled&&!entire?items.filter(x=>x.assigned!==boxes.includes(x.id)).map(x=>x.id):[];
 const business=items.filter(x=>x.business!==pool.includes(x.id)).map(x=>x.id);
 function differs(v:Review){return !!v.mail&&(v.mail.wide!==entire||!same(v.mail.items.filter(x=>x.assigned).map(x=>x.id),ids)||!same(v.permissions.filter(emailKey),draft.filter(emailKey)));}
 const group=Object.entries(others).filter(([,v])=>differs(v)).map(([id,v])=>({id,version:v.version,mailVersion:v.mailVersion}));
 const mailChange=!!review?.mail&&(differs(review)||group.length>0||pool.length>0);
 const toggle=(old:string[],id:string)=>old.includes(id)?old.filter(k=>k!==id):[...old,id];
  const selectedIds=new Set(entire?items.filter(x=>x.business!==pool.includes(x.id)).map(x=>x.id):items.filter(x=>x.assigned!==boxes.includes(x.id)).map(x=>x.id));
  const businessSelected=new Set(items.filter(x=>x.business!==pool.includes(x.id)).map(x=>x.id));
  const setSelected=(next:string[])=>{
   const chosen=new Set(next);
   if(entire)setPool(items.filter(x=>x.business!==chosen.has(x.id)).map(x=>x.id));
   else setBoxes(items.filter(x=>x.assigned!==chosen.has(x.id)).map(x=>x.id));
  };
  const toggleMailbox=(group:{items:Box[]})=>{
   const idsInScope=group.items.map(x=>x.id),all=idsInScope.every(id=>selectedIds.has(id));
   const next=all?[...selectedIds].filter(id=>!idsInScope.includes(id)):[...new Set([...selectedIds,...idsInScope])];
   setSelected(next);
  };
  const mailboxCount=(group:{items:Box[]})=>group.items.filter(x=>selectedIds.has(x.id)).length;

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
       <input className="wr-access-search" type="search" placeholder="Search employees" value={employeeQuery} onChange={e=>setEmployeeQuery(e.target.value)}/>
       <div className="wr-employee-picker">{visiblePeople.filter(p=>p.id!==employee).map(p=><label key={p.id}><input type="checkbox" checked={!!others[p.id]} onChange={()=>void include(p.id)}/><span><b>{p.name}</b><small>{p.preset}</small></span></label>)}</div>
     </details>
      <div className="wr-access-summary"><strong>{!enabled?'No Access':entire?'Entire Inbox':'Assigned Only'}</strong><span>{enabled?`${selectedIds.size} address${selectedIds.size===1?'':'es'} selected`: 'Email actions are not enabled'}</span></div>
      <div className="wr-access-levels" role="group" aria-label="Email access level"><button type="button" aria-pressed={enabled&&!entire&&items.length>0} onClick={()=>edit(selection(draft,assignable.filter(emailKey),true))}>Full Access</button><button type="button" aria-pressed={enabled&&items.length>0&&!entire} onClick={()=>{edit(selection(draft,assignable.filter(emailKey),true));setWide(false)}}>Custom Access</button><button type="button" aria-pressed={!enabled} onClick={()=>{edit(selection(draft,assignable.filter(emailKey),false));setBoxes([]);setWide(false)}}>No Access</button></div>
      <div className="wr-access-scope" role="group" aria-label="Email inbox scope"><button type="button" aria-pressed={!entire} disabled={!enabled} onClick={()=>setWide(false)}>Assigned Only</button><button type="button" aria-pressed={entire} disabled={!enabled} onClick={()=>setWide(true)}>Entire Inbox</button></div>
     {!items.length&&<p>Connect and verify a mailbox in Email Accounts first.</p>}
      <div className="wr-access-toolbar"><input className="wr-access-search" type="search" placeholder="Search mailbox, address or alias" value={mailQuery} onChange={e=>setMailQuery(e.target.value)}/><button type="button" disabled={!enabled||!items.length} onClick={()=>setSelected(items.map(x=>x.id))}>Select All</button><button type="button" disabled={!enabled||!items.length} onClick={()=>setSelected([])}>Clear Selection</button></div>
      <p className="wr-access-hint">Select a mailbox for all verified addresses, or expand it to choose individual aliases.</p>
      <div className="wr-mailbox-list">{visibleMailboxes.map(group=>{const count=mailboxCount(group),all=count===group.items.length;return <details key={group.key} open={openMailboxes[group.key]??true} onToggle={e=>{const isOpen=(e.currentTarget as HTMLDetailsElement).open;setOpenMailboxes(old=>({...old,[group.key]:isOpen}))}}>
       <summary><span className="wr-mailbox-summary"><span><b>{group.name}</b><small>{group.address} · {group.items.filter(x=>x.alias).length} alias{group.items.filter(x=>x.alias).length===1?'':'es'}</small></span><strong>{count}/{group.items.length} selected</strong></span></summary>
       <label className="wr-mailbox-primary"><input type="checkbox" disabled={!enabled} checked={all} onChange={()=>toggleMailbox(group)}/><span><b>{group.address}</b><small>Select all currently verified addresses</small></span></label>
       {group.items.filter(x=>!x.alias).map(x=><label className="wr-mailbox-alias" key={x.id}><input type="checkbox" disabled={!enabled} checked={selectedIds.has(x.id)} onChange={()=>setSelected(selectedIds.has(x.id)?[...selectedIds].filter(id=>id!==x.id):[...selectedIds,x.id])}/><span>{x.name}<small>Verified primary</small></span></label>)}
       {group.items.filter(x=>x.alias).map(x=><label className="wr-mailbox-alias" key={x.id}><input type="checkbox" disabled={!enabled} checked={selectedIds.has(x.id)} onChange={()=>setSelected([...selectedIds].includes(x.id)?[...selectedIds].filter(id=>id!==x.id):[...selectedIds,x.id])}/><span>{x.name}<small>Verified alias</small></span></label>)}
      </details>})}</div>
     <details open={entire}><summary>Business addresses for Entire Inbox · all employees with this scope</summary>
      <p>Only explicitly listed addresses are included. Direct assignments never expand this list.</p>
       <div className="wr-mailbox-list">{mailboxGroups.map(group=><details key={group.key} open><summary><span className="wr-mailbox-summary"><span><b>{group.name}</b><small>{group.address}</small></span><strong>{group.items.filter(x=>businessSelected.has(x.id)).length}/{group.items.length}</strong></span></summary>{group.items.map(x=><label className="wr-mailbox-alias" key={x.id}><input type="checkbox" checked={businessSelected.has(x.id)} onChange={()=>setPool(old=>toggle(old,x.id))}/><span>{x.name}<small>{x.alias?'Verified alias':'Primary mailbox'}</small></span></label>)}</details>)}</div>
     </details></>}

     {review.threads&&!draft.includes('whatsapp-inbox.all')&&<details className="wr-whatsapp-assignments"><summary>WhatsApp conversations</summary>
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
export default function EmployeeAccess(props:{request:Request}){return <EmployeeAccessBoundary><EmployeeAccessPanel {...props}/></EmployeeAccessBoundary>}