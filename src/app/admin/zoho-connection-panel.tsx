'use client';
import {useEffect,useRef,useState} from 'react';
import type {EmailAccount,AccountDraft} from '../../lib/admin/email-workspace';
import {clearMailSession} from './zoho-mail-cache';
type Row=EmailAccount&{approved:boolean;version:string|null;eligible:boolean;configured:boolean;checked:string|null;read:string;send:string;probe?:{identity:string;primary?:string;aliases:string[]}};
export async function mailPost(body:object,signal?:AbortSignal){
 const r=await fetch('/api/welmity-admin',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:signal??AbortSignal.timeout(30000)});
 if(r.status===401){clearMailSession();window.location.replace('/admin?sessionExpired=1');throw Error('Session expired.');}
 const v=await r.json();if(!r.ok)throw Error(v.error||'Refresh and try again.');return v;
}
export default function ZohoConnectionPanel(){
 const [rows,list]=useState<Row[]>([]),[busy,lock]=useState(true),[error,warn]=useState(''),[notice,note]=useState(''),[draft,edit]=useState<AccountDraft|null>(null),[reload,refresh]=useState(0);
 useEffect(()=>{const ac=new AbortController();lock(true);warn('');
  mailPost({action:'mail-account',op:'status'},ac.signal).then(v=>{
   if(ac.signal.aborted)return;
   list(v.rows);
   try{
    const key='welmity.zoho.connected',id=sessionStorage.getItem(key);
    sessionStorage.removeItem(key);
    const row=v.rows.find((m:Row)=>m.id===id);
    if(row)note(`${row.address} connected successfully with Zoho.`);
   }catch{/* Storage is optional for browser returns. */}
  }).catch(e=>{if(!ac.signal.aborted)warn(e.message)}).finally(()=>{if(!ac.signal.aborted)lock(false)});return()=>ac.abort();
 },[reload]);
 const [waiting,wait]=useState<Row|null>(null),[blocked,offer]=useState<Row|null>(null);
 const cleanup=useRef<(()=>void)|null>(null);
 useEffect(()=>{
  const restore=(event:PageTransitionEvent)=>{if(event.persisted){cleanup.current?.();wait(null);refresh(n=>n+1)}};
  window.addEventListener('pageshow',restore);return()=>{cleanup.current?.();window.removeEventListener('pageshow',restore)};
 },[]);
 // A system browser can open Email Accounts with &zohoMode=browser to
 // keep the whole flow in that authenticated browser, without a popup.
 async function connect(m:Row,browser=new URLSearchParams(window.location.search).get('zohoMode')==='browser'){
  if(busy)return;
  cleanup.current?.();offer(null);warn('');note('');
  let child:Window|null=null,channel:BroadcastChannel|undefined;
  const popup=browser?undefined:crypto.randomUUID();
  const popupMessage=(title:string,message:string)=>{
   if(!child||child.closed)return;
   try{
    child.document.open();
    child.document.write(`<!doctype html><title>${title}</title><main style="font:16px system-ui;max-width:520px;margin:12vh auto;padding:28px;color:#15324a"><h1>${title}</h1><p>${message}</p><p>Close this window only when you are finished, or return to WELMITY to retry.</p></main>`);
    child.document.close();
   }catch{/* The popup may already be on Zoho's origin. Keep it open. */}
  };
  if(popup){
   try{
    channel=new BroadcastChannel('welmity.zoho.'+popup);
    const width=Math.min(540,screen.availWidth),height=Math.min(740,screen.availHeight);
    const left=Math.round(window.screenX+(window.outerWidth-width)/2),top=Math.round(window.screenY+(window.outerHeight-height)/2);
    child=window.open('','_blank',`popup=yes,width=${width},height=${height},left=${left},top=${top}`);
    if(!child)throw Error();
    child.opener=null;
    child.document.title='Connect Zoho · WELMITY';
    child.document.body.textContent=`Opening Zoho for ${m.address}…`;
   }catch{child?.close();channel?.close();offer(m);return}
  }
  lock(true);wait(m);
  let timer=0,expiry=0;
  const dispose=()=>{window.clearInterval(timer);window.clearTimeout(expiry);channel?.close();cleanup.current=null};
  cleanup.current=dispose;
  try{
   const v=await mailPost({action:'mail-account',op:'connect',mailbox:m.id,address:m.address,revision:m.revision,version:m.version,confirm:true,popup});
   if(cleanup.current!==dispose){popupMessage('Zoho connection paused','This authorization attempt was superseded by another attempt.');return}
   const url=new URL(v.authorization);
   if(url.origin!=='https://accounts.zoho.in'||url.pathname!=='/oauth/v2/auth')throw Error('Unexpected Zoho authorization destination.');
   if(!child||!channel){window.location.assign(url.href);return}
   const events=channel,win=child;
   let detached=false;
   events.onmessage=e=>{
    if(cleanup.current!==dispose)return;
    if(e.data==='cancelled'){
     dispose();wait(null);lock(false);note('Zoho connection cancelled.');return;
    }
    if(e.data!=='connected')return;
    events.postMessage('received');dispose();wait(null);clearMailSession();
    note(`${m.address} connected successfully with Zoho.`);refresh(n=>n+1);
   };
   // Browser isolation can sever the window handle without closing the popup.
   // Keep listening for the verified callback until another attempt starts.
   timer=window.setInterval(()=>{
    if(win.closed){detached=true;window.clearInterval(timer);wait(null);lock(false);note('Zoho window closed or separated. Finish sign-in there or try again.');}
   },800);
   expiry=window.setTimeout(()=>{dispose();if(!detached){wait(null);lock(false);warn('Zoho sign-in timed out. Refresh accounts before retrying.')}},600000);
   win.location.replace(url.href);
  }catch(e){
   const message=(e as Error).message||'WELMITY could not start Zoho authorization.';
   if(child&&!child.closed){popupMessage('Zoho authorization could not start',message);dispose();wait(null);lock(false);warn('Zoho authorization could not start. Review the message in the popup or retry.');return;}
   if(cleanup.current!==dispose)return;
   dispose();wait(null);warn(message);lock(false);
  }
 }
 async function change(op:string,m?:Row){
  if(busy)return;
  if(op==='disconnect'&&!confirm(`Disconnect ${m?.address}? This removes its authorization and all related address assignments.`))return;
  offer(null);lock(true);warn('');note('');
  try{
   const v=await mailPost(op==='save'?{action:'email-account-save',account:draft}:{action:'mail-account',op,mailbox:m?.id,revision:m?.revision,address:m?.address,version:m?.version,confirm:true});
   clearMailSession();edit(null);refresh(n=>n+1);
   if(v.probe?.identity==='unverified')warn('Zoho could not verify this address. Check the account and authorization.');else note(v.probe?'Zoho identity checked. Review the capabilities below.':'Mailbox updated.');
  }catch(e){warn((e as Error).message);lock(false)}
 }
 return <section className="wc-home wem"><div className="wc-page-heading"><div><span className="wc-kicker">WELMITY MAIL · ZOHO</span><h1>Email accounts</h1><p>Connect a mailbox here. Manage employee permissions in Employee Access.</p><a className="wa-secondary" href="/admin/workspaces/administration?page=roles#employee-access">Manage Employee Access</a></div><div className="wem-actions"><button className="wa-secondary" disabled={busy||!!draft} onClick={()=>refresh(n=>n+1)}>Refresh</button><button className="wa-primary" disabled={busy||!!draft} onClick={()=>edit({id:crypto.randomUUID(),revision:null,address:'',label:'',signature:'',active:false})}>Add mailbox</button></div></div>
 {error&&<p role="alert" className="wa-error">{error}</p>}{notice&&<p role="status">{notice}</p>}
 {waiting?<p role="status">Continue with Zoho for {waiting.address}…</p>:busy&&<p role="status">Updating accounts…</p>}
 {blocked&&<div role="alert">The sign-in popup was blocked or unavailable. <button className="wa-secondary" disabled={busy||!!draft} onClick={()=>connect(blocked,true)}>Continue in this browser for {blocked.address}</button></div>}
 {draft&&<form className="wk-panel wem-form" onSubmit={e=>{e.preventDefault();void change('save')}}><h2>{draft.revision===null?'Add existing mailbox':'Edit mailbox'}</h2>
 <label>Business address<input required type="email" disabled={draft.revision!==null} value={draft.address} onChange={e=>edit({...draft,address:e.target.value})}/></label>
 <label>Display name<input required maxLength={100} value={draft.label} onChange={e=>edit({...draft,label:e.target.value})}/></label>
 <label>Signature<textarea maxLength={1000} value={draft.signature} onChange={e=>edit({...draft,signature:e.target.value})}/></label>
 <div className="wem-actions"><button className="wa-primary" disabled={busy}>Save mailbox</button><button type="button" disabled={busy} onClick={()=>edit(null)}>Cancel</button></div></form>}
 {!busy&&!rows.length&&!error&&<p>Add an existing welmity.com or varadanexus.com mailbox to begin.</p>}
 {rows.map(m=>{const verified=m.probe&&m.probe.identity!=='unverified';return <article key={m.id} className="wk-panel wem-panel"><div className="wem-toolbar"><div><h2>{m.label}</h2><strong>{m.address}</strong></div><span className={'wa-pill '+(verified?'wa-on':'')}>{!m.active?m.revision?'Disconnected':'Registered':verified?'Verified '+m.probe?.identity:m.configured?'Configured · verify connection':'Registered'}</span></div>
 <dl className="wem-settings"><dt>Reading</dt><dd>{m.read}</dd><dt>Sending</dt><dd>{m.send} {m.send==='connected'?'· sender identity confirmed, no test sent':''}</dd><dt>Last check</dt><dd>{m.checked?new Date(m.checked).toLocaleString():'Not checked'}</dd><dt>Verified primary</dt><dd>{m.probe?.primary||'Not confirmed'}</dd><dt>Confirmed aliases</dt><dd>{m.probe?.aliases.join(', ')||'None verified'}</dd></dl>
 <fieldset className="wem-actions" disabled={busy||!!draft}><button className="wa-secondary" onClick={()=>edit({id:m.id,revision:m.revision,address:m.address,label:m.label,signature:m.signature,active:m.active})}>Edit details</button>
 {m.configured&&<button className="wa-primary" onClick={()=>change('probe',m)}>{m.active?'Verify connection':'Connect using existing credentials'}</button>}
 <button className="wa-secondary" onClick={()=>connect(m)}>{m.configured?'Reconnect with Zoho':'Connect with Zoho'}</button>
 {m.active&&<button className="wa-secondary" onClick={()=>change('disconnect',m)}>Disconnect</button>}</fieldset>

 </article>})}</section>;
}