import {createHmac,timingSafeEqual} from 'node:crypto';
import {indexKey} from '../../../lib/server/indexnow-config';
import {deliver} from '../../../lib/server/indexnow';

export const runtime='nodejs';
const reply=(status:number)=>new Response(null,{status,headers:{'Cache-Control':'no-store','X-Robots-Tag':'noindex'}});
export async function POST(request:Request){
 const key=indexKey(request),secret=process.env.WELMITY_SEARCH_SIGNAL;
 const nonce=request.headers.get('x-search-wake');
 const time=request.headers.get('x-search-time')??'',sig=request.headers.get('x-search-signature')??'';
 if(!key||!secret||secret===key||!/^[a-f0-9]{64}$/.test(secret)||!/^[a-f0-9]{64}$/.test(sig)||
   !/^\d{13}$/.test(time)||Math.abs(Date.now()-Number(time))>90000||
   !nonce||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(nonce)||
   new URL(request.url).search||Number(request.headers.get('content-length')??0)!==0)return reply(404);
 const build=process.env.WELMITY_OUTBOUND_BUILD!;
 const message=`publication:v2:${build}:${nonce}:${time}`;
 if(!timingSafeEqual(Buffer.from(sig,'hex'),createHmac('sha256',secret).update(message).digest()))return reply(404);
 try{
  await deliver(nonce,key,build,time);
  return reply(204);
 }catch{return reply(503)}
}