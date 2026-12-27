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
 const [target,choose]=useState<Row|null>(null);
 async function change(op:string,m?:Row){
  if(busy)return;
  if(op==='disconnect'&&!confirm(`Disconnect ${m?.address}? This removes its authorization and all related address assignments.`))return;
  choose(null);lock(true);warn('');note('');
  try{
   const v=await mailPost(op==='save'?{action:'email-account-save',account:draft}:{action:'mail-account',op,mailbox:m?.id,revision:m?.revision,address:m?.address,version:m?.version,confirm:true});
   clearMailSession();if(op==='connect'){window.location.assign(v.authorization);return;}edit(null);refresh(n=>n+1);
   if(v.probe?.identity==='unverified')warn('Zoho could not verify this address. Check the account and authorization.');else note(v.probe?'Zoho identity checked. Review the capabilities below.':'Mailbox updated.');
  }catch(e){warn((e as Error).message);lock(false)}
 }
 return <section className="wc-home wem"><div className="wc-page-heading"><div><span className="wc-kicker">WELMITY MAIL · ZOHO</span><h1>Email accounts</h1><p>Connect a mailbox here. Manage employee permissions in Employee Access.</p><a className="wa-secondary" href="/admin/workspaces/administration?page=roles#employee-access">Manage Employee Access</a></div><div className="wem-actions"><button className="wa-secondary" disabled={busy||!!draft} onClick={()=>refresh(n=>n+1)}>Refresh</button><button className="wa-primary" disabled={busy||!!draft} onClick={()=>edit({id:crypto.randomUUID(),revision:null,address:'',label:'',signature:'',active:false})}>Add mailbox</button></div></div>
 {error&&<p role="alert" className="wa-error">{error}</p>}{notice&&<p role="status">{notice}</p>}{busy&&<p role="status">Updating accounts…</p>}
 {draft&&<form className="wk-panel wem-form" onSubmit={e=>{e.preventDefault();void change('save')}}><h2>{draft.revision===null?'Add existing mailbox':'Edit mailbox'}</h2>
 <label>Business address<input required type="email" disabled={draft.revision!==null} value={draft.address} onChange={e=>edit({...draft,address:e.target.value})}/></label>
 <label>Display name<input required maxLength={100} value={draft.label} onChange={e=>edit({...draft,label:e.target.value})}/></label>
 <label>Signature<textarea maxLength={1000} value={draft.signature} onChange={e=>edit({...draft,signature:e.target.value})}/></label>
 <div className="wem-actions"><button className="wa-primary" disabled={busy}>Save mailbox</button><button type="button" disabled={busy} onClick={()=>edit(null)}>Cancel</button></div></form>}
 {!busy&&!rows.length&&!error&&<p>Add an existing welmity.com or varadanexus.com mailbox to begin.</p>}
 {rows.map(m=>{const verified=m.probe&&m.probe.identity!=='unverified';return <article key={m.id} className="wk-panel wem-panel"><div className="wem-toolbar"><div><h2>{m.label}</h2><strong>{m.address}</strong></div><span className={'wa-pill '+(verified?'wa-on':'')}>{!m.active?m.revision?'Disconnected':'Registered':verified?'Verified '+m.probe?.identity:m.configured?'Configured · verify connection':'Registered'}</span></div>
 <dl className="wem-settings"><dt>Reading</dt><dd>{m.read}</dd><dt>Sending</dt><dd>{m.send} {m.send==='connected'?'· sender identity confirmed, no test sent':''}</dd><dt>Last check</dt><dd>{m.checked?new Date(m.checked).toLocaleString():'Not checked'}</dd><dt>Confirmed aliases</dt><dd>{m.probe?.aliases.join(', ')||'None verified'}</dd></dl>
 <fieldset className="wem-actions" disabled={busy||!!draft}><button className="wa-secondary" onClick={()=>edit({id:m.id,revision:m.revision,address:m.address,label:m.label,signature:m.signature,active:m.active})}>Edit details</button>
 {m.configured&&<button className="wa-primary" onClick={()=>change('probe',m)}>{m.active?'Verify connection':'Connect using existing credentials'}</button>}
 <button className="wa-secondary" onClick={()=>choose(m)}>{m.configured||m.revision?'Reconnect with Zoho':'Connect with Zoho'}</button>
 {m.active&&<button className="wa-secondary" onClick={()=>change('disconnect',m)}>Disconnect</button>}</fieldset>

 {target?.id===m.id&&<section className="wk-panel" aria-label="Confirm Zoho account">
  <h3>Choose the Zoho account for {m.address}</h3>
  <p>Use the account that owns this mailbox or verified alias. If Zoho shows another account, switch accounts before consenting.</p>
  <div className="wem-actions"><a className="wa-secondary" href="https://accounts.zoho.in/" target="_blank" rel="noopener noreferrer">Switch account at Zoho ↗</a>
  <button className="wa-primary" disabled={busy||!!draft} onClick={()=>change('connect',m)}>Continue with {m.address}</button>
  <button className="wa-secondary" onClick={()=>choose(null)}>Cancel</button></div>
 </section>}
 </article>})}</section>;
}