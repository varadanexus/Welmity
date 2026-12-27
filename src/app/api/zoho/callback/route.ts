import {NextRequest,NextResponse} from 'next/server';
import {randomBytes} from 'node:crypto';

// A cross-site redirect cannot carry the Strict admin session. Complete from
// this same-origin document without exposing the authorization code to scripts.
export async function GET(r:NextRequest){
 const p=r.nextUrl.searchParams,nonce=randomBytes(24).toString('base64');
 const state=p.get('state')??'',code=p.get('code')??'';
 const duplicate=['state','code','location','accounts-server','error'].some(k=>p.getAll(k).length>1);
 const issue=duplicate||!/^[\w-]{43}$/.test(state)?'invalid':p.has('error')?p.get('error')==='access_denied'?'denied':'provider':
  (p.has('location')&&p.get('location')!=='in')||(p.has('accounts-server')&&p.get('accounts-server')!=='https://accounts.zoho.in')?'region':
  !/^[A-Za-z0-9._~-]{8,1600}$/.test(code)?'invalid':'';
 const response=new NextResponse(`<!doctype html><html lang="en"><meta charset="utf-8"><title>WELMITY Mail</title>
 <p id="status">Completing Zoho authorization…</p><a href="/admin/workspaces/email?page=email-accounts">Return to Email accounts</a>
 <script nonce="${nonce}">
 history.replaceState(null,'','/api/zoho/callback');
 fetch('/api/welmity-admin',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'mail-oauth-finish'}),signal:AbortSignal.timeout(35000)})
 .then(async r=>{const v=await r.json();if(!r.ok||!v.ok){document.getElementById('status').textContent=v.error||'Authorization failed. Return to Email accounts and retry.';return;}
 location.replace('/admin/workspaces/email?page=email-accounts');})
 .catch(()=>{document.getElementById('status').textContent='Could not confirm the connection. Return to Email accounts and check the mailbox before retrying.'});
 </script></html>`,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Content-Security-Policy':`default-src 'none'; script-src 'nonce-${nonce}'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`}});
 response.cookies.set('__Host-welmity-zoho-return',Buffer.from(JSON.stringify({state:state.slice(0,43),code:issue?'':code,issue})).toString('base64url'),{httpOnly:true,secure:true,sameSite:'strict',path:'/',maxAge:90});
 return response;
}