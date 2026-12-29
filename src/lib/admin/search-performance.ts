import 'server-only';
import {randomUUID} from 'node:crypto';
import type {PoolClient} from 'pg';
import {transaction} from './db';
import {allowedPage} from './page-policy';
import {employeeProjection} from './employee-projection';
import {searchActions} from './modules';
import {publicEntities} from '../server/search-entities';
import {origin} from '../server/search-config.mjs';
import {configured,fetchSamples,point,ProviderError,type Job,type Sample} from './search-providers';
import {parseCsvRows,type Fields} from './search-model';
import {dataHeader,dateOK,day,daysBetween,metrics,type Actor,type Body,type Fail,type Log,type Point} from './intelligence';

export async function store(c:PoolClient,p:string,channel:string,samples:Sample[],retention:number,fail:Fail){
 for(const s of samples){
  if(s.day<day(1-retention)||s.day>day()||Buffer.byteLength(JSON.stringify(s.payload))>490000)return fail(400,'Outside retention or oversized sample. Reduce the range.');
  await c.query(`insert into welmity_admin.search_samples(provider,channel,kind,day,part,payload) values($1,$2,$3,$4,$5,$6)
   on conflict(provider,channel,kind,day,part) do update set payload=excluded.payload,updated=now()`,[p,channel,s.kind,s.day,s.part,JSON.stringify(s.payload)]);
 }
 await c.query(`delete from welmity_admin.search_samples where provider=$1 and day<$2::date`,[p,day(1-retention)]);
 await c.query(`delete from welmity_admin.search_samples where ctid in (select tid from (select ctid tid,row_number() over w n,sum(octet_length(payload::text)) over w bytes from welmity_admin.search_samples where provider=$1 window w as (order by updated desc,day desc,kind,part,channel)) ranked where n>600 or bytes>8388608)`,[p]);
}

function parsePerformanceCsv(input:string,paths:string[],from:string,to:string,provider:string,fail:Fail){
 const rows=parseCsvRows(input),header=rows.shift()?.map(v=>v.trim());
 if(!header||!rows.length||rows.length>500)fail(400,'CSV must contain a header and no more than 500 data rows.');
 const normalized=header.join(',')===dataHeader.join(',')?rows.map(r=>({day:r[0],kind:r[1],label:r[2],clicks:r[3],impressions:r[4],position:r[5]})):
  (()=>{const date=header.findIndex(h=>h.toLowerCase()==='date'),clicks=header.findIndex(h=>h.toLowerCase()==='clicks'),impressions=header.findIndex(h=>h.toLowerCase()==='impressions'),position=header.findIndex(h=>['position','avg. position','avg position','average position','avgimpressionposition'].includes(h.toLowerCase())),dimension=header.findIndex(h=>['page','url','top pages','query','keyword','top queries'].includes(h.toLowerCase()));if(date<0||clicks<0||impressions<0||position<0)fail(400,provider==='Bing'?'Use the normalized Bing template or a native Bing Webmaster export containing Date, Clicks, Impressions and Avg. position.':'Use the normalized template or a native Google Search Console Date export. Dimension exports need the normalized template so dates are not fabricated.');const name=dimension<0?'date':['page','url','top pages'].includes(header[dimension].toLowerCase())?'page':['query','keyword','top queries'].includes(header[dimension].toLowerCase())?'query':'date';return rows.map(r=>({day:r[date],kind:name,label:name==='date'?r[date]:r[dimension],clicks:r[clicks],impressions:r[impressions],position:r[position]}))})();
 const groups=new Map<string,Sample>();let first='',last='';
 try{for(const row of normalized){if(!metrics.includes(row.kind)||!dateOK(row.day)||row.day<from||row.day>to||!/^[0-9]+$/.test(row.clicks)||!/^[0-9]+$/.test(row.impressions)||row.position&&!/^[0-9]+(?:\.[0-9]+)?$/.test(row.position))throw Error();const p=point(row.kind,row.day,row.kind==='date'?row.day:row.label,+row.clicks,+row.impressions,row.position?+row.position:null,paths);if(!p)throw Error();const key=p.day+p.kind,s=groups.get(key)??{kind:p.kind,day:p.day,part:'0',payload:[]};if(s.payload.some(v=>v.label===p.label))throw Error();s.payload.push(p);groups.set(key,s);first=!first||p.day<first?p.day:first;last=!last||p.day>last?p.day:last;}}catch{return fail(400,'Check CSV header, dates, registered paths, dimensions, duplicate labels and numeric values.')}
 return {groups,rows:normalized.length,first,last};
}

