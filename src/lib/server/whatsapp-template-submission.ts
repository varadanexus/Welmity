import {isDeepStrictEqual} from 'node:util';
import type {PoolClient} from 'pg';
import {content,type Draft} from '../admin/whatsapp-template-builder';
import {catalogueIdentity} from './whatsapp-content-api';
import {contentSid} from './whatsapp-operational-template-probe';
import {getMetadata,whatsappProviderProbeConfigured} from './whatsapp-provider-probe';
if(typeof window!=='undefined')throw Error('Server only');
const base='https://content.twilio.com/v1/Content';
const infrastructure=()=>process.env.WELMITY_WHATSAPP_TEMPLATE_WRITES_ENABLED==='true'&&whatsappProviderProbeConfigured();
export async function templateControl(c:PoolClient){
 const {rows}=await c.query(`select revision,template_creation_enabled as application
  from welmity_admin.whatsapp_live_release_control where singleton`);
 const row=rows[0];
 if(rows.length!==1||!Number.isSafeInteger(row.revision)||row.revision<0||typeof row.application!=='boolean')return null;
 return {revision:row.revision as number,application:row.application as boolean,infrastructure:infrastructure()};
}
export async function templateManagement(c:PoolClient){
 const control=await templateControl(c);
 if(!control)return null;
 const history=(await c.query(`select e.id::text,u.display_name as actor,e.recorded_at as at,e.revision,
  e.previous_value as previous,e.new_value as value,e.outcome
  from welmity_admin.whatsapp_live_configuration_events e join welmity_admin.users u on u.id=e.actor_id
  where e.setting='template_creation_enabled' order by e.id desc limit 10`)).rows;
 return {...control,history};
}
function authorization(){
 const {WELMITY_TWILIO_API_KEY_SID:key,WELMITY_TWILIO_API_KEY_SECRET:secret}=process.env;
 return 'Basic '+Buffer.from(`${key!.trim()}:${secret!.trim()}`).toString('base64');
}
async function read(sid:string,approval=false){
 const identity=catalogueIdentity();
 if(!whatsappProviderProbeConfigured()||!contentSid(sid))return null;
 const r=await getMetadata(`${base}/${sid}${approval?'/ApprovalRequests':''}`,authorization(),fetch,{max:1048576,complete:true});
 return r.ok&&contentSid(r.value.sid)===sid&&String(r.value.account_sid).toLowerCase()===identity.account?r.value:null;
}
export async function verifyBinding(){return !!await read(catalogueIdentity().otp,true)}
function matches(d:Draft,obj:Record<string,unknown>){
 const expected=content(d.form,d.id);
 return obj.friendly_name===expected.friendly_name&&obj.language===expected.language&&
  isDeepStrictEqual(obj.types,expected.types)&&isDeepStrictEqual(obj.variables??{},expected.variables);
}
// Never bind content on friendly name alone. Verify exact reviewed components on recovery.
export async function inspectSubmission(d:Draft,sid:string){
 if(sid===catalogueIdentity().otp)return null;
 const obj=await read(sid);
 if(!obj||!matches(d,obj))return null;
 const result=await read(sid,true);
 if(!result)return null;
 if(result.whatsapp===null)return 'unsubmitted';
 const wa=result.whatsapp as Record<string,unknown>|undefined;
 return wa&&wa.name===d.form.name&&typeof wa.status==='string'&&
  ['approved','received','pending','paused','disabled','rejected'].includes(wa.status.toLowerCase())&&
  ['UTILITY','MARKETING'].includes(String(wa.category).toUpperCase())?'submitted':null;
}
type Result={outcome:'created'|'accepted'|'refused'|'rate_limited'|'uncertain';sid?:string};
// No automatic retries, redirects or browser-supplied endpoint, SID or provider JSON.
export async function providerWrite(d:Draft,authorize:()=>Promise<boolean>):Promise<Result>{
 const sid=d.sid,identity=catalogueIdentity();
 if(!await authorize()||!infrastructure()||(sid&&(!contentSid(sid)||sid===identity.otp)))return {outcome:'refused'};
 const url=sid?`${base}/${sid}/ApprovalRequests/WhatsApp`:base;
 const payload=sid?{name:d.form.name,category:d.form.category}:content(d.form,d.id);
 try{
  const r=await fetch(url,{method:'POST',headers:{Authorization:authorization(),'Content-Type':'application/json',Accept:'application/json'},
   body:JSON.stringify(payload),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(6000)});
  if(![200,201].includes(r.status)||!r.body||r.headers.has('content-range')){
   await r.body?.cancel();
   return {outcome:r.status===429?'rate_limited':[400,401,403,422].includes(r.status)?'refused':'uncertain'};
  }
  const reader=r.body.getReader(),chunks:Uint8Array[]=[];let bytes=0;
  while(true){const part=await reader.read();if(part.done)break;
   bytes+=part.value.byteLength;if(bytes>262144){await reader.cancel();return {outcome:'uncertain'}}chunks.push(part.value)}
  const obj=JSON.parse(Buffer.concat(chunks).toString()) as Record<string,unknown>;
  if(!sid){
   const next=contentSid(obj.sid);
   if(next&&next!==identity.otp&&String(obj.account_sid).toLowerCase()===identity.account&&matches(d,obj))return {outcome:'created',sid:next};
  }else if(obj.name===d.form.name&&['UTILITY','MARKETING'].includes(String(obj.category).toUpperCase())&&
    ['received','pending','approved','rejected','paused','disabled'].includes(String(obj.status).toLowerCase())&&
    (!obj.sid||contentSid(obj.sid)===sid)&&(!obj.account_sid||String(obj.account_sid).toLowerCase()===identity.account))return {outcome:'accepted'};
 }catch{/* Provider might have accepted the request. Never log a body or retry here. */}
 return {outcome:'uncertain'};
}