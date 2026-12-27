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
// Tab-scoped navigation only. Never persist credentials or sign-out confirmation.
const pendingKey='welmity.zoho.pendingMailbox';
function remember(id?:string){
 try{if(id)sessionStorage.setItem(pendingKey,id);else sessionStorage.removeItem(pendingKey)}catch{/* In-memory selection remains available. */}
}
export default function ZohoConnectionPanel(){
 const [rows,list]=useState<Row[]>([]),[busy,lock]=useState(true),[error,warn]=useState(''),[notice,note]=useState(''),[draft,edit]=useState<AccountDraft|null>(null),[reload,refresh]=useState(0);
 useEffect(()=>{const ac=new AbortController();lock(true);warn('');
  mailPost({action:'mail-account',op:'status'},ac.signal).then(v=>{
   if(ac.signal.aborted)return;
   list(v.rows);
   let id='';try{id=sessionStorage.getItem(pendingKey)??''}catch{/* Storage unavailable. */}
   if(id){
    const row=v.rows.find((m:Row)=>m.id===id);
    selectMailbox(row??null);
    if(!row)warn('The selected mailbox is no longer available. Choose another mailbox.');
   }
  }).catch(e=>{if(!ac.signal.aborted)warn(e.message)}).finally(()=>{if(!ac.signal.aborted)lock(false)});return()=>ac.abort();
 },[reload]);
 const [target,choose]=useState<Row|null>(null);
 const [opened,visit]=useState(false),[signedOut,acknowledge]=useState(false);
 function selectMailbox(row:Row|null){
  remember(row?.id);choose(row);visit(false);acknowledge(false);note('');warn('');
 }
 useEffect(()=>{
  if(target)document.getElementById('zoho-switch')?.focus();
 },[target]);
 useEffect(()=>{
  const restore=(event:PageTransitionEvent)=>{if(event.persisted)window.location.reload()};
  window.addEventListener('pageshow',restore);return()=>window.removeEventListener('pageshow',restore);
 },[]);
 async function change(op:string,m?:Row){
  if(busy)return;
  if(op==='disconnect'&&!confirm(`Disconnect ${m?.address}? This removes its authorization and all related address assignments.`))return;
  if(op==='connect'&&(!m||m.id!==target?.id||!opened||!signedOut))return;
  lock(true);warn('');note('');
  try{
   const v=await mailPost(op==='save'?{action:'email-account-save',account:draft}:{action:'mail-account',op,mailbox:m?.id,revision:m?.revision,address:m?.address,version:m?.version,confirm:true,signOutConfirmed:op==='connect'&&signedOut});
   clearMailSession();if(op==='connect'){
    const url=new URL(v.authorization);
    if(url.origin!=='https://accounts.zoho.in'||url.pathname!=='/oauth/v2/auth')throw Error('Unexpected Zoho authorization destination.');
    window.location.assign(url.href);return;
   }edit(null);refresh(n=>n+1);
   if(v.probe?.identity==='unverified')warn('Zoho could not verify this address. Check the account and authorization.');else note(v.probe?'Zoho identity checked. Review the capabilities below.':'Mailbox updated.');
  }catch(e){acknowledge(false);warn((e as Error).message);lock(false)}
 }
 return <section className="wc-home wem"><div className="wc-page-heading"><div><span className="wc-kicker">WELMITY MAIL · ZOHO</span><h1>Email accounts</h1><p>Connect a mailbox here. Manage employee permissions in Employee Access.</p><a className="wa-secondary" href="/admin/workspaces/administration?page=roles#employee-access">Manage Employee Access</a></div><div className="wem-actions"><button className="wa-secondary" disabled={busy||!!draft} onClick={()=>refresh(n=>n+1)}>Refresh</button><button className="wa-primary" disabled={busy||!!draft} onClick={()=>edit({id:crypto.randomUUID(),revision:null,address:'',label:'',signature:'',active:false})}>Add mailbox</button></div></div>
 {error&&<p role="alert" className="wa-error">{error}</p>}{notice&&<p role="status">{notice}</p>}{busy&&<p role="status">Updating accounts…</p>}
 {draft&&<form className="wk-panel wem-form" onSubmit={e=>{e.preventDefault();void change('save')}}><h2>{draft.revision===null?'Add existing mailbox':'Edit mailbox'}</h2>
 <label>Business address<input required type="email" disabled={draft.revision!==null} value={draft.address} onChange={e=>edit({...draft,address:e.target.value})}/></label>
 <label>Display name<input required maxLength={100} value={draft.label} onChange={e=>edit({...draft,label:e.target.value})}/></label>
 <label>Signature<textarea maxLength={1000} value={draft.signature} onChange={e=>edit({...draft,signature:e.target.value})}/></label>
 <div className="wem-actions"><button className="wa-primary" disabled={busy}>Save mailbox</button><button type="button" disabled={busy} onClick={()=>edit(null)}>Cancel</button></div></form>}
 {!busy&&!rows.length&&!error&&<p>Add an existing welmity.com or varadanexus.com mailbox to begin.</p>}
 {target&&<section id="zoho-switch" tabIndex={-1} className="wk-panel wem-panel" aria-labelledby="zoho-switch-heading">
  <span className="wc-kicker">ZOHO INDIA · ACCOUNT SWITCH</span>
  <h2 id="zoho-switch-heading">Connect {target.address}</h2>
  <p>Signing out ends the Zoho session across tabs in this browser. Save any open work first. Do not revoke connected apps or disconnect a mailbox.</p>
  <ol>
   <li>Open Zoho in the same browser. Select your profile picture → <strong>Sign Out</strong>. If you see the sign-in screen, you’re already signed out.</li>
   <li>Return to this tab. Confirm below, then sign in at Zoho with the account that owns <strong>{target.address}</strong>. For an alias, use its primary account.</li>
   <li>Check the account on the consent screen. If it’s wrong, decline and retry.</li>
  </ol>
  <a className="wa-secondary" href="https://accounts.zoho.in/" target="_blank" rel="noopener noreferrer" onClick={()=>{visit(true);acknowledge(false)}}>Open Zoho to sign out ↗</a>
  <p><label><input type="checkbox" disabled={busy||!opened} checked={signedOut} onChange={e=>acknowledge(e.target.checked)}/> I confirmed Zoho is signed out in this browser.</label></p>
  <div className="wem-actions"><button className="wa-primary" disabled={busy||!signedOut||!!draft} onClick={()=>change('connect',target)}>Sign in with Zoho for {target.address}</button>
  <button className="wa-secondary" disabled={busy} onClick={()=>selectMailbox(null)}>Cancel</button></div>
 </section>}
 {rows.map(m=>{const verified=m.probe&&m.probe.identity!=='unverified';return <article key={m.id} className="wk-panel wem-panel"><div className="wem-toolbar"><div><h2>{m.label}</h2><strong>{m.address}</strong></div><span className={'wa-pill '+(verified?'wa-on':'')}>{!m.active?m.revision?'Disconnected':'Registered':verified?'Verified '+m.probe?.identity:m.configured?'Configured · verify connection':'Registered'}</span></div>
 <dl className="wem-settings"><dt>Reading</dt><dd>{m.read}</dd><dt>Sending</dt><dd>{m.send} {m.send==='connected'?'· sender identity confirmed, no test sent':''}</dd><dt>Last check</dt><dd>{m.checked?new Date(m.checked).toLocaleString():'Not checked'}</dd><dt>Confirmed aliases</dt><dd>{m.probe?.aliases.join(', ')||'None verified'}</dd></dl>
 <fieldset className="wem-actions" disabled={busy||!!draft||!!target}><button className="wa-secondary" onClick={()=>edit({id:m.id,revision:m.revision,address:m.address,label:m.label,signature:m.signature,active:m.active})}>Edit details</button>
 {m.configured&&<button className="wa-primary" onClick={()=>change('probe',m)}>{m.active?'Verify connection':'Connect using existing credentials'}</button>}
 <button className="wa-secondary" onClick={()=>selectMailbox(m)}>{m.configured?'Reconnect with Zoho':'Connect with Zoho'}</button>
 {m.active&&<button className="wa-secondary" onClick={()=>change('disconnect',m)}>Disconnect</button>}</fieldset>

 </article>})}</section>;
}