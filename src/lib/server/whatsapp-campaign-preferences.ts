import {randomUUID} from 'node:crypto';
import type {PoolClient} from 'pg';
import {validFields} from '../admin/whatsapp-template-messaging';
import {check,keys,uuid} from './whatsapp-campaign-audience';
import {openContactField,sealContactField} from './whatsapp-customer-profile-crypto';
import {fail,verifiedNumber} from './whatsapp-directory-access';
import {choices} from './whatsapp-template-access';

export async function campaignTemplate(c:PoolClient,id:string){
 const entry=(await choices(c,id,true))[0];
 if(!entry)fail(409,'Template unavailable.');
 const {item}=entry;
 const grant=(await c.query('select * from welmity_admin.wa_campaign_grants where template_id=$1 order by version desc limit 1',[id])).rows[0];
 const current=grant&&grant.revision===item.revision&&grant.binding===entry.binding&&grant.category===item.category&&validFields(item.fields.map(f=>f.key),grant.fields);
 return {...entry,item:{...item,fields:current?grant.fields as typeof item.fields:item.fields,enabled:!!current&&grant.enabled===true,version:Number(grant?.version??0)}};
}
export async function preferences(c:PoolClient,owner:string,b:Record<string,any>){
 check(uuid(b.id)&&b.group===false);
 const change=b.op==='preferenceChange'||b.op==='campaignGrant';
 if(change){check(b.confirm===true);await c.query('select pg_advisory_xact_lock(28410,77)')}
 if(b.op==='campaignGrant'||b.op==='campaignPermission'){
  keys(b,['id','op','group',...change?['confirm','revision','version','enabled','fields']:[]]);
  const {item,binding}=await campaignTemplate(c,b.id);
  if(!change)return {item};
  check(item.version===b.version&&item.revision===b.revision&&typeof b.enabled==='boolean','Refresh the current authorization.');
  check(!b.enabled||!item.reason,item.reason);
  check(validFields(item.fields.map(f=>f.key),b.fields));
  await c.query(`insert into welmity_admin.wa_campaign_grants(owner_id,template_id,binding,revision,version,enabled,category,fields)
   values($1,$2,$3,$4,$5,$6,$7,$8)`,[owner,item.id,binding,item.revision,item.version+1,b.enabled,item.category,JSON.stringify(b.fields)]);
  return {ok:true};
 }
 keys(b,['id','op','group',...change?['purpose','state','source','reference','policy','notes','previous','confirm']:[]]);
 const staff=owner!==(await c.query("select current_setting('welmity.whatsapp_actor') actor")).rows[0].actor;
 if(staff&&change)await c.query('select welmity_admin.wc_preference_lock($1,$2)',[b.id,b.state]);
 const r=(await c.query(`select id,phone_digest,phone_suffix,key_fingerprint,phone_ciphertext,archived from welmity_admin.whatsapp_live_recipients where id=$1${change&&!staff?' for update':''}`,[b.id])).rows[0];
 if(!r)fail(404,'Recipient unavailable.');
 const events=(await c.query(`select id,purpose,state,source,recorded_at,actor,evidence_ciphertext from welmity_admin.wa_preference_events where destination=$1 order by recorded_at desc,id desc`,[r.phone_digest])).rows;
 if(!change)return {events:events.map(({evidence_ciphertext,...e})=>({...e,evidence:evidence_ciphertext?JSON.parse(openContactField('preference/'+e.id,evidence_ciphertext)):null}))};
 const {purpose,state,source,reference,policy,notes}=b;
 check(['marketing','marketing_block','all_block'].includes(purpose));
 const prior=events.find(e=>e.purpose===purpose);
 check((prior?.id??null)===b.previous,'Preference changed. Refresh first.');
 if(purpose==='marketing'){
  check(['written','web_form','direct'].includes(source));
  check(prior?.state==='granted'?state==='withdrawn':state==='granted'||(!prior&&state==='declined'),'Invalid consent transition.');
  if(state==='granted'){check(!r.archived);verifiedNumber(r)}
 }else{
  check(['recipient_opt_out','administrative','invalid_destination','other'].includes(source));
  check(state===(prior?.state==='blocked'?'released':'blocked'),'Invalid suppression transition.');
 }
 check([reference,policy].every(v=>typeof v==='string'&&/^[-a-zA-Z0-9_.:/]{3,100}$/.test(v))&&typeof notes==='string'&&notes.length<=300&&!/[\p{Cc}]/u.test(notes)&&(source!=='other'||notes.trim()),'Provide an evidence reference, policy version and reason for other restrictions.');
 const id=randomUUID();
 await c.query(`insert into welmity_admin.wa_preference_events(id,destination,purpose,state,source,actor,evidence_ciphertext) values($1,$2,$3,$4,$5,$6,$7)`,
  [id,r.phone_digest,purpose,state,source,(await c.query("select current_setting('welmity.whatsapp_actor') actor")).rows[0].actor,sealContactField('preference/'+id,JSON.stringify({reference,policy,notes}))]);
 return {ok:true};
}