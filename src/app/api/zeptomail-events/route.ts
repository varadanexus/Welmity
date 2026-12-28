import {createHmac,timingSafeEqual} from 'node:crypto';
import {transaction} from '../../../lib/admin/db';
import {service} from '../../../lib/server/outbound-worker';
import {recordEvent} from '../../../lib/server/outbound-events';
import {zeptoConfig} from '../../../lib/server/zepto-config';
import {digest} from '../../../lib/server/outbound-provider';
export function GET(){return new Response(null,{status:200})}
function outcome(name:unknown){
 if(typeof name!=='string')return;
 switch(name.toLowerCase().replace(/[ _]/g,'')){
  case 'hardbounce':return 'bounce' as const;
  case 'softbounce':return 'softbounce' as const;
  case 'delivered':case 'emaildelivered':return 'delivered' as const;
  case 'fblcomplaint':case 'feedbackloop':return 'complaint' as const;
 }
}
// Registration checks reachability before the Agent signing key is configured.
// Accept only an empty probe, never an unsigned event or a failed signature.
async function registrationProbe(request:Request){
 const reader=request.body?.getReader();
 if(!reader)return true;
 let body='';
 for(;;){
  const {done,value}=await reader.read();
  if(done)return /^[ \t\r\n]*(?:\{[ \t\r\n]*\})?[ \t\r\n]*$/.test(body);
  if(body.length+value.length>64){await reader.cancel();return false}
  body+=Buffer.from(value).toString('latin1');
 }
}
export async function POST(request:Request){
 if(!request.headers.has('producer-signature')){
  const probe=await registrationProbe(request).catch(()=>false);
  return new Response(null,{status:probe?200:403});
 }
 return signedDelivery(request);
}
async function signedDelivery(request:Request){
 const {secret:key,agent}=zeptoConfig();
 const deny=()=>new Response(null,{status:403});
 if(!key||key.length<24||!agent||Number(request.headers.get('content-length'))>524288)return deny();
 const fields=new Map((request.headers.get('producer-signature')||'').split(';').map(x=>[x.slice(0,x.indexOf('=')).trim(),x.slice(x.indexOf('=')+1)] as const));
 if(fields.size!==3||request.headers.get('producer-signature')?.split(';').length!==3)return deny();
 const ts=fields.get('ts')||'';
 if(fields.get('s-algorithm')!=='HmacSHA256'||!/^\d{13}$/.test(ts)||Math.abs(Date.now()-Number(ts))>300000)return deny();
 const bytes=Buffer.from(await request.arrayBuffer());if(bytes.length>524288)return deny();
 let payload;
 try{
  const encoded=decodeURIComponent(fields.get('s')||'');
  const mac=createHmac('sha256',key).update(bytes).digest(),sig=Buffer.from(encoded,'base64');
  if(sig.toString('base64')!==encoded)return deny();
  if(sig.length!==mac.length||!timingSafeEqual(sig,mac))return deny();
  payload=JSON.parse(bytes.toString('utf8'));
 }catch{return deny()}
 if(payload?.mailagent_key!==agent||typeof payload.webhook_request_id!=='string'||!payload.webhook_request_id)return deny();
 const names=Array.isArray(payload.event_name)?payload.event_name:[payload.event_name];
 const events=Array.isArray(payload.event_message)?payload.event_message:[payload.event_message];
 if(events.length>100)return deny();
 await transaction(async c=>{
  await service(c);
  // The timestamp is outside the signed body. Deduplicate the signed request ID durably.
  const receipt=digest(JSON.stringify(['zepto-hook',agent,payload.webhook_request_id]));
  if(!(await c.query(`insert into welmity_admin.om_event(id,kind) values($1,'zepto_receipt') on conflict do nothing`,[receipt])).rowCount)return;
  for(const msg of events){
   const id=msg?.email_info?.client_reference;if(typeof id!=='string'||! /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)||typeof msg.request_id!=='string'||!msg.request_id)continue;
   const details=Array.isArray(msg.event_data)?msg.event_data:[msg.event_data];
   for(const detail of details){
    const kind=outcome(detail?.object)??(names.length===1?outcome(names[0]):undefined);
    if(kind)await recordEvent(c,'zepto',id,kind,msg.request_id);
   }
  }
 });return new Response(null,{status:200});
}