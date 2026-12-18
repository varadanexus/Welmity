import type {PoolClient} from 'pg';
import {hasTestConsent,consentSchemaAvailable} from './whatsapp-consent-db';
import {auditActions,deliveryTransitions,type DeliveryCounts,type HistorySnapshot,type EligibleDraft,type OutboundRow,type InboundRow,type DeliveryEvent,type WhatsAppAudit,type DeliveryStatus} from './whatsapp-history-types';
if(typeof window!=='undefined')throw Error('Server-only module');
type Client=Pick<PoolClient,'query'>;
type Result={ok:true;event:string|null;target:string;replayed:boolean}|{ok:false;status:number;error:string};
const err=(status:number,error:string):Result=>({ok:false,status,error});
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const rev=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0&&v<2147483647;
const keys=(b:Record<string,unknown>,expected:string[])=>Object.keys(b).length===expected.length&&expected.every(k=>Object.hasOwn(b,k));
async function authorize(c:Client,id:string){if(!uuid(id))return false;await c.query("select set_config('welmity.whatsapp_actor',$1,true)",[id]);return (await c.query("select exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id::text=current_setting('welmity.whatsapp_actor',true) and u.active and not u.must_change_password and r.is_owner) as authorized")).rows[0]?.authorized===true;}
async function available(c:Client){return (await c.query("select to_regclass('welmity_admin.whatsapp_test_outbound') is not null and to_regclass('welmity_admin.whatsapp_test_delivery_events') is not null as available")).rows[0]?.available===true;}
async function countDeliveries(c:Client):Promise<DeliveryCounts>{return (await c.query("select count(*)::int as total,count(*) filter(where status='queued')::int as queued,count(*) filter(where status='accepted')::int as accepted,count(*) filter(where status='delivered')::int as delivered,count(*) filter(where status='read')::int as read,count(*) filter(where status='failed')::int as failed from welmity_admin.whatsapp_test_outbound")).rows[0] as DeliveryCounts;}
export async function whatsappDeliveryCounts(c:Client,id:string){if(!await authorize(c,id))throw Error('Delivery counts access changed.');if(!await available(c))return {available:false,counts:null,liveDeliveryEnabled:false};return {available:true,counts:await countDeliveries(c),liveDeliveryEnabled:false};}
export async function whatsappHistory(c:Client,id:string):Promise<HistorySnapshot>{
 if(!await authorize(c,id))throw Error('Message history access changed.');
 if(!await available(c))return {available:false,drafts:[],outbound:[],inbound:[],events:[],audit:[],counts:null,liveDeliveryEnabled:false};
 const drafts=await consentSchemaAvailable(c)?(await c.query("select d.id,d.conversation_id,c.test_reference as conversation_reference,c.revision as conversation_revision,k.test_reference as contact_reference,d.template_key,d.template_version,d.created_at from welmity_admin.whatsapp_test_drafts d join welmity_admin.whatsapp_conversations c on c.id=d.conversation_id join welmity_admin.whatsapp_contacts k on k.id=c.contact_id join welmity_admin.whatsapp_test_templates t on t.template_key=d.template_key where d.discarded_at is null and c.status in ('open','waiting') and t.enabled and t.revision=d.template_revision and exists(select 1 from welmity_admin.whatsapp_test_consent p where p.contact_id=c.contact_id and p.state='granted') and not exists(select 1 from welmity_admin.whatsapp_test_outbound o where o.draft_id=d.id) order by d.created_at desc,d.id limit 500")).rows as EligibleDraft[]:[];
 const outbound=(await c.query('select o.id,o.draft_id,c.test_reference as conversation_reference,k.test_reference as contact_reference,d.template_key,d.template_version,o.status,o.revision,o.created_at,o.updated_at from welmity_admin.whatsapp_test_outbound o join welmity_admin.whatsapp_test_drafts d on d.id=o.draft_id join welmity_admin.whatsapp_conversations c on c.id=d.conversation_id join welmity_admin.whatsapp_contacts k on k.id=c.contact_id order by o.updated_at desc,o.id limit 1000')).rows as OutboundRow[];
 const inbound=(await c.query('select i.id,c.test_reference as conversation_reference,k.test_reference as contact_reference,i.fixture_key,i.received_at,i.read_at from welmity_admin.whatsapp_test_inbound i join welmity_admin.whatsapp_conversations c on c.id=i.conversation_id join welmity_admin.whatsapp_contacts k on k.id=c.contact_id order by i.received_at desc,i.id limit 1000')).rows as InboundRow[];
 const events=(await c.query('select id,outbound_id,previous_status,status,revision,occurred_at from welmity_admin.whatsapp_test_delivery_events order by occurred_at desc,id limit 4000')).rows as DeliveryEvent[];
 const audit=(await c.query("select id,action,target,actor_id,created_at from welmity_admin.audit where module='whatsapp' and action=any($1::text[]) order by created_at desc,id limit 300",[auditActions])).rows as WhatsAppAudit[];
 const counts=await countDeliveries(c);
 return {available:true,drafts,outbound,inbound,events,audit,counts,liveDeliveryEnabled:false};
}
export async function whatsappHistoryChange(c:Client,id:string,b:Record<string,unknown>):Promise<Result>{
 if(!await authorize(c,id))return err(403,'Owner access required.');
 if(!await available(c))return err(409,'Test delivery migration required.');
 if(b.action==='whatsapp-test-delivery-create'){
  if(!keys(b,['action','draftId','conversationRevision'])||!uuid(b.draftId)||!rev(b.conversationRevision))return err(400,'Invalid delivery simulation request.');
  const existing=(await c.query('select id from welmity_admin.whatsapp_test_outbound where draft_id=$1',[b.draftId])).rows[0];
  if(existing)return {ok:true,event:null,target:existing.id,replayed:true};
  const draft=(await c.query("select d.id,c.revision,c.status,c.contact_id,t.enabled,t.revision as current_template_revision,d.template_revision,d.discarded_at from welmity_admin.whatsapp_test_drafts d join welmity_admin.whatsapp_conversations c on c.id=d.conversation_id join welmity_admin.whatsapp_test_templates t on t.template_key=d.template_key where d.id=$1 for update of d,c,t",[b.draftId])).rows[0];
  if(!draft||draft.discarded_at||!draft.contact_id)return err(404,'Active linked test draft required.');
  if(!['open','waiting'].includes(draft.status)||draft.revision!==b.conversationRevision)return err(409,'Conversation changed or is inactive.');
  if(!draft.enabled||draft.current_template_revision!==draft.template_revision)return err(409,'Template is disabled or changed. Prepare a fresh test draft.');
  if(!await hasTestConsent(c,draft.contact_id))return err(409,'Granted test consent required. Open Consent & Privacy.');
  if((await c.query('select count(*)::int as n from welmity_admin.whatsapp_test_outbound')).rows[0].n>=1000)return err(409,'Test delivery limit reached.');
  const result=await c.query('insert into welmity_admin.whatsapp_test_outbound(draft_id,created_by) values($1,$2) returning id',[b.draftId,id]);
  const target=result.rows[0].id as string;
  await c.query("insert into welmity_admin.whatsapp_test_delivery_events(id,outbound_id,previous_status,status,revision,actor_id) values($1,$1,null,'queued',0,$2)",[target,id]);
  return {ok:true,event:'test_delivery_queued',target,replayed:false};
 }
 if(b.action==='whatsapp-test-delivery-transition'){
  if(!keys(b,['action','eventId','outboundId','revision','status'])||!uuid(b.eventId)||!uuid(b.outboundId)||!rev(b.revision)||typeof b.status!=='string')return err(400,'Invalid simulated event request.');
  const existing=(await c.query('select id,outbound_id,status,revision from welmity_admin.whatsapp_test_delivery_events where id=$1',[b.eventId])).rows[0];
  if(existing){if(existing.outbound_id!==b.outboundId||existing.status!==b.status||existing.revision!==b.revision+1)return err(409,'Event identifier already used by a different transition.');return {ok:true,event:null,target:b.outboundId,replayed:true};}
  const row=(await c.query('select id,status,revision from welmity_admin.whatsapp_test_outbound where id=$1 for update',[b.outboundId])).rows[0];
  if(!row)return err(404,'Test delivery not found.');
  if(row.revision!==b.revision||!deliveryTransitions(row.status).includes(b.status as DeliveryStatus))return err(409,'Delivery changed or transition is not permitted. Refresh first.');
  if(b.status==='accepted'){const link=(await c.query('select c.contact_id from welmity_admin.whatsapp_test_outbound o join welmity_admin.whatsapp_test_drafts d on d.id=o.draft_id join welmity_admin.whatsapp_conversations c on c.id=d.conversation_id where o.id=$1',[b.outboundId])).rows[0];if(!link?.contact_id||!await hasTestConsent(c,link.contact_id))return err(409,'Granted test consent required before acceptance. Open Consent & Privacy.');}
  const updated=await c.query('update welmity_admin.whatsapp_test_outbound set status=$2,revision=revision+1,updated_at=now() where id=$1 and revision=$3 returning id',[b.outboundId,b.status,b.revision]);
  if(!updated.rowCount)return err(409,'Delivery changed. Refresh first.');
  await c.query('insert into welmity_admin.whatsapp_test_delivery_events(id,outbound_id,previous_status,status,revision,actor_id) values($1,$2,$3,$4,$5,$6)',[b.eventId,b.outboundId,row.status,b.status,b.revision+1,id]);
  return {ok:true,event:'test_delivery_'+b.status,target:b.outboundId,replayed:false};
 }
 return err(400,'Unknown test delivery action.');
}
