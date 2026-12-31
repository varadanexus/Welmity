import {createHash,randomBytes} from 'node:crypto';
import {transaction,adminOrigin} from '../../../lib/admin/db';
import {makeOtp,validOtp,sameDigest} from '../../../lib/admin/email-otp';
import {agreementCode} from '../../../lib/server/messaging';
import {consent} from '../../../lib/admin/agreements';
import {paper,paperStyle} from '../../../lib/admin/agreement-paper';

const headers={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow','X-Frame-Options':'DENY'};
const hash=(s:string)=>createHash('sha256').update(s).digest('hex');
const secret=()=>randomBytes(32).toString('hex');
export function GET(){
 const nonce=secret();
 return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Private agreement · WELMITY</title>
 <style nonce="${nonce}">body{background:#eff6f8;color:#102e46;font:16px/1.6 system-ui}main{margin:5vh auto;background:white;max-width:760px;padding:4vw;border-top:4px solid #bc994c}button,input{padding:12px;margin:6px;border:1px solid #087870;border-radius:8px;max-width:90%}button{background:#066d68;color:white}pre,p{white-space:pre-wrap;overflow-wrap:anywhere}</style>
 <main><b>WELMITY · PRIVATE</b><h1>Review &amp; sign</h1><p>Electronic acceptance only. Not a certified digital signature or statutory eSign. Do not forward this invitation.</p>
 <section id="auth"><button id="send">Email me a code</button><input id="code" aria-label="Verification code" inputmode="numeric" autocomplete="one-time-code"><button id="verify">Verify &amp; review</button></section>
 <style nonce="${nonce}">${paperStyle}@media print{main{padding:0;margin:0;max-width:none}main>:not(#review),#review>:not(#body){display:none}}</style>
 <section hidden id="review"><div id="body"></div><button id="print">Print / save PDF</button><p id="person"></p><input id="name" placeholder="Type your full name"><label><input id="agree" type="checkbox">${consent}</label><p><button id="sign">Sign agreement</button><button id="decline">Decline</button></p></section><p role="status" id="message"></p></main>
 <script nonce="${nonce}">const el=id=>document.getElementById(id),token=location.hash.slice(1);history.replaceState(null,'',location.pathname);let ticket='',digest='',busy=false;
 el('print').onclick=()=>window.print();for(const op of ['send','verify','sign','decline'])el(op).onclick=async()=>{
 if(busy||(['sign','decline'].includes(op)&&!confirm(op==='sign'?'Sign this exact revision?':'Decline this invitation?')))return;busy=true;el('message').textContent='Working…';
 try{const res=await fetch(location.pathname,{method:'POST',credentials:'omit',headers:{'Content-Type':'application/json'},body:JSON.stringify({op,token,ticket,digest,code:el('code').value,name:el('name').value,agree:el('agree').checked})});const r=await res.json();el('message').textContent=r.message;
 if(r.ticket){ticket=r.ticket;digest=r.digest;el('auth').hidden=true;el('review').hidden=false;el('body').innerHTML=r.paper;el('person').textContent=r.person;el('code').value=''}if(r.done)el('review').remove();}catch{el('message').textContent='Request interrupted. Check status before retrying.'}finally{busy=false}};</script></html>`,{headers:{...headers,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':`default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`}});
}
export async function POST(r:Request){
 const reply=(body:object)=>Response.json(body,{headers});
 const invalid={message:'Unavailable or invalid verification. Check your invitation, code and expiry.'};
 try{
  if(r.headers.get('origin')!==adminOrigin().origin||r.headers.get('content-type')!=='application/json'||Number(r.headers.get('content-length'))>4096)return reply(invalid);
  const raw=await r.text();if(raw.length>4096)return reply(invalid);
  const b=JSON.parse(raw);if(typeof b.token!=='string'||!/^[a-f0-9]{64}$/.test(b.token))return reply(invalid);
  const token=hash(b.token),table='welmity_admin.agreement_invites';
  let delivery:{email:string;code:string}|undefined;
  const result=await transaction(async c=>{
   await c.query("select set_config('welmity.invitation',$1,true)",[token]);
   const i=(await c.query(`select *,sent>now()-interval '60 seconds' cooling,sent>now()-interval '10 minutes' fresh,verified>now()-interval '20 minutes' valid from ${table} where token=$1 and state='Pending' and expires>now() for update`,[token])).rows[0];
   if(!i||i.attempts>=5)return invalid;
   const update=async(sql:string,args:unknown[]=[])=>{if((await c.query(`update ${table} set ${sql} where token=$1`,[token,...args])).rowCount!==1)throw Error('Expired')};
   if(b.op==='send'&&!i.cooling&&i.sends<4){
    const code=makeOtp();await update('code=$2,sent=clock_timestamp(),sends=sends+1,ticket=null,verified=null',[hash(b.token+code)]);
    delivery={email:i.person.email,code};return {message:'Check your email. Code valid for 10 minutes.'};
   }
   if(b.op==='verify'&&i.code&&i.fresh){
    if(!validOtp(b.code)||!sameDigest(i.code,hash(b.token+b.code))){await update('attempts=attempts+1');return invalid}
    const ticket=secret();await update('code=null,ticket=$2,verified=clock_timestamp()',[hash(ticket)]);
    const labels=(await c.query('select welmity_admin.signing_labels($1) labels',[hash(ticket)])).rows[0]?.labels;
    if(!Array.isArray(labels)||!labels.length)throw Error('Expired');
    return {ticket,paper:paper(i.body,labels,i.digest),digest:i.digest,person:`${i.person.identity} · ${i.person.authority}`,message:'Review this revision within 20 minutes.'};
   }
   if(!i.valid||!i.ticket||typeof b.ticket!=='string'||!sameDigest(i.ticket,hash(b.ticket))||i.digest!==b.digest||!['sign','decline'].includes(b.op))return invalid;
   const sign=b.op==='sign';if(sign&&(b.agree!==true||b.name?.trim()!==i.person.identity))return {message:'Confirm consent and enter the assigned name exactly.'};
   const state=sign?'Signed':'Declined';
   await update('state=$2,evidence=$3,decided=clock_timestamp(),ticket=null',[state,{state,verification:'Email OTP',signature:sign?i.person.identity:null,consent:sign?consent:null,revision:i.frozen,digest:i.digest}]);
   return {done:true,message:state+' · '+i.digest};
  });
  if(delivery)await agreementCode(delivery.email,delivery.code);
  return reply(result);
 }catch{return reply(invalid)}
}