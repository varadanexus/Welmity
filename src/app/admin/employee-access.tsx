'use client';
import {useEffect,useState} from 'react';
import PermissionMatrix from './permission-matrix';
type Box={id:string;name:string;approved:boolean;pair:string|null;assigned:boolean};
type Mail={items:Box[];workspace:{version:string;can_read:boolean;can_send:boolean;expires_at:string|null}|null};
import DocumentAccessPanel,{type DriveChange} from './document-access-panel';
import {permissionName} from '../../lib/admin/staff-access';

type Person={id:string;name:string;preset:string};
type Thread={id:string;label:string;suffix:string|null;assigned:boolean;revision:number};
type Review={version:string;campaignReady:boolean;campaignActive:boolean;permissions:string[];owner:boolean;allowed?:string[];mail?:Mail;threads:boolean;documents:boolean};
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
 const [boxes,setBoxes]=useState<string[]>([]),[wide,setWide]=useState<boolean>();
 const [drive,stage]=useState<DriveChange[]>([]);
 const [campaignEdit,setCampaignEdit]=useState(false);
 function clear(){setCampaignEdit(false);stage([]);setMembers({});setBoxes([]);setWide(undefined);list([]);page('')}
 const workspace=review?.mail?.workspace;
 const all=workspace?.can_read&&workspace.can_send&&(!workspace.expires_at||Date.parse(workspace.expires_at)>Date.now());
 const delta=review?[...new Set([...draft,...review.permissions])].filter(k=>draft.includes(k)!==review.permissions.includes(k)):[];
 const dirty=campaignEdit||drive.length>0||delta.length>0||wide!==undefined||boxes.length>0||Object.keys(members).length>0;
 async function submit(op:'save'|'threads',cursor=''){
  if(!review||busy)return;
  if(op==='save'&&!confirm('Apply to this employee only?'+(campaignEdit?'\nCampaigns: grant the selected actions across all campaigns.':'')+'\nMailbox changes: '+boxes.length+' · Document changes: '+drive.length+' · Conversations: '+Object.keys(members).length+(wide===undefined?'':wide?' · Entire Email inbox':' · Assigned Email only')+'\n'+delta.map(k=>(draft.includes(k)?'+ ':'− ')+permissionName(k)).join('\n')))return;
  lock(true);warn('');notify('');
  try{
   const result=await request('',{action:'employee-access',employee,op,confirm:true,
    ...(op==='save'?{version:review.version,permissions:draft,campaignEdit,wide,boxes,drive,threads:Object.values(members).map(t=>({chat:t.id,revision:t.revision,add:!t.assigned}))}:{after:cursor})});
   if(op==='save'){
    const data=result as Review;setReview(data);edit(data.permissions);clear();notify('Employee permissions saved.');
   }else{list((result as {items:Thread[]}).items);page(cursor)}
  }catch(e){warn(e instanceof Error?e.message:'Access changed. Refresh and review again.')}
  finally{lock(false)}
 }
 return <section className="wr-card">
  <h2>Employee access</h2>
  <label>Employee <select value={employee} disabled={busy} onChange={e=>{
   if(dirty&&!confirm('Discard unsaved employee changes?'))return;
   pick(e.target.value);setReview(undefined);clear();warn('');notify('');
  }}><option value="">Select employee</option>{people.map(p=><option key={p.id} value={p.id}>{p.name} · {p.preset}</option>)}</select></label>
  {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
  {review&&<><PermissionMatrix key={employee} owner={review.owner} allowed={review.allowed} assigned={1} disabled={busy} value={draft} baseline={review.permissions} campaignReady={review.campaignReady||campaignEdit} campaignActive={review.campaignActive||campaignEdit} onCampaignEdit={setCampaignEdit} onChange={edit}/>
   <fieldset disabled={busy}><legend>Inbox assignments</legend>
   {review.mail&&<><label>Email scope <select value={wide===undefined&&workspace&&workspace.can_read!==workspace.can_send?'limited':(wide??all)?'all':'assigned'} onChange={e=>{
    const entire=e.target.value==='all';
    const unchanged=entire?!!all:!workspace?.can_read&&!workspace?.can_send;
    setWide(unchanged?undefined:entire);
   }}>
     <option value="assigned">Assigned Only</option><option value="all">Entire Inbox · approved business accounts</option><option disabled value="limited">Existing limited workspace</option>
    </select></label>
    {!(wide??all)&&review.mail.items.filter(x=>x.approved).map(x=><label key={x.id}><input type="checkbox" checked={!!x.assigned!==boxes.includes(x.id)} onChange={()=>setBoxes(old=>old.includes(x.id)?old.filter(k=>k!==x.id):[...old,x.id])}/>{x.name}</label>)}
    </>}
    {review.threads&&!draft.includes('whatsapp-inbox.all')&&<details><summary>WhatsApp conversations</summary>
     <button onClick={()=>void submit('threads')}>Load conversations</button>
     {threads.slice(0,50).map(t=><div key={t.id}>{t.label} · …{t.suffix} · {t.id.slice(0,8)} <button onClick={()=>setMembers(old=>{const next={...old};if(next[t.id])delete next[t.id];else next[t.id]=t;return next})}>{!!members[t.id]!==t.assigned?'Remove assignment':'Assign'}</button></div>)}
     {threads.length>50&&<button onClick={()=>void submit('threads',threads[49].id)}>Next 50</button>}
    </details>}
   </fieldset>
   {review.documents&&draft.includes('document_ops.list')&&<fieldset disabled={busy}>
    <DocumentAccessPanel key={employee+review.version} subject={people.find(p=>p.id===employee)} stage={change=>stage(old=>[...old.filter(x=>x.kind!==change.kind||x.id!==change.id),change])}/>
    {drive.map(x=><p key={x.kind+String(x.id)}>{x.op} · {x.kind} · {x.id} <button onClick={()=>stage(old=>old.filter(y=>y!==x))}>Undo</button></p>)}
   </fieldset>}
   <button className="wr-primary" disabled={busy||!dirty} onClick={()=>void submit('save')}>Save employee access</button>
  </>}
 </section>;
}