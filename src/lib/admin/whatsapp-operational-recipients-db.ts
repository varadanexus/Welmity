import type {PoolClient} from 'pg';
import {randomBytes,randomInt} from 'node:crypto';
import {recipientKey,phoneDigest,sealRehearsalPhone} from './whatsapp-recipient-crypto';
import {recipientCategory,recipientConsentTransitions,type RecipientSnapshot,type OperationalRecipient,type OperationalConsentEvent,type RecipientConsentChange} from './whatsapp-recipient-types';
if(typeof window!=='undefined')throw Error('Server-only module');
type Client=Pick<PoolClient,'query'>;
type Env=Record<string,string|undefined>;
type Result={ok:true;event:string;target:string}|{ok:false;status:number;error:string};
const err=(status:number,error:string):Result=>({ok:false,status,error});
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const revision=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0&&v<2147483647;
const keys=(b:Record<string,unknown>,k:string[])=>Object.keys(b).length===k.length&&k.every(v=>Object.hasOwn(b,v));
async function authorize(c:Client,id:string){
 if(!uuid(id))return false;
 await c.query("select set_config('welmity.whatsapp_actor',$1,true)",[id]);
 return (await c.query("select exists(select 1 from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id::text=current_setting('welmity.whatsapp_actor',true) and u.active and not u.must_change_password and r.is_owner) as authorized")).rows[0]?.authorized===true;
}
async function available(c:Client){
 return (await c.query("select to_regclass('welmity_admin.whatsapp_operational_recipients') is not null and to_regclass('welmity_admin.whatsapp_operational_recipient_consent_events') is not null and to_regclass('welmity_admin.whatsapp_operations_control') is not null as available")).rows[0]?.available===true;
}
async function policy(c:Client,locked=false){
 const row=(await c.query('select mode,live_enabled,incoming_enabled,real_contacts_enabled from welmity_admin.whatsapp_operations_control where singleton'+(locked?' for update':''))).rows[0];
 return row&&row.live_enabled===false&&row.incoming_enabled===false&&row.real_contacts_enabled===false&&(row.mode==='locked'||row.mode==='preparation')?row:null;
}
async function keyStatus(c:Client,env:Env):Promise<RecipientSnapshot['keyStatus']>{
 const raw=env.WELMITY_WHATSAPP_RECIPIENT_KEY;
 if(!raw)return 'missing';
 const key=recipientKey(raw);if(!key)return 'invalid';
 const different=(await c.query('select exists(select 1 from welmity_admin.whatsapp_operational_recipients where key_fingerprint<>$1) as mismatch',[key.fingerprint])).rows[0]?.mismatch;
 return different===false?'ready':'mismatch';
}
const rehearsalEnabled=(env:Env)=>env.NODE_ENV==='development'&&env.WELMITY_WHATSAPP_RECIPIENT_REHEARSAL_ENABLED==='true';
const empty=(env:Env):RecipientSnapshot=>({available:false,preparationOpen:false,rehearsalEnabled:rehearsalEnabled(env),keyStatus:env.WELMITY_WHATSAPP_RECIPIENT_KEY?'invalid':'missing',realContactsEnabled:false,liveEnabled:false,recipients:[],events:[]});
export async function whatsappOperationalRecipients(c:Client,id:string,env:Env=process.env):Promise<RecipientSnapshot>{
 if(!await authorize(c,id))throw Error('Operational recipient access changed.');
 if(!await available(c))return empty(env);
 const p=await policy(c);if(!p)return empty(env);
 const recipients=(await c.query('select id,reference,category,phone_suffix,archived,consent_state,revision,created_at,updated_at from welmity_admin.whatsapp_operational_recipients order by created_at desc,id limit 30')).rows.map((r):OperationalRecipient=>({id:r.id,reference:r.reference,category:r.category,phone_suffix:r.phone_suffix,archived:r.archived,consent_state:r.consent_state,revision:r.revision,created_at:r.created_at,updated_at:r.updated_at}));
 const events=(await c.query('select e.id,r.reference,e.previous_state,e.state,e.revision,e.created_at from welmity_admin.whatsapp_operational_recipient_consent_events e join welmity_admin.whatsapp_operational_recipients r on r.id=e.recipient_id order by e.created_at desc,e.id limit 1200')).rows.map((e):OperationalConsentEvent=>({id:e.id,reference:e.reference,previous_state:e.previous_state,state:e.state,revision:e.revision,created_at:e.created_at}));
 return {...empty(env),available:true,preparationOpen:p.mode==='preparation',keyStatus:await keyStatus(c,env),recipients,events};
}
export async function whatsappOperationalRecipientsChange(c:Client,id:string,b:Record<string,unknown>,env:Env=process.env):Promise<Result>{
 if(!await authorize(c,id))return err(403,'Owner access required.');
 if(!await available(c))return err(409,'Operational recipient migration required.');
 const p=await policy(c,true);
 if(!p)return err(409,'Operational interlock unavailable.');
 if(b.action==='whatsapp-operational-recipient-create'){
  if(!keys(b,['action','category'])||!recipientCategory(b.category))return err(400,'Only a generated rehearsal contact category is permitted.');
  if(!rehearsalEnabled(env)||p.mode!=='preparation')return err(403,'Local rehearsal and open preparation are required.');
  const key=recipientKey(env.WELMITY_WHATSAPP_RECIPIENT_KEY);
  if(!key||await keyStatus(c,env)!=='ready')return err(409,'Recipient encryption key missing, invalid or different from the original.');
  const count=Number((await c.query('select count(*)::int as count from welmity_admin.whatsapp_operational_recipients')).rows[0]?.count);
  if(!Number.isSafeInteger(count)||count>=30)return err(409,'Rehearsal register limit reached (30 records including archived).');
  // Choose a unique fixture from a finite pool; no caller-supplied contact data.
  const used=new Set((await c.query('select phone_digest from welmity_admin.whatsapp_operational_recipients')).rows.map(r=>r.phone_digest));
  const pool=Array.from({length:100},(_,i)=>'+120255501'+String(i).padStart(2,'0')).filter(phone=>!used.has(phoneDigest(phone,key)));
  if(!pool.length)return err(409,'Rehearsal fixture pool exhausted.');
  const reference='WA-OP-'+randomBytes(6).toString('hex').toUpperCase();
  const sealed=sealRehearsalPhone(pool[randomInt(pool.length)],reference,key);
  const row=(await c.query('insert into welmity_admin.whatsapp_operational_recipients (reference,category,phone_ciphertext,phone_digest,phone_suffix,key_fingerprint,created_by,updated_by) values ($1,$2,$3,$4,$5,$6,$7,$7) returning id',[reference,b.category,sealed.ciphertext,sealed.digest,sealed.suffix,sealed.fingerprint,id])).rows[0];
  if(!row||!uuid(row.id))return err(409,'Creation not confirmed. Refresh first.');
  return {ok:true,event:'operational_recipient_rehearsed',target:row.id};
 }
 if(b.action==='whatsapp-operational-recipient-consent'||b.action==='whatsapp-operational-recipient-archive'){
  const archive=b.action==='whatsapp-operational-recipient-archive';
  if(!keys(b,archive?['action','recipientId','revision']:['action','recipientId','revision','state'])||!uuid(b.recipientId)||!revision(b.revision)||(!archive&&b.state!=='granted'&&b.state!=='declined'&&b.state!=='withdrawn'))return err(400,'Invalid operational recipient request.');
  const row=(await c.query('select id,archived,consent_state,revision,data_class from welmity_admin.whatsapp_operational_recipients where id=$1 for update',[b.recipientId])).rows[0];
  if(!row||row.data_class!=='rehearsal'||row.archived||row.revision!==b.revision)return err(409,'Recipient changed or archived. Refresh first.');
  if(archive){
   if(row.consent_state==='granted')return err(409,'Withdraw rehearsal permission before archiving.');
  }else{
   if(!recipientConsentTransitions(row.consent_state).includes(b.state as RecipientConsentChange))return err(409,'Invalid rehearsal consent transition.');
   // Withdrawal and archiving remain available even when rehearsal or encryption key is unavailable.
   if(b.state!=='withdrawn'){
    if(!rehearsalEnabled(env)||p.mode!=='preparation')return err(403,'Local rehearsal and open preparation are required.');
    if(await keyStatus(c,env)!=='ready')return err(409,'Recipient encryption key missing, invalid or different from the original.');
    if(row.revision>=100)return err(409,'Rehearsal consent change limit reached.');
   }
  }
  const result=archive
   ?await c.query('update welmity_admin.whatsapp_operational_recipients set archived=true,revision=revision+1,updated_by=$1,updated_at=now() where id=$2 and revision=$3 and not archived and consent_state<>\'granted\' returning id',[id,b.recipientId,b.revision])
   :await c.query('update welmity_admin.whatsapp_operational_recipients set consent_state=$1,revision=revision+1,updated_by=$2,updated_at=now() where id=$3 and revision=$4 and not archived returning id',[b.state,id,b.recipientId,b.revision]);
  if(!result.rowCount)return err(409,'Recipient changed. Refresh first.');
  return {ok:true,event:archive?'operational_recipient_archived':'operational_recipient_consent_'+b.state,target:b.recipientId};
 }
 return err(400,'Unknown rehearsal action. Actual contact registration and messaging are locked.');
}
