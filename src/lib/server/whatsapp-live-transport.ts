import {Buffer} from 'node:buffer';

function env(name:string){const v=process.env[name]?.trim();if(!v)throw Error(`Missing configuration: ${name}`);return v;}
function sid(name:string,prefix:string){const v=env(name);if(!new RegExp(`^${prefix}[a-fA-F0-9]{32}$`).test(v))throw Error(`Invalid configuration: ${name}`);return v;}
export async function sendLiveOperationalTemplate(to:string,contentSid:string){
 if(process.env.WELMITY_WHATSAPP_ENABLED!=='true')throw Error('WhatsApp delivery disabled.');
 if(!/^\+[1-9]\d{7,14}$/.test(to))throw Error('Invalid recipient.');
 if(!/^HX[0-9a-fA-F]{32}$/.test(contentSid))throw Error('Invalid Content SID.');
 const account=sid('WELMITY_TWILIO_ACCOUNT_SID','AC');
 const key=sid('WELMITY_TWILIO_API_KEY_SID','SK');
 const secret=env('WELMITY_TWILIO_API_KEY_SECRET');
 const from=env('WELMITY_WHATSAPP_FROM');
 const origin=env('WELMITY_WHATSAPP_PUBLIC_ORIGIN');
 if(!/^whatsapp:\+[1-9]\d{7,14}$/.test(from))throw Error('Invalid sender.');
 const body=new URLSearchParams({
   From:from,To:`whatsapp:${to}`,ContentSid:contentSid,
   StatusCallback:`${origin}/api/welmity-whatsapp-webhook/status`,
   ContentRetention:'discard'
 });
 const auth='Basic '+Buffer.from(`${key}:${secret}`).toString('base64');
 const r=await fetch(`https://api.twilio.com/2010-04-01/Accounts/${account}/Messages.json`,{
   method:'POST',headers:{Authorization:auth,'Content-Type':'application/x-www-form-urlencoded'},
   body,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(12000)
 });
 const data=await r.json().catch(()=>null);
 if(!r.ok)throw Error(`Twilio rejected live dispatch (HTTP ${r.status}).`);
 const msid=String(data?.sid??''),status=String(data?.status??'');
 if(!/^(SM|MM)[0-9a-fA-F]{32}$/.test(msid)||!['accepted','queued','sending','sent','delivered','read'].includes(status))
   throw Error('Unexpected Twilio dispatch response.');
 return {messageSid:msid,status};
}
