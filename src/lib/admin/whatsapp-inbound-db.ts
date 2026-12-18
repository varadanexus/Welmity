import type {PoolClient} from 'pg';
import {inboundFixture,type InboundSnapshot,type TestInboundEvent} from './whatsapp-inbound-fixtures';
if(typeof window!=='undefined')throw Error('Server-only module');
type Client=Pick<PoolClient,'query'>;
type Result={ok:true;target:string;event:string|null;replayed:boolean;changed:number}|{ok:false;status:number;error:string};
const reject=(status:number,error:string):Result=>({ok:false,status,error});
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const rev=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0&&v<2147483647;
const keys=(b:Record<string,unknown>,expected:string[])=>Object.keys(b).length===expected.length&&expected.every(k=>Object.hasOwn(b,k));
async function authorize(c:Client,id:string){if(!uuid(id))return false;await c.query("select set_config('welmity.whatsapp_actor',$1,true)",[id]);return (await c.query("select exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id::text=current_setting('welmity.whatsapp_actor',true) and u.active and not u.must_change_password and r.is_owner) as authorized")).rows[0]?.authorized===true;}
async function available(c:Client){return (await c.query("select to_regclass('welmity_admin.whatsapp_test_inbound') is not null as available")).rows[0]?.available===true;}
export async function whatsappInbound(c:Client,id:string):Promise<InboundSnapshot>{
 if(!await authorize(c,id))throw Error('Inbound access changed.');
 if(!await available(c))return {available:false,events:[],total:null,unread:null,liveWebhookEnabled:false};
 const events=(await c.query('select id,conversation_id,fixture_key,received_at,read_at from welmity_admin.whatsapp_test_inbound order by received_at desc,id limit 1000')).rows as TestInboundEvent[];
 const counts=(await c.query('select count(*)::int as total,count(*) filter(where read_at is null)::int as unread from welmity_admin.whatsapp_test_inbound')).rows[0];
 return {available:true,events,total:counts.total,unread:counts.unread,liveWebhookEnabled:false};
}
export async function whatsappInboundChange(c:Client,id:string,b:Record<string,unknown>):Promise<Result>{
 if(!await authorize(c,id))return reject(403,'Owner access required.');
 if(!await available(c))return reject(409,'Test incoming-event migration required.');
 if(b.action==='whatsapp-test-inbound-create'){
  const fixture=inboundFixture(b.fixtureKey);
  if(!keys(b,['action','eventId','conversationId','conversationRevision','fixtureKey'])||!uuid(b.eventId)||!uuid(b.conversationId)||!rev(b.conversationRevision)||!fixture)return reject(400,'Invalid synthetic event request.');
  const existing=(await c.query('select id,conversation_id,fixture_key from welmity_admin.whatsapp_test_inbound where id=$1',[b.eventId])).rows[0];
  if(existing){if(existing.conversation_id!==b.conversationId||existing.fixture_key!==fixture.key)return reject(409,'Event identifier is already used by a different fixture.');return {ok:true,target:existing.id,event:null,replayed:true,changed:0};}
  const thread=(await c.query('select id,status,revision,contact_id from welmity_admin.whatsapp_conversations where id=$1 for update',[b.conversationId])).rows[0];
  if(!thread||!thread.contact_id)return reject(404,'Linked test conversation required.');
  if(!['open','waiting'].includes(thread.status)||thread.revision!==b.conversationRevision)return reject(409,'Conversation changed or is inactive. Refresh first.');
  if((await c.query('select count(*)::int as n from welmity_admin.whatsapp_test_inbound')).rows[0].n>=1000)return reject(409,'Test incoming-event limit reached.');
  if((await c.query('select count(*)::int as n from welmity_admin.whatsapp_test_inbound where conversation_id=$1',[b.conversationId])).rows[0].n>=100)return reject(409,'Test conversation event limit reached.');
  const result=await c.query('insert into welmity_admin.whatsapp_test_inbound(id,conversation_id,fixture_key,created_by) values($1,$2,$3,$4) returning id',[b.eventId,b.conversationId,fixture.key,id]);
  return {ok:true,target:result.rows[0].id,event:'test_inbound_recorded',replayed:false,changed:1};
 }
 if(b.action==='whatsapp-test-inbound-read'){
  if(!keys(b,['action','conversationId'])||!uuid(b.conversationId))return reject(400,'Invalid conversation reference.');
  const result=await c.query('update welmity_admin.whatsapp_test_inbound set read_at=now(),read_by=$2 where conversation_id=$1 and read_at is null returning id',[b.conversationId,id]);
  const changed=result.rowCount??0;
  return {ok:true,target:b.conversationId,event:changed?'test_inbound_marked_read':null,replayed:false,changed};
 }
 return reject(400,'Unknown synthetic incoming-event action.');
}
