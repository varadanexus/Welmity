// Fixed and bounded read-only Twilio approval endpoint. No content body or sending.
import {createHash} from 'node:crypto';
import {getMetadata,whatsappProviderProbeConfigured} from './whatsapp-provider-probe';
import type {CheckResult} from '../admin/whatsapp-template-check-types';
if(typeof window!=='undefined')throw Error('Server-only module');
type Env=Record<string,string|undefined>;
export const approvalProbeEnabled=(env:Env=process.env)=>env.NODE_ENV==='development'&&env.WELMITY_WHATSAPP_OPERATIONAL_TEMPLATE_PROBE_ENABLED==='true';
export const approvalProbeConfigured=(env:Env=process.env)=>whatsappProviderProbeConfigured(env);
export const contentSid=(v:unknown):string|null=>typeof v==='string'&&/^HX[0-9a-fA-F]{32}$/.test(v.trim())?'HX'+v.trim().slice(2).toLowerCase():null;
export function approvalProbeBinding(env:Env=process.env):string|null{
 if(!approvalProbeConfigured(env))return null;
 // Hash non-secret account/sender/OTP identifiers, never API secrets.
 return createHash('sha256').update(JSON.stringify(['v1',env.WELMITY_TWILIO_ACCOUNT_SID!.trim().toLowerCase(),env.WELMITY_WHATSAPP_FROM!.trim(),contentSid(env.WELMITY_TWILIO_WHATSAPP_CONTENT_SID)])).digest('hex');
}
export const failedApproval=(outcome:CheckResult['outcome']):CheckResult=>({outcome,category:'unknown',contentKind:'unknown'});
const equalSid=(value:unknown,expected:string)=>typeof value==='string'&&value.toLowerCase()===expected.toLowerCase();
export async function checkOperationalTemplateApproval(sid:unknown,env:Env=process.env,request:typeof fetch=fetch):Promise<CheckResult>{
 const chosen=contentSid(sid);
 if(!approvalProbeEnabled(env)||!approvalProbeConfigured(env)||!chosen||chosen===contentSid(env.WELMITY_TWILIO_WHATSAPP_CONTENT_SID))return failedApproval('unavailable');
 const auth='Basic '+Buffer.from(env.WELMITY_TWILIO_API_KEY_SID!.trim()+':'+env.WELMITY_TWILIO_API_KEY_SECRET!.trim(),'utf8').toString('base64');
 const response=await getMetadata('https://content.twilio.com/v1/Content/'+chosen+'/ApprovalRequests',auth,request);
 if(!response.ok)return failedApproval(response.status);
 if(!equalSid(response.value.account_sid,env.WELMITY_TWILIO_ACCOUNT_SID!.trim()))return failedApproval('account_mismatch');
 if(!equalSid(response.value.sid,chosen))return failedApproval('template_mismatch');
 if(response.value.whatsapp===null)return failedApproval('not_submitted');
 const wa=response.value.whatsapp;
 if(!wa||typeof wa!=='object'||Array.isArray(wa))return failedApproval('invalid_response');
 const v=wa as Record<string,unknown>;
 if(v.type!=='whatsapp')return failedApproval('invalid_response');
 const status=typeof v.status==='string'?v.status.toLowerCase():'',category=typeof v.category==='string'?v.category.toLowerCase():'';
 const statuses=['approved','received','pending','rejected','paused','disabled'] as const;
 const cats=['utility','marketing','authentication'] as const;
 return {outcome:statuses.includes(status as typeof statuses[number])?status as typeof statuses[number]:'unknown',category:cats.includes(category as typeof cats[number])?category as typeof cats[number]:'unknown',contentKind:v.content_type==='twilio/text'?'text':typeof v.content_type==='string'&&/^twilio\/[a-z0-9-]+$/.test(v.content_type)?'other':'unknown'};
}
