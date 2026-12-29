import { DurableObject } from 'cloudflare:workers';
import { Buffer } from 'node:buffer';
import pg from 'pg';
import { ProviderError,providerJson,fetchSamples } from '../../src/lib/admin/search-providers.ts';

const random=()=>Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url');
const scope=p=>p==='Google'?'https://www.googleapis.com/auth/webmasters.readonly':'webmaster.read';
const callback=p=>`https://welmity-search-reporting.varadanexus.workers.dev/oauth/${p.toLowerCase()}/callback`;
function client(env,p){
  const prefix=p==='Google'?'WELMITY_GSC_':'WELMITY_BWT_';
  const client_id=env[prefix+'CLIENT_ID'],client_secret=env[prefix+'CLIENT_SECRET'];
  if(!client_id||!client_secret)throw new ProviderError('configuration');
  return {client_id,client_secret};
}

// Worker-local Hyperdrive binding. Origin uses the Supabase CA, verify-full and no query cache.
async function database(env,sql,params){
  if(!env.REPORT_DB?.connectionString)throw Error('Reporting binding unavailable');
  const db=new pg.Client({connectionString:env.REPORT_DB.connectionString,connectionTimeoutMillis:4500,query_timeout:6000});
  db.on('error',()=>{});
  try{
    await db.connect();
    return (await db.query(sql,params)).rows[0].result;
  }catch{throw Error('Reporting database unavailable')}
  finally{await db.end().catch(()=>{})}
}
const register=(env,p,id)=>database(env,'select welmity_reporting.registration($1,$2) result',[p,id]);
async function key(env){
  if(!/^[A-Za-z0-9+/]{43}=$/.test(env.GRANT_KEY_V1))throw new ProviderError('configuration');
  return crypto.subtle.importKey('raw',Buffer.from(env.GRANT_KEY_V1,'base64'),'AES-GCM',false,['encrypt','decrypt']);
}
const params=(p,id,iv)=>({name:'AES-GCM',iv,additionalData:Buffer.from(`welmity/report/production/v1/${p}/${id}`)});
async function seal(env,p,id,token){
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const data=await crypto.subtle.encrypt(params(p,id,iv),await key(env),Buffer.from(token));
  return {id,iv,data};
}
async function open(env,p,{id,iv,data}){
  try{return Buffer.from(await crypto.subtle.decrypt(params(p,id,iv),await key(env),data)).toString()}
  catch{throw new ProviderError('configuration')}
}
async function exchange(env,p,fields,stage=()=>{}){
  const url=p==='Google'?'https://oauth2.googleapis.com/token':'https://www.bing.com/webmasters/oauth/token';
  const body=new URLSearchParams({...client(env,p),...fields});
  stage('token-exchange');
  const r=await providerJson(url,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body},32768);
  stage('bearer-token');
  if(typeof r.access_token!=='string'||!r.access_token||typeof r.token_type!=='string'||r.token_type.toLowerCase()!=='bearer')throw new ProviderError('access');
  stage('token-scope');
  // Bing requests use lowercase webmaster.read; tokens can use the short label Read.
  const bingRead=p==='Bing'&&(r.scope==='Read'||r.scope==='Webmaster.read');
  if(r.scope===undefined ? p==='Google'&&fields.code : r.scope!==scope(p)&&!bingRead)throw new ProviderError('access');
  stage('refresh-token');
  if((fields.code||r.refresh_token!==undefined)&&(typeof r.refresh_token!=='string'||!r.refresh_token))throw new ProviderError('access');
  return r;
}

