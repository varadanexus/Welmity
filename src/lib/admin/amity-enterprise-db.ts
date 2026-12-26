import type {PoolClient} from 'pg';
import {transaction} from './db';
import {enterpriseEditable} from './amity-live-db';
import {initial,validateEnterprise,preferredOrder,type Enterprise,type Provider,type ProviderStats} from '../amity-enterprise';
// The summary grant does not authorize fetching policy snapshots, history or performance data.
export async function routingSummary(c:PoolClient){
 const {rows:[row]}=await c.query("select revision,snapshot->'paused' paused,snapshot->'routing' routing from welmity_admin.amity_enterprise_versions order by revision desc limit 1");
 if(!row){const {paused,routing}=initial();return {revision:0,paused,routing};}
 if(typeof row.paused!=='boolean'||!['fixed','adaptive'].includes(row.routing))throw Error('Invalid routing summary');
 return {revision:Number(row.revision),paused:row.paused,routing:row.routing};
}
async function current(c:PoolClient){const {rows}=await c.query('select revision,snapshot,created_at from welmity_admin.amity_enterprise_versions order by revision desc limit 1');const row=rows[0];if(!row)return {revision:0,config:initial()};const config=validateEnterprise(row.snapshot);if(!config)throw Error('Invalid enterprise configuration');return {revision:Number(row.revision),config};}
async function stats(c:PoolClient,source:'sandbox'|'preview'):Promise<ProviderStats[]>{const {rows}=await c.query(`select metric as provider,sum(count)::int as attempts,coalesce(sum(count) filter(where outcome='accepted'),0)::int as accepted,sum(total_ms)::float8 as "totalMs" from welmity_admin.amity_performance_daily where day>=(now() at time zone 'UTC')::date-6 and day<=(now() at time zone 'UTC')::date and source=$1 and metric in ('cloudflare','groq') group by metric`,[source]);return rows;}
export async function enterpriseOverview(c:PoolClient){const v=await current(c);const {rows:history}=await c.query('select revision,created_at::text from welmity_admin.amity_enterprise_versions order by revision desc limit 30');return {...v,history,sandbox:await stats(c,'sandbox'),preview:await stats(c,'preview'),development:process.env.NODE_ENV==='development',editable:await enterpriseEditable(c),managed:process.env.AMITY_MANAGED_POLICY==='true'};}
export async function saveEnterprise(c:PoolClient,expected:number,config:Enterprise|null,restore:number|null){await c.query('select pg_advisory_xact_lock(784392622)');const old=await current(c);if(old.revision!==expected)return {ok:false,reason:'stale'};if(old.revision>=500)return {ok:false,reason:'version-limit'};if(restore!==null){const {rows}=await c.query('select snapshot from welmity_admin.amity_enterprise_versions where revision=$1',[restore]);config=validateEnterprise(rows[0]?.snapshot);if(!config)return {ok:false,reason:'missing-version'}; // rollback must not silently resume paused AI
 config={...config,paused:old.config.paused||config.paused};}
 if(!config)return {ok:false,reason:'invalid'};const revision=old.revision+1;await c.query('insert into welmity_admin.amity_enterprise_versions(revision,snapshot) values($1,$2::jsonb)',[revision,JSON.stringify(config)]);return {ok:true,revision};}
// Fail closed when the new control cannot be read. No external inference here.
export async function enterpriseRoute<T extends Provider>(providers:T[],source:'sandbox'|'preview',explicit:boolean){try{return await transaction(async c=>{const {config}=await current(c);if(config.paused)return null;return preferredOrder(providers,config.routing==='adaptive'&&!explicit?await stats(c,source):[],config.routing==='adaptive'&&!explicit);});}catch{return null;}}
