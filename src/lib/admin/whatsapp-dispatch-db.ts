import type {PoolClient} from 'pg';
import {operationalPurpose,validPlannedLimits} from './whatsapp-operations-types';
import {recipientKey} from './whatsapp-recipient-crypto';
import {rehearsalOutcome,type DispatchRequest,type DispatchRecord,type DispatchResult,type DispatchSnapshot} from './whatsapp-dispatch-types';
if(typeof window!=='undefined')throw Error('Server-only module');
type Client=Pick<PoolClient,'query'>;
type Env=Record<string,string|undefined>;
type Reply={ok:true;result:DispatchResult;event:'operational_dispatch_rehearsed'|null;target:string}|{ok:false;status:number;error:string};
type Policy={mode:'locked'|'preparation';revision:number;planned_daily_limit:number;planned_recipient_limit:number};
const limit=100;
const err=(status:number,error:string):Reply=>({ok:false,status,error});
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
const rev=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0&&v<=2147483647;
const ref=(v:unknown):v is string=>typeof v==='string'&&/^WA-OP-[0-9A-F]{12}$/.test(v);
const enabled=(env:Env)=>env.NODE_ENV==='development'&&env.WELMITY_WHATSAPP_RECIPIENT_REHEARSAL_ENABLED==='true';
const requestFields=['action','requestId','recipientId','recipientRevision','policyRevision','purpose','outcome','confirmFixtureOnly'];
export function dispatchRequest(b:Record<string,unknown>):b is DispatchRequest&Record<string,unknown>{
 return Object.keys(b).length===requestFields.length&&requestFields.every(k=>Object.hasOwn(b,k))&&b.action==='whatsapp-dispatch-rehearse'&&b.confirmFixtureOnly===true&&uuid(b.requestId)&&uuid(b.recipientId)&&rev(b.recipientRevision)&&rev(b.policyRevision)&&operationalPurpose(b.purpose)&&rehearsalOutcome(b.outcome);
}
async function authorize(c:Client,id:string){
 if(!uuid(id))return false;
 await c.query("select set_config('welmity.whatsapp_actor',$1,true)",[id]);
 return (await c.query("select exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id::text=current_setting('welmity.whatsapp_actor',true) and u.active and not u.must_change_password and r.is_owner) as authorized")).rows[0]?.authorized===true;
}
async function available(c:Client){
 return (await c.query("select to_regclass('welmity_admin.whatsapp_dispatch_rehearsals') is not null and to_regclass('welmity_admin.whatsapp_operations_control') is not null and to_regclass('welmity_admin.whatsapp_operational_recipients') is not null and to_regclass('welmity_admin.whatsapp_webhook_rehearsal_receipts') is not null as available")).rows[0]?.available===true;
}
async function policy(c:Client,lock=false):Promise<Policy|null>{
 const p=(await c.query('select mode,revision,planned_daily_limit,planned_recipient_limit,live_enabled,incoming_enabled,real_contacts_enabled from welmity_admin.whatsapp_operations_control where singleton'+(lock?' for update':''))).rows[0];
 if(!p||p.live_enabled!==false||p.incoming_enabled!==false||p.real_contacts_enabled!==false||!rev(p.revision)||!validPlannedLimits(p.planned_daily_limit,p.planned_recipient_limit)||(p.mode!=='preparation'&&p.mode!=='locked')||(p.mode==='locked'&&p.planned_daily_limit!==0))return null;
 return {mode:p.mode,revision:p.revision,planned_daily_limit:p.planned_daily_limit,planned_recipient_limit:p.planned_recipient_limit};
}
async function keyReady(c:Client,env:Env){
 const key=recipientKey(env.WELMITY_WHATSAPP_RECIPIENT_KEY);if(!key)return false;
 return (await c.query('select not exists(select 1 from welmity_admin.whatsapp_operational_recipients where key_fingerprint<>$1) as ready',[key.fingerprint])).rows[0]?.ready===true;
}
async function securityReady(c:Client){return (await c.query('select exists(select 1 from welmity_admin.whatsapp_webhook_rehearsal_receipts group by run_id having count(*)=2) as ready')).rows[0]?.ready===true;}
const daySql="(now() at time zone 'Asia/Kolkata')::date";
async function usage(c:Client,recipientId:string|null=null){
 const r=(await c.query('select '+daySql+"::text as day,count(*)::int as total,count(*) filter(where dispatch_day="+daySql+")::int as daily,count(*) filter(where dispatch_day="+daySql+" and recipient_id=$1::uuid)::int as per_recipient from welmity_admin.whatsapp_dispatch_rehearsals",[recipientId])).rows[0];
 if(!r||typeof r.day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(r.day)||![r.total,r.daily,r.per_recipient].every(v=>Number.isSafeInteger(v)&&v>=0)||r.total>limit||r.daily>r.total||r.per_recipient>r.daily)return null;
 return {day:r.day,total:r.total as number,daily:r.daily as number,perRecipient:r.per_recipient as number};
}
const selectRecord="select d.request_id,d.recipient_id,r.reference,d.recipient_revision,d.policy_revision,d.purpose,d.outcome,d.created_at,d.dispatch_day::text as day,d.provider_requests,d.data_class from welmity_admin.whatsapp_dispatch_rehearsals d join welmity_admin.whatsapp_operational_recipients r on r.id=d.recipient_id";
function record(r:Record<string,unknown>):DispatchRecord{
 const created=new Date(r.created_at as string|Date);
 if(!uuid(r.request_id)||!uuid(r.recipient_id)||!ref(r.reference)||!rev(r.recipient_revision)||!rev(r.policy_revision)||!operationalPurpose(r.purpose)||!rehearsalOutcome(r.outcome)||!Number.isFinite(created.getTime())||typeof r.day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(r.day)||r.provider_requests!==0||r.data_class!=='rehearsal')throw Error('Invalid rehearsal ledger record.');
 return {requestId:r.request_id,recipientId:r.recipient_id,recipientReference:r.reference,recipientRevision:r.recipient_revision,policyRevision:r.policy_revision,purpose:r.purpose,outcome:r.outcome,createdAt:created.toISOString(),day:r.day};
}
async function existing(c:Client,id:string){const r=(await c.query(selectRecord+' where d.request_id=$1',[id])).rows[0];return r?record(r):null;}
const empty=(env:Env):DispatchSnapshot=>({available:false,rehearsalEnabled:enabled(env),preparationOpen:false,keyReady:false,securityRehearsed:false,liveEnabled:false,providerRequests:0,policyRevision:null,dailyLimit:0,recipientLimit:0,usedToday:0,total:0,lifetimeLimit:limit,day:null,recipients:[],records:[]});
export async function whatsappDispatchRehearsal(c:Client,id:string,env:Env=process.env):Promise<DispatchSnapshot>{
 if(!await authorize(c,id))throw Error('Dispatch rehearsal access changed.');
 if(!await available(c))return empty(env);
 const p=await policy(c);if(!p)return empty(env);
 const u=await usage(c);if(!u)return empty(env);
 const rows=(await c.query("select r.id,r.reference,r.category,r.revision,(select count(*)::int from welmity_admin.whatsapp_dispatch_rehearsals d where d.recipient_id=r.id and d.dispatch_day="+daySql+") as used_today from welmity_admin.whatsapp_operational_recipients r where r.data_class='rehearsal' and not r.archived and r.consent_state='granted' order by r.reference limit 30")).rows;
 if(rows.some(r=>!uuid(r.id)||!ref(r.reference)||!rev(r.revision)||!['patient','partner','general'].includes(r.category)||!Number.isSafeInteger(r.used_today)||r.used_today<0||r.used_today>u.daily))return empty(env);
 const records=(await c.query(selectRecord+' order by d.created_at desc,d.request_id desc limit 100')).rows.map(record);
 if(records.length!==u.total)return empty(env);
 return {...empty(env),available:true,preparationOpen:p.mode==='preparation',keyReady:await keyReady(c,env),securityRehearsed:await securityReady(c),policyRevision:p.revision,dailyLimit:p.planned_daily_limit,recipientLimit:p.planned_recipient_limit,usedToday:u.daily,total:u.total,day:u.day,recipients:rows.map(r=>({id:r.id,reference:r.reference,category:r.category,revision:r.revision,usedToday:r.used_today})),records};
}
export async function whatsappDispatchRehearsalRun(c:Client,id:string,b:Record<string,unknown>,env:Env=process.env):Promise<Reply>{
 if(!await authorize(c,id))return err(403,'Owner access required.');
 if(!enabled(env))return err(403,'Local recipient rehearsal mode is required.');
 if(!dispatchRequest(b))return err(400,'Only a fixed fixture dispatch request is allowed.');
 if(!await available(c))return err(409,'Dispatch rehearsal migration required.');
 const p=await policy(c,true);if(!p)return err(409,'Operational interlock unavailable.');
 // Exact replay is read-only, even after withdrawal, locking or quota exhaustion.
 const prior=await existing(c,b.requestId);
 if(prior){
  if(prior.recipientId!==b.recipientId||prior.recipientRevision!==b.recipientRevision||prior.policyRevision!==b.policyRevision||prior.purpose!==b.purpose||prior.outcome!==b.outcome)return err(409,'Rehearsal request already recorded with different parameters.');
  return {ok:true,result:{record:prior,replay:true,providerRequests:0,liveEnabled:false},event:null,target:prior.requestId};
 }
 if(p.mode!=='preparation'||p.planned_daily_limit===0)return err(409,'Open preparation and configure a nonzero planned daily limit.');
 if(p.revision!==b.policyRevision)return err(409,'Preparation policy changed. Refresh first.');
 if(!await keyReady(c,env))return err(409,'Fixture register encryption key unavailable or changed.');
 if(!await securityReady(c))return err(409,'Complete the offline webhook security rehearsal first.');
 const r=(await c.query('select id,reference,revision,archived,consent_state,data_class from welmity_admin.whatsapp_operational_recipients where id=$1 for update',[b.recipientId])).rows[0];
 if(!r||r.id!==b.recipientId||!ref(r.reference)||r.data_class!=='rehearsal'||r.archived!==false||r.consent_state!=='granted'||r.revision!==b.recipientRevision)return err(409,'Fixture permission missing, withdrawn, archived or changed. Refresh first.');
 const u=await usage(c,b.recipientId);
 if(!u)return err(409,'Dispatch rehearsal ledger unavailable.');
 if(u.total>=limit||u.daily>=p.planned_daily_limit||u.perRecipient>=p.planned_recipient_limit)return err(429,'Planned rehearsal limit reached (lifetime, daily or recipient).');
 // No network adapter, message text, phone decryption, provider identifiers or jobs.
 // The selected outcome is fictional; all three outcomes consume rehearsal capacity.
 const inserted=await c.query('insert into welmity_admin.whatsapp_dispatch_rehearsals(request_id,recipient_id,recipient_revision,policy_revision,purpose,outcome,created_by) values($1,$2,$3,$4,$5,$6,$7) returning request_id',[b.requestId,b.recipientId,b.recipientRevision,b.policyRevision,b.purpose,b.outcome,id]);
 if(inserted.rowCount!==1)throw Error('Dispatch rehearsal insertion not confirmed.');
 const result=await existing(c,b.requestId);if(!result)throw Error('Dispatch rehearsal result not confirmed.');
 return {ok:true,result:{record:result,replay:false,providerRequests:0,liveEnabled:false},event:'operational_dispatch_rehearsed',target:b.requestId};
}
