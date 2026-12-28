import 'server-only';
import {transaction} from '../admin/db';
import {localeOf} from '../locales';
import {origin,privateRoots,publicPaths,retiredPublicPaths} from './search-config.mjs';
import {publicEntities,submissionPrefixes} from './search-entities';
import {indexingActive,resolveSearch} from './search-policy';
import {revision} from './revision.mjs';

// Revalidate even previously delivered paths; never accept a URL from an event.
function allowed(path:string,historical=false){
 if(path.length>512||!/^\/(?:[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)*)?$/.test(path))return false;
 const first=path.split('/')[1];
 const base=localeOf(first)==='en'?path:path.slice(first.length+1)||'/';
 if(privateRoots.includes(base.split('/')[1]))return false;
 return publicPaths.includes(base)||(historical&&retiredPublicPaths.includes(base))||submissionPrefixes.some(p=>base.startsWith(p+'/')&&!base.slice(p.length+1).includes('/'));
}
async function snapshot(){
 if(process.env.WELMITY_USE_REMOTE_CATALOG!=='true'||process.env.WELMITY_USE_REMOTE_CMS!=='true'||
   process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/,'')!=='https://gokdkwtgudroxvkmibmn.supabase.co')throw Error('Public sources not ready');
 const result=new Map<string,string>();
 for(const e of await publicEntities()){
  const page=await resolveSearch(e);
  if(!page?.primary||!page.sitemap||!allowed(e.path)||page.url!==origin+e.path)continue;
  if(result.has(e.path))throw Error('Ambiguous canonical');
  result.set(e.path,revision(e.path,[page.title,page.description,e.name,e.summary,e.kind,e.revision,e.related,page.lastModified], 'public-v1')!);
 }
 if(!result.has('/'))throw Error('Incomplete inventory');
 return result;
}
function retryDelay(value:string|null,count:number){
 const minimum=Math.min(3600,120*2**count);
 const seconds=value&&/^\d+$/.test(value)?Number(value):value?(Date.parse(value)-Date.now())/1000:0;
 return Math.max(minimum,Math.ceil(seconds||0));
}
export async function deliver(nonce:string,key:string){
 if(!indexingActive)return;
 const state=await transaction(async c=>(await c.query<{generation:string;sent:Record<string,string>;failures:number}>(
  `update welmity_admin.search_delivery set wake_id=null,lease=$1, due=now()+interval '2 minutes'
   where enabled and dirty and wake_id=$1 and failures<5 and due>clock_timestamp() returning generation,sent,failures`,[nonce])).rows[0]);
 if(!state)return;
 const sent=new Map(Object.entries(state.sent));
 let status=0,more=true,delay=60,stop=false;
 try{
  const current=await snapshot();
  const changes=[...new Set([...sent.keys(),...current.keys()])].filter(p=>allowed(p,sent.has(p))&&sent.get(p)!==current.get(p));
  const batch=changes.slice(0,100);
  more=changes.length>batch.length;
  if(batch.length){
   const ready=await transaction(async c=>(await c.query(`select 1 from welmity_admin.search_delivery
    where enabled and lease=$1 and generation=$2 and due>clock_timestamp()+interval '15 seconds'`,[nonce,state.generation])).rowCount===1);
   if(!ready)throw Error('Stale publication snapshot');
   else {
    const response=await fetch('https://api.indexnow.org/indexnow',{method:'POST',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(6000),
     headers:{'Content-Type':'application/json; charset=utf-8'},body:JSON.stringify({host:new URL(origin).host,key,keyLocation:origin+'/indexnow.txt',urlList:batch.map(p=>origin+p)})});
    status=response.status;
    if(status===200||status===202){
     for(const path of batch){const hash=current.get(path);if(hash)sent.set(path,hash);else sent.delete(path)}
    }else{
     stop=![408,429].includes(status)&&status<500;
     delay=retryDelay(response.headers.get('retry-after'),state.failures);
    }
   }
  }else status=204;
 }catch{status=0;delay=retryDelay(null,state.failures)}
  const success=status===200||status===202||status===204&&!stop;
 if(delay>86400){stop=true;delay=86400}
 const failures=success?0:stop?5:state.failures+1;
 await transaction(async c=>{await c.query(`update welmity_admin.search_delivery set sent=$2::jsonb,
  dirty=($3 or generation<>$4),due=now()+$5::int*interval '1 second',failures=$6,attempts=0,outcome=$7,lease=null
  where lease=$1 and enabled`,[nonce,JSON.stringify(Object.fromEntries(sent)),more||!success,state.generation,delay,failures,status])});
 if(failures>=5)console.error('IndexNow paused: inspect delivery state',status);
}