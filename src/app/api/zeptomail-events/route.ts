import {createHmac,timingSafeEqual} from 'node:crypto';
import {transaction} from '../../../lib/admin/db';
import {service} from '../../../lib/server/outbound-worker';
import {recordEvent} from '../../../lib/server/outbound-events';
export async function POST(request:Request){
 const key=process.env.WELMITY_ZEPTO_WEBHOOK_KEY,agent=process.env.WELMITY_ZEPTO_AGENT;
 const deny=()=>new Response(null,{status:403});
 if(!key||key.length<24||!agent||Number(request.headers.get('content-length'))>524288)return deny();
 const fields=new Map((request.headers.get('producer-signature')||'').split(';').map(x=>[x.slice(0,x.indexOf('=')).trim(),x.slice(x.indexOf('=')+1)] as const));
 const ts=fields.get('ts')||'';
 if(fields.get('s-algorithm')!=='HmacSHA256'||!/^\d{13}$/.test(ts)||Math.abs(Date.now()-Number(ts))>300000)return deny();
 const bytes=Buffer.from(await request.arrayBuffer());if(bytes.length>524288)return deny();
 let payload;
 try{
  const mac=createHmac('sha256',key).update(bytes).digest(),sig=Buffer.from(decodeURIComponent(fields.get('s')||''),'base64');
  if(sig.length!==mac.length||!timingSafeEqual(sig,mac))return deny();
  payload=JSON.parse(bytes.toString('utf8'));
 }catch{return deny()}
 if(payload?.mailagent_key!==agent)return deny();
 const events=Array.isArray(payload.event_message)?payload.event_message:[payload.event_message];
 if(events.length>100)return deny();
 await transaction(async c=>{
  await service(c);
  for(const msg of events){
   const id=msg?.email_info?.client_reference;if(typeof id!=='string'||! /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id))continue;
   const event=String(payload.event_name).toLowerCase();
   const kind=/bounce/.test(event)?'bounce':/feedback|complaint|fbl/.test(event)?'complaint':/fail|undeliver/.test(event)?'failed':/deliver/.test(event)?'delivered':null;
   if(kind)await recordEvent(c,'zepto',id,kind,typeof msg.request_id==='string'?msg.request_id:undefined);
  }
 });return new Response(null,{status:200});
}