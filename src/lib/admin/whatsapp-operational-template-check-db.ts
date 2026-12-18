import type {PoolClient} from 'pg';
import {operationalPurpose,operationalPurposeList,type OperationalPurpose} from './whatsapp-operations-types';
import {checkResult,metadataCandidate,type CheckResult,type CheckRow,type CheckSnapshot,type CheckState} from './whatsapp-template-check-types';
import {approvalProbeBinding,approvalProbeConfigured,approvalProbeEnabled,contentSid,failedApproval} from '../server/whatsapp-operational-template-probe';
import {whatsappProbeQuota} from '../server/whatsapp-provider-probe';
if(typeof window!=='undefined')throw Error('Server-only module');
type Client=Pick<PoolClient,'query'>;
type Env=Record<string,string|undefined>;
type Denial={ok:false;status:number;error:string};
export type ApprovalReservation={ok:true;id:string;actorId:string;purpose:OperationalPurpose;sid:string;mappingRevision:number;policyRevision:number;binding:string;startedAt:string};
const err=(status:number,error:string):Denial=>({ok:false,status,error});
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const revision=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0&&v<2147483647;
const exact=(b:Record<string,unknown>,k:string[])=>Object.keys(b).length===k.length&&k.every(x=>Object.hasOwn(b,x));
const iso=(v:unknown):string|null=>{const d=v instanceof Date?v:typeof v==='string'?new Date(v):null;return d&&Number.isFinite(d.getTime())?d.toISOString():null};
async function authorize(c:Client,id:string){
 if(!uuid(id))return false;
 await c.query("select set_config('welmity.whatsapp_actor',$1,true)",[id]);
 return (await c.query("select exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id::text=current_setting('welmity.whatsapp_actor',true) and u.active and not u.must_change_password and r.is_owner) as authorized")).rows[0]?.authorized===true;
}
async function available(c:Client){return (await c.query("select to_regclass('welmity_admin.whatsapp_operational_template_checks') is not null and to_regclass('welmity_admin.whatsapp_operations_control') is not null and to_regclass('welmity_admin.whatsapp_operational_templates') is not null as available")).rows[0]?.available===true}
async function policy(c:Client,lock=false){
 const p=(await c.query('select mode,revision,live_enabled,incoming_enabled,real_contacts_enabled from welmity_admin.whatsapp_operations_control where singleton'+(lock?' for update':''))).rows[0];
 return p&&p.live_enabled===false&&p.incoming_enabled===false&&p.real_contacts_enabled===false&&revision(p.revision)&&(p.mode==='locked'||p.mode==='preparation')?p:null;
}
async function quota(c:Client){
 const row=(await c.query("select count(*) filter(where created_at>=now()-interval '60 seconds')::int as recent,count(*)::int as daily from welmity_admin.audit where module='whatsapp' and action in ('provider_probe_attempt','operational_template_check_attempt') and created_at>=now()-interval '24 hours'")).rows[0];
 return {state:whatsappProbeQuota(row?.recent,row?.daily),daily:row?.daily};
}
const empty=(env:Env):CheckSnapshot=>({available:false,enabled:approvalProbeEnabled(env),configured:approvalProbeConfigured(env),preparationOpen:false,liveEnabled:false,releaseEligible:false,remaining:null,cooldown:false,rows:[]});
type Evidence={mapping_revision:number;configuration_binding:string;started_at:unknown;completed_at:unknown;outcome:unknown;category:unknown;content_kind:unknown};
export function evaluateTemplateEvidence(e:Evidence|null,mapped:boolean,mappingRevision:number,binding:string|null,now=Date.now()):{state:CheckState;result:CheckResult|null;checkedAt:string|null;attemptAt:string|null}{
 const blank={result:null,checkedAt:null,attemptAt:null};
 if(!mapped)return {state:'not_mapped',...blank};
 if(!e)return {state:'not_checked',...blank};
 const started=iso(e.started_at),completed=iso(e.completed_at);
 if(e.mapping_revision!==mappingRevision||!binding||e.configuration_binding!==binding)return {state:'stale',...blank};
 if(!started||Date.parse(started)>now+60000)return {state:'blocked',...blank};
 if(!completed)return {state:now-Date.parse(started)>60000?'interrupted':'checking',...blank,attemptAt:started};
 const result={outcome:e.outcome,category:e.category,contentKind:e.content_kind};
 if(!checkResult(result)||Date.parse(completed)<Date.parse(started)||Date.parse(completed)>now+60000)return {state:'blocked',...blank,attemptAt:started};
 return {state:now-Date.parse(completed)>24*60*60*1000?'stale':metadataCandidate(result)?'approved_metadata':'blocked',result,checkedAt:completed,attemptAt:started};
}
export async function whatsappTemplateCheckSnapshot(c:Client,id:string,env:Env=process.env):Promise<CheckSnapshot>{
 if(!await authorize(c,id))throw Error('Operational template review access changed.');
 if(!await available(c))return empty(env);
 const p=await policy(c);if(!p)return empty(env);
 const templates=(await c.query('select purpose,content_sid,revision,provider_verified from welmity_admin.whatsapp_operational_templates order by purpose')).rows;
 if(templates.length!==operationalPurposeList.length||templates.some(t=>!operationalPurpose(t.purpose)||!revision(t.revision)||t.provider_verified!==false))return empty(env);
 const latest=(await c.query('select distinct on (purpose) purpose,mapping_revision,configuration_binding,started_at,completed_at,outcome,category,content_kind from welmity_admin.whatsapp_operational_template_checks order by purpose,started_at desc,id desc')).rows;
 const q=await quota(c),binding=approvalProbeBinding(env),prepare=p.mode==='preparation',enabled=approvalProbeEnabled(env),configured=approvalProbeConfigured(env),otp=contentSid(env.WELMITY_TWILIO_WHATSAPP_CONTENT_SID);
 const rows:CheckRow[]=templates.map(t=>{
  const mapped=!!contentSid(t.content_sid),excluded=mapped&&contentSid(t.content_sid)===otp;
  const e=evaluateTemplateEvidence(latest.find(x=>x.purpose===t.purpose)??null,mapped,t.revision,binding);
  return {purpose:t.purpose,mapped,sid_suffix:mapped?t.content_sid.slice(-4):null,revision:t.revision,state:excluded?'blocked':e.state,outcome:excluded?'invalidated':e.result?.outcome??null,category:excluded?null:e.result?.category??null,contentKind:excluded?null:e.result?.contentKind??null,checkedAt:excluded?null:e.checkedAt,attemptAt:e.attemptAt,canCheck:enabled&&configured&&prepare&&mapped&&!excluded&&q.state==='allowed'};
 });
 return {...empty(env),available:true,preparationOpen:prepare,remaining:Number.isSafeInteger(q.daily)?Math.max(0,8-q.daily):null,cooldown:q.state==='cooldown',rows};
}
export async function reserveOperationalTemplateCheck(c:Client,id:string,b:Record<string,unknown>,env:Env=process.env):Promise<ApprovalReservation|Denial>{
 if(!await authorize(c,id))return err(403,'Owner access required.');
 if(!approvalProbeEnabled(env))return err(403,'Local operational template checking is disabled.');
 if(!exact(b,['action','purpose','revision','confirmReadOnly'])||b.action!=='whatsapp-operational-template-check'||!operationalPurpose(b.purpose)||!revision(b.revision)||b.confirmReadOnly!==true)return err(400,'Select a mapped purpose and explicitly confirm a read-only check.');
 const binding=approvalProbeBinding(env);
 if(!binding)return err(409,'Existing provider configuration incomplete.');
 if(!await available(c))return err(409,'Operational template check migration required.');
 const p=await policy(c,true);if(!p||p.mode!=='preparation')return err(409,'Open preparation first; live messaging remains locked OFF.');
 const t=(await c.query('select content_sid,revision,provider_verified from welmity_admin.whatsapp_operational_templates where purpose=$1 for update',[b.purpose])).rows[0];
 const sid=contentSid(t?.content_sid);
 if(!t||t.revision!==b.revision||t.provider_verified!==false||!sid||sid===contentSid(env.WELMITY_TWILIO_WHATSAPP_CONTENT_SID))return err(409,'Current non-OTP mapping required. Refresh first.');
 const q=await quota(c);
 if(q.state==='cooldown')return err(429,'Wait 60 seconds between provider metadata checks.');
 if(q.state==='daily_limit')return err(429,'Combined provider metadata check limit reached (8 attempts / 24 hours).');
 if(q.state!=='allowed')return err(503,'Provider check quota unavailable.');
 const row=(await c.query('insert into welmity_admin.whatsapp_operational_template_checks(purpose,mapping_revision,policy_revision,configuration_binding,actor_id) values($1,$2,$3,$4,$5) returning id,started_at',[b.purpose,b.revision,p.revision,binding,id])).rows[0];
 const started=iso(row?.started_at);
 if(!uuid(row?.id)||!started)return err(409,'Reservation not confirmed. Do not call the provider.');
 return {ok:true,id:row.id,actorId:id,purpose:b.purpose,sid,mappingRevision:b.revision,policyRevision:p.revision,binding,startedAt:started};
}
export async function completeOperationalTemplateCheck(c:Client,id:string,reservation:ApprovalReservation,result:CheckResult,env:Env=process.env):Promise<{ok:true;result:CheckResult}|Denial>{
 if(id!==reservation.actorId||!await authorize(c,id))return err(403,'Owner access changed.');
 if(!await available(c))return err(409,'Template check migration unavailable.');
 const p=await policy(c,true);
 const t=(await c.query('select content_sid,revision,provider_verified from welmity_admin.whatsapp_operational_templates where purpose=$1 for update',[reservation.purpose])).rows[0];
 const valid=!!p&&p.mode==='preparation'&&p.revision===reservation.policyRevision&&t?.revision===reservation.mappingRevision&&t?.provider_verified===false&&contentSid(t.content_sid)===reservation.sid&&approvalProbeEnabled(env)&&approvalProbeBinding(env)===reservation.binding&&reservation.sid!==contentSid(env.WELMITY_TWILIO_WHATSAPP_CONTENT_SID)&&Date.now()-Date.parse(reservation.startedAt)<=55000;
 const safe=valid&&checkResult(result)?{outcome:result.outcome,category:result.category,contentKind:result.contentKind}:failedApproval('invalidated');
 const row=await c.query('update welmity_admin.whatsapp_operational_template_checks set outcome=$1,category=$2,content_kind=$3,completed_at=now() where id=$4 and actor_id=$5 and completed_at is null returning id',[safe.outcome,safe.category,safe.contentKind,reservation.id,id]);
 if(!row.rowCount)return err(409,'Reservation changed or completed. Refresh status.');
 return {ok:true,result:safe};
}
