// Read-only Twilio metadata verification. Never import into a client component.
if(typeof window!=='undefined')throw Error('Server-only module');
type Env=Record<string,string|undefined>;
type Fetcher=typeof fetch;
type Failure='unauthorized'|'not_found'|'rate_limited'|'provider_error'|'unavailable'|'invalid_response';
type CheckStatus='verified'|'not_checked'|'not_configured'|'account_mismatch'|'template_mismatch'|Failure;
type TemplateStatus='approved'|'received'|'pending'|'rejected'|'paused'|'disabled'|'not_submitted'|'unknown'|'not_checked';
type SenderStatus='online'|'offline'|'creating'|'pending_verification'|'verifying'|'updating'|'twilio_review'|'draft'|'stubbed'|'unknown'|'not_found_on_page'|'not_checked';
type TemplateCategory='authentication'|'utility'|'marketing'|'unknown'|'not_checked';
export type ProviderProbeResult={checkedAt:string;requests:number;account:CheckStatus;template:TemplateStatus;category:TemplateCategory;sender:SenderStatus;senderCheck:CheckStatus;operationsEnabled:false;liveDeliveryTested:false};
const validSid=(value:string|undefined,prefix:string)=>new RegExp('^'+prefix+'[0-9a-fA-F]{32}$').test(value?.trim()??'');
export function whatsappProviderProbeEnabled(env:Env=process.env){return env.NODE_ENV==='development'&&env.WELMITY_WHATSAPP_PROVIDER_PROBE_ENABLED==='true'}
export function whatsappProviderProbeConfigured(env:Env=process.env){
 return validSid(env.WELMITY_TWILIO_ACCOUNT_SID,'AC')&&validSid(env.WELMITY_TWILIO_API_KEY_SID,'SK')&&!!env.WELMITY_TWILIO_API_KEY_SECRET?.trim()&&env.WELMITY_TWILIO_API_KEY_SECRET.trim().length<=256&&validSid(env.WELMITY_TWILIO_WHATSAPP_CONTENT_SID,'HX')&&/^whatsapp:\+[1-9]\d{7,14}$/.test(env.WELMITY_WHATSAPP_FROM?.trim()??'');
}
function object(v:unknown):Record<string,unknown>|null{return v!==null&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:null}
const equalSid=(a:unknown,b:string)=>typeof a==='string'&&a.toLowerCase()===b.toLowerCase();
type ResponseResult={ok:true;value:Record<string,unknown>}|{ok:false;status:Failure};
// No redirect following, untrusted URLs, provider response logging, or raw error exposure.
export async function getMetadata(url:string,authorization:string,request:Fetcher,options?:{max:1048576;complete:true}):Promise<ResponseResult>{
 const max=options?.max??262144;
 try{
  const r=await request(url,{method:'GET',headers:{Authorization:authorization,Accept:'application/json'},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(5000)});
  if(!r.ok){try{await r.body?.cancel()}catch{}return {ok:false,status:r.status===401||r.status===403?'unauthorized':r.status===404?'not_found':r.status===429?'rate_limited':r.status>=500?'provider_error':'unavailable'};}
  if((options?.complete&&(r.status!==200||r.headers.has('content-range')))||!r.body||Number(r.headers.get('content-length')??0)>max){try{await r.body?.cancel()}catch{}return {ok:false,status:'invalid_response'};}
  const reader=r.body.getReader(),decoder=new TextDecoder();let size=0,raw='';
  try{while(true){const x=await reader.read();if(x.done)break;size+=x.value.byteLength;if(size>max){await reader.cancel();return {ok:false,status:'invalid_response'};}raw+=decoder.decode(x.value,{stream:true});}raw+=decoder.decode();}
  finally{reader.releaseLock();}
  let parsed:unknown;try{parsed=JSON.parse(raw)}catch{return {ok:false,status:'invalid_response'};}
  const value=object(parsed);return value?{ok:true,value}:{ok:false,status:'invalid_response'};
 }catch{return {ok:false,status:'unavailable'};}
}
export async function whatsappProviderProbe(env:Env=process.env,request:Fetcher=fetch):Promise<ProviderProbeResult>{
 const result:ProviderProbeResult={checkedAt:new Date().toISOString(),requests:0,account:'not_checked',template:'not_checked',category:'not_checked',sender:'not_checked',senderCheck:'not_checked',operationsEnabled:false,liveDeliveryTested:false};
 if(!whatsappProviderProbeEnabled(env))return result;
 if(!whatsappProviderProbeConfigured(env)){result.account='not_configured';return result;}
 const account=env.WELMITY_TWILIO_ACCOUNT_SID!.trim(),key=env.WELMITY_TWILIO_API_KEY_SID!.trim(),secret=env.WELMITY_TWILIO_API_KEY_SECRET!.trim(),template=env.WELMITY_TWILIO_WHATSAPP_CONTENT_SID!.trim(),sender=env.WELMITY_WHATSAPP_FROM!.trim();
 const auth='Basic '+Buffer.from(key+':'+secret,'utf8').toString('base64');
 // Unlike Accounts endpoints, the documented ApprovalRequests endpoint can be read using standard API keys.
 result.requests++;
 const approval=await getMetadata('https://content.twilio.com/v1/Content/'+template+'/ApprovalRequests',auth,request);
 if(!approval.ok){result.account=approval.status;return result;}
 if(!equalSid(approval.value.account_sid,account)){result.account='account_mismatch';return result;}
 if(!equalSid(approval.value.sid,template)){result.account='template_mismatch';return result;}
 result.account='verified';
 const wa=object(approval.value.whatsapp);
 if(approval.value.whatsapp===null){result.template='not_submitted';result.category='unknown';}
 else{
  const s=typeof wa?.status==='string'?wa.status.toLowerCase():'',c=typeof wa?.category==='string'?wa.category.toLowerCase():'';
  const statuses=['approved','received','pending','rejected','paused','disabled'] as const;
  const cats=['authentication','utility','marketing'] as const;
  result.template=statuses.includes(s as typeof statuses[number])?s as typeof statuses[number]:'unknown';
  result.category=cats.includes(c as typeof cats[number])?c as typeof cats[number]:'unknown';
 }
 // A single bounded page only. No automatic paging, callback updates, or message operations.
 result.requests++;
 const senders=await getMetadata('https://messaging.twilio.com/v2/Channels/Senders?Channel=whatsapp&PageSize=20',auth,request);
 if(!senders.ok){result.senderCheck=senders.status;return result;}
 const rows=senders.value.senders;
 if(!Array.isArray(rows)||rows.length>20||rows.some(r=>!object(r))){result.senderCheck='invalid_response';return result;}
 const matched=rows.filter(x=>object(x)?.sender_id===sender);
 if(matched.length>1){result.senderCheck='invalid_response';return result;}
 result.senderCheck='verified';
 if(!matched.length){result.sender='not_found_on_page';return result;}
 const state=object(matched[0])?.status;
 const map:Record<string,SenderStatus>={ONLINE:'online',OFFLINE:'offline',CREATING:'creating',PENDING_VERIFICATION:'pending_verification',VERIFYING:'verifying','ONLINE:UPDATING':'updating',TWILIO_REVIEW:'twilio_review',DRAFT:'draft',STUBBED:'stubbed'};
 result.sender=typeof state==='string'&&Object.hasOwn(map,state)?map[state]:'unknown';
 return result;
}
export function whatsappProbeQuota(recent:number,daily:number){
 if(!Number.isSafeInteger(recent)||!Number.isSafeInteger(daily)||recent<0||daily<0||recent>daily)return 'unavailable';
 if(daily>=8)return 'daily_limit';
 if(recent>=1)return 'cooldown';
 return 'allowed';
}
