// Offline preparation only. Neither public callback imports this code.
// Twilio recommends SDK validation for production; verify SDK parity and proxy behavior before release.
import {createHmac,timingSafeEqual} from 'node:crypto';
import {webhookStatuses,type WebhookKind,type WebhookValidation,type WebhookStatus,type WebhookConfigReadiness,type WebhookRejection} from '../admin/whatsapp-webhook-security-types';
if(typeof window!=='undefined')throw Error('Server-only module');
export const WEBHOOK_BODY_LIMIT=16*1024;
export const WEBHOOK_FIELD_LIMIT=64;
export const WEBHOOK_PATHS={inbound:'/api/welmity-whatsapp-webhook',status:'/api/welmity-whatsapp-webhook/status'} as const;
type Env=Record<string,string|undefined>;
type Fields=Record<string,string>;
export type WebhookFixtureConfig={origin:string;authToken:string;eventKey:Buffer;accountSid:string;sender:string};
const accountSid=(v:unknown):v is string=>typeof v==='string'&&/^AC[0-9a-fA-F]{32}$/.test(v);
const messageSid=(v:unknown):v is string=>typeof v==='string'&&/^(SM|MM)[0-9a-fA-F]{32}$/.test(v);
const channel=(v:unknown):v is string=>typeof v==='string'&&/^whatsapp:\+[1-9]\d{7,14}$/.test(v);
function eventKeyValid(v:string|undefined){return !!v&&/^[A-Za-z0-9+/]{43}=$/.test(v)&&Buffer.from(v,'base64').length===32&&Buffer.from(v,'base64').toString('base64')===v}
export function webhookConfigReadiness(env:Env=process.env):WebhookConfigReadiness{
 return {originConfigured:env.WELMITY_WHATSAPP_WEBHOOK_PUBLIC_ORIGIN==='https://welmity.com'||env.WELMITY_WHATSAPP_WEBHOOK_PUBLIC_ORIGIN==='https://www.welmity.com',authTokenConfigured:typeof env.WELMITY_TWILIO_WEBHOOK_AUTH_TOKEN==='string'&&/^[A-Za-z0-9]{32}$/.test(env.WELMITY_TWILIO_WEBHOOK_AUTH_TOKEN),eventKeyConfigured:eventKeyValid(env.WELMITY_WHATSAPP_WEBHOOK_EVENT_KEY),accountConfigured:accountSid(env.WELMITY_TWILIO_ACCOUNT_SID),senderConfigured:channel(env.WELMITY_WHATSAPP_FROM)};
}
export const webhookLabEnabled=(env:Env=process.env)=>env.NODE_ENV==='development';
const formType=(v:string|null)=>!!v&&/^application\/x-www-form-urlencoded(?:\s*;\s*charset\s*=\s*(?:utf-8|"utf-8"))?$/i.test(v.trim());
const deny=(reason:WebhookRejection):WebhookValidation=>({ok:false,reason});
// Strict unique-field subset of Twilio form callbacks. Do not silently collapse duplicate params.
export function parseWebhookForm(body:Uint8Array):Fields|null{
 if(!body.byteLength||body.byteLength>WEBHOOK_BODY_LIMIT)return null;
 let raw:string;try{raw=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(body)}catch{return null;}
 const parts=raw.split('&');if(parts.length>WEBHOOK_FIELD_LIMIT)return null;
 const out:Fields=Object.create(null);
 for(const pair of parts){
  const i=pair.indexOf('=');if(i<=0)return null;
  try{
   const key=decodeURIComponent(pair.slice(0,i).replaceAll('+',' ')),value=decodeURIComponent(pair.slice(i+1).replaceAll('+',' '));
   if(!/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(key)||Object.hasOwn(out,key)||Buffer.byteLength(value,'utf8')>4096||value.includes('\0'))return null;
   out[key]=value;
  }catch{return null;}
 }
 return out;
}
// Reference signature implementation for the offline lab; never use the request Host or forwarded headers.
export function fixtureSignature(url:string,fields:Fields,authToken:string):string{
 const text=url+Object.keys(fields).sort().map(k=>k+fields[k]).join('');
 return createHmac('sha1',authToken).update(text,'utf8').digest('base64');
}
export function validFixtureSignature(url:string,fields:Fields,header:string|null,authToken:string):boolean{
 if(!header||!(/^[A-Za-z0-9+/]{27}=$/).test(header))return false;
 const actual=Buffer.from(header,'base64');
 if(actual.length!==20||actual.toString('base64')!==header)return false;
 const expected=Buffer.from(fixtureSignature(url,fields,authToken),'base64');
 return timingSafeEqual(actual,expected);
}
const equalSid=(a:string,b:string)=>a.toLowerCase()===b.toLowerCase();
function aliases(fields:Fields,keys:string[]):string|null{
 const list=keys.filter(k=>Object.hasOwn(fields,k)).map(k=>fields[k]);return list.length&&list.every(x=>x===list[0])?list[0]:null;
}
function keyed(config:WebhookFixtureConfig,domain:string,input:unknown){return createHmac('sha256',config.eventKey).update(JSON.stringify(['welmity/webhook-lab/v1',domain,input])).digest('hex')}
export function fixtureReceipt(kind:WebhookKind,body:Uint8Array,signature:string|null,config:WebhookFixtureConfig):WebhookValidation{
 if(body.byteLength>WEBHOOK_BODY_LIMIT)return deny('body_size');
 const f=parseWebhookForm(body);if(!f)return deny('malformed_form');
 if(!validFixtureSignature(config.origin+WEBHOOK_PATHS[kind],f,signature,config.authToken))return deny('signature');
 if(!accountSid(f.AccountSid)||!equalSid(f.AccountSid,config.accountSid))return deny('account');
 const id=aliases(f,['MessageSid','SmsSid','SmsMessageSid']);
 if(!messageSid(id))return deny('message_sid');
 if(!channel(f.From)||!channel(f.To)||f.From===f.To||(kind==='inbound'?f.To!==config.sender:f.From!==config.sender))return deny('channel');
 let state:'text'|WebhookStatus;
 if(kind==='inbound'){
  // Metadata only. No media download, interactive payloads, diagnostic body, or profile names.
  if(f.NumMedia!=='0'||!f.Body?.trim()||f.Body.length>1600||(Object.hasOwn(f,'MessageType')&&f.MessageType!=='text')||Object.keys(f).some(k=>/^Media(?:Url|ContentType)\d+$/.test(k)||['ButtonPayload','ButtonText','ButtonType','InteractiveData','FlowData','Latitude','Longitude','MessageStatus','EventType'].includes(k)))return deny('unsupported_payload');
  state='text';
 }else{
  const status=aliases(f,['MessageStatus','SmsStatus']);
  if(!status||!webhookStatuses.some(s=>s===status))return deny('unsupported_status');
  if(Object.hasOwn(f,'EventType')&&f.EventType!=='READ')return deny('unsupported_status');
  if(f.EventType==='READ'&&status!=='delivered'&&status!=='read')return deny('unsupported_status');
  state=f.EventType==='READ'?'read':status as WebhookStatus;
 }
 const account=f.AccountSid.toLowerCase(),message=id.toLowerCase();
 const identity=[account,kind,message,state];
 // Structured, separately domain-separated hashes. Receipt deliberately excludes all raw fields.
 return {ok:true,receipt:{kind,state,eventKey:keyed(config,'event',identity),messageKey:keyed(config,'message',[account,kind,message]),payloadDigest:keyed(config,'payload',Object.keys(f).sort().map(k=>[k,f[k]]))}};
}
export async function inspectFixtureRequest(request:Request,kind:WebhookKind,config:WebhookFixtureConfig):Promise<WebhookValidation>{
 if(request.method!=='POST')return deny('method');
 let url:URL;try{url=new URL(request.url)}catch{return deny('path');}
 // The canonical public origin comes from the fixture config, never this request's host.
 if(url.pathname!==WEBHOOK_PATHS[kind]||url.search||url.hash)return deny('path');
 if(!formType(request.headers.get('content-type'))||!['','identity'].includes(request.headers.get('content-encoding')??''))return deny('content_type');
 const signature=request.headers.get('x-twilio-signature');
 if(!signature||!(/^[A-Za-z0-9+/]{27}=$/).test(signature))return deny('signature');
 const length=request.headers.get('content-length');if(length!==null&&(!/^\d{1,8}$/.test(length)||Number(length)>WEBHOOK_BODY_LIMIT))return deny('body_size');
 if(!request.body)return deny('malformed_form');
 const reader=request.body.getReader();let size=0;const chunks:Uint8Array[]=[];
 try{for(;;){const x=await reader.read();if(x.done)break;size+=x.value.length;if(size>WEBHOOK_BODY_LIMIT){try{await reader.cancel()}catch{}return deny('body_size');}chunks.push(x.value);}}
 catch{return deny('malformed_form');}finally{reader.releaseLock();}
 if(length!==null&&Number(length)!==size)return deny('malformed_form');
 return fixtureReceipt(kind,Buffer.concat(chunks),signature,config);
}
const ranks:Partial<Record<WebhookStatus,number>>={accepted:0,queued:1,sending:2,sent:3,delivered:4,read:5};
// Future outbound ledger must also bind the provider SID to an existing dispatch. No auto-create.
export function webhookStatusDisposition(current:WebhookStatus|null,next:WebhookStatus):'advance'|'duplicate'|'stale'|'conflict'|'unlinked'{
 if(!current)return 'unlinked';
 if(current===next)return 'duplicate';
 if(current==='failed'||current==='undelivered')return 'conflict';
 if(next==='failed'||next==='undelivered')return current==='delivered'||current==='read'?'conflict':'advance';
 return (ranks[next]??-1)>(ranks[current]??-1)?'advance':'stale';
}
