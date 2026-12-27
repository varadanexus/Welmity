'use client';
import {useEffect,useState} from 'react';
import type {EmailAccount,AccountDraft} from '../../lib/admin/email-workspace';
import {clearMailSession} from './zoho-mail-cache';
type Row=EmailAccount&{approved:boolean;version:string|null;eligible:boolean;configured:boolean;checked:string|null;read:string;send:string;probe?:{identity:string;aliases:string[]}};
export async function mailPost(body:object,signal?:AbortSignal){
 const r=await fetch('/api/welmity-admin',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:signal??AbortSignal.timeout(30000)});
 if(r.status===401){clearMailSession();window.location.replace('/admin?sessionExpired=1');throw Error('Session expired.');}
 const v=await r.json();if(!r.ok)throw Error(v.error||'Refresh and try again.');return v;
}
export default function ZohoConnectionPanel(){
 const [rows,list]=useState<Row[]>([]),[busy,lock]=useState(true),[error,warn]=useState(''),[notice,note]=useState(''),[draft,edit]=useState<AccountDraft|null>(null),[reload,refresh]=useState(0);
 useEffect(()=>{const ac=new AbortController();lock(true);warn('');
  mailPost({action:'mail-account',op:'status'},ac.signal).then(v=>{if(!ac.signal.aborted)list(v.rows)}).catch(e=>{if(!ac.signal.aborted)warn(e.message)}).finally(()=>{if(!ac.signal.aborted)lock(false)});return()=>ac.abort();
 },[reload]);
 async function change(op:string,m?:Row){
  if(busy)return;
  if(op==='approve'&&m&&!confirm(`Approve ${m.address} for employee use? Employees with Entire Inbox will gain access within their permissions. ${m.address==='admin@varadanexus.com'?'Only messages you mark for business sharing will be visible. Employees with sending rights can send as this address.':'This includes existing business correspondence.'}`))return;
  if((op==='revoke'||op==='disconnect')&&!confirm(`${op==='disconnect'?'Disconnect from WELMITY and remove stored authorization':'Revoke sharing'} for ${m?.address}? This clears employee assignments for this mailbox.`))return;
  lock(true);warn('');note('');
  try{
   const v=await mailPost(op==='save'?{action:'email-account-save',account:draft}:{action:'mail-account',op,mailbox:m?.id,revision:m?.revision,address:m?.address,version:m?.version,confirm:true});
   clearMailSession();if(op==='connect'){window.location.assign(v.authorization);return;}edit(null);refresh(n=>n+1);
   if(v.probe?.identity==='unverified')warn('Zoho could not verify this address. Check the account and authorization.');else note(v.probe?'Zoho identity checked. Review the capabilities below.':'Mailbox updated.');
  }catch(e){warn((e as Error).message);lock(false)}
 }
 return <section className="wc-home wem"><div className="wc-page-heading"><div><span className="wc-kicker">WELMITY MAIL · ZOHO</span><h1>Email accounts</h1><p>Connect a mailbox here. Manage employee permissions in Employee Access.</p></div><div className="wem-actions"><button className="wa-secondary" disabled={busy||!!draft} onClick={()=>refresh(n=>n+1)}>Refresh</button><button className="wa-primary" disabled={busy||!!draft} onClick={()=>edit({id:crypto.randomUUID(),revision:null,address:'',label:'',signature:'',active:false})}>Add mailbox</button></div></div>
 {error&&<p role="alert" className="wa-error">{error}</p>}{notice&&<p role="status">{notice}</p>}{busy&&<p role="status">Updating accounts…</p>}
 {draft&&<form className="wk-panel wem-form" onSubmit={e=>{e.preventDefault();void change('save')}}><h2>{draft.revision===null?'Add existing mailbox':'Edit mailbox'}</h2>
 <label>Business address<input required type="email" disabled={draft.revision!==null} value={draft.address} onChange={e=>edit({...draft,address:e.target.value})}/></label>
 <label>Display name<input required maxLength={100} value={draft.label} onChange={e=>edit({...draft,label:e.target.value})}/></label>
 <label>Signature<textarea maxLength={1000} value={draft.signature} onChange={e=>edit({...draft,signature:e.target.value})}/></label>
 <div className="wem-actions"><button className="wa-primary" disabled={busy}>Save mailbox</button><button type="button" disabled={busy} onClick={()=>edit(null)}>Cancel</button></div></form>}
 {!busy&&!rows.length&&!error&&<p>Add an existing welmity.com or varadanexus.com mailbox to begin.</p>}
 {rows.map(m=>{const verified=m.probe&&m.probe.identity!=='unverified';return <article key={m.id} className="wk-panel wem-panel"><div className="wem-toolbar"><div><h2>{m.label}</h2><strong>{m.address}</strong></div><span className={'wa-pill '+(verified?'wa-on':'')}>{!m.active?m.revision?'Disconnected':'Registered':verified?'Verified '+m.probe?.identity:m.configured?'Configured · verify connection':'Registered'}</span></div>
 <dl className="wem-settings"><dt>Reading</dt><dd>{m.read}</dd><dt>Sending</dt><dd>{m.send} {m.send==='connected'?'· sender identity confirmed, no test sent':''}</dd><dt>Employee sharing</dt><dd>{m.approved?'Approved':m.eligible?'Not approved':'Private login'}</dd><dt>Last check</dt><dd>{m.checked?new Date(m.checked).toLocaleString():'Not checked'}</dd><dt>Confirmed aliases</dt><dd>{m.probe?.aliases.join(', ')||'None verified'}</dd></dl>
 {m.address==='admin@varadanexus.com'&&<p>Private by default. After approval, mark individual Inbox or Sent messages for business sharing. Sending permission allows employees to send as this address.</p>}
 <fieldset className="wem-actions" disabled={busy||!!draft}><button className="wa-secondary" onClick={()=>edit({id:m.id,revision:m.revision,address:m.address,label:m.label,signature:m.signature,active:m.active})}>Edit details</button>
 {m.configured&&<button className="wa-primary" onClick={()=>change('probe',m)}>{m.active?'Verify connection':'Connect using existing credentials'}</button>}
 <button className="wa-secondary" onClick={()=>change('connect',m)}>{m.configured||m.revision?'Reconnect with Zoho':'Connect with Zoho'}</button>
 {m.approved?<button className="wa-secondary" onClick={()=>change('revoke',m)}>Revoke sharing</button>:m.eligible&&<button className="wa-secondary" disabled={m.probe?.identity!=='primary'||!(m.read==='verified'||m.send==='connected')} onClick={()=>change('approve',m)}>Approve employee sharing</button>}
 {m.active&&<button className="wa-secondary" onClick={()=>change('disconnect',m)}>Disconnect</button>}</fieldset>

 </article>})}</section>;
}