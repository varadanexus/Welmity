import {NextRequest,NextResponse} from 'next/server';
import {transaction} from '../../../../lib/admin/db';
import {liveCallbackConfigured,validateTwilioFormSignature,eventDigest} from '../../../../lib/server/whatsapp-live-callback-security';

export const runtime='nodejs';
export const dynamic='force-dynamic';

const xml=(status=200)=>new NextResponse('<?xml version="1.0" encoding="UTF-8"?><Response></Response>',{status,headers:{'Content-Type':'text/xml','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
export async function GET(){return new Response(null,{status:404});}

export async function POST(r:NextRequest){
 try{
  if(!liveCallbackConfigured())return new Response(null,{status:404});
  if(!r.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded'))return xml(415);
  const raw=await r.text();if(raw.length>12000)return xml(413);
  const p=new URLSearchParams(raw);
  const url=`${process.env.WELMITY_WHATSAPP_PUBLIC_ORIGIN}/api/welmity-whatsapp-webhook/status`;
  if(!validateTwilioFormSignature(url,p,r.headers.get('x-twilio-signature')??''))return xml(403);
  const sid=p.get('MessageSid')??'',status=(p.get('MessageStatus')??'').toLowerCase();
  if(!/^(SM|MM)[0-9a-fA-F]{32}$/.test(sid)||!['accepted','queued','sending','sent','delivered','read','failed','undelivered'].includes(status))return xml(400);
  const digest=eventDigest('status',p);
  await transaction(async c=>{
   await c.query('select welmity_admin.whatsapp_live_ingest_status($1,$2,$3,$4,$5)',[sid,status,digest,'',0]);
   await c.query('select welmity_admin.whatsapp_live_status_apply($1,$2)',[sid,status]);
  });
  return xml(200);
 }catch{return xml(503)}
}
