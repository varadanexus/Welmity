import type {PoolClient} from 'pg';
import type {AnalyticsInput,AnalyticsRow} from '../amity-analytics';
export async function recordAmityAnalytics(c:PoolClient,p:AnalyticsInput){
 // Server-defined IST date. Atomic counter with a hard daily cap per event/source.
 await c.query(`insert into welmity_admin.amity_analytics_daily as d(day,source,event,count) values((now() at time zone 'Asia/Kolkata')::date,$1,$2,1) on conflict(day,source,event) do update set count=d.count+1 where d.count<1000`,[p.source,p.event]);
}
export async function listAmityAnalytics(c:PoolClient){
 const ready=(await c.query("select to_regclass('welmity_admin.amity_analytics_daily') is not null as ready")).rows[0].ready===true;
 const enabled=process.env.NODE_ENV==='development'&&process.env.AMITY_MANAGED_POLICY==='true';
 if(!ready)return {ready,enabled,rows:[]};
 const {rows}=await c.query<AnalyticsRow>(`with period as (select (now() at time zone 'Asia/Kolkata')::date as today)
 select day::text,source,event,count from welmity_admin.amity_analytics_daily,period where day between today-6 and today
 union all select (created_at at time zone 'Asia/Kolkata')::date::text as day,source,'test_enquiry' as event,count(*)::int as count from welmity_admin.amity_test_leads,period where (created_at at time zone 'Asia/Kolkata')::date between today-6 and today group by 1,2 order by 1,2,3`);
 return {ready,enabled,rows};
}
