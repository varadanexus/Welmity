import type {PoolClient} from 'pg';
import {transaction} from './db';
import type {Channel,Sample,PerformanceRow} from '../amity-performance';
// Fixed enumerations only, recorded by server after the existing quota and safety checks.
// No text, visitor identifier, request ID, headers, IP, or provider response body.
export async function recordPerformance(source:Channel,samples:readonly Sample[]){
 if(process.env.NODE_ENV!=='development'||process.env.AMITY_MANAGED_POLICY!=='true'||!samples.length)return;
 try{await transaction(async c=>{
  await c.query("set local statement_timeout = '1000ms'");await c.query("set local lock_timeout = '500ms'");
  for(const s of samples.slice(0,3))await c.query(`insert into welmity_admin.amity_performance_daily as d(day,source,metric,outcome,count,total_ms,max_ms)
   values((now() at time zone 'UTC')::date,$1,$2,$3,1,$4,$4)
   on conflict(day,source,metric,outcome) do update set count=d.count+1,total_ms=d.total_ms+excluded.total_ms,max_ms=greatest(d.max_ms,excluded.max_ms) where d.count<1000`,[source,s.metric,s.outcome,s.ms]);
 });}catch{/* best effort; never change the chat result */}
}
export async function listAmityPerformance(c:PoolClient){
 const ready=(await c.query("select to_regclass('welmity_admin.amity_performance_daily') is not null as ready")).rows[0].ready===true;
 const enabled=process.env.NODE_ENV==='development'&&process.env.AMITY_MANAGED_POLICY==='true';
 if(!ready)return {ready,enabled,rows:[]};
 const {rows}=await c.query<PerformanceRow>(`select day::text,source,metric,outcome,count,total_ms,max_ms from welmity_admin.amity_performance_daily where day between (now() at time zone 'UTC')::date-6 and (now() at time zone 'UTC')::date order by day desc,source,metric,outcome`);
 return {ready,enabled,rows};
}
