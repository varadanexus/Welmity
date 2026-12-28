import {createHash} from 'node:crypto';
import type {Channel,FilePart} from '../admin/outbound';
export const digest=(s:string)=>createHash('sha256').update(s).digest('hex');
export type Envelope={id:string;channel:Channel;from:string;to:string[];cc:string[];bcc:string[];subject:string;html:string;files:FilePart[];inline:(FilePart&{cid:string})[];unsubscribe?:string};
export function embedded(html:string){
 const inline:Envelope['inline']=[];
 const body=html.replace(/<img( style="max-width:100%;height:auto")? src="data:image\/(png|jpeg);base64,([a-z0-9+/]+=*)">/gi,(_,style:string,type:string,content:string)=>{
  const cid=`wm-image-${inline.length+1}`;inline.push({cid,name:`${cid}.${type}`,mime_type:`image/${type}`,content});return `<img${style||''} src="cid:${cid}">`;
 });return {html:body,inline};
}
type Result={state:'accepted'|'unknown'|'rejected';reference?:string;note?:string};
export interface Transport {
 channel:Channel; binding:string; unit:number;attachments:boolean;inlineImages:boolean;
 verify:()=>Promise<string[]>;
 send:(mail:Envelope)=>Promise<Result>;
}
// No generic URL or fallback transport. Marketing must have a separately reviewed adapter.
function marketing():Transport|null{return null}
export const released=(channel:Channel)=>process.env.CONTEXT==='production'&&process.env[`WELMITY_${channel.toUpperCase()}_ENABLED`]==='true';
const recipients=(values:string[])=>values.map(address=>({email_address:{address}}));
export function provider(channel:Channel):Transport|null{
 if(channel==='campaign')return marketing();
 const {WELMITY_ZEPTO_TOKEN:token,WELMITY_ZEPTO_OAUTH:oauth,WELMITY_ZEPTO_DOMAIN_KEYS:keys,WELMITY_ZEPTO_WEBHOOK_KEY:secret,WELMITY_ZEPTO_REGION:region,WELMITY_ZEPTO_AGENT:agent}=process.env;
 const unit=Number(process.env.WELMITY_ZEPTO_PAISE_PER_RECIPIENT);
 if(!token||!oauth||!keys||!secret||secret.length<24||!agent||!region||!['com','in','eu'].includes(region)||!Number.isSafeInteger(unit)||unit<1||unit>100000)return null;
 const domains=keys.split(',').map(k=>k.trim());
 if(domains.length>5||domains.some(k=>!/^[-\w]{1,150}$/.test(k)))return null;
 const base=`https://api.zeptomail.${region}/v1.1/`;
 return {channel,unit,attachments:true,inlineImages:true,binding:digest(JSON.stringify([token,keys,agent,secret,region,unit])),
  async verify(){
   const names=await Promise.all(domains.map(async key=>{
    const res=await fetch(base+'domains/'+key,{headers:{Authorization:'Zoho-oauthtoken '+oauth},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(4500)});
    if(!res.ok)throw Error('Domain check failed');
    const data=(await res.json()).data;
    return data?.is_verified===true&&data.domain_key===key&&typeof data.domain_name==='string'?data.domain_name.toLowerCase():'';
   }));return names.filter(Boolean);
  },
  async send(m){
   if(m.channel!=='zepto'||m.unsubscribe||!m.to.length)return {state:'rejected',note:'Transactional mail only'};
   const body={from:{address:m.from},to:recipients(m.to),...(m.cc.length?{cc:recipients(m.cc)}:{}),...(m.bcc.length?{bcc:recipients(m.bcc)}:{}),subject:m.subject,htmlbody:m.html,client_reference:m.id,track_opens:false,track_clicks:false,...(m.files.length?{attachments:m.files}:{}),...(m.inline.length?{inline_images:m.inline.map(({cid,mime_type,content})=>({cid,mime_type,content}))}:{})};
   const res=await fetch(base+'email',{method:'POST',headers:{Authorization:'Zoho-enczapikey '+token,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(body),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(7000)});
   const v=await res.json().catch(()=>null);
   if(res.ok&&v?.data?.[0]?.code==='EM_104'&&typeof v.request_id==='string'&&v.request_id)return {state:'accepted',reference:v.request_id};
   return {state:[400,401,403,422,429].includes(res.status)?'rejected':'unknown',note:`Provider HTTP ${res.status}`};
  }};
}
export function status(c:any,p:Transport|null){
 const configured=!!p&&p.channel===c.channel,release=released(c.channel);
 const verified=configured&&c.binding===p?.binding&&Date.parse(c.checked)>Date.now()-86400000&&c.domains.length>0;
 const worker=Date.parse(c.heartbeat)>Date.now()-15*60000;
 const ready=!!(verified&&worker&&release&&c.daily&&c.budget&&c.credits);
 return {configured,verified,worker,release,ready,active:ready&&c.enabled&&!c.suspended};
}