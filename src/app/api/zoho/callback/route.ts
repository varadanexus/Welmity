import {NextRequest,NextResponse} from 'next/server';
import {randomBytes} from 'node:crypto';

// A cross-site redirect cannot carry the Strict admin session. Complete from
// this same-origin document without exposing the authorization code to scripts.
export async function GET(r:NextRequest){
 const p=r.nextUrl.searchParams,nonce=randomBytes(24).toString('base64');
 const state=p.get('state')??'',code=p.get('code')??'';
 const duplicate=['state','code','location','accounts-server','error'].some(k=>p.getAll(k).length>1);
 const issue=duplicate||!/^[\w-]{43}$/.test(state)?'invalid':p.has('error')?p.get('error')==='access_denied'?'denied':p.get('error')==='invalid_scope'?'scope':'provider':
  (p.has('location')&&p.get('location')!=='in')||(p.has('accounts-server')&&p.get('accounts-server')!=='https://accounts.zoho.in')?'region':
  !/^[A-Za-z0-9._~-]{8,1600}$/.test(code)?'invalid':'';
 const response=new NextResponse(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Connect Zoho · WELMITY Mail</title>
 <style nonce="${nonce}">
 *{box-sizing:border-box}body{margin:0;min-height:100svh;display:grid;place-items:center;background:#eef5f6;color:#15324a;font:16px/1.55 system-ui,sans-serif;padding:20px}
 main{width:min(100%,540px);min-width:0;background:white;border-radius:20px;padding:clamp(22px,6vw,42px);box-shadow:0 16px 55px #0a395916;border:1px solid #d9e7ed;overflow-wrap:anywhere}
 header{color:#09695e;letter-spacing:.14em;font-weight:800;font-size:13px}h1{font-size:clamp(24px,5vw,30px);line-height:1.2;margin:22px 0 10px}p{color:#496175;margin:10px 0 20px}
 dl{padding:16px 20px;background:#f2f7fa;border-radius:12px}dt{font-size:13px;color:#486379}dd{margin:0;font-weight:650}dd+dt{margin-top:12px}
 nav{display:flex;gap:16px;align-items:center;flex-wrap:wrap;margin-top:24px}a{color:#08675e;font-weight:600}button{background:#08675e;color:white;border:none;border-radius:10px;font:inherit;font-weight:650;padding:12px 18px;cursor:pointer}button:disabled{opacity:.6}
 </style><main><header>WELMITY / MAIL</header><section aria-live="polite"><h1 id="title">Verifying your Zoho mailbox</h1>
  <p id="status">Keep this window open while we confirm the account with Zoho.</p>
 <dl hidden id="addresses"><dt>Expected mailbox</dt><dd id="expected"></dd><dt>Verified Zoho primary address</dt><dd id="actual"></dd></dl></section>
  <p hidden id="help">Wrong account? <a href="https://accounts.zoho.in/" target="_blank" rel="noopener noreferrer">Switch account ↗</a> at Zoho (profile → Sign Out), then return here and retry. This signs you out of other Zoho tabs too.</p>
  <nav><button hidden id="retry">Retry connection</button><button hidden id="cancel">Cancel</button><a id="back" href="/admin/workspaces/email?page=email-accounts">Email Accounts</a></nav></main>
 <script nonce="${nonce}">
 history.replaceState(null,'','/api/zoho/callback');
 const el=id=>document.getElementById(id),retry=el('retry');
 function complete(v){
  el('title').textContent='Zoho mailbox connected';
  el('status').textContent='Authorization succeeded. You can return to Email Accounts.';
  if(v.popup&&typeof BroadcastChannel==='function'){
   try{
    const channel=new BroadcastChannel('welmity.zoho.'+v.popup);
    channel.onmessage=e=>{if(e.data==='received'){channel.close();window.close()}};
    channel.postMessage('connected');return;
   }catch{/* Use the browser return path if messaging is unavailable. */}
  }
  try{sessionStorage.setItem('welmity.zoho.connected',v.mailbox)}catch{/* Return even if storage is disabled. */}
  location.replace(el('back').href);
 }
 const post=async body=>{
  const r=await fetch('/api/welmity-admin',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(35000)});
  const v=await r.json();return {...v,success:r.ok};
 };
 function failed(v){
  el('title').textContent=v.verified?'Zoho account mismatch':'Mailbox connection interrupted';
  el('status').textContent=v.error||'WELMITY did not receive a completion response. Check Email Accounts before retrying.';
  if(v.expected&&v.verified){el('expected').textContent=v.expected;el('actual').textContent=v.verified;el('addresses').hidden=false;}
  if(v.retry?.popup){
   el('cancel').hidden=false;el('cancel').onclick=()=>{
    try{
     const channel=new BroadcastChannel('welmity.zoho.'+v.retry.popup);
     channel.postMessage('cancelled');channel.close();
     }finally{
      el('status').textContent='Authorization cancelled. You may close this window or retry.';
      el('cancel').hidden=true;
     }
   };
  }
  if(!v.retry)return;
  retry.hidden=false;el('help').hidden=false;
  retry.textContent='Retry for '+v.retry.address;
  retry.onclick=async()=>{
   retry.disabled=true;el('cancel').disabled=true;
   try{
    const next=await post({...v.retry,action:'mail-account',op:'connect',confirm:true});
    if(!next.success){el('status').textContent=next.error||'Restart from Email Accounts.';return}
    const url=new URL(next.authorization);
    if(url.origin!=='https://accounts.zoho.in'||url.pathname!=='/oauth/v2/auth')throw Error();
    location.replace(url.href);
   }catch{el('status').textContent='Could not restart Zoho sign-in. Try again from Email Accounts.'}
   finally{retry.disabled=false;el('cancel').disabled=false}
  };
 }
  el('title').textContent='Verifying Zoho authorization';
  post({action:'mail-oauth-finish'}).then(v=>{
   if(v.campaign){
    el('back').href='/admin/workspaces/email?page=email-campaign-settings';el('back').textContent='Campaigns Settings';
    if(v.success&&v.ok){location.replace(el('back').href);return}
    el('title').textContent='Campaigns connection interrupted';el('status').textContent=v.error;return;
   }
   if(v.success&&v.ok)complete(v);else failed(v)
  }).catch(()=>failed({}));
 addEventListener('pageshow',e=>{if(e.persisted)location.replace(el('back').href)});</script></html>`,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Content-Security-Policy':`default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`}});
 response.cookies.set('__Host-welmity-zoho-return',Buffer.from(JSON.stringify({state:state.slice(0,43),code:issue?'':code,issue})).toString('base64url'),{httpOnly:true,secure:true,sameSite:'strict',path:'/',maxAge:90});
 return response;
}