import 'server-only';
import type {PoolClient} from 'pg';
import type {SearchBoard,Pulse} from './search-model';
import {publicPaths,releasedLocales} from '../server/search-config.mjs';
import {readPublic} from '../catalog-server';
import {localizedPath} from '../locales';
import {indexingActive,releasedForSearch} from '../server/search-policy';

// Publication register, not an external crawl. A truncated projection is never a count.
async function projection<T>(table:string,select:string,order:string){
 const rows:T[]=[];let total:number|undefined;
 for(let i=0;i<100;i++){
  const range:{total?:number}={};
  const page=await readPublic<T>(table,`select=${select}&order=${order}&limit=800&offset=${rows.length}`,range);
  if(!page||range.total===undefined||total!==undefined&&total!==range.total)throw Error('Incomplete publication register');
  total=range.total;rows.push(...page);if(rows.length===total)return rows;if(!page.length)break;
 }
 throw Error('Publication register truncated');
}
type Register={counts:Record<string,number>;families:Record<string,number>;items:{lang:string;path:string}[]};
export async function publicRegister(c:PoolClient,board:SearchBoard,english?:string[],offset=0){
 const roots=english??[...new Set([...publicPaths,...(await projection<{path:string}>('welmity_clinical','path','path&edition=not.is.null')).map(r=>r.path)])];
 const first=english?Math.max(0,offset-roots.length):-1;
 const {rows:[{register}]}=await c.query<{register:Register}>('select welmity_admin.search_register($1::text[],$2::text[],$3::int) register',[roots,releasedLocales,first]);
 const distribution={en:roots.length,...register.counts};
 const total=Object.values(distribution).reduce((a,b)=>a+b,0);
 const outside=roots.filter(p=>!releasedForSearch(p)).length;
 const eligible=total-outside;
 board.distribution=distribution;
 Object.assign(board.metrics,{'Published projection':String(total),'Index eligible':String(eligible),'Sitemap candidates':String(eligible),'Active sitemap on canonical host':indexingActive?String(eligible):'0','Outside release':String(outside)});
 board.metrics['Registered paths']??=String(total);
 const keys=english?roots.slice(offset,offset+60):[];
 const items=register.items.slice(0,60-keys.length);
 keys.push(...items.map(r=>localizedPath(r.path,r.lang)));
 if(english&&keys.length!==Math.max(0,Math.min(60,total-offset)))throw Error('Incomplete register window');
 return {keys,items,total,eligible,families:register.families};
}
// A PostgreSQL error aborts the transaction unless the failed section is rolled back.
export async function dashboardPart(c:PoolClient,board:SearchBoard,name:string,work:()=>Promise<unknown>){
 await c.query('savepoint search_part');
 try{await work()}catch(error){
  await c.query('rollback to savepoint search_part');
  const code=String((error as {code?:string}).code??'');
  if(code==='42501'||code.startsWith('28'))throw error;
  console.error('Search dashboard section unavailable',name,/^[A-Z0-9]{5}$/.test(code)?code:'projection');
  board.issues.push({path:'/',issue:name+' unavailable',fix:'Refresh to request a current snapshot.'});
 }
 await c.query('release savepoint search_part');
}
export async function executive(c:PoolClient,board:SearchBoard){
 const {links,metrics}=board;
 if(links['search-performance'])board.pulse=(await c.query<Pulse>(`select provider,
  case when not enabled then 'Disabled' when not coalesce((status->>'granted')::boolean,false) then 'Grant required' when not coalesce((status->>'ready')::boolean,false) then 'Worker unavailable' else coalesce(status->>'queue','Connected') end state,
  last_ok as "last",s.day::text,s.updated,(s.payload->0->>'clicks')::float8 clicks,(s.payload->0->>'impressions')::float8 impressions
  from (select provider,enabled,last_ok,retention,welmity_reporting.status(provider) status from welmity_admin.search_connections) p
  left join lateral (select day,updated,payload from welmity_admin.search_samples where provider=p.provider and channel='API' and kind='date' and day>=current_date-p.retention::int+1 and jsonb_array_length(payload)>0 order by day desc,updated desc limit 1) s on true order by provider`)).rows;
 const sections=['keywords','backlinks','competitors'].filter(s=>links['search-'+s]);
 if(sections.length){
  const row=(await c.query(`select count(*) filter(where section='keywords' and data->>'status'='Active' and (coalesce(data->>'landing','')='' or coalesce(data->>'opportunity','')<>'')) opportunities,
   count(*) filter(where section='backlinks') backlinks,count(*) filter(where section='backlinks' and data->>'status'='Acquired') acquired,
   count(*) filter(where section='backlinks' and nullif(data->>'followUp','')<=current_date::text and data->>'status' not in ('Rejected','Archived','Done')) due,
   count(*) filter(where section='competitors' and data->>'status' in ('Open','In progress')) competitors from welmity_admin.search_records where section=any($1::text[])`,[sections])).rows[0];
  if(sections.includes('keywords'))metrics.Opportunities=row.opportunities;
  if(sections.includes('backlinks'))Object.assign(metrics,{Backlinks:row.backlinks,Acquired:row.acquired,'Outreach due':row.due});
  if(sections.includes('competitors'))metrics['Open competitors']=row.competitors;
 }
}