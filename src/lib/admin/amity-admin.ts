import type {PoolClient} from 'pg';
import {createHash} from 'node:crypto';
import {readFile,stat} from 'node:fs/promises';
import path from 'node:path';
import {transaction} from './db';
import {getPublicControl} from './amity-production-db';
import {validatePolicy,type AmityPolicy,type AmityProvider} from './amity-policy';
const columns='enabled,cloudflare,groq,first_provider,visitor_cap,daily_cap,cf_cap,groq_cap';
export async function getAmityPolicy(c:PoolClient):Promise<AmityPolicy|null>{const r=await c.query(`select ${columns} from welmity_admin.amity_policy where id=1`);return validatePolicy(r.rows[0]);}
export async function saveAmityPolicy(c:PoolClient,p:AmityPolicy){await c.query('select pg_advisory_xact_lock(784392621)');const r=await c.query('update welmity_admin.amity_policy set enabled=$1,cloudflare=$2,groq=$3,first_provider=$4,visitor_cap=$5,daily_cap=$6,cf_cap=$7,groq_cap=$8,updated_at=now() where id=1',[p.enabled,p.cloudflare,p.groq,p.first_provider,p.visitor_cap,p.daily_cap,p.cf_cap,p.groq_cap]);if(r.rowCount!==1)throw Error('AMITY policy is not initialized');}
export async function readManagedPolicy(){try{return await transaction(getAmityPolicy)}catch{return null;}}
// Reserve each actual provider attempt before making the network request. Counts persist across processes.
// No text, IP address, user name or patient information is stored; only a daily hashed random visitor cookie.
export async function reserveAmityAttempt(visitor:string,provider:AmityProvider,production=false,liveSandbox=false):Promise<boolean>{
 try{return await transaction(async c=>{
  await c.query('select pg_advisory_xact_lock(784392621)');if(production&&(await getPublicControl(c))?.enabled!==true)return false;if(liveSandbox&&(await c.query('select live_sandbox_enabled from welmity_admin.amity_policy where id=1')).rows[0]?.live_sandbox_enabled!==true)return false;const p=await getAmityPolicy(c);if(!p?.enabled||!p[provider])return false;
  const d=(await c.query("select (now() at time zone 'UTC')::date::text as day")).rows[0].day as string;
  const h=createHash('sha256').update('amity:'+d+':'+visitor).digest('hex');
  await c.query("delete from welmity_admin.amity_usage where day < $1::date-1",[d]);
  const n=(await c.query(`select coalesce(sum(attempts),0)::int as total,coalesce(sum(attempts) filter(where provider=$2),0)::int as provider,coalesce(sum(attempts) filter(where visitor_hash=$3),0)::int as visitor from welmity_admin.amity_usage where day=$1::date`,[d,provider,h])).rows[0];
  if(n.total>=p.daily_cap||n.provider>=(provider==='cloudflare'?p.cf_cap:p.groq_cap)||n.visitor>=p.visitor_cap)return false;
  await c.query(`insert into welmity_admin.amity_usage(day,visitor_hash,provider,attempts) values($1::date,$2,$3,1) on conflict(day,visitor_hash,provider) do update set attempts=welmity_admin.amity_usage.attempts+1`,[d,h,provider]);return true;
 });}catch{return false;}
}
async function medicalStats(){try{const f=path.join(process.cwd(),'public','amity-medical','index.json');const s=await stat(f);if(!s.isFile()||s.size>35_000_000)return null;const v=JSON.parse(await readFile(f,'utf8'));const counts:Record<string,number>={};for(const k of ['disease','medication','ambiguous'])if(Number.isSafeInteger(v.counts?.[k])&&v.counts[k]>=0)counts[k]=v.counts[k];const sources=Object.fromEntries(['doid','mondo','wikidata','rxnorm'].map(k=>{const x=v.sources?.[k];return [k,x?{version:typeof x.version==='string'?x.version.slice(0,100):null,status:typeof x.status==='string'?x.status.slice(0,80):'Imported',concepts:Number.isSafeInteger(x.concepts)?x.concepts:null,entities:Number.isSafeInteger(x.entities)?x.entities:null}:null]}));return {counts,sources,generatedAt:typeof v.generatedAt==='string'?v.generatedAt:null,bytes:s.size};}catch{return null;}}
export async function amityOverview(c:PoolClient){
 const ready=(await c.query("select to_regclass('welmity_admin.amity_policy') is not null and to_regclass('welmity_admin.amity_usage') is not null as ready")).rows[0].ready===true;
 const catalog=(await c.query(`select (select count(*)::int from public.welmity_providers where published and kind='hospital' and country='India') as hospitals,(select count(*)::int from public.welmity_providers where published and kind='doctor' and country='India') as doctors,(select count(*)::int from public.welmity_care_guides where published) as treatments`)).rows[0];
 const usage=ready?(await c.query(`select coalesce(sum(attempts),0)::int as attempts,coalesce(sum(attempts) filter(where provider='cloudflare'),0)::int as cloudflare,coalesce(sum(attempts) filter(where provider='groq'),0)::int as groq,count(distinct visitor_hash)::int as browsers from welmity_admin.amity_usage where day=(now() at time zone 'UTC')::date`)).rows[0]:null;
 const audit=(await c.query("select action,created_at from welmity_admin.audit where module='amity-control' order by created_at desc limit 20")).rows;
 return {ready,policy:ready?await getAmityPolicy(c):null,catalog,usage,audit,medical:await medicalStats(),managed:process.env.AMITY_MANAGED_POLICY==='true',development:process.env.NODE_ENV==='development',cloudflareConfigured:!!process.env.CLOUDFLARE_AI_TOKEN&&/^[a-f0-9]{32}$/i.test(process.env.CLOUDFLARE_ACCOUNT_ID??'')&&process.env.WELMITY_AI_FREE_PLAN_CONFIRMED==='true',groqConfigured:!!process.env.GROQ_API_KEY&&process.env.AMITY_GROQ_FREE_CONFIRMED==='true'};
}
