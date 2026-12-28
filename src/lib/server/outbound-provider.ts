import {createHash} from 'node:crypto';
import {type CampaignConfig,checkCampaigns} from './zoho-campaigns';
import {zeptoConfig,verifyZepto} from './zepto-config';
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
// Campaigns use one provider submission per approved list, never the per-job transport.
function marketing(cfg:CampaignConfig):Transport|null{
 const {valid,binding,unit}=cfg;
 if(!valid)return null;
 return {channel:'campaign',binding,unit,attachments:false,inlineImages:false,verify:()=>checkCampaigns(cfg),
  async send(){throw Error('Campaigns require list dispatch')}};
}
export const productionWeb=()=>!!process.env.WELMITY_OUTBOUND_BUILD&&process.env.SITE_ID==='02f41e9e-497c-4e0f-ab58-09821a4368ea'&&process.env.WELMITY_ADMIN_ORIGIN==='https://www.welmity.com';
export const released=(channel:Channel,production=productionWeb())=>production&&process.env[`WELMITY_${channel.toUpperCase()}_ENABLED`]==='true';
export function verification(){
 const config=zeptoConfig();
 // Tracking is independent: changing a webhook key must not invalidate sending.
 const {endpoint,token,from,name,agent,domain,credentials,info}=config;
 const binding=digest(JSON.stringify([endpoint,token,from,name,agent,domain,credentials,info.cost]));
 // Only the API binding is eligible for scheduled OAuth refresh. Never fall
 // back to an earlier attestation if the API later rejects the domain.
 const ownerBinding='owner:'+digest(JSON.stringify(['welmity.com','WELMITY_Administrator',endpoint,token,from,name,agent,domain,info.cost]));
 const canConfirm=!!(endpoint&&token&&info.sender&&agent);
 return {info:{...info,canConfirm},binding,ownerBinding,verify:()=>verifyZepto(config)};
}
const recipients=(values:string[])=>values.map(address=>({email_address:{address}}));
export function provider(channel:Channel,cfg?:CampaignConfig):Transport|null{
 if(channel==='campaign')return cfg?marketing(cfg):null;
 const {endpoint,token,info,from,name}=zeptoConfig(),unit=info.cost;
 if(!endpoint||!token||!info.sender||!unit||!info.agent)return null;
 const {binding,verify}=verification();
 return {channel,unit,attachments:true,inlineImages:true,binding,verify,
  async send(m){
   if(m.channel!=='zepto'||m.unsubscribe||!m.to.length||!/^[^@\s]+@welmity\.com$/i.test(m.from))return {state:'rejected',note:'Transactional mail only'};
   const body={from:{address:m.from},to:recipients(m.to),...(m.cc.length?{cc:recipients(m.cc)}:{}),...(m.bcc.length?{bcc:recipients(m.bcc)}:{}),subject:m.subject,htmlbody:m.html,client_reference:m.id,track_opens:false,track_clicks:false,...(m.files.length?{attachments:m.files}:{}),...(m.inline.length?{inline_images:m.inline.map(({cid,mime_type,content})=>({cid,mime_type,content}))}:{})};
   if(m.from.toLowerCase()===from.toLowerCase())Object.assign(body.from,{name});
   const res=await fetch(endpoint,{method:'POST',headers:{Authorization:'Zoho-enczapikey '+token,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(body),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(7000)});
   const v=await res.json().catch(()=>null);
   if(res.ok&&v?.data?.[0]?.code==='EM_104'&&typeof v.request_id==='string'&&v.request_id)return {state:'accepted',reference:v.request_id};
   return {state:[400,401,403,422,429].includes(res.status)?'rejected':'unknown',note:`Provider HTTP ${res.status}`};
  }};
}
export function status(c:any,p:Transport|null,production=productionWeb()){
 const configured=!!p&&p.channel===c.channel,release=released(c.channel,production);
 if(c.channel==='campaign'){
  const verified=!!(configured&&c.binding===p?.binding&&c.domains.length===1&&c.domains[0]==='welmity.com'&&Date.parse(c.checked)>Date.now()-3600000);
  const worker=Date.parse(c.heartbeat)>Date.now()-15*60000;
  const ready=!!(verified&&worker&&release&&c.daily&&c.budget&&c.credits);
  return {configured,verified,verificationSource:verified?'campaign':null,worker,release,ready,active:ready&&c.enabled&&!c.suspended};
 }
 const v=verification();
 const exact=c.channel==='zepto'&&c.domains.length===1&&c.domains[0]==='welmity.com'&&Number.isFinite(Date.parse(c.checked));
 const owner=exact&&v.info.canConfirm&&c.binding===v.ownerBinding;
 const api=exact&&v.info.canVerify&&c.binding===v.binding&&Date.parse(c.checked)>Date.now()-3600000;
 const verified=owner||api;
 const worker=Date.parse(c.heartbeat)>Date.now()-15*60000;
 const ready=!!(configured&&verified&&worker&&release&&c.daily&&c.budget&&c.credits);
 return {configured,verified,verificationSource:owner?'owner':api?'api':null,worker,release,ready,active:ready&&c.enabled&&!c.suspended};
}