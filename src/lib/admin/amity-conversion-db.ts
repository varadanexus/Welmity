import type {PoolClient} from 'pg';
import type {FormMetric,ConversionRow,UnlinkedRow} from '../amity-conversion';
export async function recordAmityForm(c:PoolClient,p:FormMetric){
 // Serialize owner-only test telemetry, prune old form tokens and cap storage.
 await c.query('select pg_advisory_xact_lock(519387241)');
 await c.query("delete from welmity_admin.amity_form_attempts where opened_at < now()-interval '30 days'");
 await c.query(`insert into welmity_admin.amity_form_attempts as f(request_id,source,step_two,cancelled)
 select $1::uuid,$2,$3,$4 where exists(select 1 from welmity_admin.amity_form_attempts where request_id=$1::uuid)
 or (select count(*) from welmity_admin.amity_form_attempts where source=$2 and (opened_at at time zone 'Asia/Kolkata')::date=(now() at time zone 'Asia/Kolkata')::date)<1000
 on conflict(request_id) do update set step_two=f.step_two or excluded.step_two,cancelled=f.cancelled or excluded.cancelled where f.source=excluded.source`,[p.requestId,p.source,p.event==='step_two',p.event==='cancel']);
}
export async function listAmityConversion(c:PoolClient){
 const ready=(await c.query("select to_regclass('welmity_admin.amity_form_attempts') is not null as ready")).rows[0].ready===true;
 const enabled=process.env.NODE_ENV==='development'&&process.env.AMITY_MANAGED_POLICY==='true';
 if(!ready)return {ready,enabled,rows:[],unlinked:[]};
 const {rows}=await c.query<ConversionRow>(`with cohort as (select f.*,l.request_id as saved,l.stage from welmity_admin.amity_form_attempts f left join welmity_admin.amity_test_leads l on l.request_id=f.request_id and l.source=f.source where (f.opened_at at time zone 'Asia/Kolkata')::date between (now() at time zone 'Asia/Kolkata')::date-6 and (now() at time zone 'Asia/Kolkata')::date)
 select (opened_at at time zone 'Asia/Kolkata')::date::text as day,source,count(*)::int as opened,count(*) filter(where step_two or saved is not null)::int as step_two,count(saved)::int as submitted,count(*) filter(where saved is null and cancelled)::int as cancelled,count(*) filter(where saved is null and not cancelled)::int as pending,count(*) filter(where stage in ('qualified','options_shared'))::int as qualified from cohort group by 1,2 order by 1,2`);
 const {rows:unlinked}=await c.query<UnlinkedRow>(`select l.source,count(*)::int as count from welmity_admin.amity_test_leads l where (l.created_at at time zone 'Asia/Kolkata')::date between (now() at time zone 'Asia/Kolkata')::date-6 and (now() at time zone 'Asia/Kolkata')::date and not exists(select 1 from welmity_admin.amity_form_attempts f where f.request_id=l.request_id and f.source=l.source) group by l.source`);
 return {ready,enabled,rows,unlinked};
}
