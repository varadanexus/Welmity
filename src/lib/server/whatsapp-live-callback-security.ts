import {createHash,createHmac,randomBytes,timingSafeEqual} from 'node:crypto';

export type LiveCallbackEnv=Record<string,string|undefined>;

export const LIVE_CALLBACK_BODY_LIMIT=32768;
const LIVE_CALLBACK_FIELD_LIMIT=128;
export type LiveFormResult={ok:true;params:URLSearchParams}|{ok:false;status:400|413|415};

export function liveCallbackConfigured(env:LiveCallbackEnv=process.env){
 const origin=env.WELMITY_WHATSAPP_PUBLIC_ORIGIN?.trim();
 const token=env.WELMITY_TWILIO_AUTH_TOKEN?.trim();
 const sender=env.WELMITY_WHATSAPP_FROM?.trim();
 if(!origin||!token||!sender)return false;
 try{
  const u=new URL(origin);
  return u.protocol==='https:'&&u.origin===origin&&!u.username&&!u.password&&!u.port&&
    token.length>=20&&token.length<=256&&/^whatsapp:\+[1-9]\d{7,14}$/.test(sender);
 }catch{return false}
}

function constantEqual(a:string,b:string){
 const aa=Buffer.from(a),bb=Buffer.from(b);
 return aa.length===bb.length&&timingSafeEqual(aa,bb);
}

function formContentType(value:string|null){
 if(!value)return false;
 const parts=value.split(';').map(v=>v.trim());
 if(parts.shift()?.toLowerCase()!=='application/x-www-form-urlencoded')return false;
 return parts.length===0||(parts.length===1&&/^charset\s*=\s*(?:utf-8|"utf-8")$/i.test(parts[0]));
}

function formComponent(value:string){
 if(/%(?![0-9A-Fa-f]{2})/.test(value))return null;
 try{
  const decoded=decodeURIComponent(value.replace(/\+/g,' '));
  return decoded.includes('\0')?null:decoded;
 }catch{return null}
}

export function parseTwilioForm(raw:string){
 const params=new URLSearchParams();
 if(raw==='')return params;
 const fields=raw.split('&');
 if(fields.length>LIVE_CALLBACK_FIELD_LIMIT||fields.some(field=>field===''))return null;
 const names=new Set<string>();
 for(const field of fields){
  const separator=field.indexOf('=');
  if(separator<=0)return null;
  const name=formComponent(field.slice(0,separator));
  const value=formComponent(field.slice(separator+1));
  if(name===null||value===null||name===''||names.has(name))return null;
  names.add(name);params.append(name,value);
 }
 return params;
}

export async function readTwilioFormRequest(req:Request):Promise<LiveFormResult>{
 if(!formContentType(req.headers.get('content-type')))return {ok:false,status:415};
 const encoding=req.headers.get('content-encoding')?.trim().toLowerCase();
 if(encoding&&encoding!=='identity')return {ok:false,status:415};
 const lengthHeader=req.headers.get('content-length');
 let declared:number|null=null;
 if(lengthHeader!==null){
  if(!/^(?:0|[1-9]\d*)$/.test(lengthHeader))return {ok:false,status:400};
  declared=Number(lengthHeader);
  if(!Number.isSafeInteger(declared))return {ok:false,status:400};
  if(declared>LIVE_CALLBACK_BODY_LIMIT)return {ok:false,status:413};
 }
 const reader=req.body?.getReader();
 if(!reader)return {ok:false,status:400};
 const decoder=new TextDecoder('utf-8',{fatal:true});
 let raw='',size=0;
 try{
  while(true){
   const chunk=await reader.read();
   if(chunk.done)break;
   size+=chunk.value.byteLength;
   if(size>LIVE_CALLBACK_BODY_LIMIT){await reader.cancel();return {ok:false,status:413};}
   raw+=decoder.decode(chunk.value,{stream:true});
  }
  raw+=decoder.decode();
 }catch{return {ok:false,status:400}}
 finally{reader.releaseLock();}
 if(declared!==null&&declared!==size)return {ok:false,status:400};
 const params=parseTwilioForm(raw);
 return params?{ok:true,params}:{ok:false,status:400};
}

export function twilioAccountMatches(params:URLSearchParams,env:LiveCallbackEnv=process.env){
 const configured=env.WELMITY_TWILIO_ACCOUNT_SID?.trim()??'';
 const supplied=params.getAll('AccountSid');
 return account.test(configured)&&supplied.length===1&&constantEqual(supplied[0],configured);
}

export function twilioSignature(url:string,params:URLSearchParams,authToken:string){
 const pairs=[...params.entries()].sort(([ak,av],[bk,bv])=>ak===bk?(av<bv?-1:av>bv?1:0):(ak<bk?-1:ak>bk?1:0));
 let data=url;
 for(const [k,v] of pairs)data+=k+v;
 return createHmac('sha1',authToken).update(data,'utf8').digest('base64');
}

