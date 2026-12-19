import {NextRequest,NextResponse} from 'next/server';
import {randomBytes} from 'node:crypto';
import {transaction,adminOrigin} from '../../../lib/admin/db';
import {sha} from '../../../lib/admin/security';
import {sealLivePhone,openLivePhone,livePhoneDigest,liveRecipientKeyFingerprint} from '../../../lib/admin/whatsapp-live-recipient-crypto';
import {sendLiveOperationalTemplate} from '../../../lib/server/whatsapp-live-transport';

export const runtime='nodejs';
export const dynamic='force-dynamic';

const out=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'no-store, private','X-Robots-Tag':'noindex, nofollow'}});
class RequestError extends Error{constructor(readonly status:number,message:string){super(message)}}
const fail=(status:number,message:string):never=>{throw new RequestError(status,message)};
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const purposes=['enquiry_acknowledgement','callback_coordination','appointment_coordination','travel_coordination','partner_coordination'] as const;
const sources=['direct_whatsapp_opt_in','web_form_opt_in','written_consent','partner_business_contact'] as const;
const categories=['patient','partner','general'] as const;

async function actor(c:any,r:NextRequest){
 const token=r.cookies.get('welmity_admin_session')?.value ?? '';
 if(token.length===0)throw new RequestError(401,'Sign in first.');
 const hash=sha(token);
 const row=(await c.query(`select u.id
   from welmity_admin.sessions s
   join welmity_admin.users u on u.id=s.user_id
   join welmity_admin.roles ro on ro.id=u.role_id
   where s.token_hash=$1 and s.expires_at>now()
     and u.active and not u.must_change_password and ro.is_owner`,[hash])).rows[0];
 if(!row)fail(403,'Owner access required.');
 await c.query("select set_config('welmity.whatsapp_actor',$1,true)",[row.id]);
 return String(row.id);
}

function sameOrigin(r:NextRequest){
 if(r.headers.get('origin')!==adminOrigin().origin)fail(403,'Invalid request origin.');
}

async function readBody(r:NextRequest):Promise<Record<string,unknown>>{
 if(!r.headers.get('content-type')?.startsWith('application/json'))fail(415,'JSON required.');
 const raw=await r.text();
 if(raw.length>4000)fail(413,'Request too large.');
 try{
   const parsed:unknown=JSON.parse(raw);
   if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))fail(400,'Invalid JSON.');
   return parsed as Record<string,unknown>;
 }catch(e){
   if(e instanceof RequestError)throw e;
   throw new RequestError(400,'Invalid JSON.');
 }
}

export async function GET(r:NextRequest){
 try{
  return out(await transaction(async c=>{
   const id=await actor(c,r);
   const control=(await c.query('select outbound_enabled,inbound_enabled,real_contacts_enabled,daily_limit,recipient_daily_limit,revision,activated_at from welmity_admin.whatsapp_live_release_control where singleton')).rows[0];
   const templates=(await c.query('select purpose,content_sid,provider_verified,provider_verified_at,revision from welmity_admin.whatsapp_operational_templates order by purpose')).rows;
   const recipients=(await c.query("select id,reference,category,phone_suffix,consent_state,consent_source,archived,revision,created_at,updated_at from welmity_admin.whatsapp_live_recipients order by updated_at desc limit 200")).rows;
   const dispatch=(await c.query("select request_id,recipient_id,purpose,provider_message_sid,provider_status,outcome,created_at,updated_at from welmity_admin.whatsapp_live_dispatch order by created_at desc limit 200")).rows;
   return {control,templates,recipients,dispatch,owner:id};
  }));
 }catch(e){return error(e)}
}

