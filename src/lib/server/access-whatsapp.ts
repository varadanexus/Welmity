import 'server-only';
import {getMetadata,whatsappProviderProbeConfigured} from './whatsapp-provider-probe';
import {productionWeb} from './outbound-provider';
import {liveRecipientKeyFingerprint} from '../admin/whatsapp-live-recipient-crypto';

const sid=process.env.WELMITY_TWILIO_WHATSAPP_CONTENT_SID?.trim()??'';
function config(){
 const e=process.env;
 if(!productionWeb()||e.WELMITY_WHATSAPP_ENABLED!=='true'||!whatsappProviderProbeConfigured(e)||!sid||e.WELMITY_TWILIO_WHATSAPP_CONTENT_SID?.trim()!==sid)return null;
 try{liveRecipientKeyFingerprint()}catch{return null}
 return {account:e.WELMITY_TWILIO_ACCOUNT_SID!.trim(),from:e.WELMITY_WHATSAPP_FROM!.trim(),auth:'Basic '+Buffer.from(e.WELMITY_TWILIO_API_KEY_SID!.trim()+':'+e.WELMITY_TWILIO_API_KEY_SECRET!.trim()).toString('base64')};
}
const record=(v:unknown):Record<string,unknown>=>v&&typeof v==='object'?v as Record<string,unknown>:{};
let cached:Promise<string>|undefined,until=0;
async function check(c:NonNullable<ReturnType<typeof config>>){
 const base='https://content.twilio.com/v1/Content/'+sid;
 const [content,approval,sender]=await Promise.all([base,base+'/ApprovalRequests','https://messaging.twilio.com/v2/Channels/Senders?Channel=whatsapp&PageSize=20'].map(url=>getMetadata(url,c.auth,fetch)));
 if(!content.ok)return 'content_'+content.status;
 if(!approval.ok)return 'approval_'+approval.status;
 if(!sender.ok)return 'sender_'+sender.status;
 const t=content.value,a=approval.value,w=record(a.whatsapp),type=record(record(t.types)['whatsapp/authentication']);
 if(t.account_sid!==c.account||a.account_sid!==c.account||a.sid!==sid||t.sid!==sid||t.language!=='en'||t.friendly_name!=='welmity_otp'||!Array.isArray(type.actions)||type.actions.length!==1||record(type.actions[0]).type!=='COPY_CODE'||type.body!=='{{1}}'||type.code_expiration_minutes!==5||w.name!=='welmity_otp'||w.status!=='approved'||w.category!=='AUTHENTICATION')return 'template_mismatch';
 const rows=sender.value.senders;
 return Array.isArray(rows)&&rows.some(s=>record(s).sender_id===c.from&&record(s).status==='ONLINE'&&record(record(s).configuration).waba_id)?'ready':'sender_offline';
}
export async function whatsappStatus(){
 const c=config();if(!c)return 'configuration';
 if(!cached||Date.now()>=until){until=Date.now()+60000;cached=check(c).catch(()=>'metadata_unavailable')}
 return cached;
}
export async function sendAccessCode(mobile:string,code:string){
 const c=config();
 if(!c||!/^\+[1-9]\d{7,14}$/.test(mobile)||!/^\d{6}$/.test(code))return {outcome:'failed'};
 try{
  const r=await fetch(`https://api.twilio.com/2010-04-01/Accounts/${c.account}/Messages.json`,{method:'POST',headers:{Authorization:c.auth},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(8000),
   body:new URLSearchParams({From:c.from,To:'whatsapp:'+mobile,ContentSid:sid,ContentVariables:JSON.stringify({'1':code}),ContentRetention:'discard',ValidityPeriod:'300'})});
  const v=await r.json();
  if(r.ok&&v.account_sid===c.account&&/^SM[0-9a-f]{32}$/i.test(v.sid)&&['accepted','queued','sending','sent','delivered','read'].includes(v.status))return {outcome:'accepted'};
  const n=v.error_code??v.code;
  return {outcome:r.status>=400&&r.status<500?'failed':'uncertain',error:Number.isSafeInteger(n)&&n>0&&n<100000?n:null};
 }catch{return {outcome:'uncertain'}}
}