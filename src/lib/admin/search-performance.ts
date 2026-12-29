import 'server-only';
import type {PoolClient} from 'pg';
import {transaction} from './db';
import {allowedPage} from './page-policy';
import {employeeProjection} from './employee-projection';
import {searchActions} from './modules';
import {publicEntities} from '../server/search-entities';
import {origin} from '../server/search-config.mjs';
import {point,type Sample} from './search-providers';
import {parseCsvRows,type Fields} from './search-model';
import {addDays,dataHeader,dateOK,day,daysBetween,metrics,type Actor,type Body,type Fail,type Log,type Point} from './intelligence';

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
  if(!(await c.query("select to_regprocedure('welmity_reporting.status(text)') installed")).rows[0].installed)return fail(503,'Reporting requires migration 180.');
  return {a,log,rights};
 };
 const limit=op==='list'||op==='connections'?90:31;
 if(!['Google','Bing'].includes(provider)||!['CSV','API'].includes(channel)||!dateOK(from)||!dateOK(to)||from>to||to>day()||daysBetween(from,to)>limit||!Number.isInteger(part)||part<0||part>19)return fail(400,`Choose a provider and 1–${limit} days ending no later than today.`);
 const previous=addDays(from,-daysBetween(from,to));
 const result=await transaction(async c=>{
  const {a,log,rights}=await check(c);
  const slice=String(b.slice??'date');
  const catalog=async()=> (await publicEntities()).map(e=>e.path);
  if(op==='list'&&slice==='paths'){
   if(!rights.includes('sync')||channel!=='API')return fail(403,'Sync permission required.');
   return {response:{paths:await catalog()}};
  }
  const overview=op==='list'&&slice==='date';
  const states=(await c.query(`select c.*,welmity_reporting.status(c.provider) status,
   case when usage_day=(now() at time zone 'UTC')::date then calls else 0 end used,next_at>now() busy
   from welmity_admin.search_connections c where provider=$1 or $2::boolean ${op==='list'?'':'for update'}`,[provider,overview])).rows;
  const state=states.find(s=>s.provider===provider),status=state.status;
  const ready=status.ready===true&&process.env.WELMITY_REPORTING_BUILD==='production'&&
   process.env.WELMITY_SEARCH_REPORTING==='enabled'&&process.env.SITE_ID==='02f41e9e-497c-4e0f-ab58-09821a4368ea'&&
   process.env.WELMITY_ADMIN_ORIGIN===origin&&new URL(r.url).origin===origin&&r.headers.get('host')===new URL(origin).host;
  if(op==='list'){
   if(!metrics.includes(slice)&&slice!=='details')return fail(400,'Unknown report.');
   const points:Point[]=[],details:Fields[]=[];
    const rows=(await c.query(`select kind,day::text,part,payload,updated from welmity_admin.search_samples where provider=$1 and channel=$2 and day >= $3::date and
     (case when $4::text='details' then not(kind=any($5::text[])) and day<=current_date else kind=$4 and day between $6::date and $7::date end)
     order by updated desc,day desc,part limit 330`,[provider,channel,day(1-state.retention),slice,metrics,previous,to])).rows;
    const registered=slice==='page'&&rows.length?new Set(await catalog()):null;
   let limited=false,bytes=0;
   for(const row of rows){
    bytes+=Buffer.byteLength(JSON.stringify(row.payload));if(bytes>2000000){limited=true;break}
    if(metrics.includes(row.kind)){
     for(const p of row.payload){if(points.length>=10000){limited=true;break}if(p.kind!=='page'||registered?.has(p.label))points.push(p)}
    }else for(const d of row.payload){if(details.length>=200){limited=true;break}details.push({...d,report:row.kind,captured:row.day,part:row.part})}
   }
   const samples={points,details,limited:limited||rows.length===330,updated:rows[0]?.updated??null};
   if(!overview)return {response:samples};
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
    const connections=Object.fromEntries(states.map(s=>[s.provider,!s.status.granted?'Not registered':!s.status.ready?'Check Worker':s.enabled?'Enabled':'Disabled']));
    return {response:{...samples,connections,rights,organic,configured:ready,enabled:state.enabled,calls:state.used,retention:state.retention,last_ok:state.last_ok,problem:state.problem,next_at:state.next_at,revision:state.revision,coverage,owner:a.is_owner,daily:!!state.report_daily,grantReady:!!status.granted,workerSeen:status.seen??null,queue:status.queue??'Idle',outcome:status.outcome??null}};
  }
  if(op==='connections'){
   const retention=Number(b.retention);
   if(!a.is_owner&&(b.daily!==undefined||b.enabled&&!state.enabled))return fail(403,'Owner activation required.');
   if(typeof b.enabled!=='boolean'||b.enabled&&!ready||!Number.isInteger(retention)||retention<7||retention>180||b.revision!==state.revision)return fail(409,'Check Worker, authorization, revision and retention (7–180 days).');
   const daily=b.enabled&&(a.is_owner?b.daily===true:state.report_daily);
   await c.query('select welmity_reporting.settings($1,$2,$3,$4,$5)',[provider,b.enabled,daily,retention,state.revision]);
   await store(c,provider,'API',[],retention,fail);await log('report_settings',provider);return {response:{notice:'Provider settings saved.'}};
  }
  if(op==='import'||op==='preview'){
   if(channel!=='CSV')return fail(400,'Select the CSV source.');
   const parsed=parsePerformanceCsv(String(b.csv),await catalog(),from,to,provider,fail);
   if(op==='preview'||b.preview===true)return {response:{notice:'CSV validated; no data was written.',preview:{rows:parsed.rows,days:new Set([...parsed.groups.values()].map(s=>s.day)).size,first:parsed.first,last:parsed.last}}};
   const groups=parsed.groups;
   await store(c,provider,'CSV',[...groups.values()],state.retention,fail);await log('report_import',provider);return {response:{notice:'CSV snapshots saved.'}};
  }
  const path=['inbound','inspection'].includes(kind)?String(b.path):'';
  const paths=op==='sync'&&['page','inbound','inspection'].includes(kind)?await catalog():[];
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
  if(status.queue!=='Idle')return fail(409,'A request is already outstanding. Refresh the cache view.');
  await c.query('select welmity_reporting.enqueue($1,$2,$3,$4,$5,$6,$7::jsonb)',[provider,kind,start,to,path,part,JSON.stringify(kind==='page'?paths:path?[path]:[])]);
  await log('report_queued',provider+':'+kind);
  return {response:{notice:'Queued for Worker pickup. Keep this session active and refresh the cache view after the next five-minute interval.'}};
 });
 return result.response;
}