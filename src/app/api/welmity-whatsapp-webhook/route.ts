import {mediaDescriptors} from '../../../lib/server/whatsapp-attachment-crypto';
import {verifyLiveInboundTimestamp} from '../../../lib/server/whatsapp-live-inbound-verification';
import {sealInboxText} from '../../../lib/server/whatsapp-live-inbox-crypto';
import {sealContactField} from '../../../lib/server/whatsapp-customer-profile-crypto';
import {livePhoneDigest,liveRecipientKeyFingerprint,sealLivePhone} from '../../../lib/admin/whatsapp-live-recipient-crypto';
import {transaction} from '../../../lib/admin/db';
import {eventDigest,liveCallbackConfigured,readTwilioFormRequest,senderDigest,twilioAccountMatches,validateTwilioFormSignature} from '../../../lib/server/whatsapp-live-callback-security';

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
export function GET(){return closed();}
export async function POST(req:Request){
 if(!liveCallbackConfigured())return closed();
 const url=canonicalUrl(req);if(!url)return closed(400);
 const parsed=await readTwilioFormRequest(req);if(!parsed.ok)return closed(parsed.status);
 const body=parsed.params;
 if(!validateTwilioFormSignature(url,body,req.headers.get('x-twilio-signature')))return closed(403);
 if(!twilioAccountMatches(body))return closed(403);

 const sid=body.get('MessageSid')||'';
 const from=body.get('From')||'';
 const to=body.get('To')||'';
 const n=Number(body.get('NumMedia')||'0');
 if(!/^(SM|MM)[0-9A-Fa-f]{32}$/.test(sid)||!/^whatsapp:\+[1-9]\d{7,14}$/.test(from)||
    to!==process.env.WELMITY_WHATSAPP_FROM?.trim()||!Number.isSafeInteger(n)||n<0||n>10)return closed(400);

 const media=process.env.WELMITY_WHATSAPP_ATTACHMENTS_ENABLED==='true' && process.env.WELMITY_GDRIVE_ENABLED==='true' ? mediaDescriptors(body,sid,body.get('AccountSid')??'',n):[];
 const captureUnknown=process.env.WELMITY_WHATSAPP_INBOX_CAPTURE==='true' &&
  process.env.WELMITY_WHATSAPP_UNKNOWN_CAPTURE==='true';

 const phone=from.slice('whatsapp:'.length);
 const digest=eventDigest('inbound',body);
 const blind=senderDigest(phone);

 try{
  // Independent of inbox admission, capture and attachment processing. Never reply.
  if(['STOP','UNSUBSCRIBE','OPT OUT'].includes((body.get('Body')??'').trim().replace(/\s+/g,' ').toUpperCase())){
   await transaction(async c=>{await c.query('select welmity_admin.wa_inbound_stop($1,$2)',[livePhoneDigest(phone),sid])});
  }
  const stored=await transaction(async c=>{
    // Preserve lock order with unknown-contact ingestion and review.
    if(captureUnknown)await c.query('select pg_advisory_xact_lock(28412,0)');
    const admission=(await c.query('select welmity_admin.whatsapp_live_inbound_admit($1) as admission',[sid])).rows[0]?.admission;
    if(admission==='paused')return 'paused';
    if(admission!=='media'&&admission!=='text')throw Error('Inbound admission unavailable');
   if(process.env.WELMITY_WHATSAPP_INBOX_CAPTURE==='true'){
    const text=body.get('Body')||'';
    const sealed=text&&Buffer.byteLength(text,'utf8')<=16384?sealInboxText(sid,text):
      media.length&&admission==='media'?sealInboxText(sid,'Attachment received'):null;
    const ingestion=captureUnknown
     ? await c.query('select welmity_admin.whatsapp_live_ingest_unknown($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) as outcome',
       [sid,digest,blind,phone.slice(-4),n,livePhoneDigest(phone),liveRecipientKeyFingerprint(),sealLivePhone(phone),sealed?.ciphertext??null,sealed?.fingerprint??null])
     : await c.query('select welmity_admin.whatsapp_live_ingest_inbox($1,$2,$3,$4,$5,$6,$7,$8,$9) as outcome',
       [sid,digest,blind,phone.slice(-4),n,livePhoneDigest(phone),liveRecipientKeyFingerprint(),sealed?.ciphertext??null,sealed?.fingerprint??null]);

    const original=body.get('OriginalRepliedMessageSid');
    if(original&&/^(SM|MM)[0-9a-f]{32}$/i.test(original))
     await c.query('select welmity_admin.wa_inbound_context($1,$2,$3)',[sid,digest,original]);
    const hint=body.get('ProfileName')?.trim();
    if(ingestion.rows[0]?.outcome==='unknown_stored'&&hint&&hint.length<=100&&!/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(hint)){
     const index=livePhoneDigest(phone);
     await c.query('select welmity_admin.whatsapp_unknown_hint($1,$2,$3)',[sid,index,sealContactField('provider/'+index,hint)]);
    }
    return ingestion.rows[0]?.outcome;
   }
   await c.query('select welmity_admin.whatsapp_live_ingest_inbound($1,$2,$3,$4,$5)',[
    sid,digest,blind,phone.slice(-4),n
   ]);

  });

  if(stored==='stored'||stored==='verification_retry'||stored==='unknown_stored'){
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

  if(media.length&&['stored','verification_retry','unknown_stored','duplicate'].includes(stored)){
   // The signed message has already committed. A queue failure can trigger an
   // exact webhook retry without rolling back or reinserting the caption.
   const attachmentIds=await transaction(async c=>{
     if((await c.query('select welmity_admin.whatsapp_live_inbound_admit($1,true) as admission',[sid])).rows[0]?.admission!=='media')return [];
    const ids:string[]=[];
    for(const item of media){
     const row=(await c.query('select welmity_admin.whatsapp_attachment_enqueue($1,$2,$3,$4) as id',[sid,digest,item.sid,item.mime])).rows[0];
     if(typeof row?.id==='string')ids.push(row.id);
    }
    return ids;
   });
   if(attachmentIds.length){
    // Durable DB queue survives interruption; each worker is independent.
    const {after}=await import('next/server');
    const {storeAttachment}=await import('../../../lib/server/whatsapp-attachment-storage');
    after(async()=>{for(const id of attachmentIds)await storeAttachment(id).catch(()=>{});});
   }
  }
 }catch{return closed(503)}
 return new Response('<?xml version="1.0" encoding="UTF-8"?><Response></Response>',{
  status:200,headers:{'Content-Type':'text/xml; charset=utf-8','Cache-Control':'no-store, private','X-Robots-Tag':'noindex, nofollow'}
 });
}
