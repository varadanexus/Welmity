import 'server-only';
import {randomUUID} from 'node:crypto';
import {runtimeKey} from './indexnow-config';
import {withPublicationReads} from './publication-reads';
import {publicCopy} from './search-overrides';
import {transaction} from '../admin/db';
import {readPublishedCms} from '../cms-server';
import {copyText,cmsFields} from '../cms-fields';
import {localeOf} from '../locales';
import {origin,privateRoots,publicPaths,retiredPublicPaths,publicDatabase} from './search-config.mjs';
import {publicationEntities,submissionPrefixes} from './search-entities';
import {indexingActive,resolveSearch,releasedForSearch} from './search-policy';
import {revision} from './revision.mjs';

type Claim={items:Record<string,string|null>;cards:string|null;failures:number};
// Never derive URLs from request input. Retired paths require an acknowledged fingerprint.
function allowed(path:string,historical:boolean){
 if(path.length>512||!/^\/(?:[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)*)?$/.test(path))return false;
 const first=path.split('/')[1];
 const base=localeOf(first)==='en'?path:path.slice(first.length+1)||'/';
 if(privateRoots.includes(base.split('/')[1]))return false;
 return publicPaths.includes(base)||(historical&&retiredPublicPaths.includes(base))||submissionPrefixes.some(p=>base.startsWith(p+'/')&&!base.slice(p.length+1).includes('/'));
}

async function changesFor(state:Claim,until:number){
 if(process.env.WELMITY_USE_REMOTE_CATALOG!=='true'||process.env.WELMITY_USE_REMOTE_CMS!=='true'||
    process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/,'')!==publicDatabase)throw Error('Public sources not ready');
 const entries=Object.entries(state.items);
 if(!entries.length||entries.length>100)throw Error('Unexpected publication batch');
 const requested=entries.flatMap(([path,sent])=>{
  if(!allowed(path,sent!==null))throw Error('Unregistered public path');
  return !retiredPublicPaths.includes(path)&&(sent!==null||releasedForSearch(path))?[path]:[];
 });
 const [cms,copy]=await Promise.all([readPublishedCms(),publicCopy()]);
 if(!cms)throw Error('Public CMS unavailable');
 const entities=await publicationEntities(requested,cms,until);
 const candidates:Record<string,string|null>={};
 const paths:string[]=[];
 for(const [path,sent] of entries){
  if(Date.now()>=until)throw Error('Source deadline');
  const entity=entities.get(path);
  const page=entity?await resolveSearch(entity,copy):null;
  let hash:string|null=null;
  if(page?.primary&&page.sitemap&&entity){
   if(page.url!==origin+path||!entity.revision||path==='/treatments'&&!state.cards)throw Error('Incomplete publication');
   const nav=path==='/'?cmsFields.filter(f=>f.key.startsWith('nav.')).map(f=>copyText(cms,f.key)):null;
   hash=revision(path,[page.title,page.description,page.socialTitle,page.socialDescription,entity.name,entity.summary,entity.kind,entity.revision,
    entity.related,nav,path==='/treatments'?state.cards:null],'public-v2')!;
  }
  candidates[path]=hash;
   if(sent!==hash)paths.push(path);
 }
 return {paths,candidates};
}

function retryDelay(value:string|null,count:number){
 const minimum=3600*2**count;
 if(!value)return minimum;
 const seconds=/^\d+$/.test(value)?Number(value):(Date.parse(value)-Date.now())/1000;
 return Number.isNaN(seconds)?minimum:Math.max(minimum,Math.ceil(seconds));
}

// Only a read of the canonical release. No URL, headers or cookies from the initiating request.
async function current(build:string,key:string){
 if(runtimeKey(build)!==key)return false;
 const response=await fetch(origin+'/indexnow.txt',{cache:'no-store',redirect:'error',credentials:'omit',signal:AbortSignal.timeout(2000)});
 return response.status===200&&response.headers.get('x-welmity-release')===build&&
  response.headers.get('content-type')?.startsWith('text/plain')&&(await response.text())===key;
}

// Deadline includes work already performed by the EMS request. Leave three seconds
// of platform margin, then ten for pool acquisition, baseline, finish and commit.
export async function dispatchSearch(build:string,deadline:number,mode:'normal'|'backlog'='normal'){
 const key=runtimeKey(build);
 if(!indexingActive||!key||!Number.isFinite(deadline))return;
 const started=Date.now(),settleBy=Math.min(deadline,started+27000);
 const sendBy=settleBy-10000;
 if(sendBy-Date.now()<9000||!await current(build,key)||sendBy-Date.now()<7000)return;
 const nonce=randomUUID(),time=String(Date.now());
 const state=await transaction(async c=>{
  await c.query("set local statement_timeout = '2000ms'");
  if(mode==='backlog'){
   // The snapshot orders pending timestamps oldest first. Never claim for a
   // later edit or routine reconciliation alone. SQL remains the lease arbiter.
   const {rows}=await c.query<{needed:boolean}>(`select exists(
    select from jsonb_array_elements(welmity_admin.search_snapshot()->'queue') q
    where (q->>'pending')::timestamptz < timestamptz '2026-12-29 13:35:00+00'
     and (q->>'acknowledged')::boolean is false
   ) as needed`);
   if(!rows[0]?.needed)return null;
  }
  if(sendBy-Date.now()<7000)return null;
  return (await c.query<{claim:Claim|null}>(
   'select welmity_admin.search_claim($1,$2,$3) as claim',[build,nonce,time])).rows[0].claim;
 });
 if(!state)return;
 let status=0,delay=retryDelay(null,state.failures);
 const until=sendBy-4000;
 let stage='sources';
 try{
  const {paths,candidates}=await withPublicationReads(until,()=>changesFor(state,until));
  if(Date.now()>=until)throw Error('Preparation deferred');
  stage='prepare';
  const ready=await transaction(async c=>{
   await c.query("set local statement_timeout = '2000ms'");
   if(sendBy-Date.now()<3000)throw Error('Preparation deferred');
   return (await c.query<{ready:boolean}>(
    'select welmity_admin.search_prepare($1,$2::jsonb) as ready',[nonce,JSON.stringify(candidates)])).rows[0].ready;
  });
  if(!ready)return; // Superseded before send; the next wake sees pending edits.
  if(!paths.length)status=204;
  else{
   stage='release';
   if(sendBy-Date.now()<3000||!await current(build,key))throw Error('Release unavailable');
   const timeout=Math.min(6000,sendBy-Date.now());
   if(timeout<1000)throw Error('Delivery deferred');
   stage='provider';
   const response=await fetch('https://api.indexnow.org/indexnow',{method:'POST',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(timeout),
    headers:{'Content-Type':'application/json; charset=utf-8'},body:JSON.stringify({host:new URL(origin).host,key,keyLocation:origin+'/indexnow.txt',urlList:paths.map(p=>origin+p)})});
   status=response.status===204?0:response.status; // 204 is internal only.
   delay=retryDelay(response.headers.get('retry-after'),state.failures);
  }
 }catch{
  status=0;
  // No exception text, URLs, credentials, lease tokens or provider bodies.
  console.warn('Search delivery deferred',{stage,elapsedMs:Date.now()-started,sourceDeadline:Date.now()>=until,claimed:Object.keys(state.items).length});
 }
 await transaction(async c=>{await c.query("set local statement_timeout = '2000ms'");await c.query('select welmity_admin.search_finish($1,$2,$3)',
  [nonce,status,delay>31536000?-1:delay])});
}