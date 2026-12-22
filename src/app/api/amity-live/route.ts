import {NextResponse} from 'next/server';
import {publicOriginAllowed} from '../../../lib/amity-production';
import {validateLiveEvent,validateLiveEnquiry} from '../../../lib/amity-live';
import {readLiveFlags,recordLiveEvent,createLiveEnquiry} from '../../../lib/admin/amity-live-db';
import {transaction} from '../../../lib/admin/db';
import {createWebsiteEnquiry} from '../../../lib/admin/amity-live-db';
import {validateWebsite} from '../../../lib/website-intake';
const websiteEnabled=()=>process.env.WELMITY_PUBLIC_INTAKE==='true';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const reply=(data:object,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow'}});
const chatEnabled=()=>process.env.WELMITY_AMITY_MESSAGING==='true';
const production=()=>process.env.NODE_ENV==='production'&&process.env.AMITY_MANAGED_POLICY==='true';
let minute=0,events=0,intake=0;
function rate(kind:'event'|'enquiry'){const now=Math.floor(Date.now()/60000);if(minute!==now){minute=now;events=intake=0;}return kind==='event'?++events<=120:++intake<=12;}
async function boundedJson(request:Request):Promise<unknown>{
 if(request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json')throw Error();
 const reader=request.body?.getReader();if(!reader)throw Error();
 let raw='',n=0;const decoder=new TextDecoder('utf-8',{fatal:true});
 try{
  for(;;){const {done,value}=await reader.read();if(done)break;
   n+=value.byteLength;if(n>(websiteEnabled()?16384:2048)){await reader.cancel();throw Error();}
   raw+=decoder.decode(value,{stream:true});
  }
  const parsed=JSON.parse(raw+decoder.decode());
  if(n>2048&&parsed?.kind!=='website')throw Error();
  return parsed;
 }finally{reader.releaseLock();}
}
export async function GET(){const f=production()?await readLiveFlags():null;return reply({activity:f?.activity===true,enquiries:f?.enquiries===true,chatEnquiries:chatEnabled()&&f?.enquiries===true&&f.master===true,website:websiteEnabled()&&f?.enquiries===true});}
export async function POST(request:Request){
 if(!production()||!publicOriginAllowed(request))return reply({error:'Unavailable.'},404);
 let value:unknown;try{value=await boundedJson(request);}catch{return reply({error:'Invalid request.'},400);}
 if(!value||typeof value!=='object'||Array.isArray(value))return reply({error:'Invalid request.'},400);
 const {kind,...body}=value as Record<string,unknown>;
 if(body.source==='chat'&&!chatEnabled())return reply({error:'Unavailable.'},404);
 if(kind==='website'){
  if(!websiteEnabled())return reply({error:'Unavailable.'},503);
  const request=validateWebsite(body);
  if(!request)return reply({error:'Check your details and consent.'},400);
  if(!rate('enquiry'))return reply({error:'Please try later.'},429);
  try{
   const saved=await transaction(c=>createWebsiteEnquiry(c,request));
   if('reference' in saved&&/^WEL-ENQ-\d{4}-\d+$/.test(saved.reference))return reply(saved);
   return reply({error:'Unable to confirm your request.'},'reason' in saved&&saved.reason==='limit'?429:503);
  }catch{return reply({error:'Unable to confirm your request.'},503);}
 }
 if(kind==='event'){const p=validateLiveEvent(body);if(!p)return reply({error:'Invalid event.'},400);if(!rate('event'))return reply({ok:false},429);await recordLiveEvent(p);return reply({ok:true});}
 if(kind!=='enquiry')return reply({error:'Invalid request.'},400);
 const p=validateLiveEnquiry(body);if(!p)return reply({error:'Check your contact details and consent.'},400);
 if(!rate('enquiry'))return reply({error:'Unable to accept the request right now. Please try later.'},429);
 try{const result=await transaction(c=>createLiveEnquiry(c,p));if('reference' in result)return reply(result);return reply({error:result.reason==='disabled'?'Callback requests are not currently available.':'Unable to accept the request right now. Please try later.'},result.reason==='disabled'?503:429);}catch{return reply({error:'Unable to confirm the request. Please try again.'},503);}
}
