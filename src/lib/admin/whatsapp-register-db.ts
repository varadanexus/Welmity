import type {PoolClient} from 'pg';
import {randomBytes} from 'node:crypto';
if(typeof window!=='undefined')throw Error('Server-only module');
const categories=['patient_test','partner_test','general_test'] as const;
export type TestCategory=typeof categories[number];
export type TestStatus='open'|'waiting'|'closed'|'archived';
export type TestContact={id:string;test_reference:string;category:TestCategory;created_at:string};
export type TestConversation={id:string;test_reference:string;contact_id:string|null;contact_reference:string|null;status:TestStatus;revision:number;updated_at:string};
export type TestRegister={available:boolean;contacts:TestContact[];conversations:TestConversation[]};
type Client=Pick<PoolClient,'query'>;
export type RegisterResult={ok:true;target:string;event:string}|{ok:false;status:number;error:string};
const reject=(status:number,error:string):RegisterResult=>({ok:false,status,error});
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const ref=(prefix:string)=>prefix+randomBytes(6).toString('hex').toUpperCase();
export function nextStatuses(s:TestStatus):TestStatus[]{switch(s){case 'open':return ['waiting','closed'];case 'waiting':return ['open','closed'];case 'closed':return ['open','archived'];case 'archived':return ['closed'];default:return []}}
async function authorize(c:Client,actorId:string){
 if(!uuid(actorId))return false;
 await c.query("select set_config('welmity.whatsapp_actor',$1,true)",[actorId]);
 return (await c.query("select exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id::text=current_setting('welmity.whatsapp_actor',true) and u.active and not u.must_change_password and r.is_owner) as authorized")).rows[0]?.authorized===true;
}
async function available(c:Client){return (await c.query("select to_regclass('welmity_admin.whatsapp_contacts') is not null as available")).rows[0]?.available===true}
export async function whatsappRegister(c:Client,actorId:string):Promise<TestRegister>{
 if(!await authorize(c,actorId))throw Error('Register access changed.');
 if(!await available(c))return {available:false,contacts:[],conversations:[]};
 const contacts=(await c.query('select id,test_reference,category,created_at from welmity_admin.whatsapp_contacts order by created_at desc,id limit 200')).rows as TestContact[];
 const conversations=(await c.query('select x.id,x.test_reference,x.contact_id,t.test_reference as contact_reference,x.status,x.revision,x.updated_at from welmity_admin.whatsapp_conversations x left join welmity_admin.whatsapp_contacts t on t.id=x.contact_id order by x.updated_at desc,x.id limit 500')).rows as TestConversation[];
 return {available:true,contacts,conversations};
}
const keys=(body:Record<string,unknown>,expected:string[])=>Object.keys(body).length===expected.length&&expected.every(k=>Object.hasOwn(body,k));
export async function whatsappRegisterChange(c:Client,actorId:string,b:Record<string,unknown>):Promise<RegisterResult>{
 if(!await authorize(c,actorId))return reject(403,'Owner access required.');
 if(!await available(c))return reject(409,'Test register migration required.');
 if(b.action==='whatsapp-test-contact-create'){
  if(!keys(b,['action','category'])||!categories.includes(b.category as TestCategory))return reject(400,'Select a valid test contact category.');
  if((await c.query('select count(*)::int as n from welmity_admin.whatsapp_contacts')).rows[0].n>=200)return reject(409,'Test contact limit reached.');
  const result=await c.query('insert into welmity_admin.whatsapp_contacts(test_reference,category,created_by) values($1,$2,$3) returning id',[ref('WA-CT-'),b.category,actorId]);
  return {ok:true,target:result.rows[0].id,event:'test_contact_created'};
 }
 if(b.action==='whatsapp-test-conversation-create'){
  if(!keys(b,['action','contactId'])||!uuid(b.contactId))return reject(400,'Select a valid test contact.');
  if(!(await c.query('select id from welmity_admin.whatsapp_contacts where id=$1',[b.contactId])).rowCount)return reject(404,'Test contact not found.');
  if((await c.query('select count(*)::int as n from welmity_admin.whatsapp_conversations')).rows[0].n>=500)return reject(409,'Test conversation limit reached.');
  if((await c.query("select id from welmity_admin.whatsapp_conversations where contact_id=$1 and status in ('open','waiting')",[b.contactId])).rowCount)return reject(409,'This contact already has an active test conversation.');
  const result=await c.query('insert into welmity_admin.whatsapp_conversations(test_reference,contact_id,created_by) values($1,$2,$3) returning id',[ref('WA-QA-'),b.contactId,actorId]);
  return {ok:true,target:result.rows[0].id,event:'test_conversation_created'};
 }
 if(b.action==='whatsapp-test-conversation-status'){
  if(!keys(b,['action','id','revision','status'])||!uuid(b.id)||typeof b.revision!=='number'||!Number.isSafeInteger(b.revision)||b.revision<0||b.revision>=2147483647||typeof b.status!=='string')return reject(400,'Invalid test status request.');
  const row=(await c.query('select id,status,revision,contact_id from welmity_admin.whatsapp_conversations where id=$1 for update',[b.id])).rows[0];
  if(!row)return reject(404,'Test conversation not found.');
  if(row.revision!==b.revision)return reject(409,'Conversation changed. Refresh before trying again.');
  if(!nextStatuses(row.status).includes(b.status as TestStatus))return reject(409,'Status transition not permitted.');
  if(b.status==='open'&&row.contact_id&&(await c.query("select id from welmity_admin.whatsapp_conversations where contact_id=$1 and id<>$2 and status in ('open','waiting')",[row.contact_id,b.id])).rowCount)return reject(409,'A different active conversation already exists.');
  const result=await c.query('update welmity_admin.whatsapp_conversations set status=$2,revision=revision+1,updated_at=now() where id=$1 and revision=$3 returning id',[b.id,b.status,b.revision]);
  if(!result.rowCount)return reject(409,'Conversation changed. Refresh before trying again.');
  return {ok:true,target:result.rows[0].id,event:'test_conversation_'+b.status};
 }
 return reject(400,'Unknown test register action.');
}
