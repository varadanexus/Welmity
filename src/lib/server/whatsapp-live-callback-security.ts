import {createHash,createHmac,timingSafeEqual} from 'node:crypto';

export type LiveCallbackEnv=Record<string,string|undefined>;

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

export function twilioSignature(url:string,params:URLSearchParams,authToken:string){
 const pairs=[...params.entries()].sort(([ak,av],[bk,bv])=>ak===bk?av.localeCompare(bv):ak.localeCompare(bk));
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
