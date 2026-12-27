import type {PoolClient} from 'pg';
import {catalogueIdentity,fingerprint} from './whatsapp-content-api';
import {read} from './whatsapp-template-submission';
import {displayTemplate,schemaKeys,validFields,type Choice,type InputField} from '../admin/whatsapp-template-messaging';

export class MessagingError extends Error{}
export function deny(message:string):never{throw new MessagingError(message)}
export async function choices(c:PoolClient,id:string|null=null,planning=false){
 const {binding,otp}=catalogueIdentity();
 const result=await c.query(`select t.id,t.content_sid,t.revision,v.snapshot,m.purpose,g.enabled,g.version,g.fields,g.revision as authorized,
  t.seen_at between clock_timestamp()-interval '24 hours' and clock_timestamp() and t.last_sync=(select id from
   welmity_admin.whatsapp_live_template_sync_events where binding=t.binding and outcome='success' order by started_at desc limit 1) as fresh,
  (select max(created_at) from welmity_admin.whatsapp_live_dispatch where approved_template_id=t.id and outcome='accepted') as recent,
  (select jsonb_agg(f->>'label' order by n) from welmity_admin.whatsapp_template_drafts d
    cross join lateral jsonb_array_elements(d.form->'fields') with ordinality a(f,n)
    where d.binding=t.binding and d.content_sid=t.content_sid and d.form->>'name'=v.snapshot->>'whatsappName'
     and d.form->>'kind'='twilio/text' and d.form->>'language'=v.snapshot->>'language'
     and d.form->>'body'=v.snapshot#>>'{components,0,body}' and v.snapshot->>'name'=concat(d.form->>'name','_w',replace(d.id::text,'-',''))) labels
  from welmity_admin.whatsapp_live_templates t join welmity_admin.whatsapp_live_template_versions v on v.template_id=t.id and v.revision=t.revision
  left join lateral (select * from welmity_admin.wa_template_grants where template_id=t.id order by version desc limit 1) g on true
   left join welmity_admin.whatsapp_operational_templates m on lower(m.content_sid)=lower(t.content_sid)
  where t.binding=$1 and t.content_sid<>$2 and ($3::uuid is null or t.id=$3) and v.snapshot->>'isolated'='false'
   and v.snapshot->>'category'<>'authentication'`,[binding,otp,id]);
 return result.rows.map(r=>projectChoice(r,binding,planning));
}
// The caller owns row authorization. Shared evidence and schema checks never grant dispatch.
export function projectChoice(r:Record<string,any>,binding:string,planning=false){
  const s=r.snapshot,part=s.components[0],body:string=part?.body??'',keys=schemaKeys(body);
  const reason=!r.fresh?'Stale approval evidence — sync templates':s.status!=='approved'?(['pending','received'].includes(s.status)?'Approval pending':`Provider ${s.status}`):
   s.category!=='utility'&&!(planning&&s.category==='marketing')?'Only Utility messaging is enabled':s.components.length!==1||part.kind!=='twilio/text'||!part.supported||part.media||part.buttons.length||part.header||part.footer||
    (s.approvedType&&s.approvedType!=='twilio/text')||s.componentDigest!==fingerprint({'twilio/text':{body}})?'Unsupported content':
   !keys||!s.whatsappName||!Array.isArray(s.variables)||JSON.stringify([...keys].sort())!==JSON.stringify(s.variables)?'Unsupported variable schema':'';
  const same=r.authorized===r.revision&&!!keys&&validFields(keys,r.fields);
  const fields:InputField[]=same?r.fields:(keys??[]).map((key,i)=>({key,label:r.labels?.[i]?.trim()||`Variable ${key}`,type:'text'}));
  const item:Choice={id:r.id,revision:r.revision,version:r.version??0,name:displayTemplate(s.whatsappName||s.name),language:s.language,category:s.category,
   kind:part?.kind??'Unknown',body,fields,enabled:!!r.enabled&&same,reason,purpose:r.purpose,lastUsed:r.recent};
  return {item,sid:String(r.content_sid),binding,snapshot:s,previous:r.enabled===true};
}
export async function configure(c:PoolClient,actor:string,b:Record<string,unknown>){
 await c.query('select pg_advisory_xact_lock(28410,77)');
 if(typeof b.id!=='string'||typeof b.enabled!=='boolean'||(b.enabled&&b.confirm!==true))deny('Confirm the messaging decision.');
 const row=(await choices(c,b.id))[0];
 if(!row||row.item.revision!==b.revision||row.item.version!==b.version)deny('Template or configuration changed. Refresh.');
 const {item,previous,binding}=row;
 if(b.enabled&&item.reason)deny(item.reason);
 if(b.enabled&&!validFields(item.fields.map(f=>f.key),b.fields))deny('Check the field labels and types.');
 await c.query(`insert into welmity_admin.wa_template_grants(binding,template_id,revision,version,previous,enabled,fields,actor_id)
  values($1,$2,$3,$4,$5,$6,$7,$8)`,[binding,item.id,item.revision,item.version+1,previous,b.enabled,JSON.stringify(b.enabled?b.fields:item.fields),actor]);
 return {ok:true};
}
export async function confirmProvider(row:Awaited<ReturnType<typeof choices>>[number],campaign=false){
 const {sid,snapshot:s}=row;
 const [content,approval]=await Promise.all([read(sid),read(sid,true)]);
 const wa=approval?.whatsapp as Record<string,unknown>|undefined;
 if(!content||content.friendly_name!==s.name||content.language!==s.language||fingerprint(content.types??null)!==s.componentDigest||
  !wa||wa.status!=='approved'||wa.name!==s.whatsappName||String(wa.category).toLowerCase()!==(campaign&&s.category==='marketing'?'marketing':'utility')||
  (wa.type&&wa.type!=='whatsapp')||(wa.content_type&&wa.content_type!=='twilio/text'))deny('Approval or content could not be verified. Sync and review the template.');
 const defaults=content.variables??{};
 if(typeof defaults!=='object'||Array.isArray(defaults)||Object.keys(defaults).some(k=>!s.variables.includes(k)))deny('Variable schema changed. Sync first.');
}