import { ReportingGrant } from './grant.mjs';
import { Buffer } from 'node:buffer';
export { ReportingGrant };

const base='https://welmity-search-reporting.varadanexus.workers.dev';
const providers=['Google','Bing'];
const failureStages=new Set(['provider-error','callback-code','pending-state','state','expired','session','existing-grant',
  'client-config','token-exchange','token-rejected','bearer-token','token-scope','refresh-token','encryption','grant-storage','registration','activation']);
const failed=stage=>redirect('/failed?stage='+(failureStages.has(stage)?stage:'callback'));
const providerErrors=new Set(['invalid_scope','invalid_client','invalid_request','access_denied','unauthorized_client',
  'unsupported_response_type','redirect_uri_mismatch','server_error','temporarily_unavailable','interaction_required',
  'login_required','consent_required','account_selection_required']);
// Both the callback and the failure page receive untrusted query strings.
function providerError(params){
  const values=params.getAll('error');
  return values.length===1&&providerErrors.has(values[0])?values[0]:'unknown';
}
const headers={'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff',
  'Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'; base-uri 'none'"};
const page=(message,status=200)=>new Response(message,{status,headers:{...headers,'Content-Type':'text/html; charset=utf-8'}});
const redirect=location=>new Response(null,{status:303,headers:{...headers,location}});
const stub=(env,p)=>env.GRANTS.get(env.GRANTS.idFromName('production:'+p));
const decode=part=>JSON.parse(Buffer.from(part,'base64url').toString('utf8'));
const enabled=env=>env.ACCESS_MFA_CONFIRMED==='yes'&&/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(env.ACCESS_ISSUER)&&/^[a-f0-9]{64}$/.test(env.ACCESS_AUD);

async function owner(req,env){
  const token=req.headers.get('Cf-Access-Jwt-Assertion')||'';
  if(token.length>16384||!/^[-\w]+\.[-\w]+\.[-\w]+$/.test(token))throw Error();
  const [head,body,sig]=token.split('.'),h=decode(head);
  if(h.alg!=='RS256'||typeof h.kid!=='string'||h.crit)throw Error();
  const keys=await fetch(env.ACCESS_ISSUER+'/cdn-cgi/access/certs',{redirect:'error',signal:AbortSignal.timeout(4000)});
  if(!keys.ok)throw Error();
  const jwk=(await keys.json()).keys.find(k=>k.kid===h.kid&&k.kty==='RSA'&&
    (k.alg===undefined||k.alg==='RS256')&&(k.use===undefined||k.use==='sig'));
  if(!jwk)throw Error();
  const alg={name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'};
  const key=await crypto.subtle.importKey('jwk',jwk,alg,false,['verify']);
  if(!await crypto.subtle.verify(alg,key,Buffer.from(sig,'base64url'),Buffer.from(head+'.'+body)))throw Error();
  const jwt=decode(body),now=Math.floor(Date.now()/1000);
  if(jwt.iss!==env.ACCESS_ISSUER||!Array.isArray(jwt.aud)||!jwt.aud.includes(env.ACCESS_AUD)||jwt.type!=='app'||
    jwt.email!=='admin@varadanexus.com'||!jwt.sub||!Number.isSafeInteger(jwt.exp)||jwt.exp<=now||
    !Number.isSafeInteger(jwt.iat)||jwt.iat>now+30||jwt.exp<=jwt.iat||jwt.exp-jwt.iat>3600||
    (jwt.nbf!==undefined&&(!Number.isSafeInteger(jwt.nbf)||jwt.nbf>now)))throw Error();
  return Buffer.from(await crypto.subtle.digest('SHA-256',Buffer.from(token))).toString('hex');
}

export default {
  async fetch(req,env){
    const u=new URL(req.url);
    if(u.origin!==base||!enabled(env))return page('Reporting administration disabled.',403);
    let session;
    try{session=await owner(req,env)}catch{return page('Owner Access session required.',403)}
    try{
      if(req.method==='GET'&&u.pathname==='/failed'){
        const stage=u.searchParams.get('stage');
        const detail=stage==='provider-error'?` Provider error: ${providerError(u.searchParams)}.`:'';
        return page(`Authorization incomplete. Stage: ${failureStages.has(stage)?stage:'callback'}.${detail} Check <a href="/">Status</a> before retrying. Do not replace an existing grant.`,400);
      }
      if(req.method==='GET'&&u.pathname==='/'){
        // Both objects share REPORT_DB. Probe it once, from the first provider object.
        const states=await Promise.all(providers.map((p,i)=>stub(env,p).status(i===0)));
        const connection=states[0].ready?'Restricted database connected.':'Reporting database unavailable; check binding before authorization.';
        const sections=providers.map((p,i)=>{
          const state=states[i].state+' '+connection;
          return `<h2>${p}</h2><p>${state}</p><form method="post" action="/${p.toLowerCase()}/connect"><button>Authorize</button></form>
            <form method="post" action="/${p.toLowerCase()}/disconnect"><button>Disconnect and remove grant</button></form>`;
        });
        const dashboard=page('<title>WELMITY Search Reporting</title><h1>WELMITY Search Reporting</h1>Disconnect and revoke the old grant at the provider before reconnecting. EMS activation is separate.'+sections.join(''));
        // no-referrer would serialize the form POST Origin as null, failing the strict CSRF check.
        dashboard.headers.set('Referrer-Policy','same-origin');
        return dashboard;
      }
      const cb=u.pathname.match(/^\/oauth\/(google|bing)\/callback$/);
      const op=u.pathname.match(/^\/(google|bing)\/(connect|disconnect)$/);
      const p=providers.find(x=>x.toLowerCase()===(cb||op)?.[1]);
      if(!p)return page('Not found',404);
      const service=stub(env,p);
      if(cb&&req.method==='GET'){
        if(u.searchParams.has('error'))return redirect('/failed?stage=provider-error&error='+providerError(u.searchParams));
        if(u.searchParams.getAll('state').length!==1)return failed('state');
        if(u.searchParams.getAll('code').length!==1)return failed('callback-code');
        const stage=await service.complete(p,session,u.searchParams.get('state'),u.searchParams.get('code'));
        return stage===null?redirect('/'):failed(stage);
      }
      if(!op||req.method!=='POST'||req.headers.get('origin')!==base||req.headers.get('sec-fetch-site')!=='same-origin'||u.search)return page('Invalid action',403);
      if(op[2]==='connect')return redirect(await service.begin(p,session));
      const revoked=await service.disconnect(p);
      return page(`Local grant removed. ${revoked?'Google confirmed revocation.':'Revoke the old grant in the provider account now.'} Disable EMS reporting. <a href="/">Status</a>`);
    }catch{return u.pathname.includes('/callback')?redirect('/failed'):page('Operation unavailable. Check bindings, database and provider access. Confirm disconnection at the provider.',503)}
  },
  async scheduled(controller,env){
    controller.noRetry?.();
    if(!enabled(env)||env.REPORTING_RUN!=='enabled'||controller.cron!=='*/5 * * * *')return;
    const results=await Promise.allSettled(providers.map(p=>stub(env,p).tick(p)));
    if(results.some(r=>r.status==='rejected'))throw Error('Reporting check-in failed');
  }
};