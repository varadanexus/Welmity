import type {PoolClient} from 'pg';
import {deploymentDisabled,type Feature,type Release} from '../admin/whatsapp-live-controls';
import {liveCallbackConfigured} from './whatsapp-live-callback-security';

export function environmentStatus(env:Record<string,string|undefined>=process.env){
 const flag=(key:string)=>env[key]==='true';
 const value=(key:string)=>env[key]?.trim()??'';
 const account=/^AC[\dA-Fa-f]{32}$/.test(value('WELMITY_TWILIO_ACCOUNT_SID'));
 const callback=account&&liveCallbackConfigured(env);
 const provider=callback&&/^SK[\dA-Fa-f]{32}$/.test(value('WELMITY_TWILIO_API_KEY_SID'))&&!!value('WELMITY_TWILIO_API_KEY_SECRET');
 const capture=flag('WELMITY_WHATSAPP_INBOX_CAPTURE'), outbound=flag('WELMITY_WHATSAPP_ENABLED');
 const freeform=outbound&&flag('WELMITY_WHATSAPP_FREEFORM_ENABLED');
 const driveEnabled=flag('WELMITY_GDRIVE_ENABLED');
 const inboundMedia=capture&&driveEnabled&&flag('WELMITY_WHATSAPP_ATTACHMENTS_ENABLED');
 return {callback,provider,driveEnabled,driveConfigured:!!value('WELMITY_GDRIVE_SERVICE_ACCOUNT_JSON'),trash:inboundMedia&&flag('WELMITY_WHATSAPP_OUTBOUND_TRASH_ENABLED'),
  gates:{inbound:capture,outbound,freeform,template:outbound,inboundMedia,outboundMedia:freeform&&inboundMedia&&flag('WELMITY_WHATSAPP_OUTBOUND_ATTACHMENTS_ENABLED')}};
}
export function featureState(c:Release,i:{enabled:boolean},cb:{inbound_enabled:boolean;status_enabled:boolean},e=environmentStatus()){
 const paused=!c.master_enabled?'Live messaging disabled.':!c.real_contacts_enabled?'Live recipient access is disabled.':null;
 const inbound=paused??(!c.inbound_enabled||!cb.inbound_enabled?'Inbound messaging paused.':!i.enabled?'Live inbox capture is disabled.':null);
 const outbound=paused??(!c.outbound_enabled?'Outbound messaging paused.':null);
 const settings:Record<Feature,string|null>={inbound,outbound,freeform:outbound??(!i.enabled||!c.freeform_enabled?'Free-form messaging disabled.':null),
  template:outbound??(!c.template_enabled?'Template messaging disabled.':null),inboundMedia:inbound??(!c.inbound_attachments_enabled?'Inbound attachments disabled.':null),
  outboundMedia:outbound??(!c.outbound_attachments_enabled?'Outbound attachments disabled.':!i.enabled||!c.freeform_enabled?'Free-form messaging disabled.':null)};
 return Object.fromEntries((Object.keys(settings) as Feature[]).map(k=>{
  const enabled=settings[k]===null;
  const configured=(k==='inbound'||k==='inboundMedia'?e.callback:e.provider)&&(!k.endsWith('Media')||e.driveConfigured);
  const reasons=[settings[k],!e.gates[k]?deploymentDisabled:null,!configured?'Provider configuration unavailable.':null].filter((v):v is string=>v!==null);
  return [k,{enabled,configured,deploymentEnabled:e.gates[k],effective:reasons.length===0,reasons}];
 })) as Record<Feature,{enabled:boolean;configured:boolean;deploymentEnabled:boolean;effective:boolean;reasons:string[]}>;
}
export async function readRelease(c:PoolClient){
 const row=(await c.query(`select l.master_enabled,l.inbound_enabled,l.outbound_enabled,l.template_enabled,
  l.inbound_attachments_enabled,l.outbound_attachments_enabled,l.daily_limit_enabled,l.recipient_limit_enabled,l.budget_enabled,
  l.daily_limit,l.recipient_daily_limit,l.revision,l.real_contacts_enabled,i.freeform_enabled,i.enabled as inbox_enabled,
  i.retention_days,b.inbound_enabled as callback_inbound,b.status_enabled as callback_status
  from welmity_admin.whatsapp_live_release_control l cross join welmity_admin.whatsapp_live_inbox_control i
  cross join welmity_admin.whatsapp_live_callback_control b where l.singleton and i.singleton and b.singleton`)).rows[0];
 if(!row)throw Error('Live release unavailable');
 const {inbox_enabled,retention_days,callback_inbound,callback_status,...control}=row;
 return {control:control as Release,retentionDays:Number(retention_days),callbackStatus:callback_status===true,
  features:featureState(control,{enabled:inbox_enabled},{inbound_enabled:callback_inbound,status_enabled:callback_status})};
}