// Server only. Never serialize the resolver result into settings.
export function zeptoConfig(){
 const read=(name:string)=>process.env[`WELMITY_ZEPTO_${name}`]?.trim()||'';
 const endpoint=['https://cpaas.zoho.in/v1.1/email','https://api.zeptomail.in/v1.1/email'].find(url=>url===read('API_URL'));
 const raw=read('API_KEY').replace(/^Zoho-enczapikey\s+/i,'');
 const token=raw&&!/\s/.test(raw)?raw:'';
 const from=read('FROM_EMAIL'),name=read('FROM_NAME');
 const sender=/^[a-z0-9._+-]+@welmity\.com$/i.test(from)&&!!name;
 const agent=read('AGENT'),secret=read('WEBHOOK_KEY');
 const webhook=!!agent&&secret.length>=24;
 const unit=Number(read('PAISE_PER_RECIPIENT'));
 const cost=Number.isSafeInteger(unit)&&unit>=1&&unit<=100000?unit:null;
 const domain=read('DOMAIN_KEYS');
 const client_id=process.env.WELMITY_ZOHO_OAUTH_CLIENT_ID?.trim()||'';
 const client_secret=process.env.WELMITY_ZOHO_OAUTH_CLIENT_SECRET?.trim()||'';
 const refresh_token=read('OAUTH_REFRESH_TOKEN');
 const oauth=!!(client_id&&client_secret&&refresh_token);
 const domainKey=/^[-\w]{1,150}$/.test(domain);
 const canVerify=!!(endpoint&&oauth&&domainKey&&agent);
 const info={endpoint,region:endpoint?'India':null,key:!!token,sender,agent:!!agent,webhook,cost,domainKey,oauth,canVerify};
 return {endpoint,token,from,name,sender,agent,secret,domain,credentials:{client_id,client_secret,refresh_token},info};
}

// One short-lived access token per verification cycle.
// Only the result is cached in om_control; tokens never enter the database.
export async function verifyZepto(config:ReturnType<typeof zeptoConfig>){
 if(!config.info.canVerify)return [];
 const options={redirect:'error',cache:'no-store',signal:AbortSignal.timeout(6500)} as const;
 const response=await fetch('https://accounts.zoho.in/oauth/v2/token',{...options,method:'POST',
  body:new URLSearchParams({...config.credentials,grant_type:'refresh_token'})});
 if(!response.ok)return [];
 const token=(await response.json())?.access_token;
 if(typeof token!=='string'||!token||/\s/.test(token))return [];
 async function get(path:string){
  const result=await fetch('https://cpaas.zoho.in/v1.1/'+path,{...options,headers:{Authorization:`Zoho-oauthtoken ${token}`}});
  if(!result.ok)return null;
  return (await result.json())?.data;
 }
 const domain=await get('domains/'+config.domain);
 return domain?.is_verified===true&&domain.domain_key===config.domain&&domain.domain_name==='welmity.com'?['welmity.com']:[];
}