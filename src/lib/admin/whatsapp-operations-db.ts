import type {PoolClient} from 'pg';
import {operationalPurpose,operationalPurposeList,validPlannedLimits,type OperationsSnapshot,type OperationsPolicy,type OperationalTemplate} from './whatsapp-operations-types';
if(typeof window!=='undefined')throw Error('Server-only module');
type Client=Pick<PoolClient,'query'>;
type Env=Record<string,string|undefined>;
type Result={ok:true;event:string;target:string}|{ok:false;status:number;error:string};
const err=(status:number,error:string):Result=>({ok:false,status,error});
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const revision=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0&&v<2147483647;
const keys=(b:Record<string,unknown>,k:string[])=>Object.keys(b).length===k.length&&k.every(v=>Object.hasOwn(b,v));
function normalizedContentSid(v:unknown):string|null{return typeof v==='string'&&/^HX[0-9a-fA-F]{32}$/.test(v.trim())?'HX'+v.trim().slice(2).toLowerCase():null}
async function authorize(c:Client,id:string){
 if(!uuid(id))return false;
 await c.query("select set_config('welmity.whatsapp_actor',$1,true)",[id]);
 return (await c.query("select exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id::text=current_setting('welmity.whatsapp_actor',true) and u.active and not u.must_change_password and r.is_owner) as authorized")).rows[0]?.authorized===true;
}
async function available(c:Client){return (await c.query("select to_regclass('welmity_admin.whatsapp_operations_control') is not null and to_regclass('welmity_admin.whatsapp_operational_templates') is not null as available")).rows[0]?.available===true;}
const empty=(env:Env):OperationsSnapshot=>({available:false,policy:null,templates:[],liveEnabled:false,incomingEnabled:false,realContactsEnabled:false,transportReady:false,otpTemplateSeparated:!!normalizedContentSid(env.WELMITY_TWILIO_WHATSAPP_CONTENT_SID)});
export async function whatsappOperations(c:Client,id:string,env:Env=process.env):Promise<OperationsSnapshot>{
 if(!await authorize(c,id))throw Error('Operations access changed.');
 if(!await available(c))return empty(env);
 const policy=(await c.query('select mode,planned_daily_limit,planned_recipient_limit,revision,updated_at,live_enabled,incoming_enabled,real_contacts_enabled from welmity_admin.whatsapp_operations_control where singleton')).rows[0];
 if(!policy||policy.live_enabled!==false||policy.incoming_enabled!==false||policy.real_contacts_enabled!==false)return empty(env);
 const templates=(await c.query('select purpose,content_sid is not null as mapped,right(content_sid,4) as sid_suffix,revision,updated_at,provider_verified from welmity_admin.whatsapp_operational_templates order by purpose')).rows;
 if(templates.length!==operationalPurposeList.length||templates.some(t=>!operationalPurpose(t.purpose)||t.provider_verified!==false))return empty(env);
 const sanitizedPolicy:OperationsPolicy={mode:policy.mode,planned_daily_limit:policy.planned_daily_limit,planned_recipient_limit:policy.planned_recipient_limit,revision:policy.revision,updated_at:policy.updated_at};
 const sanitizedTemplates:OperationalTemplate[]=templates.map(t=>({purpose:t.purpose,mapped:t.mapped,sid_suffix:t.sid_suffix,revision:t.revision,updated_at:t.updated_at}));
 return {...empty(env),available:true,policy:sanitizedPolicy,templates:sanitizedTemplates};
}
export async function whatsappOperationsChange(c:Client,id:string,b:Record<string,unknown>,env:Env=process.env):Promise<Result>{
 if(!await authorize(c,id))return err(403,'Owner access required.');
 if(!await available(c))return err(409,'Operational controls migration required.');
 if(b.action==='whatsapp-operational-policy-save'){
  if(!keys(b,['action','mode','dailyLimit','recipientLimit','revision'])||!revision(b.revision)||(b.mode!=='locked'&&b.mode!=='preparation')||!validPlannedLimits(b.dailyLimit,b.recipientLimit)||(b.mode==='locked'&&b.dailyLimit!==0))return err(400,'Invalid operational preparation policy.');
  const row=(await c.query('select mode,planned_daily_limit,planned_recipient_limit,revision,live_enabled,incoming_enabled,real_contacts_enabled from welmity_admin.whatsapp_operations_control where singleton for update')).rows[0];
  if(!row||row.live_enabled!==false||row.incoming_enabled!==false||row.real_contacts_enabled!==false)return err(409,'Operational interlock unavailable.');
  if(row.revision!==b.revision)return err(409,'Policy changed. Refresh first.');
  if(row.mode===b.mode&&row.planned_daily_limit===b.dailyLimit&&row.planned_recipient_limit===b.recipientLimit)return err(409,'No policy change to save.');
  const changed=await c.query('update welmity_admin.whatsapp_operations_control set mode=$1,planned_daily_limit=$2,planned_recipient_limit=$3,revision=revision+1,updated_by=$4,updated_at=now() where singleton and revision=$5 and not live_enabled and not incoming_enabled and not real_contacts_enabled returning singleton',[b.mode,b.dailyLimit,b.recipientLimit,id,b.revision]);
  if(!changed.rowCount)return err(409,'Policy changed. Refresh first.');
  return {ok:true,event:b.mode==='locked'?'operational_preparation_locked':'operational_policy_saved',target:'preparation_only'};
 }
 if(b.action==='whatsapp-operational-template-map'||b.action==='whatsapp-operational-template-clear'){
  const mapping=b.action==='whatsapp-operational-template-map';
  if(!keys(b,mapping?['action','purpose','contentSid','revision']:['action','purpose','revision'])||!operationalPurpose(b.purpose)||!revision(b.revision))return err(400,'Invalid operational template request.');
  const policy=(await c.query('select mode,live_enabled,incoming_enabled,real_contacts_enabled from welmity_admin.whatsapp_operations_control where singleton for update')).rows[0];
  if(!policy||policy.mode!=='preparation'||policy.live_enabled!==false||policy.incoming_enabled!==false||policy.real_contacts_enabled!==false)return err(409,'Unlock preparation mode first. Live messaging remains locked OFF.');
  const sid=mapping?normalizedContentSid(b.contentSid):null;
  const otp=normalizedContentSid(env.WELMITY_TWILIO_WHATSAPP_CONTENT_SID);
  if(mapping&&(!sid||!otp))return err(400,'A valid Content SID and existing authentication-template configuration are required.');
  if(mapping&&sid===otp)return err(400,'The existing authentication template cannot be mapped to an operational purpose.');
  const row=(await c.query('select content_sid,revision,provider_verified from welmity_admin.whatsapp_operational_templates where purpose=$1 for update',[b.purpose])).rows[0];
  if(!row||row.provider_verified!==false||row.revision!==b.revision)return err(409,'Template changed. Refresh first.');
  if(row.content_sid===sid)return err(409,'No template mapping change to save.');
  if(sid&&(await c.query('select exists(select 1 from welmity_admin.whatsapp_operational_templates where content_sid=$1 and purpose<>$2) as duplicate',[sid,b.purpose])).rows[0]?.duplicate===true)return err(409,'This template is mapped to another purpose.');
  const changed=await c.query('update welmity_admin.whatsapp_operational_templates set content_sid=$1,revision=revision+1,updated_by=$2,updated_at=now() where purpose=$3 and revision=$4 and not provider_verified returning purpose',[sid,id,b.purpose,b.revision]);
  if(!changed.rowCount)return err(409,'Template changed. Refresh first.');
  return {ok:true,event:mapping?'operational_template_mapped':'operational_template_cleared',target:b.purpose};
 }
 return err(400,'Unknown operational preparation action. Activation and sending are not available.');
}
