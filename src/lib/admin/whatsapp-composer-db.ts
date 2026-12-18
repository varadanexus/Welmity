import type {PoolClient} from 'pg';
import {hasTestConsent} from './whatsapp-consent-db';
import {templateDefinition, type ComposerSnapshot,type TestTemplate,type TestDraft} from './whatsapp-template-catalog';
if(typeof window!=='undefined')throw Error('Server-only module');
type Client=Pick<PoolClient,'query'>;
type Result={ok:true;event:string;target:string}|{ok:false;status:number;error:string};
const err=(status:number,error:string):Result=>({ok:false,status,error});
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const rev=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0&&v<2147483647;
const keys=(b:Record<string,unknown>,k:string[])=>Object.keys(b).length===k.length&&k.every(x=>Object.hasOwn(b,x));
async function authorize(c:Client,id:string){
 if(!uuid(id))return false;
 await c.query("select set_config('welmity.whatsapp_actor',$1,true)",[id]);
 return (await c.query("select exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id::text=current_setting('welmity.whatsapp_actor',true) and u.active and not u.must_change_password and r.is_owner) as authorized")).rows[0]?.authorized===true;
}
async function available(c:Client){return (await c.query("select to_regclass('welmity_admin.whatsapp_test_templates') is not null and to_regclass('welmity_admin.whatsapp_test_drafts') is not null as available")).rows[0]?.available===true}
export async function whatsappComposer(c:Client,id:string):Promise<ComposerSnapshot>{
 if(!await authorize(c,id))throw Error('Composer access changed.');
 if(!await available(c))return {available:false,templates:[],drafts:[],deliveryEnabled:false};
 const templates=(await c.query('select template_key,enabled,revision,updated_at from welmity_admin.whatsapp_test_templates order by template_key')).rows as TestTemplate[];
 const drafts=(await c.query('select d.id,d.conversation_id,d.template_key,d.template_revision,d.template_version,d.created_at,t.test_reference as contact_reference from welmity_admin.whatsapp_test_drafts d join welmity_admin.whatsapp_conversations x on x.id=d.conversation_id join welmity_admin.whatsapp_contacts t on t.id=x.contact_id where d.discarded_at is null order by d.created_at desc,d.id limit 500')).rows as TestDraft[];
 return {available:true,templates,drafts,deliveryEnabled:false};
}
export async function whatsappComposerChange(c:Client,id:string,b:Record<string,unknown>):Promise<Result>{
 if(!await authorize(c,id))return err(403,'Owner access required.');
 if(!await available(c))return err(409,'Test template migration required.');
 if(b.action==='whatsapp-test-template-toggle'){
  const template=templateDefinition(b.templateKey);
  if(!keys(b,['action','templateKey','enabled','revision'])||!template||typeof b.enabled!=='boolean'||!rev(b.revision))return err(400,'Invalid test template request.');
  const result=await c.query('update welmity_admin.whatsapp_test_templates set enabled=$2,revision=revision+1,updated_by=$3,updated_at=now() where template_key=$1 and revision=$4 and enabled<>$2 returning template_key',[template.key,b.enabled,id,b.revision]);
  return result.rowCount?{ok:true,event:b.enabled?'test_template_enabled':'test_template_disabled',target:template.key}:err(409,'Template changed. Refresh before retrying.');
 }
 if(b.action==='whatsapp-test-draft-save'){
  const template=templateDefinition(b.templateKey);
  if(!keys(b,['action','conversationId','conversationRevision','templateKey','templateRevision'])||!uuid(b.conversationId)||!rev(b.conversationRevision)||!template||!rev(b.templateRevision))return err(400,'Invalid test draft request.');
  const row=(await c.query('select id,status,revision,contact_id from welmity_admin.whatsapp_conversations where id=$1 for update',[b.conversationId])).rows[0];
  if(!row||!row.contact_id)return err(404,'Linked test conversation required.');
  if(!['open','waiting'].includes(row.status)||row.revision!==b.conversationRevision)return err(409,'Conversation changed or is inactive. Refresh before retrying.');
  if(!await hasTestConsent(c,row.contact_id))return err(409,'Granted test consent required. Open Consent & Privacy.');
  const t=(await c.query('select enabled,revision from welmity_admin.whatsapp_test_templates where template_key=$1 for update',[template.key])).rows[0];
  if(!t?.enabled||t.revision!==b.templateRevision)return err(409,'Template is disabled or has changed. Refresh before retrying.');
  if((await c.query('select id from welmity_admin.whatsapp_test_drafts where conversation_id=$1 and discarded_at is null',[b.conversationId])).rowCount)return err(409,'This conversation already has a saved test draft.');
  if((await c.query('select count(*)::int as n from welmity_admin.whatsapp_test_drafts')).rows[0].n>=1000)return err(409,'Test draft history limit reached.');
  const result=await c.query('insert into welmity_admin.whatsapp_test_drafts(conversation_id,template_key,template_revision,created_by) values($1,$2,$3,$4) returning id',[b.conversationId,template.key,b.templateRevision,id]);
  return {ok:true,event:'test_draft_saved',target:result.rows[0].id};
 }
 if(b.action==='whatsapp-test-draft-discard'){
  if(!keys(b,['action','draftId','conversationId'])||!uuid(b.draftId)||!uuid(b.conversationId))return err(400,'Invalid draft reference.');
  const result=await c.query('update welmity_admin.whatsapp_test_drafts set discarded_at=now(),discarded_by=$3 where id=$1 and conversation_id=$2 and discarded_at is null returning id',[b.draftId,b.conversationId,id]);
  return result.rowCount?{ok:true,event:'test_draft_discarded',target:b.draftId}:err(409,'Draft no longer available. Refresh before retrying.');
 }
 return err(400,'Unknown test composer action.');
}
