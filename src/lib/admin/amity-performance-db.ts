import type {PoolClient} from 'pg';
import {transaction} from './db';
import {performanceChannelAllowed,type Channel,type Sample,type PerformanceRow} from '../amity-performance';
import {validatePublicControl,type PublicControl} from '../amity-production';
export async function getPerformanceControl(c:PoolClient):Promise<PublicControl|null>{
 const {rows}=await c.query('select public_performance_enabled as enabled,public_performance_revision as revision from welmity_admin.amity_policy where id=1');return validatePublicControl(rows[0]);
}
export async function savePerformanceControl(c:PoolClient,p:PublicControl){
 await c.query('select pg_advisory_xact_lock(784392621)');
 const {rows}=await c.query('update welmity_admin.amity_policy set public_performance_enabled=$1,public_performance_revision=public_performance_revision+1 where id=1 and public_performance_revision=$2 returning public_performance_enabled as enabled,public_performance_revision as revision',[p.enabled,p.revision]);return validatePublicControl(rows[0]);
}
// Fixed enumerations only, recorded by server after the existing quota and safety checks.
// No text, visitor identifier, request ID, headers, IP, or provider response body.
export async function recordPerformance(source:Channel,samples:readonly Sample[]){
 if(process.env.AMITY_MANAGED_POLICY!=='true'||!samples.length)return;
 if(source==='production'||source==='live_sandbox'){
  if(process.env.NODE_ENV!=='production')return;
 }else if(!performanceChannelAllowed(process.env.NODE_ENV,process.env.AMITY_MANAGED_POLICY,source))return;
 try{await transaction(async c=>{
  await c.query("set local statement_timeout = '1000ms'");await c.query("set local lock_timeout = '500ms'");
  if(source==='production'||source==='live_sandbox'){
   // Same policy lock as quota reservations and master-switch mutations.
   await c.query('select pg_advisory_xact_lock(784392621)');
   const {rows}=await c.query('select public_enabled,public_performance_enabled,live_sandbox_enabled from welmity_admin.amity_policy where id=1');
   if(source==='live_sandbox'&&rows[0]?.live_sandbox_enabled!==true)return;
   if(!performanceChannelAllowed(process.env.NODE_ENV,process.env.AMITY_MANAGED_POLICY,source,rows[0]?.public_enabled===true,rows[0]?.public_performance_enabled===true))return;
  }
  for(const s of samples.slice(0,3))await c.query(`insert into welmity_admin.amity_performance_daily as d(day,source,metric,outcome,count,total_ms,max_ms)
   values((now() at time zone 'UTC')::date,$1,$2,$3,1,$4,$4)
   on conflict(day,source,metric,outcome) do update set count=d.count+1,total_ms=d.total_ms+excluded.total_ms,max_ms=greatest(d.max_ms,excluded.max_ms) where d.count<1000`,[source,s.metric,s.outcome,s.ms]);
 });}catch{if(source==='production'||source==='live_sandbox')console.warn('AMITY: aggregate performance sample not recorded');/* best effort; no raw data or exception details */}
}
export async function listAmityPerformance(c:PoolClient){
 const ready=(await c.query("select to_regclass('welmity_admin.amity_performance_daily') is not null as ready")).rows[0].ready===true;
 const enabled=process.env.NODE_ENV==='development'&&process.env.AMITY_MANAGED_POLICY==='true';
 if(!ready)return {ready,enabled,publicControl:null,publicActive:false,rows:[]};
 // Old DB schemas remain readable until the additive migration is applied.
 const hasControl=(await c.query("select exists(select 1 from information_schema.columns where table_schema='welmity_admin' and table_name='amity_policy' and column_name='public_performance_enabled') as ready")).rows[0].ready===true;
 const publicControl=hasControl?await getPerformanceControl(c):null;
 const master=hasControl?(await c.query('select public_enabled from welmity_admin.amity_policy where id=1')).rows[0]?.public_enabled===true:false;
 const publicActive=performanceChannelAllowed(process.env.NODE_ENV,process.env.AMITY_MANAGED_POLICY,'production',master,publicControl?.enabled===true);
 const {rows}=await c.query<PerformanceRow>(`select day::text,source,metric,outcome,count,total_ms,max_ms from welmity_admin.amity_performance_daily where day between (now() at time zone 'UTC')::date-6 and (now() at time zone 'UTC')::date order by day desc,source,metric,outcome`);
 return {ready,enabled,publicControl,publicActive,rows};
}
