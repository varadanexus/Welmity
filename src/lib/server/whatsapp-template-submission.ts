import {isDeepStrictEqual} from 'node:util';
import type {PoolClient} from 'pg';
import {content,type Draft,type Diagnostic} from '../admin/whatsapp-template-builder';
import {catalogueIdentity} from './whatsapp-content-api';
import {contentSid} from './whatsapp-operational-template-probe';
import {getMetadata,whatsappProviderProbeConfigured} from './whatsapp-provider-probe';
if(typeof window!=='undefined')throw Error('Server only');
const base='https://content.twilio.com/v1/Content';
const infrastructure=()=>process.env.WELMITY_WHATSAPP_TEMPLATE_WRITES_ENABLED==='true'&&whatsappProviderProbeConfigured();
export const staffTemplateInfrastructure=infrastructure;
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
export async function read(sid:string,approval=false){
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
function approvalState(wa:unknown,d:Draft){
 if(!wa||typeof wa!=='object'||Array.isArray(wa))return null;
 const a=wa as Record<string,unknown>;
 const status=typeof a.status==='string'?a.status.toLowerCase():'';
 if(status==='unsubmitted')return [a.name,a.category,a.content_type,a.rejection_reason].every(x=>x==null||x==='')&&
  (!a.type||a.type==='whatsapp')?'unsubmitted':null;
 return a.name===d.form.name&&(!a.type||a.type==='whatsapp')&&(!a.content_type||a.content_type===d.form.kind)&&
  typeof a.category==='string'&&['UTILITY','MARKETING'].includes(a.category.toUpperCase())&&
  ['approved','received','pending','paused','disabled','rejected','suspended'].includes(status)?status:null;
}
// Never bind content on friendly name alone. Verify exact reviewed components on recovery.
export async function inspectSubmission(d:Draft,sid:string){
 if(sid===catalogueIdentity().otp)return null;
 const obj=await read(sid);
 if(!obj||!matches(d,obj))return null;
 const result=await read(sid,true);
 if(!result)return null;
 // Missing/null/empty metadata is not affirmative evidence that a retry is safe.
 return approvalState(result.whatsapp,d);
}
type Result={outcome:'created'|'accepted'|'refused'|'rate_limited'|'uncertain';sid?:string;diagnostic?:Diagnostic};
async function boundedObject(r:Response){
 const max=r.ok?262144:16384;
 if(!r.body||r.headers.has('content-range')||Number(r.headers.get('content-length'))>max){await r.body?.cancel();return null}
 const reader=r.body.getReader(),chunks:Uint8Array[]=[];let bytes=0;
 while(true){const part=await reader.read();if(part.done)break;
  bytes+=part.value.byteLength;if(bytes>max){await reader.cancel();return null}chunks.push(part.value)}
 try{
  const obj:unknown=JSON.parse(Buffer.concat(chunks).toString());
  return obj&&typeof obj==='object'&&!Array.isArray(obj)?obj as Record<string,unknown>:null;
 }catch{return null}
}
// No automatic retries, redirects or browser-supplied endpoint, SID or provider JSON.
export async function providerWrite(d:Draft,authorize:()=>Promise<boolean>):Promise<Result>{
 const sid=d.sid,identity=catalogueIdentity();
 const diagnostic:Diagnostic={stage:sid?'approval':'content',kind:'unexpected'};
 const fail=(kind:Diagnostic['kind'],outcome:Result['outcome']='uncertain'):Result=>({outcome,diagnostic:{...diagnostic,kind}});
 if(!await authorize()||!infrastructure()||(sid&&(!contentSid(sid)||sid===identity.otp)))return fail('blocked','refused');
 const url=sid?`${base}/${sid}/ApprovalRequests/whatsapp`:base;
 const payload=sid?{name:d.form.name,category:d.form.category}:content(d.form,d.id);
 try{
  const r=await fetch(url,{method:'POST',headers:{Authorization:authorization(),'Content-Type':'application/json',Accept:'application/json'},
   body:JSON.stringify(payload),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(6000)});
  diagnostic.http=r.status;
  const request=r.headers.get('twilio-request-id');
  if(request&&/^RQ[0-9a-f]{32}$/i.test(request)&&request.startsWith('RQ'))diagnostic.request=request;
  const obj=await boundedObject(r);
  // Never retain provider text, URLs, headers or echoed payloads.
  const code=obj?.code;
  if((typeof code==='number'||typeof code==='string')&&/^[1-9]\d{2,5}$/.test(String(code)))diagnostic.code=Number(code);
  if(diagnostic.code===92009||r.status===409)return fail('duplicate');
  if(r.status===429)return fail('rate_limited','rate_limited');
  if([401,403].includes(r.status))return fail('permission','refused');
  if([400,422].includes(r.status))return fail('validation','refused');
  if([404,405].includes(r.status))return fail('endpoint');
  if(r.status===408||r.status===504)return fail('timeout');
  if(r.status>=500)return fail('provider_error');
  if(![200,201].includes(r.status)||!obj||diagnostic.code)return fail('unexpected');
  if(!sid){
   const next=contentSid(obj.sid);
   if(next&&next!==identity.otp&&String(obj.account_sid).toLowerCase()===identity.account&&matches(d,obj))return {outcome:'created',sid:next};
  }else if((!('sid' in obj)||contentSid(obj.sid)===sid)&&(!('account_sid' in obj)||String(obj.account_sid).toLowerCase()===identity.account)){
   const status=approvalState(obj,d);
   if(status&&status!=='unsubmitted')return {outcome:'accepted',diagnostic:{...diagnostic,kind:'confirmed',status}};
   if(obj.status==='unsubmitted')return fail('inconclusive');
  }
 }catch(e){return fail(e instanceof Error&&['TimeoutError','AbortError'].includes(e.name)?'timeout':'network')}
 return fail('unexpected');
}