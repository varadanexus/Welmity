import {verifyLiveInboundTimestamp} from '../../../lib/server/whatsapp-live-inbound-verification';
import {sealInboxText} from '../../../lib/server/whatsapp-live-inbox-crypto';
import {livePhoneDigest,liveRecipientKeyFingerprint,sealLivePhone} from '../../../lib/admin/whatsapp-live-recipient-crypto';
import {transaction} from '../../../lib/admin/db';
import {eventDigest,liveCallbackConfigured,senderDigest,validateTwilioFormSignature} from '../../../lib/server/whatsapp-live-callback-security';

export const runtime='nodejs';

function closed(status=404){
 return new Response(null,{status,headers:{'Cache-Control':'no-store, private','X-Robots-Tag':'noindex, nofollow'}});
}
function canonicalUrl(req:Request){
 const origin=process.env.WELMITY_WHATSAPP_PUBLIC_ORIGIN?.trim();
 if(!origin)return null;
 const incoming=new URL(req.url);
 const expected=new URL('/api/welmity-whatsapp-webhook',origin);
 if(incoming.pathname!==expected.pathname||incoming.search)return null;
 return expected.href;
}
async function form(req:Request){
 const ct=req.headers.get('content-type')||'';
 if(!ct.toLowerCase().startsWith('application/x-www-form-urlencoded'))return null;
 const length=Number(req.headers.get('content-length')||'0');
 if(!Number.isFinite(length)||length<0||length>32768)return null;
 const raw=await req.text();
 if(raw.length>32768)return null;
 return new URLSearchParams(raw);
}
export function GET(){return closed();}
export async function POST(req:Request){
 if(!liveCallbackConfigured())return closed();
 const url=canonicalUrl(req);if(!url)return closed(400);
 const body=await form(req);if(!body)return closed(415);
 if(!validateTwilioFormSignature(url,body,req.headers.get('x-twilio-signature')))return closed(403);

 const sid=body.get('MessageSid')||'';
 const from=body.get('From')||'';
 const to=body.get('To')||'';
 const n=Number(body.get('NumMedia')||'0');
 if(!/^(SM|MM)[0-9A-Fa-f]{32}$/.test(sid)||!/^whatsapp:\+[1-9]\d{7,14}$/.test(from)||
    to!==process.env.WELMITY_WHATSAPP_FROM?.trim()||!Number.isSafeInteger(n)||n<0||n>10)return closed(400);

 const captureUnknown=process.env.WELMITY_WHATSAPP_INBOX_CAPTURE==='true' &&
  process.env.WELMITY_WHATSAPP_UNKNOWN_CAPTURE==='true';
 if(captureUnknown){
  const account=process.env.WELMITY_TWILIO_ACCOUNT_SID?.trim()??'';
  const names=[...body.keys()];
  if(!/^AC[0-9a-fA-F]{32}$/.test(account)||body.get('AccountSid')!==account||
    new Set(names).size!==names.length)return closed(400);
 }

 const phone=from.slice('whatsapp:'.length);
 const digest=eventDigest('inbound',body);
 const blind=senderDigest(phone);

 try{
  const stored=await transaction(async c=>{
   if(process.env.WELMITY_WHATSAPP_INBOX_CAPTURE==='true'){
    const text=body.get('Body')||'';
    const sealed=n===0 && text && Buffer.byteLength(text,'utf8')<=16384 ? sealInboxText(sid,text):null;
    const ingestion=captureUnknown
     ? await c.query('select welmity_admin.whatsapp_live_ingest_unknown($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) as outcome',
       [sid,digest,blind,phone.slice(-4),n,livePhoneDigest(phone),liveRecipientKeyFingerprint(),sealLivePhone(phone),sealed?.ciphertext??null,sealed?.fingerprint??null])
     : await c.query('select welmity_admin.whatsapp_live_ingest_inbox($1,$2,$3,$4,$5,$6,$7,$8,$9) as outcome',
       [sid,digest,blind,phone.slice(-4),n,livePhoneDigest(phone),liveRecipientKeyFingerprint(),sealed?.ciphertext??null,sealed?.fingerprint??null]);

    return ingestion.rows[0]?.outcome==='stored';
   }
   await c.query('select welmity_admin.whatsapp_live_ingest_inbound($1,$2,$3,$4,$5)',[
    sid,digest,blind,phone.slice(-4),n
   ]);

  });

  if(stored===true){
   const verified=await verifyLiveInboundTimestamp(sid,from,to);
   if(verified){
    try{
     await transaction(async c=>{
      await c.query(
       'select welmity_admin.whatsapp_live_verify_inbound($1,$2,$3,$4)',
       [sid,livePhoneDigest(phone),liveRecipientKeyFingerprint(),verified]
      );
     });
    }catch{
     // Keep stored message; do not authorize an unverified service window.
    }
   }
  }
 }catch{return closed(503)}

 return new Response('<?xml version="1.0" encoding="UTF-8"?><Response></Response>',{
  status:200,headers:{'Content-Type':'text/xml; charset=utf-8','Cache-Control':'no-store, private','X-Robots-Tag':'noindex, nofollow'}
 });
}
