// SERVER ONLY: imported exclusively by the authenticated admin route. Never expose credentials.
import {createHash} from 'node:crypto';
type Region='in'|'com'|'eu';
type Credential={region:Region;clientId:string;clientSecret:string;refreshToken:string};
const hosts={in:['https://accounts.zoho.in','https://mail.zoho.in'],com:['https://accounts.zoho.com','https://mail.zoho.com'],eu:['https://accounts.zoho.eu','https://mail.zoho.eu']} as const;
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const secret=(v:unknown):v is string=>typeof v==='string'&&v.length>=8&&v.length<=2048&&!/\s/.test(v);
const corporate=(v:string)=>/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@(welmity\.com|varadanexus\.com)$/.test(v)&&v.length<=254;
export function parseZohoConfig(raw:string|undefined):Map<string,Credential>{
 const result=new Map<string,Credential>();if(!raw||raw.length>100000)return result;
 try{const v:unknown=JSON.parse(raw);if(!object(v)||Object.keys(v).length>30)return result;
 for(const [address,c] of Object.entries(v)){if(!corporate(address)||!object(c)||Object.keys(c).sort().join(',')!=='clientId,clientSecret,refreshToken,region'||!(c.region==='in'||c.region==='com'||c.region==='eu')||!secret(c.clientId)||!secret(c.clientSecret)||!secret(c.refreshToken))return new Map();result.set(address,{region:c.region,clientId:c.clientId,clientSecret:c.clientSecret,refreshToken:c.refreshToken});}
 return result;}catch{return new Map();}
}
export const zohoConfig=()=>parseZohoConfig(process.env.WELMITY_ZOHO_CONNECTIONS_JSON);
export const zohoEnabled=()=>process.env.WELMITY_ZOHO_CONNECTION_ENABLED==='true'&&process.env.WELMITY_ZOHO_PLAN_CONFIRMED==='true';
export function verifyAccount(data:unknown,address:string){
 if(!object(data)||!object(data.status)||data.status.code!==200||!Array.isArray(data.data))return null;
 const matches=data.data.filter((a:unknown)=>{if(!object(a)||a.type!=='ZOHO_ACCOUNT'||a.enabled!==true||a.status!==true||a.mailboxStatus!=='enabled'||typeof a.accountId!=='string'||!/^\d{1,32}$/.test(a.accountId))return false;
 return Array.isArray(a.emailAddress)&&a.emailAddress.some((e:unknown)=>object(e)&&e.isConfirmed===true&&typeof e.mailId==='string'&&e.mailId.toLowerCase()===address&&(e.isPrimary===true||e.isAlias===true));});
 if(matches.length!==1)return null;const a=matches[0] as Record<string,unknown>;const alias=(a.emailAddress as Record<string,unknown>[]).some(e=>typeof e.mailId==='string'&&e.mailId.toLowerCase()===address&&e.isConfirmed===true&&e.isAlias===true);
 return {accountId:String(a.accountId),alias};
}
type Cached={token:string;until:number};const cache=new Map<string,Cached>();const pending=new Map<string,Promise<string>>();
async function jsonResponse(r:Response):Promise<unknown>{if(!r.ok||!r.body)throw Error('provider');const reader=r.body.getReader();let size=0;const chunks:Uint8Array[]=[];try{for(;;){const next=await reader.read();if(next.done)break;size+=next.value.byteLength;if(size>1048576)throw Error('response');chunks.push(next.value);}return JSON.parse(Buffer.concat(chunks).toString('utf8'));}finally{await reader.cancel().catch(()=>{});}}
async function accessToken(c:Credential,request:typeof fetch){const key=createHash('sha256').update(JSON.stringify(c)).digest('hex');const cached=cache.get(key);if(cached&&cached.until>Date.now())return cached.token;const existing=pending.get(key);if(existing)return existing;
 const task=(async()=>{const r=await request(hosts[c.region][0]+'/oauth/v2/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:c.clientId,client_secret:c.clientSecret,refresh_token:c.refreshToken,grant_type:'refresh_token'}),signal:AbortSignal.timeout(5000),cache:'no-store',redirect:'error'});const v=await jsonResponse(r);if(!object(v)||!secret(v.access_token)||typeof v.expires_in!=='number'||v.expires_in<60)throw Error('oauth');if(cache.size>=30)cache.clear();cache.set(key,{token:v.access_token,until:Date.now()+Math.min(2700,v.expires_in-30)*1000});return v.access_token;})();pending.set(key,task);try{return await task;}finally{pending.delete(key);}}
export async function probeZoho(address:string,c:Credential,request:typeof fetch=fetch):Promise<'verified_primary'|'verified_alias'|'identity_mismatch'|'provider_unavailable'>{try{const token=await accessToken(c,request);const r=await request(hosts[c.region][1]+'/api/accounts',{method:'GET',headers:{Accept:'application/json',Authorization:'Zoho-oauthtoken '+token},signal:AbortSignal.timeout(5000),cache:'no-store',redirect:'error'});const v=await jsonResponse(r);const matched=verifyAccount(v,address);return matched?(matched.alias?'verified_alias':'verified_primary'):'identity_mismatch';}catch{return 'provider_unavailable';}}
