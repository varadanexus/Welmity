import {createHash} from 'node:crypto';

// Campaigns India v1.1. The OAuth application is shared, never the mail grant.
export function campaignConfig(){
 const grant={client_id:process.env.WELMITY_ZOHO_OAUTH_CLIENT_ID?.trim()||'',client_secret:process.env.WELMITY_ZOHO_OAUTH_CLIENT_SECRET?.trim()||'',refresh_token:process.env.WELMITY_CAMPAIGN_OAUTH_REFRESH_TOKEN?.trim()||''};
 const unit=Number(process.env.WELMITY_CAMPAIGN_PAISE_PER_RECIPIENT);
 const topic=process.env.WELMITY_CAMPAIGN_TOPIC_ID?.trim()||'';
 const oauth=!!(grant.client_id&&grant.client_secret&&grant.refresh_token);
 const valid=oauth&&Number.isSafeInteger(unit)&&unit>0&&unit<=100000&&(!topic||/^\d{1,30}$/.test(topic));
 const account=createHash('sha256').update(JSON.stringify(grant)).digest('hex');
 const binding=createHash('sha256').update(JSON.stringify([account,unit,topic])).digest('hex');
 return {grant,unit,topic,oauth,valid,account,binding};
}
let cached:{account:string;until:number;token:string}|undefined;
async function access(signal:AbortSignal){
 const {grant,account,oauth}=campaignConfig();
 if(!oauth)throw Error('Campaign authorization required');
 if(cached?.account===account&&cached.until>Date.now())return cached.token;
 const r=await fetch('https://accounts.zoho.in/oauth/v2/token',{method:'POST',body:new URLSearchParams({...grant,grant_type:'refresh_token'}),signal,cache:'no-store',redirect:'error'});
 const data=r.ok?await r.json():null;
 if(typeof data?.access_token!=='string'||!data.access_token||/\s/.test(data.access_token))throw Error('Campaign grant rejected');
 cached={account,token:data.access_token,until:Date.now()+Math.max(0,Math.min(3600,Number(data.expires_in)||0)-120)*1000};
 return cached.token;
}
type Operation='getmailinglists'|'addlistandcontacts'|'addlistsubscribersinbulk'|'getlistsubscribers'|'createCampaign'|'sendcampaign'|'campaignreports'|'getcampaignrecipientsdata';
export async function zoho(op:Operation,params:Record<string,string>,signal:AbortSignal){
 const token=await access(signal);
 const response=await fetch('https://campaigns.zoho.in/api/v1.1/'+op,{method:'POST',headers:{Authorization:`Zoho-oauthtoken ${token}`,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({resfmt:'JSON',...params}),cache:'no-store',redirect:'error',signal});
 if(response.status===401)cached=undefined;
 if(!response.ok)throw Error('Campaign HTTP error');
 const json=await response.json(),data=json?.response??json;
 const code=String(data?.code??data?.Code);
 if(op==='getmailinglists'&&code==='2401'||op==='getcampaignrecipientsdata'&&code==='6303')return {list_of_details:[]};
 if(data?.status==='error'||code!==(op==='createCampaign'||op==='sendcampaign'?'200':'0'))throw Error('Campaign request not confirmed');
 return data;
}
export async function checkCampaigns(){
 const r=await zoho('getmailinglists',{fromindex:'1',range:'1',sort:'asc'},AbortSignal.timeout(6000));
 return Array.isArray(r.list_of_details)?['welmity.com']:[];
}
export function providerKey(value:unknown):string{
 if(typeof value!=='string'||!/^[-a-zA-Z0-9_]{1,160}$/.test(value))throw Error('Missing campaign reference');
 return value;
}
export async function checkRecipients(listkey:string,emails:string[],signal:AbortSignal){
 const remaining=new Set(emails);
 let start=1;
 while(start<=emails.length+1){
  const r=await zoho('getlistsubscribers',{listkey,status:'active',sort:'asc',fromindex:String(start),range:'200'},signal);
  const page=r.list_of_details;
  if(!Array.isArray(page)||Number(r.requestdetails?.fromindex??start)!==start)throw Error('Missing list confirmation');
  for(const entry of page)if(!remaining.delete(String(entry.contact_email).trim().toLowerCase()))throw Error('Unexpected list member');
  if(page.length<Number(r.requestdetails?.range??200)||page.length===0)break;
  start+=page.length;
 }
 if(remaining.size)throw Error('Incomplete list');
}