export async function POST(r:NextRequest){
 try{
  sameOrigin(r);
  const b=await readBody(r);

  if(b.action==='activate'){
   return out(await transaction(async c=>{
    const id=await actor(c,r);
    await c.query('select welmity_admin.whatsapp_live_activate($1,$2,$3)',[id,25,3]);
    return {ok:true};
   }));
  }

  if(b.action==='deactivate'){
   return out(await transaction(async c=>{
    const id=await actor(c,r);
    await c.query('select welmity_admin.whatsapp_live_deactivate($1)',[id]);
    return {ok:true};
   }));
  }

  if(b.action==='enroll'){
   const phone=typeof b.phone==='string'?b.phone.trim():'';
   const category=typeof b.category==='string'?b.category:'';
   if(!categories.includes(category as typeof categories[number])||!/^\+[1-9]\d{7,14}$/.test(phone)||/^\+120255501\d{2}$/.test(phone))
    fail(400,'Valid real E.164 WhatsApp number and category required.');
   const sealed=sealLivePhone(phone),digest=livePhoneDigest(phone),suffix=phone.slice(-4),fp=liveRecipientKeyFingerprint(),ref='WA-LIVE-'+randomBytes(6).toString('hex').toUpperCase();
   return out(await transaction(async c=>{
    const id=await actor(c,r);
    const row=(await c.query(`insert into welmity_admin.whatsapp_live_recipients(reference,category,phone_ciphertext,phone_digest,phone_suffix,key_fingerprint,created_by,updated_by)
      values($1,$2,$3,$4,$5,$6,$7,$7) returning id,reference,phone_suffix,revision`,[ref,category,sealed,digest,suffix,fp,id])).rows[0];
    return {ok:true,recipient:row};
   }),201);
  }

  if(b.action==='consent'){
   const recipientId=b.recipientId;
   const state=typeof b.state==='string'?b.state:'';
   const source=typeof b.source==='string'?b.source:'';
   const revision=b.revision;
   if(!uuid(recipientId)||!['granted','declined','withdrawn'].includes(state)||!sources.includes(source as typeof sources[number])||!Number.isInteger(revision))
    fail(400,'Invalid consent request.');

   return out(await transaction(async c=>{
    const id=await actor(c,r);
    const row=(await c.query('select consent_state,revision,archived from welmity_admin.whatsapp_live_recipients where id=$1 for update',[recipientId])).rows[0];
    if(!row||row.archived||row.revision!==revision)fail(409,'Recipient changed. Refresh.');
    const valid=(row.consent_state==='not_recorded'&&['granted','declined'].includes(state))
      ||(row.consent_state==='granted'&&state==='withdrawn')
      ||(['declined','withdrawn'].includes(row.consent_state)&&state==='granted');
    if(!valid)fail(409,'Invalid consent transition.');
    const rev=row.revision+1;
    await c.query('update welmity_admin.whatsapp_live_recipients set consent_state=$2,consent_source=$3,revision=$4,updated_by=$5,updated_at=now() where id=$1',[recipientId,state,source,rev,id]);
    await c.query('insert into welmity_admin.whatsapp_live_recipient_consent_events(recipient_id,previous_state,state,source,revision,recorded_by) values($1,$2,$3,$4,$5,$6)',[recipientId,row.consent_state,state,source,rev,id]);
    return {ok:true};
   }));
  }

  if(b.action==='send'){
   const requestId=b.requestId;
   const recipientId=b.recipientId;
   const purpose=typeof b.purpose==='string'?b.purpose:'';
   if(!uuid(requestId)||!uuid(recipientId)||!purposes.includes(purpose as typeof purposes[number]))fail(400,'Invalid dispatch request.');

   const reservation=await transaction(async c=>{
    const id=await actor(c,r);
    await c.query('select pg_advisory_xact_lock(28410,78)');
    const prior=(await c.query('select request_id,outcome,provider_message_sid,provider_status from welmity_admin.whatsapp_live_dispatch where request_id=$1',[requestId])).rows[0];
    if(prior)return {replay:true,...prior};

    const ctl=(await c.query('select * from welmity_admin.whatsapp_live_release_control where singleton for update')).rows[0];
    if(!ctl?.outbound_enabled)fail(409,'Live outbound is OFF.');

    const rec=(await c.query("select id,phone_ciphertext,consent_state,archived from welmity_admin.whatsapp_live_recipients where id=$1 for update",[recipientId])).rows[0];
    if(!rec||rec.archived||rec.consent_state!=='granted')fail(409,'Granted live consent required.');

    const tpl=(await c.query('select content_sid,provider_verified,revision from welmity_admin.whatsapp_operational_templates where purpose=$1',[purpose])).rows[0];
    if(!tpl?.content_sid||!tpl.provider_verified)fail(409,'Approved operational template required.');

    const day=(await c.query("select (now() at time zone 'Asia/Kolkata')::date as d")).rows[0].d;
    const total=Number((await c.query('select count(*)::int n from welmity_admin.whatsapp_live_dispatch where dispatch_day=$1',[day])).rows[0].n);
    const per=Number((await c.query('select count(*)::int n from welmity_admin.whatsapp_live_dispatch where dispatch_day=$1 and recipient_id=$2',[day,recipientId])).rows[0].n);
    if(total>=ctl.daily_limit||per>=ctl.recipient_daily_limit)fail(429,'Live WhatsApp dispatch limit reached.');

    await c.query('insert into welmity_admin.whatsapp_live_dispatch(request_id,recipient_id,purpose,content_sid,template_revision,created_by) values($1,$2,$3,$4,$5,$6)',[requestId,recipientId,purpose,tpl.content_sid,tpl.revision,id]);
    return {replay:false,phone:openLivePhone(rec.phone_ciphertext),contentSid:String(tpl.content_sid)};
   });

   if(reservation.replay)return out({ok:true,replayed:true,outcome:reservation.outcome,providerMessageSid:reservation.provider_message_sid,providerStatus:reservation.provider_status});

   let result:{messageSid:string,status:string}|null=null;
   try{result=await sendLiveOperationalTemplate(reservation.phone,reservation.contentSid);}catch{}
   await transaction(async c=>{
    await actor(c,r);
    await c.query('update welmity_admin.whatsapp_live_dispatch set outcome=$2,provider_message_sid=$3,provider_status=$4,updated_at=now() where request_id=$1 and outcome=$5',[requestId,result?'accepted':'uncertain',result?.messageSid??null,result?.status??null,'reserved']);
   });
   return out({ok:true,replayed:false,outcome:result?'accepted':'uncertain',providerMessageSid:result?.messageSid??null,providerStatus:result?.status??null},result?200:202);
  }

  fail(400,'Unknown action.');
 }catch(e){return error(e)}
}

function error(e:unknown){
 if(e instanceof RequestError)return out({error:e.message},e.status);
 console.error('WhatsApp live admin request failed');
 return out({error:'WhatsApp live operation unavailable.'},503);
}
