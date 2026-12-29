import 'server-only';
import {origin} from '../server/search-config.mjs';
import {dateOK,day,metrics,type Point,type Body} from './intelligence';
import type {Fields} from './search-model';

export type Job={provider:string;kind:string;from:string;to:string;path:string;part:number;paths:string[];key:string;nonce:string;actor:string};
export type Sample={kind:string;day:string;part:string;payload:(Point|Fields)[]};
export class ProviderError extends Error{constructor(message:string,readonly wait=300){super(message)}}
const env=(provider:string)=>{
 const p=provider==='Google'?'WELMITY_GSC_':'WELMITY_BWT_';
 return {client_id:process.env[p+'CLIENT_ID']??'',client_secret:process.env[p+'CLIENT_SECRET']??'',refresh_token:process.env[p+'REFRESH_TOKEN']??''};
};
export const configured=(p:string)=>Object.values(env(p)).every(v=>!!v.trim())&&process.env.WELMITY_SEARCH_REPORTING==='enabled'&&process.env.CONTEXT==='production'&&process.env.NETLIFY==='true'&&process.env.SITE_ID==='02f41e9e-497c-4e0f-ab58-09821a4368ea'&&process.env.WELMITY_ADMIN_ORIGIN===origin;
const object=(x:unknown):x is Body=>!!x&&typeof x==='object'&&!Array.isArray(x);
const malformed=()=>new ProviderError('Unexpected provider data. Check API version and property.');
function array(x:unknown):Body[]{if(!Array.isArray(x)||!x.every(object))throw malformed();return x;}
async function json(url:string,options:RequestInit):Promise<Body>{
 const response=await fetch(url,{...options,signal:AbortSignal.timeout(6000),cache:'no-store',redirect:'error'});
 if(!response.ok){
  const retry=response.headers.get('retry-after')??'';
  const delay=/^\d+$/.test(retry)?Number(retry):Math.ceil((Date.parse(retry)-Date.now())/1000);
  const wait=Math.min(31536000,Math.max(response.status===429?3600:response.status===403?900:300,delay||0));
  throw new ProviderError(response.status===429?'Quota limited. Wait until the next eligible time.':[400,401,403].includes(response.status)?'Access rejected. Check read scope, refresh grant, quota and verified property.':'Provider unavailable. Retry after cooldown.',wait);
 }
 const reader=response.body?.getReader();if(!reader)throw malformed();
 const chunks:Buffer[]=[];let size=0;
 while(true){const {done,value}=await reader.read();if(done)break;
  size+=value.length;if(size>2097152){await reader.cancel();throw new ProviderError('Response exceeds 2 MiB. Use a filtered CSV instead.')}
  chunks.push(Buffer.from(value));
 }
 const result:unknown=JSON.parse(Buffer.concat(chunks).toString());if(!object(result))throw malformed();return result;
}
export function point(kind:string,date:string,label:unknown,clicks:unknown,impressions:unknown,position:unknown,paths:string[]):Point|null{
 if(!dateOK(date)||typeof label!=='string'||label.length>500||!label.trim()||typeof clicks!=='number'||typeof impressions!=='number'||![clicks,impressions].every(x=>Number.isSafeInteger(x)&&x>=0)||position!=null&&(typeof position!=='number'||!Number.isFinite(position)||position<0))throw malformed();
 if(kind==='page'){
  const url=new URL(label,origin);if(url.origin!==origin||url.username||url.password||!paths.includes(url.pathname))return null;
  label=url.pathname;
 }
 return {kind,day:date,label:String(label),clicks,impressions,position:typeof position==='number'&&position>0?position:null};
}
function bingDate(raw:unknown){
 const match=String(raw).match(/^\/Date\((\d+)([+-]\d{4})?\)\/$/);
 if(!match)return String(raw).slice(0,10);
 const zone=match[2]??'+0000';const mins=(Number(zone.slice(1,3))*60+Number(zone.slice(3)))*(zone[0]==='-'?-1:1);
 return new Date(Number(match[1])+mins*60000).toISOString().slice(0,10);
}
function pick(row:Body,keys:string[]){
 const data:Fields={};for(const key of keys){const v=row[key];if(['string','number','boolean'].includes(typeof v))data[key]=String(v).split(/[?#]/)[0].slice(0,300)}
 return data;
}
export async function fetchSamples(job:Job):Promise<{samples:Sample[];notice:string}>{
 const {provider,kind,from,to,path,part,paths}=job,google=provider==='Google';
 if(!configured(provider))throw new ProviderError('Reporting disabled by server policy.');
 const auth=await json(google?'https://oauth2.googleapis.com/token':'https://www.bing.com/webmasters/oauth/token',{method:'POST',body:new URLSearchParams({...env(provider),grant_type:'refresh_token'})});
 const scope=google?'https://www.googleapis.com/auth/webmasters.readonly':'Webmaster.read';
 const scopes=[scope.toLowerCase()];
 if(typeof auth.access_token!=='string'||!auth.access_token||auth.scope!=null&&!scopes.includes(String(auth.scope).toLowerCase()))throw new ProviderError('Reauthorize with only the required read scope.');
 const headers={Authorization:`Bearer ${auth.access_token}`,'Content-Type':'application/json'};
 const siteUrl='sc-domain:welmity.com',root='https://www.googleapis.com/webmasters/v3/sites/'+encodeURIComponent(siteUrl);
 const get=(url:string,data?:Body)=>json(url,{headers,...(data?{method:'POST',body:JSON.stringify(data)}:{})});
 let notice='';const groups=new Map<string,Point[]>();
 const add=(p:Point|null)=>{if(!p||p.day<from||p.day>to)return;const rows=groups.get(p.day)??[];if(rows.length<500)rows.push(p);else notice='Top 500 rows per date retained.';groups.set(p.day,rows)};
 const detail=(payload:Fields[])=>({samples:[{kind,day:day(),part:path?`${path}:${part}`:'0',payload:payload.slice(0,100)}],notice:payload.length>100?'First 100 observations only.':notice});
 if(google){
  if(kind==='inspection'){
   const res=await get('https://searchconsole.googleapis.com/v1/urlInspection/index:inspect',{siteUrl,inspectionUrl:origin+path});
   if(!object(res.inspectionResult)||!object(res.inspectionResult.indexStatusResult))throw malformed();
   return detail([{path,...pick(res.inspectionResult.indexStatusResult,['verdict','coverageState','lastCrawlTime','robotsTxtState','indexingState','googleCanonical'])}]);
  }
  if(kind==='sitemap')return detail(array((await get(root+'/sitemaps')).sitemap??[]).map(r=>pick(r,['path','lastSubmitted','lastDownloaded','errors','warnings','isPending'])));
  for(let startRow=0;startRow<500;startRow+=250){
   const res=await get(root+'/searchAnalytics/query',{startDate:from,endDate:to,type:'web',dataState:'final',dimensions:kind==='date'?['date']:['date',kind],rowLimit:250,startRow});
   const rows=array(res.rows??[]);
   for(const r of rows){if(!Array.isArray(r.keys))throw malformed();add(point(kind,r.keys[0],kind==='date'?r.keys[0]:r.keys[1],r.clicks,r.impressions,r.position,paths))}
   if(rows.length<250)break;if(startRow===250)notice='Top 500 rows only. Narrow the range for more detail.';
  }
 }else{
  const methods:Fields={date:'GetRankAndTrafficStats',page:'GetPageStats',query:'GetQueryStats',crawl:'GetCrawlStats',sitemap:'GetFeeds',inbound:'GetUrlLinks'};
  const params=new URLSearchParams({siteUrl:origin});if(kind==='inbound'){params.set('link',JSON.stringify(origin+path));params.set('page',String(part))}
  const {d}=await get('https://www.bing.com/webmaster/api.svc/json/'+methods[kind]+'?'+params);
  if(kind==='inbound'){
   if(!object(d))throw malformed();notice=`Bing page ${part+1} of ${Number(d.TotalPages)||0}.`;
   return detail(array(d.Details).map(r=>({path,...pick(r,['Url','AnchorText'])})));
  }
  const rows=array(d);
  if(kind==='sitemap')return detail(rows.map(r=>pick(r,['Url','Status','UrlCount','LastCrawled','Submitted'])));
  if(kind==='crawl')return {samples:rows.map(r=>({kind,day:bingDate(r.Date),part:'0',payload:[{day:bingDate(r.Date),...pick(r,['CrawledPages','CrawlErrors','InLinks','InIndex','Code4xx','Code5xx'])}]})).filter(r=>dateOK(r.day)&&r.day>=from&&r.day<=to).slice(0,31),notice};
  for(const r of rows){const date=bingDate(r.Date);add(point(kind,date,kind==='date'?date:r.Query,r.Clicks,r.Impressions,r.AvgImpressionPosition,paths))}
 }
 if(!metrics.includes(kind))throw malformed();
 return {samples:[...groups].map(([date,payload])=>({kind,day:date,part:'0',payload})),notice:notice||(!groups.size?'No matching observations. Existing cache unchanged.':'')};
}