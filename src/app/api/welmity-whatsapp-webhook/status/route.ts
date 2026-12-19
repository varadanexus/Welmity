import {NextRequest,NextResponse} from 'next/server';
import {transaction} from '../../../../lib/admin/db';
import {parseStatusCallback} from '../../../../lib/server/whatsapp-live-callback-security';
import {livePhoneDigest} from '../../../../lib/admin/whatsapp-live-recipient-crypto';

export const runtime='nodejs';
export const dynamic='force-dynamic';
const xml=(status=200)=>new NextResponse('<?xml version="1.0" encoding="UTF-8"?><Response></Response>',{status,headers:{'Content-Type':'text/xml','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
export async function GET(){return new Response(null,{status:404});}
export async function POST(r:NextRequest){
 try{
  if(r.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/x-www-form-urlencoded')return xml(415);
  const contentLength=r.headers.get('content-length');
  if(contentLength!==null&&(!/^\d+$/.test(contentLength)||Number(contentLength)>12000))return xml(413);
  const reader=r.body?.getReader();if(!reader)return xml(400);
  const decoder=new TextDecoder('utf-8',{fatal:true});let raw='',size=0;
  while(true){const chunk=await reader.read();if(chunk.done)break;size+=chunk.value.byteLength;if(size>12000){await reader.cancel();return xml(413);}raw+=decoder.decode(chunk.value,{stream:true});}
  raw+=decoder.decode();
  const parsed=parseStatusCallback(new URL(r.url).search,raw,r.headers.get('x-twilio-signature'));
  if(!parsed.ok)return xml(parsed.status);
  const {sid,status,digest,binding}=parsed.value;
  await transaction(async c=>{
   if(binding){
    await c.query('select welmity_admin.whatsapp_live_correlate_status($1,$2,$3,$4,$5,$6)',[binding.requestId,binding.proofDigest,livePhoneDigest(binding.phone),sid,status,digest]);
   }else{
    await c.query('select welmity_admin.whatsapp_live_process_legacy_status($1,$2,$3)',[sid,digest,status]);
   }
  });
  return xml(200);
 }catch(e){
  const code=e&&typeof e==='object'&&'code' in e?e.code:null;
  return xml(code==='PWS01'?403:code==='42501'?403:503);
 }
}
