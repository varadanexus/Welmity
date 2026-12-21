import {correlatedStatusUrl} from './whatsapp-live-callback-security';
import {Buffer} from 'node:buffer';
import {canCaption,outboundMime} from '../admin/whatsapp-outbound-media';
import {outboundMediaUrl} from './whatsapp-outbound-media';
import {boundedBytes} from './whatsapp-attachment-crypto';

export class DefiniteMediaRejection extends Error {
 readonly reason:'rate_limited'|'rejected';
 constructor(reason:'rate_limited'|'rejected'){super('Provider did not create a message.');this.reason=reason;}
}

function env(name:string){const v=process.env[name]?.trim();if(!v)throw Error(`Missing configuration: ${name}`);return v;}
function sid(name:string,prefix:string){const v=env(name);if(!new RegExp(`^${prefix}[a-fA-F0-9]{32}$`).test(v))throw Error(`Invalid configuration: ${name}`);return v;}
export class TemplateRejection extends Error{}
export async function sendLiveOperationalTemplate(to:string,contentSid:string,requestId:string,proof:string,variables?:Record<string,string>){
 if(process.env.WELMITY_WHATSAPP_ENABLED!=='true')throw Error('WhatsApp delivery disabled.');
 if(!/^\+[1-9]\d{7,14}$/.test(to))throw Error('Invalid recipient.');
 if(!/^HX[0-9a-fA-F]{32}$/.test(contentSid))throw Error('Invalid Content SID.');
 const account=sid('WELMITY_TWILIO_ACCOUNT_SID','AC');
 const key=sid('WELMITY_TWILIO_API_KEY_SID','SK');
 const secret=env('WELMITY_TWILIO_API_KEY_SECRET');
 const from=env('WELMITY_WHATSAPP_FROM');
 if(!/^whatsapp:\+[1-9]\d{7,14}$/.test(from))throw Error('Invalid sender.');
 const body=new URLSearchParams({
   From:from,To:`whatsapp:${to}`,ContentSid:contentSid,
   StatusCallback:correlatedStatusUrl(requestId,proof),
   ContentRetention:'discard'
 });
 if(variables){
  if(process.env.WELMITY_TWILIO_MESSAGING_SERVICE_SID?.trim())body.set('MessagingServiceSid',sid('WELMITY_TWILIO_MESSAGING_SERVICE_SID','MG'));
  if(Object.keys(variables).length)body.set('ContentVariables',JSON.stringify(variables));
 }
 const auth='Basic '+Buffer.from(`${key}:${secret}`).toString('base64');
 const r=await fetch(`https://api.twilio.com/2010-04-01/Accounts/${account}/Messages.json`,{
   method:'POST',headers:{Authorization:auth,'Content-Type':'application/x-www-form-urlencoded'},
   body,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(12000)
 });
 const data=variables?await boundedBytes(new Response(r.body,{headers:r.headers}),65536).then(bytes=>JSON.parse(bytes.toString())).catch(()=>null):await r.json().catch(()=>null);
 if(variables&&!data?.sid&&data?.status===r.status&&Number.isInteger(data.code)&&[400,401,403,422,429].includes(r.status))
  throw new TemplateRejection(r.status===429?'rate_limited':'rejected');
 if(!r.ok)throw Error(`Twilio rejected live dispatch (HTTP ${r.status}).`);
 const msid=String(data?.sid??''),status=String(data?.status??'');
 if(!/^(SM|MM)[0-9a-fA-F]{32}$/.test(msid)||!['accepted','queued','sending','sent','delivered','read'].includes(status))
   throw Error('Unexpected Twilio dispatch response.');
 return {messageSid:msid,status};
}
export async function sendLiveFreeform(
 to:string,
 text:string,
 verifiedInboundAt:string,
 requestId:string,
 proof:string,
 media?:{mime:string;proof:string}
){
 if(process.env.WELMITY_WHATSAPP_ENABLED!=='true')
  throw Error('WhatsApp delivery disabled.');

 if(process.env.WELMITY_WHATSAPP_FREEFORM_ENABLED!=='true')
  throw Error('Free-form delivery disabled.');

 if(!/^\+[1-9]\d{7,14}$/.test(to))
  throw Error('Invalid recipient.');

 if(typeof text!=='string'||(!media&&!text.trim())||text.length>1600||
    (media&&(!outboundMime(media.mime)||process.env.WELMITY_WHATSAPP_OUTBOUND_ATTACHMENTS_ENABLED!=='true'||(!!text&&!canCaption(media.mime)))))
  throw Error('Invalid message length.');

 const verified=Date.parse(verifiedInboundAt);
 const now=Date.now();

 if(!Number.isFinite(verified)||
    verified>now||
    now>=verified+(24*60-2)*60000)
  throw Error('Verified service window required.');

 const account=sid('WELMITY_TWILIO_ACCOUNT_SID','AC');
 const key=sid('WELMITY_TWILIO_API_KEY_SID','SK');
 const secret=env('WELMITY_TWILIO_API_KEY_SECRET');
 const from=env('WELMITY_WHATSAPP_FROM');

 if(!/^whatsapp:\+[1-9]\d{7,14}$/.test(from))
  throw Error('Invalid sender.');

 const body=new URLSearchParams({
  From:from,
  To:`whatsapp:${to}`,
  StatusCallback:correlatedStatusUrl(requestId,proof),
  ContentRetention:'discard'
 });
 if(text)body.set('Body',text);
 if(media){body.set('MediaUrl',outboundMediaUrl(requestId,media.proof));body.set('ValidityPeriod','60');}

 const auth='Basic '+Buffer.from(`${key}:${secret}`).toString('base64');

 const r=await fetch(
  `https://api.twilio.com/2010-04-01/Accounts/${account}/Messages.json`,
  {
   method:'POST',
   headers:{
    Authorization:auth,
    'Content-Type':'application/x-www-form-urlencoded'
   },
   body,
   redirect:'error',
   cache:'no-store',
   signal:AbortSignal.timeout(12000)
  }
 );

 const data=media?await boundedBytes(new Response(r.body,{headers:r.headers}),16384).then(b=>JSON.parse(b.toString())).catch(()=>null):await r.json().catch(()=>null);
 if(media&&!r.ok&&!data?.sid&&data?.status===r.status){
  if(r.status===429&&data.code===20429)throw new DefiniteMediaRejection('rate_limited');
  if((r.status===401||r.status===403)&&data.code===20003)throw new DefiniteMediaRejection('rejected');
 }
 if(!r.ok)
  throw Error(`Twilio rejected free-form dispatch (HTTP ${r.status}).`);

 const msid=String(data?.sid??'');
 const status=String(data?.status??'');

 if(!/^(SM|MM)[0-9a-fA-F]{32}$/.test(msid)||
    !['accepted','queued','sending','sent','delivered','read'].includes(status))
  throw Error('Unexpected Twilio dispatch response.');

 return {messageSid:msid,status};
}
