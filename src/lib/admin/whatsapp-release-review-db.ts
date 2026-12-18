import type {PoolClient} from 'pg';
import type {WhatsAppReleaseReview,ReadinessEvidence} from './whatsapp-release-review-types';
import {whatsappOperations} from './whatsapp-operations-db';
import {whatsappTemplateCheckSnapshot} from './whatsapp-operational-template-check-db';
import {whatsappWebhookSecurity} from './whatsapp-webhook-security-db';
import {whatsappDispatchRehearsal} from './whatsapp-dispatch-db';
import {whatsappReadiness} from '../server/whatsapp-readiness';
import type {OperationsSnapshot} from './whatsapp-operations-types';
import type {CheckSnapshot} from './whatsapp-template-check-types';
import type {WebhookSecuritySnapshot} from './whatsapp-webhook-security-types';
import type {DispatchSnapshot} from './whatsapp-dispatch-types';
if(typeof window!=='undefined')throw Error('Server-only module');
type Client=Pick<PoolClient,'query'>;
type Env=Record<string,string|undefined>;
type AuditEvidence={webhookReplays:number|null;dispatchRecords:number|null};
const count=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
const validActor=(v:string)=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const row=(key:string,label:string,available:boolean,observed:boolean,detail:string):ReadinessEvidence=>({key,label,state:available?(observed?'observed':'pending'):'unavailable',detail:available?detail:'Evidence unavailable. Refresh or check migration/interlock.'});
export function summarizeRelease(o:OperationsSnapshot,t:CheckSnapshot,w:WebhookSecuritySnapshot,d:DispatchSnapshot,config:ReturnType<typeof whatsappReadiness>,audit:AuditEvidence,now=new Date()):WhatsAppReleaseReview{
 const interlock=o.available&&!!o.policy&&o.liveEnabled===false&&o.incomingEnabled===false&&o.realContactsEnabled===false&&o.transportReady===false;
 const preparation=!interlock?'unavailable':o.policy!.mode==='locked'?'locked':'open';
 const daily=interlock?o.policy!.planned_daily_limit:null;
 const webhook=w.available&&w.publicInboundEnabled===false&&w.publicStatusEnabled===false&&w.liveValidationEnabled===false;
 const runs=webhook?w.runs.length:null;
 const dispatch=d.available&&d.liveEnabled===false&&d.providerRequests===0&&count(d.total)&&d.records.length===d.total;
 const recipients=dispatch?d.recipients.length:null,attempts=dispatch?d.total:null;
 const templates=t.available&&t.liveEnabled===false&&t.releaseEligible===false&&t.rows.length===5;
 const mapped=templates?t.rows.filter(x=>x.mapped).length:null;
 const approved=templates?t.rows.filter(x=>x.mapped&&x.state==='approved_metadata'&&x.outcome==='approved'&&x.category==='utility'&&x.contentKind==='text').length:null;
 const cfgCount=webhook?[w.configuration.originConfigured,w.configuration.authTokenConfigured,w.configuration.eventKeyConfigured].filter(v=>v===true).length:null;
 const accepted=dispatch?d.records.filter(x=>x.outcome==='accepted').length:0,unknown=dispatch?d.records.filter(x=>x.outcome==='uncertain').length:0,rejected=dispatch?d.records.filter(x=>x.outcome==='rejected').length:0;
 const evidence=[
  row('interlock','Operational master interlock',interlock,interlock,'Live delivery, inbound activation and real enrollment are OFF.'),
  row('freeze','Preparation lock and zero daily ceiling',interlock,preparation==='locked'&&daily===0,preparation==='locked'&&daily===0?'Preparation is locked with zero planned daily sends.':'Lock preparation after rehearsal. Current planned daily ceiling: '+daily+'.'),
  row('recipient','Generated recipient permission',dispatch,(recipients??0)>0,(recipients??0)+' active fixture(s) with granted rehearsal permission. Not actual consent.'),
  row('key','Fixture encryption key readiness',dispatch,d.keyReady,'Fixture register key '+(d.keyReady?'ready.':'missing, invalid or mismatched.')),
  row('webhook','Signed webhook rehearsal',webhook,(runs??0)>0,(runs??0)+' complete fixture run(s); both public callbacks remain closed.'),
  row('webhook-replay','Persisted webhook replay audit',webhook&&count(audit.webhookReplays),(audit.webhookReplays??0)>0,(audit.webhookReplays??0)+' recorded replay action(s); no real provider event.'),
  row('accept','Outbound acceptance rehearsal',dispatch,accepted>0,accepted+' simulated acceptance record(s).'),
  row('unknown','Uncertain outcome rehearsal',dispatch,unknown>0,unknown+' simulated unknown-result record(s); no automatic retry.'),
  row('reject','Rejection rehearsal',dispatch,rejected>0,rejected+' simulated rejection record(s). Optional separate scenario.'),
  row('dispatch-audit','Dispatch ledger / audit reconciliation',dispatch&&count(audit.dispatchRecords),(attempts??0)>0&&attempts===audit.dispatchRecords,(attempts??0)+' ledger record(s), '+(audit.dispatchRecords??0)+' scoped audit event(s). Exact outbound replays are read-only and not retained as new audit actions.'),
  row('template-map','Operational template metadata',templates,(approved??0)>0,(mapped??0)+' mapped; '+(approved??0)+' fresh approved Utility text metadata result(s). No live-release approval.')
 ];
 return {
  checkedAt:now.toISOString(),liveReleaseAllowed:false,providerRequests:0,interlockConfirmed:interlock,preparation,plannedDailyLimit:daily,
  fixtureRecipients:recipients,webhookRuns:runs,dispatchAttempts:attempts,mappedTemplates:mapped,freshUtilityMetadata:approved,configurationPresent:config.transportConfigured===true,webhookConfigItems:cfgCount,evidence,
  requirements:[
   {key:'recipient',label:'Actual recipient permission and privacy',detail:'Only fictional enrollment exists. Implement reviewed real-recipient enrollment, evidence-based opt-in, withdrawal enforcement, data minimization and retention controls.'},
   {key:'templates',label:'Operational template content and sender eligibility',detail:(approved===null?'Metadata unavailable.':approved+' of 5 purposes have fresh approved Utility text metadata.')+' Review actual content and variables, purpose suitability and sender eligibility separately. Authentication OTP is excluded.'},
   {key:'webhook',label:'Production webhook verification',detail:(cfgCount===null?'Configuration readiness unavailable.':cfgCount+' of 3 dedicated configuration items are present.')+' Public callbacks remain closed. Implement official SDK parity, trusted deployment URL handling, authenticated callback processing and approved retention.'},
   {key:'transport',label:'Controlled live dispatch and delivery reconciliation',detail:'Only fixed offline outcomes exist. Implement an explicitly authorized bounded transport, ambiguous-result reconciliation, verified provider receipts and emergency stop. No automated retry.'},
   {key:'billing',label:'Provider account and cost authorization',detail:'No billing or operational-send authorization has been recorded. Confirm account eligibility, pricing and an explicit spending decision before any real provider send.'},
   {key:'activation',label:'Separate production release approval',detail:'Master activation is hard-locked OFF. Local tests, metadata and simulated acceptance cannot authorize deployment of live delivery; release requires separately reviewed production changes.'}
  ]
 };
}
export async function whatsappReleaseReview(c:Client,id:string,env:Env=process.env):Promise<WhatsAppReleaseReview>{
 if(!validActor(id))throw Error('Invalid release review actor.');
 await c.query("select set_config('welmity.whatsapp_actor',$1,true)",[id]);
 if((await c.query("select exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id::text=current_setting('welmity.whatsapp_actor',true) and u.active and not u.must_change_password and r.is_owner) as authorized")).rows[0]?.authorized!==true)throw Error('Release review access changed.');
 // Each existing reader performs its own authorization and schema checks. No provider probe is invoked.
 const o=await whatsappOperations(c,id,env),t=await whatsappTemplateCheckSnapshot(c,id,env),w=await whatsappWebhookSecurity(c,id,env),d=await whatsappDispatchRehearsal(c,id,env);
 const a=(await c.query("select count(*) filter(where action='webhook_security_replayed')::int as webhook_replays,count(*) filter(where action='operational_dispatch_rehearsed')::int as dispatch_records from welmity_admin.audit where module='whatsapp' and action in ('webhook_security_replayed','operational_dispatch_rehearsed')")).rows[0];
 return summarizeRelease(o,t,w,d,whatsappReadiness(env),{webhookReplays:count(a?.webhook_replays)?a.webhook_replays:null,dispatchRecords:count(a?.dispatch_records)?a.dispatch_records:null});
}
