import type {PoolClient} from 'pg';
import {randomUUID} from 'node:crypto';
import {webhookConfigReadiness,webhookLabEnabled} from '../server/whatsapp-operational-webhook-security';
import {runWebhookFixtureSuite} from '../server/whatsapp-operational-webhook-fixtures';
import type {WebhookReceipt,WebhookSecuritySnapshot,WebhookRunSummary,WebhookLabResult} from './whatsapp-webhook-security-types';
if(typeof window!=='undefined')throw Error('Server-only module');
type Client=Pick<PoolClient,'query'>;
type Env=Record<string,string|undefined>;
type Denial={ok:false;status:number;error:string};
type Success={ok:true;result:WebhookLabResult;event:string;target:string};
const err=(status:number,error:string):Denial=>({ok:false,status,error});
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const iso=(v:unknown):string|null=>{const d=v instanceof Date?v:typeof v==='string'?new Date(v):null;return d&&Number.isFinite(d.getTime())?d.toISOString():null};
const limit=20;
async function authorize(c:Client,id:string){
 if(!uuid(id))return false;
 await c.query("select set_config('welmity.whatsapp_actor',$1,true)",[id]);
 return (await c.query("select exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id::text=current_setting('welmity.whatsapp_actor',true) and u.active and not u.must_change_password and r.is_owner) as authorized")).rows[0]?.authorized===true;
}
async function available(c:Client){
 return (await c.query("select to_regclass('welmity_admin.whatsapp_webhook_rehearsal_receipts') is not null and to_regclass('welmity_admin.whatsapp_operations_control') is not null as available")).rows[0]?.available===true;
}
async function interlock(c:Client,lock=false){
 const p=(await c.query('select live_enabled,incoming_enabled,real_contacts_enabled from welmity_admin.whatsapp_operations_control where singleton'+(lock?' for update':''))).rows[0];
 return !!p&&p.live_enabled===false&&p.incoming_enabled===false&&p.real_contacts_enabled===false;
}
const empty=(env:Env):WebhookSecuritySnapshot=>({available:false,localLabEnabled:webhookLabEnabled(env),publicInboundEnabled:false,publicStatusEnabled:false,liveValidationEnabled:false,configuration:webhookConfigReadiness(env),receiptCount:null,runLimit:limit,runs:[]});
async function countReceipts(c:Client){
 const n=(await c.query('select count(*)::int as count from welmity_admin.whatsapp_webhook_rehearsal_receipts')).rows[0]?.count;
 return typeof n==='number'&&Number.isSafeInteger(n)&&n>=0&&n<=limit*2?n:null;
}
async function recentRuns(c:Client):Promise<WebhookRunSummary[]>{
 const rows=(await c.query('select run_id,min(created_at) as created_at,count(*)::int as receipt_count from welmity_admin.whatsapp_webhook_rehearsal_receipts group by run_id order by min(created_at) desc,run_id desc limit 20')).rows;
 return rows.map(r=>({runId:r.run_id,createdAt:iso(r.created_at)??'',receiptCount:r.receipt_count}));
}
export async function whatsappWebhookSecurity(c:Client,id:string,env:Env=process.env):Promise<WebhookSecuritySnapshot>{
 if(!await authorize(c,id))throw Error('Webhook security access changed.');
 if(!await available(c)||!await interlock(c))return empty(env);
 const count=await countReceipts(c);
 if(count===null)return empty(env);
 const runs=await recentRuns(c);
 if(runs.some(r=>!uuid(r.runId)||!r.createdAt||r.receiptCount!==2)||runs.length*2!==count)return empty(env);
 return {...empty(env),available:true,receiptCount:count,runs};
}
type Disposition='created'|'replayed'|'conflict';
// Only the fixed fixture suite ever calls this helper. Unique database constraints remain the final guard.
async function recordFixture(c:Client,actorId:string,runId:string,receipt:WebhookReceipt,allowInsert:boolean):Promise<Disposition>{
 const find=async()=>(await c.query('select run_id,kind,state,message_key,payload_digest from welmity_admin.whatsapp_webhook_rehearsal_receipts where event_key=$1',[receipt.eventKey])).rows[0];
 const match=(x:Record<string,unknown>)=>x.run_id===runId&&x.kind===receipt.kind&&x.state===receipt.state&&x.message_key===receipt.messageKey&&x.payload_digest===receipt.payloadDigest;
 const existing=await find();
 if(existing)return match(existing)?'replayed':'conflict';
 if(!allowInsert)throw Error('Rehearsal ledger entry missing.');
 const row=await c.query('insert into welmity_admin.whatsapp_webhook_rehearsal_receipts(run_id,kind,state,event_key,message_key,payload_digest,created_by) values($1,$2,$3,$4,$5,$6,$7) on conflict(event_key) do nothing returning id',[runId,receipt.kind,receipt.state,receipt.eventKey,receipt.messageKey,receipt.payloadDigest,actorId]);
 if(row.rowCount===1)return 'created';
 const winner=await find();if(!winner)throw Error('Rehearsal insertion not confirmed.');
 return match(winner)?'replayed':'conflict';
}
export async function whatsappWebhookSecurityRun(c:Client,id:string,b:Record<string,unknown>,env:Env=process.env):Promise<Success|Denial>{
 if(!await authorize(c,id))return err(403,'Owner access required.');
 if(!webhookLabEnabled(env))return err(403,'Local development rehearsal only.');
 if(Object.keys(b).length!==3||b.action!=='whatsapp-webhook-security-rehearse'||b.confirmFixtureOnly!==true||(b.mode!=='new'&&b.mode!=='replay'))return err(400,'Explicit fixture-only rehearsal request required.');
 if(!await available(c)||!await interlock(c,true))return err(409,'Webhook rehearsal schema or operational interlock unavailable.');
 const count=await countReceipts(c);if(count===null||count%2!==0)return err(409,'Rehearsal receipt ledger unavailable.');
 const usage=(await c.query("select count(*) filter(where created_at>=now()-interval '5 seconds')::int as recent,count(*)::int as daily from welmity_admin.audit where module='whatsapp' and action in ('webhook_security_rehearsed','webhook_security_replayed') and created_at>=now()-interval '24 hours'")).rows[0];
 if(!Number.isSafeInteger(usage?.recent)||!Number.isSafeInteger(usage?.daily)||usage.recent<0||usage.daily<usage.recent)return err(503,'Rehearsal quota unavailable.');
 if(usage.recent>=1||usage.daily>=40)return err(429,'Wait before retrying. Local rehearsal quota is 40 actions per 24 hours.');
 const replay=b.mode==='replay';
 if(!replay&&count>=limit*2)return err(409,'Rehearsal ledger reached its lifetime limit. Replay an existing run.');
 const latest=replay?(await recentRuns(c))[0]:null;
 if(replay&&(!latest||latest.receiptCount!==2||!uuid(latest.runId)))return err(409,'Create a complete rehearsal before replaying.');
 const runId=latest?.runId??randomUUID();
 const suite=await runWebhookFixtureSuite(runId);
 if(suite.receipts.length!==2||suite.conflicts.length!==2||suite.checks.some(x=>!x.passed))return err(409,'Offline signature or callback validation failed; nothing recorded.');
 let created=0,replayed=0,conflicts=0;
 // A single transaction holds the existing admin lock; any unexpected result throws and rolls back.
 for(const receipt of suite.receipts){
  const first=await recordFixture(c,id,runId,receipt,!replay);
  if(replay){if(first!=='replayed')throw Error('Persistent replay verification failed.');replayed++;}
  else{if(first!=='created')throw Error('New fixture unexpectedly already present.');created++;if(await recordFixture(c,id,runId,receipt,false)!=='replayed')throw Error('Exact replay verification failed.');replayed++;}
 }
 for(const receipt of suite.conflicts){if(await recordFixture(c,id,runId,receipt,false)!=='conflict')throw Error('Changed payload conflict verification failed.');conflicts++;}
 const after=await countReceipts(c);if(after===null||after!==count+created)throw Error('Unexpected rehearsal ledger change.');
 const checks=[...suite.checks,{label:'Persistent exact replay suppressed',passed:replayed===2},{label:'Conflicting signed payload rejected',passed:conflicts===2},{label:'No duplicate or conflict receipts inserted',passed:after===count+created}];
 return {ok:true,result:{runId,created,replayed,conflicts,checks,liveValidationEnabled:false,providerRequests:0},event:replay?'webhook_security_replayed':'webhook_security_rehearsed',target:runId};
}
