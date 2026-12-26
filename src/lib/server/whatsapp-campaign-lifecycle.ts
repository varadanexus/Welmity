import type {PoolClient} from 'pg';
import {check,keys,source,uuid} from './whatsapp-campaign-audience';
import {fail} from './whatsapp-directory-access';
import {assess} from './whatsapp-campaign-review';

export const capable=()=>process.env.WELMITY_WHATSAPP_CAMPAIGNS_ENABLED==='true';
export async function controls(c:PoolClient){
 const row=(await c.query('select revision,enabled,marketing,scheduled,stopped,maximum,per_hour,maximum_enabled,hour_enabled from welmity_admin.wa_campaign_controls where singleton')).rows[0];
 if(!row)fail(503,'Campaign controls unavailable.');
 return row;
}
export async function lifecycle(c:PoolClient,owner:string,b:Record<string,any>){
 check(b.group===false);
 if(b.op==='controls'){
  keys(b,['op','group']);
  const history=(await c.query(`select recorded_at,revision,setting,previous_value,new_value,case when actor_id::text=current_setting('welmity.whatsapp_actor',true) then 'You' else 'Admin '||left(actor_id::text,8) end actor
   from welmity_admin.whatsapp_live_configuration_events where setting like 'campaign.%' order by revision desc,setting limit 100`)).rows;
  return {settings:await controls(c),capable:capable(),history};
 }
 check(b.confirm===true,'Explicit confirmation required.');
 await c.query('select pg_advisory_xact_lock(28410,77)');
 const settings=await controls(c);
 if(['saveControls','emergency','releaseStop'].includes(b.op)){
  const stop=b.op==='emergency',release=b.op==='releaseStop';
  keys(b,['op','group','confirm',...stop?[]:[release?'revision':'settings']]);
  const v=stop?{...settings,enabled:false,marketing:false,scheduled:false,stopped:true}:release?{...settings,revision:b.revision,stopped:false}:b.settings;
  keys(v,Object.keys(settings));
  if(v.revision!==settings.revision)fail(409,'Configuration changed. Reload before saving.');
  check((stop||release&&settings.stopped||!release&&v.stopped===settings.stopped)&&[v.enabled,v.marketing,v.scheduled,v.stopped,v.maximum_enabled,v.hour_enabled].every(x=>typeof x==='boolean')&&
   Number.isInteger(v.maximum)&&v.maximum>=1&&v.maximum<=5000&&Number.isInteger(v.per_hour)&&v.per_hour>=1&&v.per_hour<=60&&(!v.enabled||!v.stopped));
  await c.query('select welmity_admin.wa_campaign_configure($1,$2,$3,$4,$5,$6,$7,$8,$9)',[v.revision,b.op,v.enabled,v.marketing,v.scheduled,v.maximum,v.per_hour,v.maximum_enabled,v.hour_enabled]);
  return {ok:true};
 }
 keys(b,['op','group','target','review','confirm']);source(b.target);check(uuid(b.review));
 const {id,revision}=b.target;
 const campaign=(await c.query('select * from welmity_admin.whatsapp_campaigns where id=$1 and revision=$2 for update',[id,revision])).rows[0];
 if(!campaign)fail(409,'Campaign changed.');
 const run=(await c.query('select * from welmity_admin.wa_campaign_runs where campaign_id=$1 for update',[id])).rows[0];
 if(run&&run.review_id!==b.review)fail(409,'Execution changed.');
 await c.query("select set_config('welmity.campaign_reason',$1,true)",[b.op]);
 if(b.op==='pause'||b.op==='cancel'){
  check(run&&(['scheduled','queued','running'].includes(run.state)||b.op==='cancel'&&run.state==='paused'));
  await c.query('update welmity_admin.wa_campaign_runs set state=$2 where campaign_id=$1',[id,b.op==='pause'?'paused':'cancelled']);
  await c.query(`update welmity_admin.wa_campaign_jobs set state=$2,lease=null,expires=null,updated_at=clock_timestamp() where campaign_id=$1 and state in ('queued','leased')`,[id,b.op==='pause'?'queued':'cancelled']);
  return {ok:true};
 }
 const launch=b.op==='launch';
 check(launch?!run:b.op==='resume'&&run?.state==='paused','Invalid campaign transition.');
 if(!capable()||!settings.enabled||settings.stopped||campaign.category==='MARKETING'&&!settings.marketing||campaign.intended_at&&!settings.scheduled)fail(409,'Campaign processing is disabled.');
 const review=(await c.query(`select * from welmity_admin.wa_campaign_reviews where id=$1 and campaign_id=$2 and revision=$3 and recorded_at>clock_timestamp()-interval '365 days'`,[b.review,id,revision])).rows[0];
 if(!review)fail(409,'Review unavailable.');
 const result=await assess(c,id,revision),s=result.summary;
  if(!s.global||!s.unit||s.unit!==review.evidence.summary.unit||review.grant_version!==result.entry.item.version||!result.entry.item.enabled||result.entry.item.reason||settings.maximum_enabled&&review.evidence.summary.eligible>settings.maximum)fail(409,'Check controls, pricing, limit and template authorization.');
 if(launch){
  if(!s.eligible||s.status!=='Within current estimated budget'||result.ticket!==review.ticket||Date.now()-Number(review.recorded_at)>900000)fail(409,'Review expired or readiness changed. Recalculate.');
  await c.query(`insert into welmity_admin.wa_campaign_runs(owner_id,campaign_id,review_id,revision,state,due) values($1,$2,$3,$4,$5,coalesce($6::timestamptz,clock_timestamp()))`,[owner,id,b.review,revision,campaign.intended_at?'scheduled':'queued',campaign.intended_at]);
  const jobs=await c.query(`insert into welmity_admin.wa_campaign_jobs(owner_id,campaign_id,review_id,recipient_id,available)
   select owner_id,$2,review_id,recipient_id,coalesce($3::timestamptz,clock_timestamp()) from welmity_admin.wa_campaign_review_rows where review_id=$1 and payload is not null`,[b.review,id,campaign.intended_at]);
  check(jobs.rowCount===s.eligible);
 }else{
  const pending=(await c.query(`select j.recipient_id,r.identity_token from welmity_admin.wa_campaign_jobs j join welmity_admin.wa_campaign_review_rows r using(review_id,recipient_id) where campaign_id=$1 and j.state='queued'`,[id])).rows;
  const identities=new Map(result.rows.filter(r=>!r.reasons.length).map(r=>[r.id,r.identityToken]));
  check(s.available!=null&&s.available>=pending.length*s.unit&&(s.limit==null||s.daily+pending.length<=s.limit)&&pending.every(p=>identities.get(p.recipient_id)===p.identity_token),'Remaining audience or budget changed.');
  await c.query(`update welmity_admin.wa_campaign_runs set state=case when due>clock_timestamp() then 'scheduled' else 'queued' end where campaign_id=$1`,[id]);
 }
 return {ok:true};
}