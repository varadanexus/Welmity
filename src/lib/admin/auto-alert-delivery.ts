import {productionTotp} from './security-environment';
import type {PoolClient} from 'pg';
import {authTransaction as transaction} from './db';
import {startAlertCapture,stopAlertCapture} from './auto-alert-audit';
import {defaultPolicy,parseAlertPolicy,type AlertPolicy,type Candidate,type Attempt} from './alert-policy';
import {autoAlertsEnabled,autoEmailEnabled,defaultAutoSettings,evaluateAutoEvent,type AutoSettings} from './auto-alert-policy';
import {noticeEnabled,isExtraSecurityEvent,type ExtraSecurityEvent} from './security-notice';
import {sendSecurityNotice} from '../server/messaging';
const S='welmity_admin.';
// Same lock as manual claims, policy edits and authentication writers. Never hold it during provider I/O.
const lock=(c:PoolClient)=>c.query('select pg_advisory_xact_lock(784392613)');
export async function readAutoSettings(c:PoolClient,user:string):Promise<AutoSettings>{
 const s=(await c.query<{mode:AutoSettings['mode'];version:number;policyVersion:number;startedAt:Date}>(`select mode,version,policy_version as "policyVersion",started_at as "startedAt" from ${S}admin_auto_alert_settings where user_id=$1`,[user])).rows[0];
 return s?{...s,startedAt:s.startedAt.toISOString()}:defaultAutoSettings;
}
export async function readAutoRules(c:PoolClient,user:string):Promise<AlertPolicy>{
 const p=(await c.query<AlertPolicy>(`select enabled,kinds,cooldown_minutes as "cooldownMinutes",daily_limit as "dailyLimit",version from ${S}admin_alert_simulation_policies where user_id=$1`,[user])).rows[0];
 if(!p)return defaultPolicy;const valid=parseAlertPolicy(p);if(!valid)throw Error('Invalid stored alert rules');return valid;
}
async function eligible(c:PoolClient,user:string){
 const u=(await c.query<{email:string;verified:boolean;is_owner:boolean}>(`select u.email,u.email_verified_at is not null as verified,r.is_owner from ${S}users u join ${S}roles r on r.id=u.role_id where u.id=$1 and u.active and not u.qa_account and not u.must_change_password`,[user])).rows[0];
 return u&&u.verified&&productionTotp(process.env)?u:u&&u.verified&&!u.is_owner&&!!process.env.WELMITY_ADMIN_OTP_TEST_EMAIL&&u.email===process.env.WELMITY_ADMIN_OTP_TEST_EMAIL?u:null;
}
async function handleEvent(id:string){
 if(!autoAlertsEnabled(process.env))return;
 const claim=await transaction(async c=>{
  await lock(c);
  const e=(await c.query<{id:string;action:ExtraSecurityEvent;created_at:Date;user_id:string;status:string|null}>(`select a.id,a.action,a.created_at,a.recipient_id as user_id,d.status from ${S}admin_alert_event_scope a left join ${S}admin_alert_deliveries d on d.event_id=a.id and d.user_id::text=a.recipient_id where a.id=$1`,[id])).rows[0];
  if(!e||!isExtraSecurityEvent(e.action))return null;
  const u=await eligible(c,e.user_id);if(!u)return null;
  const settings=await readAutoSettings(c,e.user_id);if(settings.mode==='off')return null;
  const policy=await readAutoRules(c,e.user_id);
  if((await c.query(`select 1 from ${S}admin_auto_alert_evaluations where event_id=$1`,[id])).rowCount)return null;
  const now=(await c.query<{now:Date}>('select clock_timestamp() as now')).rows[0].now;
  const attempts=(await c.query<Omit<Attempt,'claimed_at'>&{claimed_at:Date}>(`select a.action,d.claimed_at from ${S}admin_alert_deliveries d join ${S}admin_alert_event_scope a on a.id=d.event_id and a.recipient_id=d.user_id::text where d.user_id=$1 and d.claimed_at>$2::timestamptz-interval '24 hours' and d.claimed_at<=$2::timestamptz`,[e.user_id,now])).rows.map(a=>({...a,claimed_at:a.claimed_at.toISOString()}));
  const event:Candidate={id:e.id,action:e.action,created_at:e.created_at.toISOString(),status:e.status};
  const decision=evaluateAutoEvent(settings,policy,event,attempts,now.getTime(),autoEmailEnabled(process.env)&&noticeEnabled(process.env,u.email,u.verified,u.is_owner));
  let claimed=false;
  if(settings.mode==='live'&&decision==='would_send'){
   claimed=!!(await c.query(`insert into ${S}admin_alert_deliveries(event_id,user_id,source) values($1,$2,'automatic') on conflict(event_id) do nothing returning event_id`,[id,e.user_id])).rowCount;
  }
  const outcome=settings.mode==='live'&&decision==='would_send'?(claimed?'claimed':'already_claimed'):decision;
  await c.query(`insert into ${S}admin_auto_alert_evaluations(event_id,user_id,mode,decision,policy_version) values($1,$2,$3,$4,$5)`,[id,e.user_id,settings.mode,outcome,policy.version]);
  return claimed?{user:e.user_id,email:u.email,kind:e.action,at:event.created_at,version:settings.version,policyVersion:policy.version}:null;
 });
 if(!claim)return;
 let status:'provider_accepted'|'unknown'|'cancelled'='unknown';
 try{
  const allowed=await transaction(async c=>{
   await lock(c);const u=await eligible(c,claim.user);if(!u||u.email!==claim.email||!autoEmailEnabled(process.env)||!noticeEnabled(process.env,u.email,u.verified,u.is_owner))return false;
   const s=await readAutoSettings(c,claim.user),p=await readAutoRules(c,claim.user);
   return s.mode==='live'&&s.version===claim.version&&s.policyVersion===claim.policyVersion&&p.version===claim.policyVersion&&p.enabled&&p.kinds.includes(claim.kind)&&!!(await c.query(`select 1 from ${S}admin_alert_deliveries where event_id=$1 and user_id=$2 and source='automatic' and status='claimed'`,[id,claim.user])).rowCount;
  }).catch(()=>false);
  if(!allowed)status='cancelled';else{await sendSecurityNotice(claim.email,claim.kind,claim.at,id,true);status='provider_accepted';}
 }catch{/* Ambiguous provider outcome must never trigger retry. */}
 try{await transaction(c=>c.query(`update ${S}admin_alert_deliveries set status=$3,finished_at=clock_timestamp() where event_id=$1 and user_id=$2 and source='automatic' and status='claimed'`,[id,claim.user,status]));}catch{/* Claim remains non-retryable. */}
}
// Exact event IDs are collected during the originating transaction, dispatched only after COMMIT.
// A failed delivery never changes the authentication or management result.
export async function withAutoAlerts<T>(fn:(c:PoolClient)=>Promise<T>):Promise<T>{
 if(!autoAlertsEnabled(process.env))return transaction(fn);
 const ids:string[]=[];
 const result=await transaction(async c=>{startAlertCapture(c,ids);try{return await fn(c);}finally{stopAlertCapture(c);}});
 for(const id of new Set(ids)){try{await handleEvent(id);}catch{console.error('Welmity automatic security alert evaluation unavailable');}}
 return result;
}
