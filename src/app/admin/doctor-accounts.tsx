'use client';
import {useEffect,useRef,useState} from 'react';
import {Fields,IdentityMark} from '@/components/portal/register';
import {stamp} from '@/components/portal/ui';
import {lifecycle,transitions,type Detail,type Register,type Action} from '@/lib/admin/doctor-accounts';
import {useResumeRead} from './use-safe-refresh';
import RecordModal from './record-modal';

type Props={request:(path:string,body:Record<string,unknown>,signal?:AbortSignal)=>Promise<unknown>;denied:()=>void};
const statuses=Object.keys(transitions);
const warnings:Record<Action,string>={invite:'I matched this permanent identity and both private contacts to the doctor and confirmed consent to send a 24-hour invitation.',resend:'I reconfirmed identity and contact consent. Replace the old key and all outstanding verification codes.',withdraw:'Invalidate this invitation and outstanding codes immediately.',sessions:'End all sessions and outstanding codes. The doctor may sign in again.',suspend:'End all sessions and prevent sign-in until reinstated.',reinstate:'Allow sign-in again. This does not restore expired credentials or affiliations.',deactivate:'Permanently retire this account. It cannot be reinstated or replaced through this register.'};

// An in-memory walkthrough, not an authentication adapter. No request or session capability.
function Preview({close}:{close:()=>void}){
 const [state,set]=useState('Unprovisioned'),[history,log]=useState<string[]>([]);
 const next:Record<Action,string>={invite:'Invited',resend:'Invited',withdraw:'Revoked',sessions:'Active',suspend:'Suspended',reinstate:'Active',deactivate:'Deactivated'};
 function step(label:string,value:string){set(value);log(old=>[label,...old].slice(0,20))}
 return <RecordModal title="Lifecycle preview" eyebrow="Owner only · Simulation" close={close} busy={false} write={false} saveLabel="">
  <aside>Local preview only. No delivery, credential, session, grant or record change. Closing clears the walkthrough.</aside>
  <Fields items={{Doctor:'WLM-DR-000001',Simulation:state,'Clinical access':'Never granted'}}/>
  {transitions[state].map(op=><button key={op} onClick={()=>step(lifecycle[op],next[op])}>{lifecycle[op]}</button>)}
  {state==='Invited'&&<><button onClick={()=>step('Invitation expired','Expired')}>Simulate expiry</button><button onClick={()=>step('Contact proofs and activation','Active')}>Simulate activation</button></>}
  <button onClick={()=>{set('Unprovisioned');log([])}}>Reset preview</button>
  <ol>{history.map((label,i)=><li key={i}>{label}</li>)}</ol>
 </RecordModal>;
}