export function validateTwilioFormSignature(
 url:string,params:URLSearchParams,signature:string|null,env:LiveCallbackEnv=process.env
){
 if(!liveCallbackConfigured(env)||!signature||signature.length>128)return false;
 const expected=twilioSignature(url,params,env.WELMITY_TWILIO_AUTH_TOKEN!.trim());
 return constantEqual(signature,expected);
}

export function eventDigest(kind:'inbound'|'status',params:URLSearchParams){
 const canonical=[...params.entries()]
  .sort(([ak,av],[bk,bv])=>ak===bk?av.localeCompare(bv):ak.localeCompare(bk))
  .map(([k,v])=>`${k.length}:${k}${v.length}:${v}`).join('|');
 return createHash('sha256').update(`welmity/whatsapp/live/${kind}/v1|${canonical}`,'utf8').digest('hex');
}

export function senderDigest(phone:string,env:LiveCallbackEnv=process.env){
 const token=env.WELMITY_TWILIO_AUTH_TOKEN?.trim();
 if(!token)throw Error('Webhook auth unavailable');
 return createHmac('sha256',token).update(`welmity/whatsapp/live/sender/v1|${phone}`,'utf8').digest('hex');
}

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const token=/^[0-9a-f]{64}$/;
const address=/^whatsapp:\+[1-9]\d{7,14}$/;
const account=/^AC[0-9a-fA-F]{32}$/;
export const correlationDigest=(v:string)=>createHash('sha256').update('welmity/whatsapp/callback/v1|'+v).digest('hex');
export function newDispatchCorrelation(){const value=randomBytes(32).toString('hex');return {value,digest:correlationDigest(value)};}
export function correlatedStatusUrl(requestId:string,value:string,env:LiveCallbackEnv=process.env){
 if(!liveCallbackConfigured(env)||!uuid.test(requestId)||!token.test(value)||!account.test(env.WELMITY_TWILIO_ACCOUNT_SID??''))throw Error('Correlated callback configuration unavailable.');
 return env.WELMITY_WHATSAPP_PUBLIC_ORIGIN!.trim()+'/api/welmity-whatsapp-webhook/status?request='+requestId+'&proof='+value;
}
const states=['accepted','queued','sending','sent','delivered','read','failed','undelivered'];
export type ParsedStatus={sid:string;status:string;digest:string;binding:null|{requestId:string;proofDigest:string;phone:string}};
export function parseStatusCallback(search:string,raw:string,signature:string|null,env:LiveCallbackEnv=process.env):{ok:true;value:ParsedStatus}|{ok:false;status:number}{
 if(!liveCallbackConfigured(env))return {ok:false,status:404};
 if(Buffer.byteLength(raw,'utf8')>12000||/%(?![0-9A-Fa-f]{2})/.test(raw))return {ok:false,status:400};
 const p=new URLSearchParams(raw);
 const names=new Set<string>();for(const [k] of p){if(names.has(k))return {ok:false,status:400};names.add(k);}
 const origin=env.WELMITY_WHATSAPP_PUBLIC_ORIGIN!.trim();
 let url=origin+'/api/welmity-whatsapp-webhook/status';
 let binding:ParsedStatus['binding']=null;
 if(search!==''){
  const m=/^\?request=([0-9a-f-]{36})&proof=([0-9a-f]{64})$/.exec(search);
  if(!m||!uuid.test(m[1]))return {ok:false,status:400};
  try{url=correlatedStatusUrl(m[1],m[2],env);}catch{return {ok:false,status:404};}
  if(!validateTwilioFormSignature(url,p,signature,env))return {ok:false,status:403};
  const to=p.get('To')??'';
  if(p.get('AccountSid')!==env.WELMITY_TWILIO_ACCOUNT_SID||p.get('From')!==env.WELMITY_WHATSAPP_FROM?.trim()||!address.test(to))return {ok:false,status:403};
  binding={requestId:m[1],proofDigest:correlationDigest(m[2]),phone:to.slice('whatsapp:'.length)};
 }else if(!validateTwilioFormSignature(url,p,signature,env))return {ok:false,status:403};
 const sid=p.get('MessageSid')??'',status=(p.get('MessageStatus')??'').toLowerCase();
 if(!/^(SM|MM)[0-9a-fA-F]{32}$/.test(sid)||!states.includes(status))return {ok:false,status:400};
 for(const alias of ['SmsSid','SmsMessageSid'])if(p.has(alias)&&p.get(alias)!==sid)return {ok:false,status:400};
 if(p.has('SmsStatus')&&p.get('SmsStatus')?.toLowerCase()!==status)return {ok:false,status:400};
 const original=eventDigest('status',p);
 const digest=binding?createHash('sha256').update('welmity/whatsapp/correlated-status/v1|'+binding.requestId+'|'+binding.proofDigest+'|'+original).digest('hex'):original;
 return {ok:true,value:{sid,status,digest,binding}};
}
