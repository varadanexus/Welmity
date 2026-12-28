import {createHash} from 'node:crypto';
import type {PoolClient} from 'pg';
import {linkZoho,unsealMail,zohoServerClient} from '../admin/zoho-connectivity';

// Campaigns India v1.1. The OAuth application is shared, never the mail grant.
export const campaignScopes=['ZohoCampaigns.contact.READ','ZohoCampaigns.contact.CREATE','ZohoCampaigns.contact.UPDATE','ZohoCampaigns.campaign.CREATE','ZohoCampaigns.campaign.UPDATE','ZohoCampaigns.campaign.READ'] as const;
// A distinct, non-mailbox key context prevents swapping sealed grants.
const context='welmity/campaigns/in/v1';
export async function loadCampaign(c:PoolClient){
 const row=(await c.query('select sealed,topic,linked from welmity_admin.om_campaign_connection where singleton')).rows[0];
 if(!row)throw Error('Campaign settings unavailable');
 return campaignConfig(row.sealed,row.topic||'',row.linked);
}
function campaignConfig(sealed:string|null,topic:string,linked:Date|null){
 const client=zohoServerClient(),saved=sealed?unsealMail(context,sealed).account:null;
 const grant={client_id:client?.clientId||'',client_secret:client?.clientSecret||'',refresh_token:client&&saved?.clientId===client.clientId&&saved.clientSecret===client.clientSecret?saved.refreshToken:''};
 const unit=Number(process.env.WELMITY_CAMPAIGN_PAISE_PER_RECIPIENT);
 const oauth=!!(grant.client_id&&grant.client_secret&&grant.refresh_token);
 const valid=oauth&&Number.isSafeInteger(unit)&&unit>0&&unit<=100000&&(!topic||/^\d{1,30}$/.test(topic));
 const account=createHash('sha256').update(JSON.stringify(grant)).digest('hex');
 const binding=createHash('sha256').update(JSON.stringify([account,unit,topic])).digest('hex');
 return {grant,unit,topic,oauth,valid,account,binding,linked,clientReady:!!client};
}
export type CampaignConfig=ReturnType<typeof campaignConfig>;
export async function authorizeCampaign(code:string,verifier:string){
 const issued=await linkZoho(context,code,verifier,fetch,campaignScopes);
 const cfg=campaignConfig(issued.sealed,'',new Date());
 if(!cfg.oauth||!(await mailingLists(issued.access,AbortSignal.timeout(6000))).length)throw Error('Campaigns access unavailable');
 return issued.sealed;
}
let cached:{account:string;until:number;token:string;update:boolean|null}|undefined;
async function access({grant,account,oauth}:CampaignConfig,signal:AbortSignal){
 if(!oauth)throw Error('Campaign authorization required');
 if(cached?.account===account&&cached.until>Date.now())return cached.token;
 const r=await fetch('https://accounts.zoho.in/oauth/v2/token',{method:'POST',body:new URLSearchParams({...grant,grant_type:'refresh_token'}),signal,cache:'no-store',redirect:'error'});
 const data=r.ok?await r.json():null;
 if(typeof data?.access_token!=='string'||!data.access_token||/\s/.test(data.access_token))throw Error('Campaign grant rejected');
 const update=data.scope==null?null:String(data.scope).split(/[\s,]+/).some(s=>/^ZohoCampaigns\.contact\.(UPDATE|ALL|WRITE|CREATE-UPDATE)$/.test(s));
 cached={account,token:data.access_token,update,until:Date.now()+Math.max(0,Math.min(3600,Number(data.expires_in)||0)-120)*1000};
 return cached.token;
}
type Operation='json/listsubscribe'|'getmailinglists'|'addlistandcontacts'|'addlistsubscribersinbulk'|'getlistsubscribers'|'createCampaign'|'sendcampaign'|'getcampaigndetails'|'campaignreports'|'getcampaignrecipientsdata';
// Never store raw provider text: responses may echo addresses or content URLs.
const hints:Record<string,string>={
 '401':'Reconnect Campaigns in Settings.', '403':'Check Zoho permissions and the authorized organization.',
 '429':'Zoho rate limit. Wait for the next status check.', '1004':'Check the protected HTML import URL.',
 '2206':'Campaign missing. Check the connected organization.', '6301':'Check the campaign key and organization.',
 '6601':'Check Zoho sending privileges.', '6603':'Check coupon setup in Zoho.', '6604':'Check Shopify setup in Zoho.', '6605':'Campaign changed. Check its current status.',
 '6606':'Zoho rejected the audience. Check contact-level topic eligibility and the campaign list. No automatic resend.', '6607':'Check imported HTML and campaign permissions.',
 '6608':'Campaign deleted in Zoho.', '6611':'Content not reviewed. Check approval in Zoho; do not send manually.'
};
export class CampaignError extends Error{
 constructor(readonly code:string,op:Operation,reason:string){
  const hint=hints[code]??(/scope|oauth|privilege/i.test(reason)?'Check permissions and reconnect Campaigns.':
   /topic/i.test(reason)?'Check the selected topic and subscription eligibility.':/sender|from.email|verified/i.test(reason)?'Verify the sender in Zoho.':
   /content|html/i.test(reason)?'Check imported HTML and content approval.':/contact|recipient|list/i.test(reason)?'Check audience and topic eligibility.':'Check campaign status in Zoho before any further submission.');
  super(`Zoho ${op} (${code}): ${hint}`);
 }
}
export function safeIssue(e:unknown){return e instanceof CampaignError?e.message:'Zoho response missing or invalid. Check connection and provider status; do not resend.'}
export function campaignState(data:any){
 const s=String(data?.campaign_status??data?.campaignStatus??data?.['campaign-details']?.[0]?.email_status??'').toLowerCase().replace(/[\s_-]/g,'');
 if(s==='sent')return 'sent';
 if(['inprogress','sending','queued','scheduled','submitted'].includes(s))return 'submitted';
 if(['scheduledafterreviewed','tobereviewed','pendingapproval','pendingreview','underreview','inreview','awaitingapproval'].includes(s))return 'pending_approval';
 if(['approved','reviewed'].includes(s))return 'approved';
 if(s==='draft')return 'draft';
 if(['failed','rejected','denied','cancelled','canceled','stopped','deleted'].includes(s))return 'failed';
 return 'unknown';
}
export function reportMetrics(summary:any,info?:any){
 const metrics:Record<string,number|string>={};
 if(!summary)return metrics;
 for(const k of ['emails_sent','delivered','unsent','opens','unique_opens','unique_clicks','hardbounce','softbounce','bounces','unsub','spams','complaints','excluded']){
  const v=summary[k+'_count'];if(/^\d+$/.test(String(v))&&Number.isSafeInteger(Number(v)))metrics[k]=Number(v);
 }
 for(const k of ['open_percent','delivered_percent','unique_clicked_percent']){
  const v=summary[k];if(/^\d+(\.\d+)?$/.test(String(v))&&Number(v)<=100)metrics[k]=Number(v);
 }
 if(Object.keys(metrics).length){
  if(typeof info?.reply_to==='string'&&/^[^\s<>@]+@[^\s<>@]+$/.test(info.reply_to))metrics.reply_to=info.reply_to;
  if(typeof info?.sent_time==='string'&&info.sent_time.length<=60)metrics.sent_time=info.sent_time;
 }
 return metrics;
}
export async function zoho(cfg:CampaignConfig,op:Operation,params:Record<string,string>,signal:AbortSignal){
 return request(await access(cfg,signal),op,params,signal);
}
async function request(token:string,op:Operation,params:Record<string,string>,signal:AbortSignal){
 const response=await fetch('https://campaigns.zoho.in/api/v1.1/'+op,{method:'POST',headers:{Authorization:`Zoho-oauthtoken ${token}`,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({resfmt:'JSON',...params}),cache:'no-store',redirect:'error',signal});
 if(response.status===401)cached=undefined;
 const json=await response.json().catch(()=>null),data=json?.response??json;
 const raw=String(data?.code??data?.Code??json?.code??'');
 const code=/^\d{1,6}$/.test(raw)?raw:response.ok?'invalid':String(response.status);
 const problem=()=>new CampaignError(code,op,String(data?.message??data?.error??'').slice(0,500));
 if(op==='json/listsubscribe'){
  const fields=['status','code','Code','message','error','uri','version','topic_id','topicId'].filter(k=>Object.hasOwn(data??{},k));
  const status=String(data?.status??'').trim().toLowerCase();
  const diagnostic={http:response.status,code:raw==='INVALID_SCOPE'?raw:/^\d{1,6}$/.test(raw)?raw:'unavailable',
   status:['success','error','failed','failure','pending'].includes(status)?status:'unrecognized',fields,wrapped:!!json?.response};
  const message=String(data?.message??'').trim();
  const detail=[message,data?.error,json?.error,json?.response?json.message:''].join(' ');
  const topic=data?.topic_id??data?.topicId;
  const outcome=(()=>{
   if(/unsub|opt[ -]?out|suppress|do.not.mail|non.marketing|withdraw|bounce|complaint/i.test(detail))return 'suppressed';
   if([data?.topic_id,data?.topicId,json?.topic_id,json?.topicId].some(t=>t!=null&&t!==params.topic_id))return 'mismatch';
   if(status==='pending'||/confirm|pending|opt[ -]?in|verif|activation/i.test(detail))return 'pending';
   if(raw==='2003')return 'existing';
   if(!response.ok||data?.error||json?.error||/^(error|failure|failed)$/.test(status))return 'error';
   if(!['0','200'].includes(raw))return raw?'error':'unknown';
   if(status!=='success'||/invalid|fail|\bnot\b|unable|denied|reject/i.test(detail))return 'unknown';
   if(json.response&&(json.status&&json.status!=='success'||json.code!=null&&String(json.code)!==raw))return 'mismatch';
   // A completed topic operation is distinct from adding/updating a list contact.
   // Do not interpret an echoed ID, bare success or an existing list entry as proof.
   const completed=/^(?:(?:the )?(?:contact|user|subscriber) )?(?:(?:has been|is|was) )?(already |successfully )?(?:associated with|subscribed to|added to) (?:the )?(?:selected |requested )?topic(?:[: ]+([0-9]+))?(?: successfully)?[.!]?$/i.exec(message);
   if(completed?.[2]&&completed[2]!==params.topic_id)return 'mismatch';
   if(completed&&(topic===params.topic_id||completed[2]===params.topic_id))return completed[1]?.trim().toLowerCase()==='already'?'member':'associated';
   return /already/i.test(message)?'existing':'unverified';
  })();
  return {...diagnostic,outcome,topicEcho:topic==null?null:topic===params.topic_id};
 }
 if(!response.ok)throw problem();
 if(op==='getmailinglists'&&code==='2401'||op==='getcampaignrecipientsdata'&&code==='6303')return {list_of_details:[]};
 if(op==='sendcampaign'&&code==='6600')return {campaign_status:'Sent'};
 if(/^(error|failure|failed)$/i.test(data?.status)||data?.error||code!==(op==='createCampaign'||op==='sendcampaign'?'200':'0'))throw problem();
 return data;
}
export async function checkCampaigns(cfg:CampaignConfig){
 const signal=AbortSignal.timeout(6000);
 const info=await campaignTopics(cfg);
 if(info.required?!info.topics.some(t=>t.id===cfg.topic):!!cfg.topic)return [];
 return mailingLists(await access(cfg,signal),AbortSignal.timeout(6000));
}
async function mailingLists(token:string,signal:AbortSignal){
 const r=await request(token,'getmailinglists',{fromindex:'1',range:'1',sort:'asc'},signal);
 return Array.isArray(r.list_of_details)?['welmity.com']:[];
}
export async function campaignTopics(cfg:CampaignConfig){
 const signal=AbortSignal.timeout(6500),token=await access(cfg,signal);
 const topics=new Map<string,string>();
 for(let from=0;from<2000;from+=100){
  const query=new URLSearchParams({details:JSON.stringify({from_index:from,range:100})});
  const res=await fetch('https://campaigns.zoho.in/api/v1.1/topics?'+query,{headers:{Authorization:'Zoho-oauthtoken '+token},cache:'no-store',redirect:'error',signal});
  if(res.status===401)cached=undefined;
  const data=res.ok?await res.json():null;
  if(String(data?.code)==='4016'&&!from)return {required:false,topics:[]};
  if(String(data?.code)!=='200'||!Array.isArray(data.topicDetails))throw Error('Topics unavailable');
  const size=topics.size;
  for(const t of data.topicDetails){
   if(typeof t.topicId!=='string'||!/^\d{1,30}$/.test(t.topicId)||typeof t.topicName!=='string')throw Error('Invalid topic');
   topics.set(t.topicId,t.topicName.slice(0,200));
  }
  if(data.topicDetails.length<100||topics.size===size)break;
 }
 return {required:true,topics:Array.from(topics,([id,name])=>({id,name}))};
}
export function providerKey(value:unknown):string{
 if(typeof value!=='string'||!/^[-a-zA-Z0-9_]{1,160}$/.test(value))throw Error('Missing campaign reference');
 return value;
}
function count(value:unknown){return /^\d{1,9}$/.test(String(value))?Number(value):null}
async function subscriberCount(cfg:CampaignConfig,listkey:string,status:'active'|'unsub'|'bounce'|'spam',signal:AbortSignal){
 const token=await access(cfg,signal);
 const query=new URLSearchParams({resfmt:'JSON',listkey,status});
 const res=await fetch('https://campaigns.zoho.in/api/v1.1/listsubscriberscount?'+query,{headers:{Authorization:'Zoho-oauthtoken '+token},redirect:'error',cache:'no-store',signal});
 if(res.status===401)cached=undefined;
 const json=res.ok?await res.json():null,data=json?.response??json;
 return String(data?.code)==='0'&&data.status!=='error'?count(data.no_of_contacts):null;
}
export function profile(name:string){
 const [first,...tail]=name.trim().split(/\s+/);
 return first&&!/[<>\r\n]|\$\[/.test(name)?{'First Name':first,...(tail.length?{'Last Name':tail.join(' ')}:{})}:{};
}
export async function associateTopic(cfg:CampaignConfig,listkey:string,email:string,signal:AbortSignal,name=''){
 if(!cfg.topic)throw Error('Topic required');
 return zoho(cfg,'json/listsubscribe',{listkey,topic_id:cfg.topic,contactinfo:JSON.stringify({'Contact Email':email,...profile(name)})},signal);
}
// Only persist aggregate diagnostics. Never infer topic membership from list size.
export async function inspectAudience(cfg:CampaignConfig,listkey:string,emails:string[],remote?:any,confirmed?:Set<string>,missing?:Set<string>){
 const signal=AbortSignal.timeout(10000);
 const [active,unsub,bounce,spam,topics]=await Promise.all([
  subscriberCount(cfg,listkey,'active',signal),subscriberCount(cfg,listkey,'unsub',signal),
  subscriberCount(cfg,listkey,'bounce',signal),subscriberCount(cfg,listkey,'spam',signal),campaignTopics(cfg)
 ] as const);
 const topicValid=topics.required?topics.topics.some(t=>t.id===cfg.topic):!cfg.topic;
 const remaining=new Set(emails);
 let start=1,unexpected=false,ineligible=0,topicConfirmed=0,subscriptionKnown=0,topicKnown=0;
 const topicFields=new Set<string>();
 while(active!==null&&start<=active&&start<=emails.length){
  const r=await zoho(cfg,'getlistsubscribers',{listkey,status:'active',sort:'asc',fromindex:String(start),range:'200'},signal);
  const page=r.list_of_details;
  if(!Array.isArray(page)||Number(r.requestdetails?.fromindex??start)!==start||String(r.requestdetails?.status??'active').toLowerCase()!=='active')throw Error('Missing list confirmation');
  for(const entry of page){
   if(!remaining.delete(String(entry.contact_email).trim().toLowerCase()))unexpected=true;
   const type=String(entry.subscription_type??entry.subscriptionType??'').toLowerCase().replace(/[\s_-]/g,'');
   if(type)subscriptionKnown++;
   if(type&&type!=='marketing'&&type!=='subscribed')ineligible++;
   if(/^(true|1|yes)$/i.test(String(entry.unsubscribed??entry.is_unsubscribed))||/unsub|opt[ -]?out|do.not.mail|suppress/i.test(String(entry.status)))ineligible++;
   const withdrawn=entry.unsubscribed_topic_ids??entry.unsubscribedTopicIds;
   if(cfg.topic&&withdrawn!=null&&(!Array.isArray(withdrawn)||withdrawn.map(String).includes(cfg.topic)))ineligible++;
   for(const k of ['topic_ids','topicIds','topics','topicDetails','topic_id','topicId','topic_status'])if(Object.hasOwn(entry,k))topicFields.add(k);
   const ids=entry.topic_ids??entry.topicIds;
   if(cfg.topic&&ids!=null&&!Array.isArray(ids))ineligible++;
   if(cfg.topic&&Array.isArray(ids)){
    topicKnown++;
    if(ids.map(String).includes(cfg.topic)){topicConfirmed++;confirmed?.add(String(entry.contact_email).trim().toLowerCase())}
    else {missing?.add(String(entry.contact_email).trim().toLowerCase());if(remote)ineligible++}
   }
  }
  if(!page.length||unexpected)break;
  start+=page.length;
 }
 const lists=remote?.associated_mailing_lists,info=remote?.['campaign-details']?.[0];
 const selected=[info?.topicId,info?.topic_id,remote?.topicId,remote?.topic_id].filter(t=>t!=null);
 const topicMatch=selected.length?selected.every(t=>String(t)===cfg.topic):null;
 const listMatch=Array.isArray(lists)&&lists.length===1&&lists[0]?.listkey===listkey&&String(lists[0]?.liststatus).toLowerCase()==='active'&&!Object.keys(remote.segments_info??{}).length;
 const listCount=count(lists?.[0]?.contactscount),total=count(remote?.total_contacts_count),size=count(remote?.campaign_contacts_size);
 const expected=emails.length,matched=expected-remaining.size;
 // Normal drafts can expose only associated_mailing_lists[].contactscount.
 // Never substitute our local size for a missing provider count.
 const draftMatches=listMatch&&listCount===expected&&(cfg.topic?topicMatch===true:topicMatch!==false)&&
  (remote?.total_contacts_count==null||total===expected)&&(remote?.campaign_contacts_size==null||size===expected);
 const ready=expected>0&&active===expected&&matched===expected&&!unexpected&&!ineligible&&unsub===0&&bounce===0&&spam===0&&topicValid&&(!remote||draftMatches);
 return {expected,active,matched,unexpected,unsub,bounce,spam,ineligible,subscriptionKnown,topicValid,topicConfirmed,topicKnown,topicFields:[...topicFields],updateScope:cached?.account===cfg.account?cached.update:null,marketing:topics.topics.some(t=>t.id===cfg.topic&&t.name.trim().toLowerCase()==='marketing'),topicMatch,listMatch,listCount,total,size,ready,
  keyMatches:lists?.[0]?.listkey===listkey,statusPresent:lists?.[0]?.liststatus!=null,lists:Array.isArray(lists)?lists.length:null};
}