export async function performanceAction(r:Request,b:Body,fail:Fail,authorize:(c:PoolClient)=>Promise<{a:Actor;log:Log}>){
 const provider=String(b.provider),op=String(b.op),kind=String(b.kind),from=String(b.from),to=String(b.to),channel=String(b.channel),part=Number(b.part??0);
 const check=async(c:PoolClient)=>{
  const {a,log}=await authorize(c);
  const rights=searchActions.filter(k=>k.startsWith('search-performance.')&&(a.is_owner||a.permissions.includes(k))).map(k=>k.split('.')[1]);
  if(a.qa_account||a.must_change_password||!allowedPage(a,'search/search-performance')||!a.is_owner&&!a.permissions.includes('search-performance.read')||op!=='list'&&!(rights.includes(op)||op==='preview'&&rights.includes('import')))return fail(403,'Performance permission required.');
  if(!(await c.query("select to_regclass('welmity_admin.search_connections') installed")).rows[0].installed)return fail(503,'Migration 176 required.');
  return {a,log,rights};
 };
 if(!['Google','Bing'].includes(provider)||!['CSV','API'].includes(channel)||!dateOK(from)||!dateOK(to)||from>to||to>day()||daysBetween(from,to)>31||!Number.isInteger(part)||part<0||part>19)return fail(400,'Choose a provider and 1–31 days ending no later than today.');
 const previous=day(-daysBetween(from,to));
 const result=await transaction(async c=>{
  const {a,log,rights}=await check(c);
  const paths=(await publicEntities()).map(e=>e.path);
  const state=(await c.query(`select *,case when usage_day=$2::date then calls else 0 end used,next_at>now() busy from welmity_admin.search_connections where provider=$1 ${op==='list'?'':'for update'}`,[provider,day()])).rows[0];
  const ready=configured(provider)&&new URL(r.url).origin===origin&&r.headers.get('host')===new URL(origin).host;
  if(op==='list'){
   const points:Point[]=[],details:Fields[]=[];
    const rows=(await c.query(`select kind,day::text,part,payload,updated from welmity_admin.search_samples where provider=$1 and channel=$2 and day >= $3::date and (case when kind=any($4::text[]) then day between $5::date and $6::date else day<=current_date end) order by updated desc,day desc limit 330`,[provider,channel,day(1-state.retention),metrics,previous,to])).rows;
   let limited=false,bytes=0;
   for(const row of rows){
    bytes+=Buffer.byteLength(JSON.stringify(row.payload));if(bytes>2000000){limited=true;break}
    if(metrics.includes(row.kind)){
     for(const p of row.payload as Point[]){if(points.length>=10000){limited=true;break}if(p.kind!=='page'||paths.includes(p.label))points.push(p)}
    }else for(const d of row.payload){if(details.length>=200){limited=true;break}details.push({...d,report:row.kind,captured:row.day,part:row.part})}
   }
   const attribution=a.is_owner||allowedPage(a,'leads/leads-reports')&&['leads.view_all','leads.reports'].every(k=>a.permissions.includes(k));
   let organic:number|null=null;
   if(attribution){
    await c.query("select set_config('welmity.lead_owner',$1,true)",[a.id]);
    const scoped=!a.is_owner&&(await employeeProjection(c))?.restricted;
    const cases=allowedPage(a,'patients/patient-cases');
    organic=(await c.query(`select count(distinct e.reference)::int n from welmity_admin.amity_live_enquiries e
     left join welmity_admin.patient_coordination_cases pc on pc.enquiry=e.reference
     where e.created_at >= ($1::date::timestamp at time zone 'UTC') and e.created_at < (($2::date+1)::timestamp at time zone 'UTC')
     and not e.qa_record and e.expires_at>now() and e.source not in ('manual','chat') and e.archived_at is null
     and (pc.id is null or (not pc.qa_record and (pc.remove_at is null or pc.remove_at>now())))
     and e.website_details#>>'{preferences,utm_medium,0}'='organic' and e.website_details#>>'{preferences,utm_source,0}'=$3
     and (pc.id is null or $4::boolean or ($5::boolean and pc.coordinator=$6::uuid))
     ${scoped?'and (e.assigned_to is null or welmity_admin.employee_visible(e.assigned_to)) and (pc.coordinator is null or welmity_admin.employee_visible(pc.coordinator))':''}`,
     [from,to,provider.toLowerCase(),a.is_owner||cases&&a.permissions.includes('cases.view_all'),cases&&a.permissions.includes('cases.view_assigned'),a.id])).rows[0].n;
   }
    const coverage=(await c.query(`select channel,min(day)::text first_day,max(day)::text last_day,count(distinct day)::int days from welmity_admin.search_samples where provider=$1 and channel=$2 group by channel`,[provider,channel])).rows[0];
    return {response:{rights,paths,points,details,limited:limited||rows.length===330,organic,updated:rows[0]?.updated??null,configured:ready,enabled:state.enabled,calls:state.used,retention:state.retention,last_ok:state.last_ok,problem:state.problem,next_at:state.next_at,revision:state.revision,coverage}};
  }
  if(op==='connections'){
   const retention=Number(b.retention);
   if(typeof b.enabled!=='boolean'||b.enabled&&!ready||!Number.isInteger(retention)||retention<7||retention>180||b.revision!==state.revision)return fail(409,'Check server configuration, revision and retention (7–180 days).');
   await c.query('update welmity_admin.search_connections set enabled=$2,retention=$3,revision=revision+1,lease=null where provider=$1',[provider,b.enabled,retention]);
   await store(c,provider,'API',[],retention,fail);await log('report_settings',provider);return {response:{notice:'Provider settings saved.'}};
  }
  if(op==='import'||op==='preview'){
   if(channel!=='CSV')return fail(400,'Select the CSV source.');
   const parsed=parsePerformanceCsv(String(b.csv),paths,from,to,provider,fail);
   if(op==='preview'||b.preview===true)return {response:{notice:'CSV validated; no data was written.',preview:{rows:parsed.rows,days:new Set([...parsed.groups.values()].map(s=>s.day)).size,first:parsed.first,last:parsed.last}}};
   const groups=parsed.groups;
   await store(c,provider,'CSV',[...groups.values()],state.retention,fail);await log('report_import',provider);return {response:{notice:'CSV snapshots saved.'}};
  }
  const path=['inbound','inspection'].includes(kind)?String(b.path):'';
  const allowed=provider==='Google'?[...metrics,'sitemap','inspection']:['date','page','query','sitemap','crawl','inbound'];
  if(op!=='sync'||!ready||!state.enabled||channel!=='API'||!allowed.includes(kind)||(['inbound','inspection'].includes(kind)&&(!paths.includes(path)||path.length>280))||kind!=='inbound'&&part!==0||from<day(1-state.retention))return fail(409,'Check connection, authorized report, retention and registered URL.');
  let start=from;
  if(b.incremental===true&&metrics.includes(kind)){
   const latest=(await c.query(`select max(day)::text latest from welmity_admin.search_samples where provider=$1 and channel='API' and kind=$2 and day between $3::date and $4::date`,[provider,kind,from,to])).rows[0].latest;
   if(latest)start=latest;
  }
  const key=JSON.stringify([kind,...(provider==='Google'&&metrics.includes(kind)?[start,to]:[path,part])]);
  const recent=state.recent as Record<string,number>;
  if(state.busy||state.used>=24||recent[key]>Date.now()-900000)return fail(429,'Cooldown, duplicate within 15 minutes or daily budget reached. Use cached data.');
  const nonce=randomUUID();
  await c.query(`update welmity_admin.search_connections set lease=$2,usage_day=$3,calls=$4,next_at=now()+interval '60 seconds' where provider=$1`,[provider,nonce,day(),state.used+1]);
  await log('report_start',provider+':'+kind);
  return {job:{provider,kind,from:start,to,path,part,paths,key,nonce,actor:a.id} satisfies Job};
 });
 if(!result.job)return result.response;
 const job=result.job;
 let samples:Sample[]=[],notice='',problem='',wait=30;
 try{({samples,notice}=await fetchSamples(job))}catch(e){problem=e instanceof ProviderError?e.message:'Connection timed out or response invalid. Check provider and retry later.';wait=e instanceof ProviderError?e.wait:300}
 return transaction(async c=>{
  const {a,log}=await check(c);
  const state=(await c.query('select retention,recent from welmity_admin.search_connections where provider=$1 and enabled and lease=$2 for update',[provider,job.nonce])).rows[0];
  if(!state||a.id!==job.actor)return fail(409,'Sync superseded. Refresh.');
  const recent=Object.fromEntries(Object.entries(state.recent as Record<string,number>).filter(([,time])=>time>Date.now()-900000));
  if(!problem){await store(c,provider,'API',samples,state.retention,fail);recent[job.key]=Date.now()}
  await c.query(`update welmity_admin.search_connections set lease=null,next_at=now()+make_interval(secs=>$2),problem=$3,last_ok=case when $3::text is null then now() else last_ok end,recent=$4 where provider=$1`,[provider,wait,problem||null,recent]);
  await log(problem?'report_failed':'report_synced',provider+':'+kind);return {notice:problem||notice||'Provider snapshot saved.'};
 });
}