export class ReportingGrant extends DurableObject {
  // One instance per provider. Never allow refresh, callback or disconnect to interleave across I/O.
  #busy=false;
  async #exclusive(p,fn){
    if(this.#busy||!['Google','Bing'].includes(p)||!this.ctx.id.equals(this.env.GRANTS.idFromName('production:'+p)))throw Error('Unavailable');
    this.#busy=true;
    try{return await fn(this.ctx.storage,this.env)}catch{throw Error('Reporting operation unavailable')}
    finally{this.#busy=false}
  }
  async status(checkDatabase=false){
    const g=await this.ctx.storage.get('grant');
    const ready=checkDatabase?await database(this.env,`select current_user='welmity_search_worker' and current_database()='postgres'
      and not has_schema_privilege(current_user,'welmity_admin','usage')
      and has_function_privilege(current_user,'welmity_reporting.claim(text,uuid)','execute') as result`,[]).catch(()=>false):null;
    const state=!g?'Disconnected':g.active?'Grant stored; check EMS for last successful report.':'Inactive grant. Disconnect and reauthorize.';
    return {state,ready};
  }
  begin(p,session){return this.#exclusive(p,async(s,env)=>{
    if(await s.get('grant'))throw Error();
    await key(env);
    const state=random(),verifier=random(),google=p==='Google';
    const q=new URLSearchParams({client_id:client(env,p).client_id,response_type:'code',redirect_uri:callback(p),scope:scope(p),state});
    if(google){
      q.set('access_type','offline');q.set('prompt','consent');q.set('code_challenge_method','S256');
      q.set('code_challenge',Buffer.from(await crypto.subtle.digest('SHA-256',Buffer.from(verifier))).toString('base64url'));
    }
    await s.put('pending',{state,session,verifier,expires:Date.now()+300000});
    return (google?'https://accounts.google.com/o/oauth2/v2/auth?':'https://www.bing.com/webmasters/oauth/authorize?')+q;
  })}
  complete(p,session,state,code){return this.#exclusive(p,async(s,env)=>{
    // Only fixed stage names cross the RPC boundary, never exception or provider text.
    let stage='pending-state';
    try{
      const tx=await s.get('pending');
      if(!tx||tx.state!==state)return 'state';
      if(tx.expires<=Date.now())return 'expired';
      if(tx.session!==session)return 'session';
      if(!code||code.length>4096)return 'callback-code';
      if(await s.get('grant'))return 'existing-grant';
      await s.delete('pending');
      stage='client-config';
      const r=await exchange(env,p,{grant_type:'authorization_code',code,redirect_uri:callback(p),...(p==='Google'?{code_verifier:tx.verifier}:{})},value=>{stage=value});
      stage='encryption';
      const g=await seal(env,p,crypto.randomUUID(),r.refresh_token);
      stage='grant-storage';
      await s.put('grant',g);
      stage='registration';
      await register(env,p,g.id);
      stage='activation';
      await s.put('grant',{...g,active:true});
      return null;
    }catch(e){return stage==='token-exchange'&&e instanceof ProviderError&&e.message==='access'?'token-rejected':stage}
  })}
  disconnect(p){return this.#exclusive(p,async(s,env)=>{
    await s.delete('pending');
    const g=await s.get('grant');
    if(g)await s.put('grant',{...g,active:false});
    let revoked=false;
    if(g&&p==='Google')try{
      const response=await fetch('https://oauth2.googleapis.com/revoke',{method:'POST',redirect:'error',signal:AbortSignal.timeout(6000),body:new URLSearchParams({token:await open(env,p,g)})});
      revoked=response.ok;await response.body?.cancel();
    }catch{/* Native revocation required. */}
    await s.delete('grant');
    await register(env,p,null);
    return revoked;
  })}
  tick(p){return this.#exclusive(p,async(s,env)=>{
    const g=await s.get('grant');
    if(!g?.active||env.REPORTING_RUN!=='enabled')return;
    const job=await database(env,'select welmity_reporting.claim($1,$2) result',[p,g.id]);
    if(!job)return;
    let code='ok',wait=30,samples='[]';
    try{
      if(job.provider!==p||!job.lease||!Array.isArray(job.paths))throw new ProviderError('invalid');
      const refresh_token=await open(env,p,g);
      const r=await exchange(env,p,{grant_type:'refresh_token',refresh_token});
      if(r.refresh_token&&r.refresh_token!==refresh_token){
        try{await s.put('grant',{...await seal(env,p,g.id,r.refresh_token),active:true})}
        catch{throw new ProviderError('configuration')}
      }
      const result=await fetchSamples(job,r.access_token);
      samples=JSON.stringify(result.samples);
      if(Buffer.byteLength(samples)>2097152||result.samples.some(x=>Buffer.byteLength(JSON.stringify(x.payload))>490000))throw new ProviderError('oversize');
      if(!result.samples.some(x=>x.payload.length)){code='empty';samples='[]'}
      else if(result.notice)code='partial';
    }catch(e){
      samples='[]';wait=e instanceof ProviderError?e.wait:300;
      code=e instanceof ProviderError?(['configuration','access','oversize','quota','temporary'].includes(e.message)?e.message:'invalid'):'temporary';
    }
    const accepted=await database(env,'select welmity_reporting.settle($1,$2,$3,$4,$5,$6::jsonb) result',[p,g.id,job.lease,code,wait,samples]);
    if(!accepted)throw Error('Claim expired');
  })}
}