import {randomUUID} from 'node:crypto';
import type {PoolClient} from 'pg';
import {transaction} from '../admin/db';
import {capable,controls} from './whatsapp-campaign-lifecycle';
import {assess} from './whatsapp-campaign-review';
import {confirmProvider} from './whatsapp-template-access';
import {campaignTemplate} from './whatsapp-campaign-preferences';
import {correlatedStatusUrl,newDispatchCorrelation} from './whatsapp-live-callback-security';
import {openContactField} from './whatsapp-customer-profile-crypto';
import {sealInboxText} from './whatsapp-live-inbox-crypto';
import {sendLiveOperationalTemplate,TemplateRejection} from './whatsapp-live-transport';
import {settleDispatch} from './whatsapp-dispatch-result';
import {readRelease} from './whatsapp-live-controls';

type Job={id:string;owner_id:string;recipient_id:string;campaign_id:string;review_id:string;revision:number;template_id:string;lease:string;attempts:number;delegated?:boolean};
function credential(){
 const key=process.env.WELMITY_CAMPAIGN_SCHEDULER_SECRET;
 return key&&/^[a-f0-9]{64}$/.test(key)?key:null;
}
// The scheduler must still authenticate and bind the reviewed job at every handoff.
const released=()=>!!credential()&&capable();
async function bind(c:PoolClient,j:Job,req:string|null){
 if(!j.delegated)return actor(c,j.owner_id);
 if(!released()||!credential()||!(await c.query('select welmity_admin.wc_bind($1,$2,$3,$4) ok',[credential(),j.id,j.lease,req])).rows[0]?.ok)throw new Blocked('authorization');
}
async function actor(c:PoolClient,owner:string){
 await c.query("select set_config('welmity.whatsapp_actor',$1,true)",[owner]);
 await c.query("set local statement_timeout='3000ms'");
 await c.query('select pg_advisory_xact_lock(28410,77)');
}
async function complete(c:PoolClient,id:string){
 await c.query(`update welmity_admin.wa_campaign_runs set state=case when exists(select from welmity_admin.wa_campaign_jobs where campaign_id=$1 and state<>'accepted') then 'completed_with_failures' else 'completed' end
  where campaign_id=$1 and state='running' and not exists(select from welmity_admin.wa_campaign_jobs where campaign_id=$1 and state in ('queued','leased','reserved'))`,[id]);
}
async function claim(c:PoolClient):Promise<Job|undefined>{
 const installed=(await c.query(`select to_regprocedure('welmity_admin.wc_claim(text,boolean)') is not null ready`)).rows[0].ready;
 if(installed){
  await c.query('select pg_advisory_xact_lock(28410,77)');
  if(credential()){
   const result=(await c.query('select welmity_admin.wc_claim($1,$2) job',[credential(),released()&&capable()])).rows[0].job;
   if(result?.id&&released())return result;
  }
 }
 if(!capable())return;
 const owner=(await c.query('select welmity_admin.wa_campaign_next_owner() id')).rows[0]?.id;
 if(!owner)return;
 await actor(c,owner);
 const k=await controls(c),release=await readRelease(c);
 if(!k.enabled||k.stopped||!release.features.template.effective||!release.callbackStatus||!release.control.budget_enabled)return;
 const j=(await c.query(`select j.*,x.revision,c.template_id,x.state phase from welmity_admin.wa_campaign_jobs j join welmity_admin.wa_campaign_runs x using(campaign_id)
  join welmity_admin.whatsapp_campaigns c on c.id=j.campaign_id where x.state in ('scheduled','queued','running') and x.due<=clock_timestamp()
   and x.owner_id=$3 and j.owner_id=$3 and exists(select from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id=$3 and u.active and not u.qa_account and not u.must_change_password and r.is_owner) and (c.category='UTILITY' or $1) and (c.intended_at is null or $2) and j.available<=clock_timestamp()
   ${installed?`and welmity_admin.wc_owner_job(j.campaign_id) and (j.request_id is not null or exists(select from welmity_admin.wa_campaign_controls k where not k.maximum_enabled or (select count(*) from welmity_admin.wa_campaign_jobs z where z.campaign_id=j.campaign_id)<=k.maximum))`:''}
   and (j.state='queued' or (j.state in ('leased','reserved') and j.expires<=clock_timestamp())) order by j.available,j.id limit 1 for update of j,x skip locked`,[k.marketing,k.scheduled,owner])).rows[0];
 if(!j)return;
 if(j.phase!=='running')await c.query("update welmity_admin.wa_campaign_runs set state='running' where campaign_id=$1",[j.campaign_id]);
 if(j.request_id||j.attempts>=3){
  if(j.request_id)await settleDispatch(c,j.request_id,null,false);
  else await c.query("update welmity_admin.wa_campaign_jobs set state='failed',error='lease_expired',updated_at=clock_timestamp() where id=$1",[j.id]);
  await complete(c,j.campaign_id);return;
 }
 if(k.hour_enabled&&(await c.query(`select count(*)::int n from welmity_admin.whatsapp_live_dispatch where campaign_job_id is not null and created_at>clock_timestamp()-interval '1 hour'`)).rows[0].n>=k.per_hour)return;
 const lease=randomUUID();
 await c.query(`update welmity_admin.wa_campaign_jobs set state='leased',lease=$2,expires=clock_timestamp()+interval '90 seconds',attempts=attempts+1,updated_at=clock_timestamp() where id=$1`,[j.id,lease]);
 return {...j,lease,attempts:j.attempts+1};
}
class Blocked extends Error{}
async function validate(c:PoolClient,j:Job,req:string|null){
 await bind(c,j,req);
 const k=await controls(c);
 if(!(await c.query('select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id=$1 and u.active and not u.qa_account and not u.must_change_password and r.is_owner for share of u,r',[j.owner_id])).rowCount)throw new Blocked('authorization');
 const held=(await c.query(`select a.grant_version,a.evidence,r.identity_token,r.payload from welmity_admin.wa_campaign_jobs j join welmity_admin.wa_campaign_runs x using(campaign_id)
  join welmity_admin.wa_campaign_reviews a on a.id=j.review_id join welmity_admin.wa_campaign_review_rows r on r.review_id=a.id and r.recipient_id=j.recipient_id
  where j.id=$1 and j.lease=$2 and j.expires>clock_timestamp() and x.state='running' and x.due<=clock_timestamp() and a.recorded_at>clock_timestamp()-interval '365 days'
  and j.state=$3 and j.request_id is not distinct from $4::uuid ${j.delegated?'':'for update of j,x'}`,[j.id,j.lease,req?'reserved':'leased',req])).rows[0];
  if(!held||!capable()||!k.enabled||k.stopped||k.maximum_enabled&&held.evidence.summary.eligible>k.maximum||held.evidence.intended&&!k.scheduled||held.evidence.category==='MARKETING'&&!k.marketing)throw new Blocked('configuration');
 if(!j.delegated){
  await c.query('select id from welmity_admin.whatsapp_live_recipients where id=$1 for update',[j.recipient_id]);
  await c.query('select id from welmity_admin.whatsapp_live_templates where id=$1 for share',[j.template_id]);
 }
 const {entry,summary,rows}=await assess(c,j.campaign_id,j.revision,j.recipient_id,req),row=rows[0];
 if(!summary.global||entry.item.version!==held.grant_version||entry.item.reason||!entry.item.enabled)throw new Blocked('authorization');
 if(!row||row.reasons.length||!row.payload||row.identityToken!==held.identity_token)throw new Blocked(row?.reasons.includes('Suppressed')?'suppression':row?.reasons.some(r=>r.startsWith('Consent:'))?'consent':'eligibility');
 if(summary.unit!==held.evidence.summary.unit||summary.status!=='Within current estimated budget')throw new Blocked('budget_or_limit');
 if(JSON.stringify(row.payload)!==openContactField(`review/${j.review_id}/${j.recipient_id}`,held.payload))throw new Blocked('personalization');
 return {entry,phone:row.phone,payload:row.payload};
}
import {adminMaintenanceEnabled} from '../admin/maintenance';
export async function processCampaign(){
 if(adminMaintenanceEnabled())return;
 if(!capable()&&!credential())return;
 const start=Date.now(),j=await transaction(claim);if(!j)return;
 const request=randomUUID();let reserved=false,started=false,result=null,failure='';
 try{
  const verified=await transaction(async c=>{await bind(c,j,null);return campaignTemplate(c,j.template_id)});
  if(verified.item.reason||!verified.item.enabled)throw new Blocked('authorization');
  await confirmProvider(verified,true);
  const proof=newDispatchCorrelation();correlatedStatusUrl(request,proof.value);
  await transaction(async c=>{
   const {payload,entry}=await validate(c,j,null);
   if(entry.sid!==verified.sid||entry.item.revision!==verified.item.revision||Date.now()-start>10000)throw new Blocked('verification_expired');
   const sealed=sealInboxText(request,payload.rendered,'outbound');
   await c.query('select welmity_admin.wa_campaign_reserve($1,$2,$3,$4,$5,$6)',[j.id,j.lease,request,proof.digest,sealed.ciphertext,sealed.fingerprint]);
  });reserved=true;
  const handoff=await transaction(async c=>{
   const {entry,phone,payload}=await validate(c,j,request);
   const held=j.delegated?await c.query('select 1 where welmity_admin.wc_handoff($1,$2,$3,$4,$5)',[credential(),j.id,j.lease,request,proof.digest]):await c.query(`select 1 from welmity_admin.whatsapp_live_dispatch where request_id=$1 and outcome='reserved' and callback_correlation_digest=$2 and campaign_job_id=$3 and dispatch_day=(clock_timestamp() at time zone 'Asia/Kolkata')::date for update`,[request,proof.digest,j.id]);
   if(j.delegated&&!held.rowCount)throw new Blocked('authorization');
   if(!held.rowCount||entry.sid!==verified.sid||entry.item.revision!==verified.item.revision||Date.now()-start>12500)throw new Blocked('verification_expired');
   if(j.delegated&&!released())throw new Blocked('authorization');
   started=true;
   const pending=sendLiveOperationalTemplate(phone,entry.sid,request,proof.value,payload.variables);
   void pending.catch(()=>{});return {pending};
  });result=await handoff.pending;
 }catch(e){failure=e instanceof TemplateRejection?e.message:e instanceof Blocked?e.message:started?'uncertain':'transient'}
 await transaction(async c=>{
  if(j.delegated){
   await c.query('select welmity_admin.wc_finish($1,$2,$3,$4,$5,$6,$7,$8)',[credential(),j.id,j.lease,reserved?request:null,result?.messageSid??null,result?.status??null,failure,started]);
   return;
  }
  await actor(c,j.owner_id);
  const held=(await c.query('select * from welmity_admin.wa_campaign_jobs where id=$1 and lease=$2 for update',[j.id,j.lease])).rows[0];
  if(!held)return;
  if(held.request_id){
   if(!reserved||held.request_id!==request)return; // ambiguous commit: expiry reconciliation only
   const receipt=await settleDispatch(c,request,result,!started||failure==='rate_limited'||failure==='rejected');
   if(receipt.provider_message_sid||receipt.outcome==='uncertain'){await complete(c,j.campaign_id);return}
  }
  const phase=(await c.query('select state from welmity_admin.wa_campaign_runs where campaign_id=$1 for update',[j.campaign_id])).rows[0]?.state;
  const retry=['running','paused','queued'].includes(phase)&&j.attempts<3&&(failure==='rate_limited'||!reserved&&failure==='transient');
  const state=phase==='cancelled'?'cancelled':retry?'queued':['consent','suppression','eligibility','personalization'].includes(failure)?'excluded':'failed';
  await c.query(`update welmity_admin.wa_campaign_jobs set state=$2,error=$3,lease=null,expires=null,request_id=case when $2='queued' then null else request_id end,
   available=clock_timestamp()+make_interval(mins=>attempts*2),updated_at=clock_timestamp() where id=$1`,[j.id,state,failure]);
  await complete(c,j.campaign_id);
 });
}