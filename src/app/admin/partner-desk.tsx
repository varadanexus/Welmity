'use client';
import {useState} from 'react';
import {label,permissions} from '@/lib/partner';
type Row=Record<string,any>;
type Request=(path?:string,body?:Record<string,unknown>,signal?:AbortSignal)=>Promise<unknown>;
const show=(v:any):string=>v==null?'—':Array.isArray(v)?v.map(show).join(', '):typeof v==='object'?Object.entries(v).map(([k,x])=>label(k)+': '+show(x)).join(' · '):String(v);
function Comparison({now,before}:{now:Row;before?:Row}){return <table style={{width:'100%',tableLayout:'fixed',overflowWrap:'anywhere'}}><thead><tr><th>Field</th><th>Previous</th><th>New</th></tr></thead><tbody>{Object.keys(now).map(k=><tr key={k}><td>{label(k)}</td><td>{show(before?.[k])}</td><td>{show(now[k])}</td></tr>)}</tbody></table>}
export default function PartnerDesk({request}:{request:Request}){
 const [data,set]=useState<Row>({}),[scope,select]=useState<Row>({}),[rights,grant]=useState<string[]>([]),[member,choose]=useState<Row>({}),[email,address]=useState(''),[reason,explain]=useState(''),[distinct,check]=useState(false),[busy,wait]=useState(false),[msg,note]=useState(''),[q,search]=useState(''),[filter,filterBy]=useState('Submitted'),[offset,move]=useState(0);
 const row=data.item;
 async function call(op:string,extra:Row={}){
  if(busy)return;
  const write=['grant','change','gate','decide','rotate','invite','confirmMobile','removeMobile','signout'].includes(op);
  if(op==='confirmMobile'&&(reason.trim().length<12||!confirm(`Independently verified control of ${member.mobile} for ${member.email}? Record evidence reference only. Never record a code.`))){note('Document independent verification in the reason.');return}
  if(write&&reason.trim().length<4){note('Enter a reason first.');return}
  if(write&&!confirm(`Confirm ${op} ${extra.state??''} for ${extra.site||extra.organization||extra.id||email}?`))return;
  wait(true);note('');
  try{
   const r=await request('',{action:'partner-desk',op,reason,q,filter,distinct,...extra}) as Row;
   if(op==='evidence'){
    const bytes=Uint8Array.from(atob(r.data),x=>x.charCodeAt(0));
    const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
    if(digest!==r.digest)throw Error('Version integrity mismatch.');
    const link=document.createElement('a');link.href=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));link.download='unreviewed-submission.pdf';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);return;
   }
   set(r);check(false);choose({});address('');grant([]);explain('');move(extra.offset??0);
   select(op==='scope'?{site:extra.site,organization:extra.organization}:{});
   if(write)note(r.sent?'Invitation accepted by the email service. Delivery not verified.':r.intake?'Accepted for intake: '+r.intake:'Recorded. Refresh the queue or access register.');
  }catch(e){note(e instanceof Error?e.message:'Request failed. Reload before retrying.')}
  finally{wait(false)}
 }
 const queue=(n=0)=>call('queue',{offset:n});
 const decision=(state:string)=>call('decide',{state,id:row.id,rev:row.rev});
 return <details style={{padding:16,background:'white',border:'1px solid #bdd6d9',borderRadius:12,overflowWrap:'anywhere'}}><summary>WELMITY Partner Connect · Owner review & access</summary>
 <fieldset disabled={busy}><p>Registration, account access, verification and publication are independent. Never provision from an email match alone.</p>
 <select aria-label="Request state" value={filter} onChange={e=>filterBy(e.target.value)}>{['Submitted','Correction','Approved','Declined',''].map(k=><option key={k} value={k}>{k||'All reviewed and submitted'}</option>)}</select><button onClick={()=>queue()}>Requests & activity</button>
 <label>Hospital or organization<input value={q} onChange={e=>search(e.target.value)}/></label><button onClick={()=>call('scope')}>Find access scopes</button>
 <label>Reason · request decisions are visible to the sender<textarea maxLength={500} value={reason} onChange={e=>explain(e.target.value)}/></label>
 <p role="status">{msg}</p>{data.key&&<aside>Deliver once via a separate secure channel to the verified representative. <code>{data.key}</code> <button onClick={()=>set({})}>Clear key</button></aside>}
 {'rows' in data&&<><h3>Review queue</h3>{!data.rows&&'No matching submissions.'}{data.rows?.map((x:Row)=><p key={x.id}><button onClick={()=>call('detail',{id:x.id})}>{x.area} · {x.site||x.email} · R{x.rev}</button> {x.state} · {x.happened}</p>)}{offset>0&&<button onClick={()=>queue(offset-25)}>Previous</button>}{data.rows?.length===25&&<button onClick={()=>queue(offset+25)}>Next</button>}<details><summary>Recent attributed activity</summary>{data.events?.map((x:Row,i:number)=><p key={i}>{show(x)}</p>)}</details></>}
 {row&&<><h3>{row.area} · {row.site} · {data.email} · {row.state}</h3><Comparison now={row.payload} before={row.baseline||data.history?.[1]?.payload}/>
 {data.preview?.map((x:Row)=><p key={x.slug}>{x.resume?'Exact match · reuse '+x.resume:x.candidate?'Possible duplicate. Review the existing register first.':'No matching registration found.'}{x.candidate&&!x.resume&&<label><input type="checkbox" checked={distinct} onChange={e=>check(e.target.checked)}/>Confirmed distinct branch</label>}</p>)}
 <p>Approval accepts a request for processing, not verification or publication. Registration reuses or creates an intake draft. Apply all other approved changes separately in the authoritative EMS workspace.</p>
 {row.state==='Submitted'&&<>{['Correction','Declined','Approved'].map(x=><button key={x} onClick={()=>decision(x)}>{x}</button>)}</>}
 {row.area==='doctors'&&row.state==='Approved'&&<button onClick={()=>call('invite',{id:row.id,rev:row.rev})}>Identity, recipient and consent checked · send invitation email</button>}
 {data.history.map((x:Row,i:number)=><details key={x.rev}><summary>R{x.rev} · {x.state} · {x.reviewer||data.email} · {x.happened}</summary><p>{x.feedback}</p><Comparison now={x.payload} before={data.history[i+1]?.payload}/>{row.area==='files'&&x.state==='Submitted'&&<button onClick={()=>call('evidence',{id:row.id,rev:x.rev})}>Download unreviewed PDF</button>}</details>)}</>}
 {data.sites?.map((s:Row)=><p key={s.site}><button onClick={()=>call('scope',{site:s.site})}>{s.name} · {s.branch_name} · {s.site}</button> {s.registration} · {s.provenance} · {s.portal} {['enabled','suspended','revoked'].map(state=><button key={state} disabled={s.portal==='revoked'||s.portal===state} onClick={()=>call('gate',{site:s.site,rev:s.revision,state})}>{state==='revoked'?'Revoke permanently':state}</button>)}</p>)}
 {data.organizations?.map((o:Row)=><button key={o.id} onClick={()=>call('scope',{organization:o.id})}>{o.kind} · {o.name}</button>)}
 {(scope.site||scope.organization)&&<><h3>Access · {scope.site||scope.organization}</h3><p>Individual grants last 180 days. Organization access never expands to branches. Select profile + propose, doctors + invite, users + manage or files + upload for requests. Executed text requires contracts + files.</p>
 {data.members?.map((m:Row)=><p key={m.id}><button disabled={m.status==='revoked'} onClick={()=>{choose(m);grant(m.rights);address(m.email)}}>{m.email} · {m.status}</button> {m.expires_at} · {show(m.rights)}<br/>Account: {m.account} · {m.activated?`Email verified and activated ${m.activated} · Password set ${m.changed}`:'Invitation issued · activation pending'} · {m.sessions} live sessions · {m.mobile?`${m.mobile} · ${m.verified?'verified for login':'pending independent verification'}`:'No mobile'}</p>)}
 {offset>0&&<button onClick={()=>call('scope',{...scope,offset:offset-50})}>Previous</button>}{data.members?.length===50&&<button onClick={()=>call('scope',{...scope,offset:offset+50})}>Next</button>}
 <label>Independently verified work email<input disabled={!!member.id} type="email" value={email} onChange={e=>address(e.target.value)}/></label>
 {permissions.map(k=><label key={k}><input type="checkbox" checked={rights.includes(k)} onChange={e=>grant(e.target.checked?[...rights,k]:rights.filter(x=>x!==k))}/>{label(k)}</label>)}
 {member.id?<>{['active','suspended','revoked'].map(state=><button key={state} onClick={()=>call('change',{id:member.id,rev:member.revision,state,rights})}>{state==='active'?'Update / reinstate / renew':state}</button>)}
 <p>All scopes: resetting credentials removes the password and mobile and requires activation with a new key. Mobile changes revoke sessions. Never record passwords or codes.</p>
 <button onClick={()=>call('rotate',{id:member.id,rev:member.revision})}>{member.activated?'Reset credentials':'Replace invitation key'}</button>
 <button onClick={()=>call('signout',{id:member.id,rev:member.revision})}>Revoke sessions</button>
 {member.mobile&&<>{!member.verified&&<button onClick={()=>call('confirmMobile',{id:member.id,rev:member.revision,mobile:member.mobile})}>Confirm independently verified mobile</button>}<button onClick={()=>call('removeMobile',{id:member.id,rev:member.revision,mobile:member.mobile})}>Remove mobile</button></>}</>:<button onClick={()=>call('grant',{...scope,email,rights})}>Provision individual access</button>}</>}
 </fieldset></details>
}