import {createHash} from 'node:crypto';
import type {PoolClient} from 'pg';
import {linkZoho,unsealMail,zohoServerClient} from '../admin/zoho-connectivity';

// Campaigns India v1.1. The OAuth application is shared, never the mail grant.
export const campaignScopes=['ZohoCampaigns.contact.READ','ZohoCampaigns.contact.CREATE','ZohoCampaigns.campaign.CREATE','ZohoCampaigns.campaign.UPDATE','ZohoCampaigns.campaign.READ'] as const;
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
let cached:{account:string;until:number;token:string}|undefined;
async function access({grant,account,oauth}:CampaignConfig,signal:AbortSignal){
 if(!oauth)throw Error('Campaign authorization required');
 if(cached?.account===account&&cached.until>Date.now())return cached.token;
 const r=await fetch('https://accounts.zoho.in/oauth/v2/token',{method:'POST',body:new URLSearchParams({...grant,grant_type:'refresh_token'}),signal,cache:'no-store',redirect:'error'});
 const data=r.ok?await r.json():null;
 if(typeof data?.access_token!=='string'||!data.access_token||/\s/.test(data.access_token))throw Error('Campaign grant rejected');
 cached={account,token:data.access_token,until:Date.now()+Math.max(0,Math.min(3600,Number(data.expires_in)||0)-120)*1000};
 return cached.token;
}
type Operation='getmailinglists'|'addlistandcontacts'|'addlistsubscribersinbulk'|'getlistsubscribers'|'createCampaign'|'sendcampaign'|'campaignreports'|'getcampaignrecipientsdata';
export async function zoho(cfg:CampaignConfig,op:Operation,params:Record<string,string>,signal:AbortSignal){
 return request(await access(cfg,signal),op,params,signal);
}
async function request(token:string,op:Operation,params:Record<string,string>,signal:AbortSignal){
 const response=await fetch('https://campaigns.zoho.in/api/v1.1/'+op,{method:'POST',headers:{Authorization:`Zoho-oauthtoken ${token}`,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({resfmt:'JSON',...params}),cache:'no-store',redirect:'error',signal});
 if(response.status===401)cached=undefined;
 if(!response.ok)throw Error('Campaign HTTP error');
 const json=await response.json(),data=json?.response??json;
 const code=String(data?.code??data?.Code);
 if(op==='getmailinglists'&&code==='2401'||op==='getcampaignrecipientsdata'&&code==='6303')return {list_of_details:[]};
 if(data?.status==='error'||code!==(op==='createCampaign'||op==='sendcampaign'?'200':'0'))throw Error('Campaign request not confirmed');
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
export async function checkRecipients(cfg:CampaignConfig,listkey:string,emails:string[],signal:AbortSignal){
 const remaining=new Set(emails);
 let start=1;
 while(start<=emails.length+1){
  const r=await zoho(cfg,'getlistsubscribers',{listkey,status:'active',sort:'asc',fromindex:String(start),range:'200'},signal);
  const page=r.list_of_details;
  if(!Array.isArray(page)||Number(r.requestdetails?.fromindex??start)!==start)throw Error('Missing list confirmation');
  for(const entry of page)if(!remaining.delete(String(entry.contact_email).trim().toLowerCase()))throw Error('Unexpected list member');
  if(page.length<Number(r.requestdetails?.range??200)||page.length===0)break;
  start+=page.length;
 }
 if(remaining.size)throw Error('Incomplete list');
}