export default function Accounts({request,denied}:Props){
 const [criteria,filter]=useState({q:'',filter:'',offset:0}),[search,type]=useState('');
 const [list,rows]=useState<Register>(),[detail,select]=useState<Detail>(),[preview,show]=useState(false);
 const [decision,choose]=useState<Action>(),[busy,wait]=useState(false),[error,warn]=useState(''),[notice,say]=useState('');
 const flight=useRef<AbortController|null>(null);
 async function load(id?:string,op?:Action,silent=false){
  if(flight.current)return;
  const ac=new AbortController();flight.current=ac;
  const send=(payload:object)=>request('',{action:'doctor-accounts',page:'doctor-users',...payload},ac.signal);
  if(!silent)wait(true);warn('');if(!silent)say('');
  try{
   if(op&&detail){
    const result=await send({op,id,stamp:detail.stamp,confirmed:true}) as {accepted?:boolean};
    if(ac.signal.aborted)return;
    choose(undefined);say(result.accepted===false?'Saved. Delivery unconfirmed. Review before resending.':result.accepted?'Invitation accepted by the provider. Receipt not confirmed.':'Account updated.');
   }
   if(id){const value=await send({op:'detail',id}) as Detail;if(ac.signal.aborted)return;select(value)}
   if(!id||op){const value=await send({op:'list',...criteria}) as Register;if(!ac.signal.aborted)rows(value)}
  }catch(e){
   if(ac.signal.aborted)return;
   choose(undefined);warn((e as Error).message||'Refresh and review the account.');
   if([401,403].includes((e as {status:number}).status)){select(undefined);rows(undefined);denied()}
  }finally{if(flight.current===ac){flight.current=null;wait(false)}}
 }
 useEffect(()=>{
  const timer=setTimeout(()=>void load(),0);
  return()=>{clearTimeout(timer);flight.current?.abort();flight.current=null};
 },[criteria]);
 useResumeRead(()=>load(undefined,undefined,true),!detail&&!preview,'doctor-accounts');
 const change=(key:string,value:string|number)=>{rows(undefined);filter({...criteria,offset:0,[key]:value})};
 return <>
  <section><div className="pd-section-head"><div><small className="pd-kicker">PROTECTED OWNER · DOCTOR CONNECT</small><h2>Doctor accounts</h2></div><button disabled={busy} onClick={()=>show(true)}>Preview TEST lifecycle</button></div>
   <p>One account per permanent doctor ID. Select an unprovisioned registered doctor to invite. Activation does not grant clinical eligibility.</p>
   {list&&<div className="pd-grid">{statuses.map(k=><article key={k}>{k}<strong>{list.counts[k]??0}</strong></article>)}</div>}
   <form className="pd-tools" onSubmit={e=>{e.preventDefault();change('q',search.trim())}}>
    <label>Doctor, ID or account email<input type="search" maxLength={80} value={search} onChange={e=>type(e.target.value)}/></label>
    <label>Account status<select disabled={busy} value={criteria.filter} onChange={e=>change('filter',e.target.value)}><option value="">All statuses</option>{statuses.map(k=><option key={k}>{k}</option>)}</select></label>
    <button className="pd-go" disabled={busy}>Search</button><button type="button" disabled={busy} onClick={()=>{type('');rows(undefined);filter({q:'',filter:'Unprovisioned',offset:0})}}>Create account</button>
   </form>
   {!detail&&error&&<p role="alert">{error}</p>}{!detail&&notice&&<p role="status">{notice}</p>}
   {busy&&!detail&&<p role="status">Loading accounts…</p>}
   {list&&!list.rows.length&&<p>No matching genuine registered doctors or accounts. Synthetic access is managed separately.</p>}
  </section>
  {list?.rows.map(row=><section className="pd-register-row" key={row.id}>
   <div className="pd-tools"><IdentityMark name={row.name}/><div><small className="pd-kicker">{row.reference}</small><h2>{row.name}</h2></div></div>
   <div className="pd-row-meta"><span>{row.registration}</span><span>{row.verification}</span><strong>{row.status}</strong><button disabled={busy} onClick={()=>void load(row.id)}>{row.status==='Unprovisioned'?'Review & create':'Manage account'}</button></div>
  </section>)}
  {list&&<div className="pd-tools"><button disabled={busy||criteria.offset===0} onClick={()=>change('offset',criteria.offset-12)}>Previous</button>
   <small>{list.total} matching · Page {1+criteria.offset/12}</small><button disabled={busy||criteria.offset+12>=list.total||criteria.offset+12>10000} onClick={()=>change('offset',criteria.offset+12)}>Next</button></div>}
  {preview&&<Preview close={()=>show(false)}/>}
  {detail&&<RecordModal title={detail.name} eyebrow={detail.reference+' · Protected Owner'} busy={busy} write={false} saveLabel="" error={error} close={()=>{select(undefined);choose(undefined);warn('')}}>
   <Fields items={{Account:detail.status,Email:detail.email,Mobile:detail.mobile,'Email verified':detail.activated?stamp(detail.activated):'Not verified','Mobile verified':detail.verified?stamp(detail.verified):'Not verified',Registration:detail.registration,Professional:detail.verification,'Portal gate':detail.portal,'Clinical eligibility':detail.eligible?'Eligible':'Restricted','Invitation expiry':detail.deadline?stamp(detail.deadline):'Not issued',Delivery:detail.delivery||'Not sent'}}/>
   {!detail.matched&&<aside>Registered contacts changed. Access is blocked pending identity review.</aside>}
   {notice&&<p role="status">{notice}</p>}
   {decision?<aside><p>{warnings[decision]}</p><button disabled={busy} onClick={()=>void load(detail.id,decision)}>Confirm · {lifecycle[decision]}</button><button disabled={busy} onClick={()=>choose(undefined)}>Cancel</button></aside>:
    <div className="pd-tools">{transitions[detail.status].map(op=><button disabled={busy} key={op} onClick={()=>choose(op)}>{lifecycle[op]}</button>)}<button disabled={busy} onClick={()=>void load(detail.id)}>Refresh</button></div>}
   <h3>Hospital affiliations · up to 100</h3>
   {detail.sites.map((s,i)=><article key={i}>{s.name} · {s.status} · {s.eligible?'Site and link eligible':'Not eligible'}</article>)}
   {!detail.sites.length&&<p>No hospital affiliations recorded.</p>}
   <h3>Account and invitation activity · latest 40</h3>
   {detail.activity.map((a,i)=><article key={i}>{a.operation} · {stamp(a.at_time)}</article>)}
   {!detail.activity.length&&<p>No account activity recorded.</p>}
  </RecordModal>}
 </>;
}