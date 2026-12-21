import {normalizeDirectoryPhone} from '../../../lib/admin/whatsapp-directory-matching';
import {openContactField,sealContactField} from '../../../lib/server/whatsapp-customer-profile-crypto';
import {after} from 'next/server';
import {attachmentsEnabled,outboundStorageEnabled,readAttachment,storeAttachment} from '../../../lib/server/whatsapp-attachment-storage';
import {ATTACHMENT_TYPES,boundedBytes,validMime} from '../../../lib/server/whatsapp-attachment-crypto';
import {canCaption,outboundLimit,outboundMime} from '../../../lib/admin/whatsapp-outbound-media';
import {newMediaProof,outboundMediaUrl,validOutboundBytes} from '../../../lib/server/whatsapp-outbound-media';
import {cleanupOutbound,outboundEvent,uploadOutbound} from '../../../lib/server/whatsapp-outbound-upload';
import type {PoolClient} from 'pg';
import {newDispatchCorrelation,correlatedStatusUrl} from '../../../lib/server/whatsapp-live-callback-security';

import {
 validateCustomerProfile,
 sealCustomerProfile,
 openCustomerProfile
} from '../../../lib/server/whatsapp-customer-profile-crypto';
import {NextRequest,NextResponse} from 'next/server';
import {randomBytes,createHmac,randomUUID} from 'node:crypto';
import {choices,confirmProvider,deny,MessagingError} from '../../../lib/server/whatsapp-template-access';
import {personalize} from '../../../lib/admin/whatsapp-template-messaging';
import {TemplateRejection} from '../../../lib/server/whatsapp-live-transport';
import {transaction,adminOrigin} from '../../../lib/admin/db';
import {sha} from '../../../lib/admin/security';
import {sealLivePhone,openLivePhone,livePhoneDigest,liveRecipientKeyFingerprint} from '../../../lib/admin/whatsapp-live-recipient-crypto';
import {DefiniteMediaRejection,sendLiveOperationalTemplate,sendLiveFreeform} from '../../../lib/server/whatsapp-live-transport';
import {sealInboxText,openInboxText} from '../../../lib/server/whatsapp-live-inbox-crypto';

import {liveUsageSql} from '../../../lib/admin/whatsapp-live-usage-query';
import {usageFromRows} from '../../../lib/admin/whatsapp-live-usage-model';

import {budgetSql} from '../../../lib/admin/whatsapp-live-budget-query';
import {validBudget,validMonth} from '../../../lib/admin/whatsapp-live-budget-model';

import {retentionSql} from '../../../lib/admin/whatsapp-live-retention-query';
import {validRetention} from '../../../lib/admin/whatsapp-live-retention-model';

import {validRemovalRequest} from '../../../lib/admin/whatsapp-live-removal-model';
import {validRemovalPreview} from '../../../lib/admin/whatsapp-live-retention-model';
const removalServerEnabled=()=>process.env.WELMITY_WHATSAPP_RETENTION_REMOVAL_ENABLED==='true';

import {validRoleSnapshot,validRolePlan,roleId} from '../../../lib/admin/whatsapp-live-role-permissions-model';

import {validDispatchReview} from '../../../lib/admin/whatsapp-live-dispatch-review-model';
import {budgetRestriction,dailyRestrictions,integer,validSettings} from '../../../lib/admin/whatsapp-live-controls';
import {environmentStatus,readRelease} from '../../../lib/server/whatsapp-live-controls';

export const runtime='nodejs';
export const dynamic='force-dynamic';

const out=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'no-store, private','X-Robots-Tag':'noindex, nofollow'}});
class RequestError extends Error{
 readonly status:number;
 constructor(status:number,message:string){super(message);this.status=status;}
}
const fail=(status:number,message:string):never=>{throw new RequestError(status,message)};
const outboundEnabled=()=>outboundStorageEnabled()&&process.env.WELMITY_WHATSAPP_ENABLED==='true'&&process.env.WELMITY_WHATSAPP_FREEFORM_ENABLED==='true';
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
 if(raw.length>8192)fail(413,'Request too large.');
 try{
   const parsed:unknown=JSON.parse(raw);
   if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))fail(400,'Invalid JSON.');
   return parsed as Record<string,unknown>;
 }catch(e){
   if(e instanceof RequestError)throw e;
   throw new RequestError(400,'Invalid JSON.');
 }
}



async function readLiveRolePermissions(r:NextRequest){
 return transaction(async c=>{
  await actor(c,r);
  const rows=(await c.query(`select r.id,r.name,coalesce(p.revision,0) as revision,
   coalesce(p.assignable,false) as assignable,coalesce(p.plan_read_assigned,false) as "readAssigned",
   coalesce(p.plan_manage_assigned,false) as "manageAssigned",coalesce(p.plan_send_template,false) as "sendTemplate",
   coalesce(p.plan_send_freeform,false) as "sendFreeform",
   coalesce(p.staff_read_revision=p.revision,false) as "readReleased",coalesce(p.staff_read_release_version,0) as "releaseVersion"
   from welmity_admin.roles r left join welmity_admin.whatsapp_live_role_permissions p on p.role_id=r.id
   where not r.is_owner order by r.name,r.id limit 201`)).rows;
  const gate=(await c.query("select enabled and staff_read_enabled and exists(select 1 from welmity_admin.whatsapp_live_release_control where singleton and real_contacts_enabled) as enabled from welmity_admin.whatsapp_live_inbox_control where singleton")).rows[0];
  const value={ok:true,delegatedAccess:false,staffReadEnabled:gate?.enabled===true&&process.env.WELMITY_WHATSAPP_STAFF_READ_ENABLED==='true',roles:rows.slice(0,200),hasMore:rows.length>200};
  if(!validRoleSnapshot(value))fail(503,'Role permission register unavailable.');
  return value;
 });
}

async function saveLiveRolePermissions(r:NextRequest,b:Record<string,unknown>){
 return out(await transaction(async c=>{
  await actor(c,r);
  if(!roleId(b.roleId)||typeof b.revision!=='number'||!Number.isInteger(b.revision)||b.revision<0||b.revision>2147483647||!validRolePlan(b))
   fail(400,'Invalid role permission plan.');
  const row=(await c.query('select welmity_admin.whatsapp_live_save_role_permissions($1::uuid,$2::integer,$3::boolean,$4::boolean,$5::boolean,$6::boolean,$7::boolean) as revision',
   [b.roleId,b.revision,b.assignable,b.readAssigned,b.manageAssigned,b.sendTemplate,b.sendFreeform])).rows[0];
  if(!Number.isInteger(row?.revision))fail(503,'Role permission revision unavailable.');
  return {ok:true,roleId:b.roleId,revision:row.revision,delegatedAccess:false};
 }));
}

async function releaseStaffRead(r:NextRequest,b:Record<string,unknown>){
 return out(await transaction(async c=>{
  await actor(c,r);
  if(!roleId(b.roleId)||typeof b.revision!=='number'||!Number.isInteger(b.revision)||b.revision<1||b.revision>2147483647||typeof b.releaseVersion!=='number'||!Number.isInteger(b.releaseVersion)||b.releaseVersion<0||b.releaseVersion>2147483647||typeof b.enabled!=='boolean')fail(400,'Invalid staff read release.');
  const row=(await c.query('select welmity_admin.whatsapp_live_release_staff_read($1::uuid,$2::integer,$3::integer,$4::boolean) as version',[b.roleId,b.revision,b.releaseVersion,b.enabled])).rows[0];
  if(!Number.isInteger(row?.version))fail(503,'Staff read release unavailable.');
  return {ok:true,roleId:b.roleId,releaseVersion:row.version};
 }));
}

async function readConversationAssignees(r:NextRequest){
 return transaction(async c=>{
  await actor(c,r);

  const control=(await c.query(
   'select enabled from welmity_admin.whatsapp_live_inbox_control where singleton'
  )).rows[0];

  if(!control?.enabled)
   fail(409,'Live inbox is OFF.');

  const rows=(await c.query(
   `select
     u.id,
     u.display_name,
     r.name as role_name
    from welmity_admin.users u
    join welmity_admin.roles r on r.id=u.role_id
    where u.active
    and not u.must_change_password
    and welmity_admin.whatsapp_live_assignment_eligible(u.id)
    order by u.display_name,u.id
    limit 201`
  )).rows;

  return {
   ok:true,
   assignees:rows.slice(0,200),
   hasMore:rows.length>200,
   assignmentGrantsAccess:false
  };
 });
}


async function attachmentLists(c:PoolClient,ids:string[]){
 const result=new Map<string,unknown[]>();
 if(!ids.length||!attachmentsEnabled())return result;
 const rows=(await c.query(`select a.id,a.message_id,a.mime,a.size_bytes,to_jsonb(upload)->>'filename_envelope' as filename,
   case when m.content_removed_at is not null or m.created_at<=clock_timestamp()-make_interval(days=>i.retention_days)
     then 'removed' else a.state end as state,
   a.attempts<5 and (a.state in ('pending','failed') or (a.state='working' and a.lease_until<clock_timestamp())) as retryable
   from welmity_admin.whatsapp_live_attachments a
   left join welmity_admin.whatsapp_outbound_uploads upload on upload.id=a.id
   join welmity_admin.whatsapp_live_messages m on m.id=a.message_id
   cross join welmity_admin.whatsapp_live_inbox_control i
   where i.singleton and i.enabled and a.message_id=any($1::uuid[]) order by a.id`,[ids])).rows;
 for(const a of rows){
  const list=result.get(a.message_id)??[];
  let filename='';
  if(a.state==='ready'&&validMime(a.mime)){
   filename='WA-'+a.id+'.'+ATTACHMENT_TYPES[a.mime as keyof typeof ATTACHMENT_TYPES];
   if(a.filename)try{filename=openContactField('filename/'+a.id,a.filename);}catch{}
  }
  list.push({id:a.id,mime:a.mime,filename,size:a.size_bytes,state:a.state,retryable:a.state!=='removed'&&a.retryable});
  result.set(a.message_id,list);
 }
 return result;
}
async function downloadLiveAttachment(r:NextRequest){
 const id=r.nextUrl.searchParams.get('attachmentId');
 if(!uuid(id)||!attachmentsEnabled())fail(404,'Attachment unavailable.');
 const row=await transaction(async c=>{
  await actor(c,r);
   return (await c.query(`select a.*,m.provider_message_sid as message_sid,m.conversation_id,m.occurred_at
    from welmity_admin.whatsapp_live_attachments a join welmity_admin.whatsapp_live_messages m on m.id=a.message_id
    cross join welmity_admin.whatsapp_live_inbox_control i
    where a.id=$1 and a.state='ready' and i.singleton and i.enabled and m.content_removed_at is null
     and m.created_at>clock_timestamp()-make_interval(days=>i.retention_days)
     and (m.direction='inbound' or m.conversation_id::text=$2)`,[id,r.nextUrl.searchParams.get('conversationId')])).rows[0];
 });
 if(!row||!validMime(row.mime))fail(404,'Attachment unavailable.');
 const bytes=await readAttachment(row);
 const allowed=await transaction(async c=>{
  await actor(c,r);
  return (await c.query('select welmity_admin.whatsapp_attachment_audit($1) as ok',[id])).rows[0]?.ok;
 });
 if(allowed!==true)fail(403,'Attachment unavailable.');
 const mime=row.mime as keyof typeof ATTACHMENT_TYPES;
 const inline=mime!=='application/pdf'&&r.nextUrl.searchParams.get('preview')==='1';
 return new NextResponse(new Uint8Array(bytes),{headers:{
  'Content-Type':mime,'Content-Disposition':(inline?'inline':'attachment')+'; filename="WA-'+id+'.'+ATTACHMENT_TYPES[mime]+'"',
  'Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow',
  'Content-Security-Policy':"default-src 'none'; sandbox",'Referrer-Policy':'no-referrer'
 }});
}
async function retryLiveAttachment(r:NextRequest,b:Record<string,unknown>){
 if(!uuid(b.attachmentId)||!attachmentsEnabled())fail(404,'Attachment unavailable.');
 const id=String(b.attachmentId);
 const row=await transaction(async c=>{
  await actor(c,r);
  return (await c.query(`select a.id from welmity_admin.whatsapp_live_attachments a
    join welmity_admin.whatsapp_live_messages m on m.id=a.message_id cross join welmity_admin.whatsapp_live_inbox_control i
    where a.id=$1 and i.singleton and i.enabled and m.content_removed_at is null
    and m.created_at>clock_timestamp()-make_interval(days=>i.retention_days)
    and a.attempts<5 and (a.state in ('pending','failed') or (a.state='working' and a.lease_until<clock_timestamp()))`,[id])).rows[0];
 });
 if(!row)fail(409,'Attachment is no longer eligible for retry.');
 after(()=>storeAttachment(id));
 return out({ok:true},202);
}

// Keep the per-message UI flags and sidebar count on the same read predicate.
const inboxUnread=`m.direction='inbound' and not m.inbox_seen and (
 c.last_read_at is null or m.occurred_at>c.last_read_at
 or (m.occurred_at=c.last_read_at and c.last_read_message_id is not null and m.id>c.last_read_message_id)
)`;

async function readLiveInbox(r:NextRequest){

 const conversationId=r.nextUrl.searchParams.get('conversationId');

 if(conversationId!==null&&!uuid(conversationId))
  fail(400,'Invalid conversation.');

 return transaction(async c=>{
   await c.query('set transaction isolation level repeatable read, read only');
  await actor(c,r);

  const inbox=(await c.query(
   'select enabled,freeform_enabled,retention_days from welmity_admin.whatsapp_live_inbox_control where singleton'
  )).rows[0];

  const {control,features}=await readRelease(c);

  if(!inbox||!control)
   fail(503,'Live inbox unavailable.');

  const advanced=inbox.enabled&&(await c.query("select to_regclass('welmity_admin.wa_preferences') is not null as ready")).rows[0]?.ready;
  const preferences=advanced?(await c.query(`select kind,target from welmity_admin.wa_preferences where kind<>'star'`)).rows:[];
  const conversations=(await c.query(
   `select c.id,r.id as recipient_id,c.last_inbound_at,
    c.last_verified_inbound_at,c.created_at,
    c.status,c.revision,c.assigned_to,c.last_read_at,c.last_read_message_id,
    (
     select count(*)::int
     from welmity_admin.whatsapp_live_messages m
     where m.conversation_id=c.id
      and (${inboxUnread})
    ) as unread_count,
    coalesce(r.reference,u.reference) as reference,coalesce(r.category,'unsaved') as category,
    coalesce(r.phone_suffix,u.phone_suffix,g.phone_suffix) as phone_suffix,r.consent_state,coalesce(r.archived,false) as archived,
    coalesce(u.id,case when g.phone_digest is not null then c.id end) as unknown_id,u.revision as unknown_revision,case when g.phone_digest is not null then 'removed' else u.state end as unknown_state,
    coalesce(r.phone_digest,u.phone_digest,g.phone_digest) as phone_digest,coalesce(r.phone_ciphertext,u.phone_ciphertext,g.phone_ciphertext) as phone_ciphertext,
    coalesce(r.key_fingerprint,u.key_fingerprint,g.key_fingerprint) as key_fingerprint,u.provider_ciphertext,
    p.profile_ciphertext,p.key_fingerprint as profile_key,r.details_ciphertext,r.directory_key,
    latest.occurred_at as activity,latest.body_ciphertext,latest.message_key,latest.bound_id,latest.direction,latest.mime,
     exists(select 1 from welmity_admin.whatsapp_live_dispatch p where p.recipient_id=r.id and p.outcome in ('reserved','uncertain')) as unresolved_dispatch,
    welmity_admin.whatsapp_service_window_open(
     c.last_verified_inbound_at
    ) as service_window_open,
    (select count(*)::int
     from welmity_admin.whatsapp_live_dispatch d
     where d.recipient_id=r.id
      and d.dispatch_day=(now() at time zone 'Asia/Kolkata')::date
    ) as daily_used
    from welmity_admin.whatsapp_live_conversations c
    left join welmity_admin.whatsapp_live_recipients r on r.id=c.recipient_id
    left join welmity_admin.whatsapp_live_customer_profiles p on p.recipient_id=r.id
    left join welmity_admin.whatsapp_live_unknown_contacts u on u.id=c.unknown_contact_id and u.conversation_id=c.id and u.state<>'converted'
    left join lateral welmity_admin.wa_removed_phone(c.recipient_id) g on r.id is null
    left join lateral (
     select m.occurred_at,case when m.content_removed_at is null and m.created_at>now()-make_interval(days=>$1) then m.body_ciphertext end as body_ciphertext,
      m.key_fingerprint as message_key,m.direction,case when m.direction='inbound' then m.provider_message_sid else m.dispatch_request_id::text end as bound_id,
      (select a.mime from welmity_admin.whatsapp_live_attachments a where a.message_id=m.id and m.content_removed_at is null and m.created_at>now()-make_interval(days=>$1) order by a.id limit 1) as mime
     from welmity_admin.whatsapp_live_messages m where m.conversation_id=c.id order by m.occurred_at desc,m.id desc limit 1
    ) latest on true
    where ($2 and (u.id is not null or g.phone_digest is not null)) or r.id is not null
    order by greatest(latest.occurred_at,c.last_inbound_at,c.created_at) desc,c.id`,[inbox.retention_days,inbox.enabled]
  )).rows;
  const threads=[];
  for(const row of conversations){
   const {phone_digest,phone_ciphertext,key_fingerprint,provider_ciphertext,profile_ciphertext,profile_key,details_ciphertext,directory_key,
    body_ciphertext,message_key,bound_id,direction,mime,...meta}=row;
   let preview='',provider='',phone='',name='',tags='',identifier='';
   if(inbox.enabled){
    try{
     phone=verifiedNumber(row);
     const profile=await contactInfo(c,row);
     name=profile.displayName;tags=profile.tags;identifier=profile.directoryKey;
     if(provider_ciphertext)provider=openContactField('provider/'+phone_digest,provider_ciphertext);
    }catch{ /* Keep masked history available, never infer identity. */ }
    if(body_ciphertext)try{preview=openInboxText(bound_id,body_ciphertext,message_key,direction).slice(0,96);}catch{}
   }
   threads.push({...meta,phone:phone||'•••• '+row.phone_suffix,name,provider,tags,identifier,preview,mime:inbox.enabled&&attachmentsEnabled()?mime:null});
  }

  const dailyUsed=Number((await c.query(
   "select count(*)::int n from welmity_admin.whatsapp_live_dispatch where dispatch_day=(now() at time zone 'Asia/Kolkata')::date"
  )).rows[0].n);
  const {budget,dayReset}=await liveAccounting(c);

  const templates=(await c.query(
   'select purpose,revision from welmity_admin.whatsapp_operational_templates where provider_verified and content_sid is not null order by purpose'
  )).rows;

  let messages:unknown[]=[];
  let hasOlder=false;

  if(conversationId){
   if(!inbox.enabled)
    fail(409,'Live inbox is OFF.');

   const selected=(await c.query(
    'select id from welmity_admin.whatsapp_live_conversations where id=$1',
    [conversationId]
   )).rows[0];

   if(!selected)
    fail(404,'Conversation not found.');

   const rows=(await c.query(
    `select m.id,m.direction,m.provider_message_sid,
     ${advanced?`exists(select from welmity_admin.wa_preferences p where p.kind='star' and p.target=m.id) as starred,
       (select x.source_id from welmity_admin.wa_context x where x.message_id=m.id and not x.forwarded) as reply_to,
       exists(select from welmity_admin.wa_context x where x.message_id=m.id and x.forwarded) as forwarded,`:''}
     m.dispatch_request_id,m.body_ciphertext,case when m.created_at<=now()-make_interval(days=>$2) then now() else m.content_removed_at end as content_removed_at,
      m.key_fingerprint,m.occurred_at,coalesce((${inboxUnread}),false) as unread,
     d.outcome,d.provider_status,d.message_type,
     case when u.id is null then null when d.provider_message_sid is not null then 'linked' when d.outcome in ('reserved','uncertain') then 'ambiguous' else u.submission end as submission
     from welmity_admin.whatsapp_live_messages m
      join welmity_admin.whatsapp_live_conversations c on c.id=m.conversation_id
     left join welmity_admin.whatsapp_live_dispatch d
      on d.request_id=m.dispatch_request_id
     left join welmity_admin.whatsapp_outbound_uploads u on u.request_id=d.request_id
     where m.conversation_id=$1
     order by m.occurred_at desc,m.id desc
     limit 101 offset $3`,
    [conversationId,inbox.retention_days,historyOffset(r)]
   )).rows;

   hasOlder=rows.length>100;

   const attachments=await attachmentLists(c,rows.slice(0,100).map(m=>m.id));
   messages=rows.slice(0,100).reverse().map(m=>{
    let text:string|null=null;

    if(m.content_removed_at===null)try{
     text=openInboxText(
      m.direction==='inbound'
       ?m.provider_message_sid
       :m.dispatch_request_id,
      m.body_ciphertext,
      m.key_fingerprint,
      m.direction
     );
    }catch{}

    return {
     id:m.id,
     attachments:attachments.get(m.id)??[],starred:!m.content_removed_at&&m.starred,replyTo:m.reply_to,forwarded:m.forwarded,
     direction:m.direction,
     unread:m.unread,
     text,
     contentAvailable:text!==null,
     contentRemoved:m.content_removed_at!==null,
     occurredAt:m.occurred_at,
     outcome:m.outcome,template:m.message_type==='template',
      dispatchRequestId:m.dispatch_request_id,
     providerStatus:m.provider_status,
     submission:m.submission
    };
   });
  }

  return {
   inbox,
   control,
   conversations:threads,
   preferences,advanced,unitCost:budget.freeform,
   conversationId,
   messages,
   hasOlder,
   templates,
   dailyUsed,
    dayReset,
    features,
    budgetReasons:{freeform:budgetRestriction(budget,control.budget_enabled,'freeform'),template:budgetRestriction(budget,control.budget_enabled,'template')},
    dispatchReceipt:await inboxDispatchReceipt(c,conversationId,r.nextUrl.searchParams.get('dispatchRequestId')),
   serverTime:new Date().toISOString(),
   transport:{
    enabled:process.env.WELMITY_WHATSAPP_ENABLED==='true',
    freeformEnabled:process.env.WELMITY_WHATSAPP_FREEFORM_ENABLED==='true',
     outboundAttachmentsEnabled:features.outboundMedia.effective,
    captureEnabled:process.env.WELMITY_WHATSAPP_INBOX_CAPTURE==='true'
   }
  };
 });
}

async function inboxDispatchReceipt(c:any,conversationId:string|null,id:string|null){
 if(!conversationId||!uuid(id))return null;
 return (await c.query(`select d.request_id as "requestId",d.provider_status as status from welmity_admin.whatsapp_live_dispatch d
 join welmity_admin.whatsapp_live_conversations c on c.recipient_id=d.recipient_id where c.id=$1 and d.request_id=$2`,[conversationId,id])).rows[0]??null;
}


async function readLiveDirectory(r:NextRequest){
 return transaction(async c=>{
  await actor(c,r);

  const control=(await c.query(
   'select real_contacts_enabled,outbound_enabled from welmity_admin.whatsapp_live_release_control where singleton'
  )).rows[0];

  if(!control)fail(503,'Live directory unavailable.');

  const recipients=(await c.query(
   `select
    r.id,r.reference,r.category,r.phone_suffix,
    r.consent_state,r.consent_source,r.archived,
    r.revision,r.created_at,r.updated_at,
    c.id as conversation_id,
    c.status as conversation_status,
    c.last_inbound_at,
    c.assigned_to,
    welmity_admin.whatsapp_service_window_open(
     c.last_verified_inbound_at
    ) as service_window_open
   from welmity_admin.whatsapp_live_recipients r
   left join welmity_admin.whatsapp_live_conversations c
    on c.recipient_id=r.id
   order by r.updated_at desc,r.id
   limit 201`
  )).rows;

  const metrics=(await c.query(
   `select
    count(*)::int as total,
    count(*) filter(where not archived)::int as active,
    count(*) filter(where archived)::int as archived,
    count(*) filter(
     where not archived and consent_state='granted'
    )::int as granted,
    count(*) filter(
     where not archived and consent_state='not_recorded'
    )::int as pending_consent,
    count(*) filter(
     where consent_state='withdrawn'
    )::int as withdrawn
   from welmity_admin.whatsapp_live_recipients`
  )).rows[0];

  return {
   control,
   recipients:recipients.slice(0,200),
   hasMore:recipients.length>200,
   metrics,
   serverTime:new Date().toISOString()
  };
 });
}



const directoryCandidates=`with candidates as (

    select
     'amity'::text as source,
     reference::text as reference,
     'enquiry'::text as category,
     name,
     contact as phone
    from welmity_admin.amity_live_enquiries
    where expires_at>now()
    and status<>'closed'
    and method in ('phone','whatsapp')

    union all

    select
     'standalone',
     id::text,
     category,
     name,
     phone
    from welmity_admin.directory_business_contacts
    where status='active'
    and expires_at>now()

    union all

    select
     'hospital-business',
     b.id::text,
     'hospital',
     coalesce(nullif(trim(b.contact_name),''),h.name),
     b.contact_phone
    from welmity_admin.hospital_commercial b
    join welmity_admin.hospital_master h
     on h.slug=b.hospital_slug
    where b.kind='Business contact'
    and b.status='active'
    and h.onboarding<>'suspended'
    and (
     b.starts_on is null or
     b.starts_on<=(now() at time zone 'Asia/Kolkata')::date
    )
    and (
     b.expires_on is null or
     b.expires_on>=(now() at time zone 'Asia/Kolkata')::date
    )

   )
`;
async function readDirectoryMatches(r:NextRequest){
 return transaction(async c=>{
  await actor(c,r);

  const recipientId=r.nextUrl.searchParams.get('recipientId');

  if(!recipientId||
     !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(recipientId))
   fail(400,'Invalid recipient identifier.');

  const recipient=(await c.query(
   `select id,phone_ciphertext,phone_digest,key_fingerprint,archived
     from welmity_admin.whatsapp_live_recipients
     where id=$1`,
   [recipientId]
  )).rows[0];

  if(!recipient)fail(404,'Recipient not found.');
  if(recipient.archived)fail(409,'Archived recipient.');

  if(recipient.key_fingerprint!==liveRecipientKeyFingerprint())
   fail(503,'Recipient verification unavailable.');

  const phone=openLivePhone(recipient.phone_ciphertext);

  if(livePhoneDigest(phone)!==recipient.phone_digest)
   fail(503,'Recipient verification unavailable.');

  const matches=await c.query(directoryCandidates+`   select source,reference,category,name
   from candidates
   where regexp_replace(
    trim(phone),'[() .-]','','g'
   )=$1
   order by source,reference
   limit 51`,
   [phone]
  );

  return {
   ok:true,
   recipientId:recipient.id,
   matches:matches.rows.slice(0,50),
   hasMore:matches.rows.length>50,
   matchingMethod:'exact_international_phone',
   automaticMerge:false,
   consentInherited:false
  };
 });
}

async function readCustomerProfile(r:NextRequest){

 return transaction(async c=>{
  await actor(c,r);

  const recipientId=r.nextUrl.searchParams.get('recipientId');

  if(!recipientId||
     !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(recipientId))
   fail(400,'Invalid recipient identifier.');

  const row=(await c.query(
   `select
    r.id,r.reference,r.archived,
    p.profile_ciphertext,p.key_fingerprint,
    p.revision,p.updated_at
   from welmity_admin.whatsapp_live_recipients r
   left join welmity_admin.whatsapp_live_customer_profiles p
    on p.recipient_id=r.id
   where r.id=$1`,
   [recipientId]
  )).rows[0];

  if(!row)fail(404,'Recipient not found.');
  if(row.archived)fail(409,'Archived recipient.');

  let profile=null;

  if(row.profile_ciphertext){
   try{
    profile=openCustomerProfile(
     row.id,row.profile_ciphertext,row.key_fingerprint
    );
   }catch{
    fail(503,'Customer profile unavailable.');
   }
  }

  return {
   ok:true,
   recipientId:row.id,
   reference:row.reference,
   profile,
   revision:row.revision??null,
   updatedAt:row.updated_at??null
  };
 });
}

async function readUnknownContacts(r:NextRequest){
 const unknownId=r.nextUrl.searchParams.get('unknownId');
 const state=r.nextUrl.searchParams.get('state')??'pending';
 if((unknownId!==null&&!uuid(unknownId))||!['pending','ignored','converted','all'].includes(state))
  fail(400,'Invalid unknown contact filter.');
 return transaction(async c=>{
  await actor(c,r);
  const inbox=(await c.query('select enabled,unknown_capture_enabled from welmity_admin.whatsapp_live_inbox_control where singleton')).rows[0];
  const release=(await c.query('select real_contacts_enabled from welmity_admin.whatsapp_live_release_control where singleton')).rows[0];
  if(!inbox||!release)fail(503,'Unknown contacts unavailable.');
  const control={inboxEnabled:inbox.enabled,captureEnabled:inbox.unknown_capture_enabled,conversionEnabled:inbox.enabled&&release.real_contacts_enabled};
  if(!inbox.enabled)return {ok:true,control,items:[],hasMore:false,selected:null,messages:[],events:[],hasOlder:false,hasOlderEvents:false};
  const projection=`u.id,u.reference,u.phone_suffix,u.state,u.conversation_id,u.recipient_id,
    u.first_inbound_at,u.last_inbound_at,u.inbound_count,u.revision,u.reviewed_at,u.converted_at,
    exists(select 1 from welmity_admin.whatsapp_live_unknown_contact_events e
     where e.unknown_contact_id=u.id and e.event_type='reviewed' and e.revision=u.revision and e.actor_id=u.reviewed_by) as review_current`;
  const items=(await c.query(`select ${projection} from welmity_admin.whatsapp_live_unknown_contacts u
     where ($1='all' or u.state=$1) order by u.last_inbound_at desc,u.id limit 101`,[state])).rows;
  let selected=null;
  let messages:unknown[]=[];
  let events:unknown[]=[];
  let hasOlder=false,hasOlderEvents=false;
  if(unknownId){
   selected=(await c.query(`select ${projection} from welmity_admin.whatsapp_live_unknown_contacts u where u.id=$1`,[unknownId])).rows[0]??null;
   if(!selected)fail(404,'Unknown contact not found.');
   // Only receipt-linked unknown history, even after conversion.
   const rows=(await c.query(`select m.id,m.provider_message_sid,m.body_ciphertext,m.key_fingerprint,m.occurred_at,m.content_removed_at
      from welmity_admin.whatsapp_live_unknown_contact_events e
      join welmity_admin.whatsapp_live_callback_receipts r on r.id=e.receipt_id
      join welmity_admin.whatsapp_live_messages m on m.provider_message_sid=r.provider_message_sid
       and m.conversation_id=e.conversation_id and m.direction='inbound'
      where e.unknown_contact_id=$1 order by m.occurred_at desc,m.id desc limit 101`,[unknownId])).rows;
   hasOlder=rows.length>100;
   const attachments=await attachmentLists(c,rows.slice(0,100).map(m=>m.id));
   messages=rows.slice(0,100).reverse().map(m=>{
    let text:string|null=null;
    if(m.content_removed_at===null)try{text=openInboxText(m.provider_message_sid,m.body_ciphertext,m.key_fingerprint,'inbound');}catch{}
    return {id:m.id,attachments:attachments.get(m.id)??[],text,contentAvailable:text!==null,contentRemoved:m.content_removed_at!==null,occurredAt:m.occurred_at};
   });
   const history=(await c.query(`select e.id,e.event_type,e.revision,e.created_at,e.actor_id,r.num_media
      from welmity_admin.whatsapp_live_unknown_contact_events e
      left join welmity_admin.whatsapp_live_callback_receipts r on r.id=e.receipt_id
      where e.unknown_contact_id=$1 order by e.created_at desc,e.id desc limit 101`,[unknownId])).rows;
   hasOlderEvents=history.length>100;
   events=history.slice(0,100);
  }
  return {ok:true,control,items:items.slice(0,100),hasMore:items.length>100,selected,messages,events,hasOlder,hasOlderEvents};
 });
}

async function mutateUnknownContact(r:NextRequest,b:Record<string,unknown>){
 const unknownId=b.unknownId, revision=b.revision, operation=b.operation;
 const category=typeof b.category==='string'?b.category:'';
 if(!uuid(unknownId)||typeof revision!=='number'||!Number.isInteger(revision)||revision<0||revision>2147483647||
   typeof operation!=='string'||!['review','ignore','convert'].includes(operation)||
   (operation==='convert'&&(!categories.includes(category as typeof categories[number])||b.confirm!==true)))
  fail(400,'Invalid unknown contact action.');
 try{
  const result=await transaction(async c=>{
   await actor(c,r);
   if(operation==='review'||operation==='ignore'){
    const row=(await c.query('select welmity_admin.whatsapp_live_review_unknown($1,$2,$3) as revision',[unknownId,revision,operation])).rows[0];
    return {ok:true,revision:row.revision};
   }
   if(operation!=='convert')fail(400,'Invalid unknown contact action.');
   const row=(await c.query('select phone_ciphertext,phone_digest,phone_suffix,key_fingerprint from welmity_admin.whatsapp_live_unknown_contacts where id=$1',[unknownId])).rows[0];
   if(!row)fail(404,'Unknown contact not found.');
   let verified=false;
   try{
    const phone=openLivePhone(row.phone_ciphertext);
    verified=row.key_fingerprint===liveRecipientKeyFingerprint()&&row.phone_digest===livePhoneDigest(phone)&&row.phone_suffix===phone.slice(-4);
   }catch{}
   if(!verified)fail(409,'Contact identity unavailable; conversion blocked.');
   const converted=(await c.query('select welmity_admin.whatsapp_live_convert_unknown($1,$2,$3,$4,$5) as recipient_id',
    [unknownId,revision,category,row.key_fingerprint,row.phone_digest])).rows[0];
   return {ok:true,recipientId:converted.recipient_id,consentState:'not_recorded'};
  });
  return out(result);
 }catch(e){
  if(e instanceof RequestError)throw e;
  const code=(e as {code?:string})?.code;
  if(code==='40001'||code==='23505'||code==='22023')fail(409,'Contact changed or requires review. Refresh before trying again.');
  if(code==='P0002')fail(404,'Unknown contact not found.');
  if(code==='42501')fail(403,'Unknown contact operation unavailable.');
  throw e;
 }
}

async function readLiveRetention(r:NextRequest){
 return transaction(async c=>{
  await actor(c,r);
  const row=(await c.query(retentionSql)).rows[0];
  if(!row)fail(503,'Retention preview unavailable.');
  const iso=(v:unknown)=>v instanceof Date?v.toISOString():v;
  const auditRows=(await c.query('select recorded_at,policy_revision,removed_count,preview_expected_count from welmity_admin.whatsapp_live_content_removal_batches order by recorded_at desc,request_id desc limit 10')).rows;
  const removal={serverEnabled:removalServerEnabled(),maintenanceReady:row.maintenance_ready,manualAllowed:row.manual_allowed,
   audit:auditRows.map(a=>({recordedAt:iso(a.recorded_at),revision:a.policy_revision,removed:a.removed_count,expected:a.preview_expected_count}))};
  if(!validRemovalPreview(removal))fail(503,'Invalid removal preview.');
  const value={ok:true,enforced:false,removal,days:row.days,revision:row.revision,
   asOf:iso(row.as_of),cutoff:iso(row.cutoff),total:row.total,removed:row.removed,expired:row.expired,
   inboundCandidates:row.inbound_candidates,outboundCandidates:row.outbound_candidates,held:row.held,lastChanged:iso(row.last_changed)};
  if(!validRetention(value))fail(503,'Invalid retention snapshot.');
  return value;
 });
}

async function executeLiveRetention(r:NextRequest,b:Record<string,unknown>){
 return out(await transaction(async c=>{
  await actor(c,r);
  if(!removalServerEnabled())fail(409,'Manual content removal is OFF.');
  if(!validRemovalRequest(b))fail(400,'Invalid removal confirmation or preview.');
  const row=(await c.query('select welmity_admin.whatsapp_live_execute_retention($1::uuid,$2::integer,$3::timestamptz,$4::integer,$5::text) as removed',[b.requestId,b.revision,b.cutoff,b.expected,b.confirmation])).rows[0];
  if(!Number.isInteger(row?.removed)||row.removed<1||row.removed>50)fail(503,'Removal outcome unavailable.');
  return {ok:true,removed:row.removed,requestId:b.requestId};
 }));
}

async function planLiveRetention(r:NextRequest,b:Record<string,unknown>){
 if(typeof b.days!=='number'||!Number.isInteger(b.days)||b.days<1||b.days>365
 ||typeof b.revision!=='number'||!Number.isInteger(b.revision)||b.revision<0||b.revision>2147483647)
  fail(400,'Invalid retention plan.');
 return out(await transaction(async c=>{
  await actor(c,r);
  const row=(await c.query('select welmity_admin.whatsapp_live_plan_retention($1::integer,$2::integer) as revision',[b.days,b.revision])).rows[0];
  if(!Number.isInteger(row?.revision))fail(503,'Retention plan unavailable.');
  return {ok:true,enforced:false,revision:row.revision};
 }));
}

async function readLiveBudget(r:NextRequest){
 return transaction(async c=>{
  await actor(c,r);
  const row=(await c.query(budgetSql)).rows[0];
  if(!row)fail(503,'Monthly budget unavailable.');
  const value={ok:true,month:row.month,revision:row.revision,cap:row.cap,template:row.template,freeform:row.freeform,templates:row.templates,freeforms:row.freeforms,used:row.used===null?null:Number(row.used)};
  if(!validBudget(value))fail(503,'Invalid monthly budget snapshot.');
  return value;
 });
}

async function liveAccounting(c:any){
 const row=(await c.query(budgetSql)).rows[0];
 if(!row)fail(503,'Monthly budget unavailable.');
 const budget={ok:true,month:row.month,revision:row.revision,cap:row.cap,template:row.template,freeform:row.freeform,templates:row.templates,freeforms:row.freeforms,used:row.used===null?null:Number(row.used)};
 if(!validBudget(budget))fail(503,'Invalid monthly budget snapshot.');
 const dates=(await c.query(`select ((now() at time zone 'Asia/Kolkata')::date+1)::timestamp at time zone 'Asia/Kolkata' as "dayReset",
 (date_trunc('month',now() at time zone 'Asia/Kolkata')+interval '1 month') at time zone 'Asia/Kolkata' as "monthReset"`)).rows[0];
 return {budget,dayReset:dates.dayReset,monthReset:dates.monthReset};
}

async function recentOwner(c:any,r:NextRequest,id:string){
 const row=(await c.query(`select exists(select 1 from welmity_admin.sessions where token_hash=$1 and user_id=$2
 and expires_at>clock_timestamp() and created_at>=clock_timestamp()-interval '10 minutes') as fresh`,[sha(r.cookies.get('welmity_admin_session')?.value??''),id])).rows[0];
 if(row?.fresh!==true)fail(403,'Sign in again using your normal authentication and MFA policy, then retry within 10 minutes.');
}

async function readOperations(r:NextRequest){
 return transaction(async c=>{
  await c.query('set transaction isolation level repeatable read, read only');
  await actor(c,r);
  const release=await readRelease(c), accounting=await liveAccounting(c), env=environmentStatus();
  const metrics=(await c.query(`select
   (select count(*)::int from welmity_admin.whatsapp_live_dispatch where dispatch_day=(now() at time zone 'Asia/Kolkata')::date) as "dailyUsed",
   (select max(occurred_at) from welmity_admin.whatsapp_live_messages where direction='inbound') as "lastInbound",
   (select max(created_at) from welmity_admin.whatsapp_live_dispatch where provider_message_sid is not null) as "lastOutbound",
   (select max(created_at) from welmity_admin.whatsapp_live_dispatch where message_type='freeform' and provider_message_sid is not null) as "lastFreeform",
   (select max(created_at) from welmity_admin.whatsapp_live_dispatch where message_type='template' and provider_message_sid is not null) as "lastTemplate",
   (select max(m.occurred_at) from welmity_admin.whatsapp_live_attachments a join welmity_admin.whatsapp_live_messages m on a.message_id=m.id where a.drive_id is not null and m.direction='inbound') as "lastInboundMedia",
   (select max(m.occurred_at) from welmity_admin.whatsapp_live_attachments a join welmity_admin.whatsapp_live_messages m on a.message_id=m.id where a.drive_id is not null and m.direction='outbound') as "lastOutboundMedia",
   (select count(*)::int from welmity_admin.whatsapp_outbound_uploads where state in ('working','failed')) as "uploadIssues",
   (select count(*)::int from welmity_admin.whatsapp_outbound_uploads u where u.request_id is null and u.state in ('cancelled','working','ready','failed') and (u.state='cancelled' or u.created_at<=now()-interval '30 minutes')) as "stagingCandidates",
   welmity_admin.whatsapp_live_inbound_paused_today()::int as "pausedToday"`)).rows[0];
  const templates=(await c.query(`select purpose,content_sid is not null as mapped,provider_verified as verified,provider_verified_at as "verifiedAt",revision from welmity_admin.whatsapp_operational_templates order by purpose`)).rows;
  const errors=(await c.query(`select message_type as type,coalesce(provider_status,outcome) as status,updated_at as at from welmity_admin.whatsapp_live_dispatch where outcome in ('failed','uncertain') or provider_status in ('failed','undelivered') order by updated_at desc limit 5`)).rows;
  return {...release,...accounting,metrics,templates,errors,providerConfigured:env.provider,callbackConfigured:env.callback,driveConfigured:env.driveConfigured,driveEnabled:env.driveEnabled,trashEnabled:env.trash};
 });
}

async function saveOperations(r:NextRequest,b:Record<string,unknown>){
 if(!integer(b.revision,0,2147483646)||!validSettings(b.settings)||b.confirm!==true)fail(400,'Invalid controls or missing confirmation.');
 return out(await transaction(async c=>{
  const id=await actor(c,r);
  await recentOwner(c,r,id);
  const row=(await c.query('select welmity_admin.whatsapp_live_save_controls($1,$2::jsonb,$3) as revision',[b.revision,JSON.stringify(b.settings),true])).rows[0];
  return {ok:true,revision:row.revision};
 }));
}

async function saveLiveBudget(r:NextRequest,b:Record<string,unknown>){
 const integer=(v:unknown,min:number,max:number):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min&&v<=max;
 if(b.confirm!==true||!validMonth(b.month)||!integer(b.revision,0,2147483647)||!integer(b.cap,0,1000000000)||!integer(b.template,1,10000000)||!integer(b.freeform,1,10000000))fail(400,'Invalid budget inputs or missing confirmation.');
 return out(await transaction(async c=>{
  await recentOwner(c,r,await actor(c,r));
  const row=(await c.query('select welmity_admin.whatsapp_live_save_budget($1::date,$2::integer,$3::integer,$4::integer,$5::integer) as revision',[b.month,b.revision,b.cap,b.template,b.freeform])).rows[0];
  if(!Number.isInteger(row?.revision))fail(503,'Budget save unavailable.');
  return {ok:true,revision:row.revision};
 }));
}

async function readLiveUsage(r:NextRequest){
 return transaction(async c=>{
  await actor(c,r);
  const rows=(await c.query(liveUsageSql)).rows;
  return usageFromRows(rows);
 });
}

async function readDispatchReview(r:NextRequest){
 return transaction(async c=>{
  await actor(c,r);
  const rows=(await c.query(`select d.request_id as "requestId",r.reference,d.message_type as "messageType",d.purpose,d.outcome,
   to_char(d.updated_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as "version",
   d.provider_message_sid is not null as "hasProviderReference",d.provider_status as "providerStatus",d.callback_correlation_digest is not null as "correlated",
   (d.outcome='uncertain' or d.updated_at<=now()-interval '15 minutes') as "reviewable",
   e.reason as "reviewReason"
   from welmity_admin.whatsapp_live_dispatch d
   join welmity_admin.whatsapp_live_recipients r on r.id=d.recipient_id
   left join welmity_admin.whatsapp_live_dispatch_review_events e on e.request_id=d.request_id
    and e.observed_outcome=d.outcome and e.observed_updated_at=d.updated_at
   where d.outcome in ('reserved','uncertain')
   order by (e.id is not null), (d.outcome='uncertain' or d.updated_at<=now()-interval '15 minutes') desc,d.updated_at,d.request_id
   limit 101`)).rows;
  const audit=(await c.query(`select e.id,e.request_id as "requestId",r.reference,e.observed_outcome as outcome,e.reason,e.reviewed_at as "reviewedAt",d.outcome as "currentOutcome"
   from welmity_admin.whatsapp_live_dispatch_review_events e
   join welmity_admin.whatsapp_live_dispatch d on d.request_id=e.request_id
   join welmity_admin.whatsapp_live_recipients r on r.id=d.recipient_id
   order by e.reviewed_at desc,e.id limit 20`)).rows;
  const callbackAudit=(await c.query(`select e.id,e.request_id as "requestId",r.reference,e.provider_status as status,e.recorded_at as "recordedAt",d.outcome as "currentOutcome"
   from welmity_admin.whatsapp_live_dispatch_callback_events e join welmity_admin.whatsapp_live_dispatch d on d.request_id=e.request_id
   join welmity_admin.whatsapp_live_recipients r on r.id=d.recipient_id order by e.recorded_at desc,e.id limit 20`)).rows;
  return {ok:true,items:rows.slice(0,100),hasMore:rows.length>100,audit,callbackAudit};
 });
}

async function saveDispatchReview(r:NextRequest,b:Record<string,unknown>){
 if(!validDispatchReview(b))fail(400,'Invalid dispatch review.');
 return out(await transaction(async c=>{
  await actor(c,r);
  const row=(await c.query('select welmity_admin.whatsapp_live_review_dispatch($1::uuid,$2::text,$3::timestamptz,$4::text) as created',
   [b.requestId,b.outcome,b.version,b.reason])).rows[0];
  if(typeof row?.created!=='boolean')fail(503,'Dispatch review result unavailable.');
  return {ok:true,created:row.created};
 }));
}

export async function GET(r:NextRequest){


 try{
  if(r.nextUrl.searchParams.get('view')==='attachment')return await downloadLiveAttachment(r);
  if(r.nextUrl.searchParams.get('view')==='dispatch_review')return out(await readDispatchReview(r));
  if(r.nextUrl.searchParams.get('view')==='retention')return out(await readLiveRetention(r));
  if(r.nextUrl.searchParams.get('view')==='budget')return out(await readLiveBudget(r));
  if(r.nextUrl.searchParams.get('view')==='operations')return out(await readOperations(r));
  if(r.nextUrl.searchParams.get('view')==='configuration_audit')return out(await transaction(async c=>{
   await actor(c,r);
   return (await c.query(`select e.id::text,u.display_name as actor,e.recorded_at as at,e.revision,e.setting,e.previous_value as previous,e.new_value as value,e.outcome
    from welmity_admin.whatsapp_live_configuration_events e join welmity_admin.users u on u.id=e.actor_id order by e.id desc limit 50`)).rows;
  }));
  if(r.nextUrl.searchParams.get('view')==='usage')return out(await readLiveUsage(r));
  if(r.nextUrl.searchParams.get('view')==='unknown')return out(await readUnknownContacts(r));
  if(r.nextUrl.searchParams.get('view')==='inbox')return out(await readLiveInbox(r));
  if(r.nextUrl.searchParams.get('view')==='directory')return out(await readLiveDirectory(r));
  if(r.nextUrl.searchParams.get('view')==='profile')return out(await readCustomerProfile(r));
  if(r.nextUrl.searchParams.get('view')==='directory_matches')return out(await readDirectoryMatches(r));
  if(r.nextUrl.searchParams.get('view')==='role_permissions')return out(await readLiveRolePermissions(r));
  if(r.nextUrl.searchParams.get('view')==='assignees')return out(await readConversationAssignees(r));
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

async function acknowledgeInbox(r:NextRequest,b:Record<string,unknown>){
 const {conversationId,messageIds}=b;
 if(!uuid(conversationId)||!Array.isArray(messageIds)||messageIds.length<1||messageIds.length>100||!messageIds.every(uuid))
  fail(400,'Invalid inbox acknowledgement.');
 try{
  return out(await transaction(async c=>{
   await actor(c,r);
   const row=(await c.query('select welmity_admin.whatsapp_live_ack_inbox($1,$2) as changed',[conversationId,messageIds])).rows[0];
   return {ok:true,changed:row.changed};
  }));
 }catch(e){
  if((e as {code?:string})?.code==='P0002')fail(404,'Conversation not found.');
  if((e as {code?:string})?.code==='22023')fail(409,'Inbox acknowledgement unavailable.');
  throw e;
 }
}

// The review is ephemeral. The shared ledger request ID is the durable one-use fence.
async function dynamicTemplate(r:NextRequest,b:Record<string,unknown>){
 const {conversationId,recipientId,templateId}=b;
 const listing=b.action==='template_options',send=b.action==='template_send';
 const allowed=['action','conversationId','recipientId',...(!listing?['templateId','version','revision','values']:[]),...(send?['ticket','requestId','expires','confirm']:[])];
 if(Object.keys(b).some(k=>!allowed.includes(k))||!uuid(conversationId)||!uuid(recipientId)||(!listing&&!uuid(templateId)))deny('Invalid template request.');
 const requestId=send?b.requestId:randomUUID(),expires=send?b.expires:Date.now()+300000;
 if(!uuid(requestId)||typeof expires!=='number'||!Number.isSafeInteger(expires)||(send&&b.confirm!==true))deny('Review and confirm the template first.');
 const lock=async(c:PoolClient)=>{
  await c.query('select pg_advisory_xact_lock(28410,77)');
  await c.query('select id from welmity_admin.whatsapp_live_recipients where id=$1 for update',[recipientId]);
  await c.query('select id from welmity_admin.whatsapp_live_templates where id=$1 for share',[templateId]);
 };
 async function context(c:PoolClient,stage:'options'|'review'|'reserve'|'handoff'){
  const owner=await actor(c,r);
  if(stage==='reserve'||stage==='handoff')await lock(c);
  if(send&&stage!=='handoff'&&(await c.query('select 1 from welmity_admin.whatsapp_live_dispatch where request_id=$1',[requestId])).rowCount)
   deny('Dispatch request already recorded. Check its status before retrying.');
  const {features,control}=await readRelease(c);
  if(!features.template.effective)deny(features.template.reasons.join(' '));
  const row=(await c.query(`select r.id recipient_id,r.phone_digest,r.phone_ciphertext,r.phone_suffix,r.key_fingerprint,r.revision,
   r.details_ciphertext,r.directory_key,p.profile_ciphertext,p.key_fingerprint as profile_key,
   (select count(*)::int from welmity_admin.whatsapp_live_dispatch where recipient_id=r.id and request_id<>$3) as epoch,
   exists(select from welmity_admin.whatsapp_live_dispatch where recipient_id=r.id and request_id<>$3 and outcome in ('reserved','uncertain')) pending,
   (select count(*)::int from welmity_admin.whatsapp_live_dispatch where dispatch_day=(now() at time zone 'Asia/Kolkata')::date and request_id<>$3) daily,
   (select count(*)::int from welmity_admin.whatsapp_live_dispatch where recipient_id=r.id and dispatch_day=(now() at time zone 'Asia/Kolkata')::date and request_id<>$3) personal
   from welmity_admin.whatsapp_live_recipients r join welmity_admin.whatsapp_live_conversations v on v.recipient_id=r.id
   left join welmity_admin.whatsapp_live_customer_profiles p on p.recipient_id=r.id
   where v.id=$1 and r.id=$2 and not r.archived and r.consent_state='granted' and v.status<>'archived'
   and exists(select from welmity_admin.whatsapp_live_inbox_control where singleton and enabled)`,[conversationId,recipientId,requestId])).rows[0];
  if(!row)deny('Active saved recipient and granted consent required.');
  if(row.pending)deny('Resolve the pending dispatch first.');
  const phone=verifiedNumber(row),name=(await contactInfo(c,row)).displayName;
  const {budget}=await liveAccounting(c);
  const restriction=dailyRestrictions(control,row.daily,row.personal)[0]??budgetRestriction(stage==='handoff'&&budget.used!=null?{...budget,used:budget.used-(budget.template??0)}:budget,control.budget_enabled,'template');
  if(restriction)deny(restriction);
  const recipient={name,phone:'•••• '+row.phone_suffix,consent:'Granted',price:budget.template};
  const scope=[owner,conversationId,recipientId,row.revision,row.phone_digest,row.epoch,recipient,control,budget.month,budget.revision,process.env.WELMITY_WHATSAPP_FROM,process.env.WELMITY_TWILIO_MESSAGING_SERVICE_SID];
  return {recipient,scope,phone,owner};
 }
 if(listing)return out(await transaction(async c=>{
  const {recipient}=await context(c,'options');
  return {ok:true,...recipient,items:(await choices(c)).map(row=>row.item)};
 }));
 const prepare=async(c:PoolClient,stage:'review'|'reserve'|'handoff')=>{
  const ctx=await context(c,stage),entry=(await choices(c,String(templateId)))[0];
  if(!entry||entry.item.revision!==b.revision||entry.item.version!==b.version||!entry.item.enabled||entry.item.reason)deny('Template unavailable or changed. Open the picker again.');
  const payload=personalize(entry.item.body,entry.item.fields,b.values);
  if(!payload)deny('Resolve every template variable and check the message length.');
  const ticket=createHmac('sha256',process.env.WELMITY_WHATSAPP_INBOX_KEY!).update(JSON.stringify(['template/v1',requestId,expires,...ctx.scope,entry.binding,entry.sid,templateId,b.revision,b.version,payload])).digest('hex');
  if(send&&(Date.now()>Number(expires)||ticket!==b.ticket))deny('Review expired or details changed. Review again.');
  return {...ctx,entry,payload,ticket};
 };
 const review=await transaction(c=>prepare(c,'review'));
 if(!send)return out({ok:true,requestId,expires,ticket:review.ticket,rendered:review.payload.rendered,...review.recipient});
 await confirmProvider(review.entry);
 const verifiedAt=Date.now(),correlation=newDispatchCorrelation();
 correlatedStatusUrl(requestId,correlation.value);
 await transaction(async c=>{
  const {entry,payload,owner,recipient}=await prepare(c,'reserve');
  if(Date.now()-verifiedAt>15000)deny('Provider check expired. Review again.');
  const sealed=sealInboxText(requestId,payload.rendered,'outbound');
  await c.query("select welmity_admin.whatsapp_live_budget_check('template')");
  await c.query(`insert into welmity_admin.whatsapp_live_dispatch(request_id,recipient_id,purpose,content_sid,template_revision,created_by,
   message_type,callback_correlation_digest,approved_template_id,grant_version,template_estimate)
   values($1,$2,'approved_template',$3,$4,$5,'template',$6,$7,$8,$9)`,[requestId,recipientId,entry.sid,b.revision,owner,correlation.digest,templateId,b.version,recipient.price]);
  await c.query('select welmity_admin.whatsapp_live_store_outbound($1,$2,$3)',[requestId,sealed.ciphertext,sealed.fingerprint]);
 });
 let started=false,result=null,reason:'rate_limited'|'rejected'|undefined;
 try{
  const handoff=await transaction(async c=>{
   const {entry,phone,payload,owner}=await prepare(c,'handoff');
   const held=await c.query(`select 1 from welmity_admin.whatsapp_live_dispatch where request_id=$1 and outcome='reserved' and created_by=$2
    and recipient_id=$3 and approved_template_id=$4 and callback_correlation_digest=$5 for update`,[requestId,owner,recipientId,templateId,correlation.digest]);
   if(!held.rowCount||Date.now()-verifiedAt>15000)deny('Reservation changed.');
   started=true;
   const pending=sendLiveOperationalTemplate(phone,entry.sid,requestId,correlation.value,payload.variables);
   void pending.catch(()=>{});return {pending};
  });
  result=await handoff.pending;
 }catch(e){if(e instanceof TemplateRejection)reason=e.message==='rate_limited'?'rate_limited':'rejected'}
 const final=await finalizeCorrelatedDispatch(r,requestId,result,!started,false,reason);
 return out({ok:true,requestId,outcome:final.outcome,status:final.provider_status,reason:final.outcome==='failed'?reason:undefined});
}

async function finalizeCorrelatedDispatch(r:NextRequest,requestId:string,result:{messageSid:string;status:string}|null,blocked:boolean,media=false,rejection?:'rate_limited'|'rejected'){
 return transaction(async c=>{
  await actor(c,r);
  await c.query('select pg_advisory_xact_lock(28410,77)');
  const current=(await c.query('select outcome,provider_message_sid,provider_status from welmity_admin.whatsapp_live_dispatch where request_id=$1 for update',[requestId])).rows[0];
  if(!current)fail(503,'Dispatch result unavailable.');
  if(result&&current.provider_message_sid&&current.provider_message_sid!==result.messageSid)fail(409,'Provider reference conflict. Dispatch was not overwritten.');
  if(current.outcome==='reserved'){
    const outcome=blocked||rejection?'failed':result?'accepted':'uncertain';
   await c.query('update welmity_admin.whatsapp_live_dispatch set outcome=$2,provider_message_sid=$3,provider_status=$4,updated_at=clock_timestamp() where request_id=$1 and outcome=$5',[requestId,outcome,result?.messageSid??null,result?.status??null,'reserved']);
  }
  const row=(await c.query('select outcome,provider_message_sid,provider_status from welmity_admin.whatsapp_live_dispatch where request_id=$1',[requestId])).rows[0];
  if(!row)fail(503,'Dispatch result unavailable.');
   if(media){
    row.submission=row.provider_message_sid?'linked':row.outcome==='failed'?(rejection??'not_submitted'):'ambiguous';
    await c.query(`update welmity_admin.whatsapp_outbound_uploads set submission=$2,
     proof_until=case when $2 in ('not_submitted','rejected','rate_limited') then clock_timestamp() else proof_until end where request_id=$1`,[requestId,row.submission]);
    await outboundEvent(c,requestId,row.outcome==='accepted'?'send_accepted':row.outcome==='failed'?'send_failed':'send_uncertain');
   }
  return row;
 });
}

async function uploadLiveOutbound(r:NextRequest){
 await transaction(async c=>{await actor(c,r); const {features}=await readRelease(c); if(!features.outboundMedia.effective)fail(409,features.outboundMedia.reasons.join(' '));});
 const id=r.nextUrl.searchParams.get('uploadId')?.toLowerCase(),conversation=r.nextUrl.searchParams.get('conversationId')?.toLowerCase();
 const mime=r.headers.get('content-type');
 if(!uuid(id)||!uuid(conversation))return fail(400,'Invalid attachment request.');
 if(!outboundMime(mime)||!r.body||r.headers.has('content-encoding'))return fail(415,'Unsupported attachment type.');
 let bytes:Buffer;
 try{bytes=await boundedBytes(new Response(r.body,{headers:r.headers}),outboundLimit(mime));}
 catch{return fail(413,'Attachment exceeds the upload limit or could not be read.');}
 if(!validOutboundBytes(mime,bytes))fail(415,'File contents do not match a supported attachment. WebP must be a static transparent 512 × 512 sticker.');
 const name=decodeURIComponent(r.headers.get('x-wa-filename')||'').replace(/[\x00-\x1f\x7f/\\\u202a-\u202e\u2066-\u2069]/g,'').slice(0,160);
 const state=await uploadOutbound(c=>actor(c,r),id,conversation,mime,bytes,null,name?sealContactField('filename/'+id,name):null);
 if(state==='ready')return out({ok:true});
 if(state==='working')return out({error:'Upload is still processing. Retry this same file shortly.'},409);
 if(state==='failed')return out({error:'Storage unavailable. Retry this same file.'},503);
 if(state==='limited')return out({error:'Upload limit reached.'},429);
 return out({error:'Attachment expired, conflicted, or is unavailable for this conversation.'},409);
}

export async function POST(r:NextRequest){
 try{
  sameOrigin(r);
  if(r.nextUrl.searchParams.get('view')==='outbound_upload')return await uploadLiveOutbound(r);
  const b=await readBody(r);

  if(b.action==='review_dispatch')return await saveDispatchReview(r,b);
  if(b.action==='save_budget')return await saveLiveBudget(r,b);
  if(b.action==='plan_retention')return await planLiveRetention(r,b);
  if(b.action==='template_options'||b.action==='template_review'||b.action==='template_send')return await dynamicTemplate(r,b);
  if(b.action==='save_controls')return await saveOperations(r,b);
  if(b.action==='lifecycle')return await lifecycle(r,b);
  if(b.action==='cleanup_outbound_upload')return out({ok:true,result:await cleanupOutbound(c=>actor(c,r),true)});
  if(b.action==='cancel_outbound_upload'){
   if(!uuid(b.uploadId)||!uuid(b.conversationId))fail(400,'Invalid attachment request.');
   return await transaction(async c=>{
    await actor(c,r);
    const changed=await c.query(`update welmity_admin.whatsapp_outbound_uploads set state='cancelled',wrapped_key=null,key_fingerprint=null,source_sha=repeat('0',64),lease=null
     where id=$1 and conversation_id=$2 and state in ('working','ready','failed')`,[b.uploadId,b.conversationId]);
    if(changed.rowCount)await outboundEvent(c,String(b.uploadId),'cancelled');
    return out({ok:true});
   });
  }
  if(b.action==='execute_retention')return await executeLiveRetention(r,b);
  if(b.action==='save_role_permissions')return await saveLiveRolePermissions(r,b);
  if(b.action==='release_staff_read')return await releaseStaffRead(r,b);
  if(b.action==='unknown_contact')return await mutateUnknownContact(r,b);
  if(b.action==='retry_attachment')return await retryLiveAttachment(r,b);
  if(b.action==='ack_inbox')return await acknowledgeInbox(r,b);

   if(b.action==='activate'||b.action==='deactivate')fail(409,'Use Operations Control to change live messaging.');



if(b.action==='manage_conversation'){
 const conversationId=b.conversationId;
 const revision=b.revision;
 const action=b.operation;

 if(typeof conversationId!=='string'||!uuid(conversationId))
  fail(400,'Invalid conversation identifier.');

 if(typeof revision!=='number'||
    !Number.isSafeInteger(revision)||
    revision<0||revision>2147483646)
  fail(400,'Invalid conversation revision.');

 if(typeof action!=='string'||!['status','assign','mark_read'].includes(action))
  fail(400,'Invalid conversation operation.');

 const status=b.status??null;
 const assignee=b.assigneeId??null;
 const messageId=b.messageId??null;

 if(action==='status'&&
    (typeof status!=='string'||!['open','awaiting_response','resolved','archived'].includes(status)))
  fail(400,'Invalid conversation status.');

 if(action==='assign'&&assignee!==null&&
    (typeof assignee!=='string'||!uuid(assignee)))
  fail(400,'Invalid assignee.');

 if(action==='mark_read'&&
    (typeof messageId!=='string'||!uuid(messageId)))
  fail(400,'Invalid message checkpoint.');

 try{
  const result=await transaction(async c=>{
   await actor(c,r);

   const control=(await c.query(
    'select enabled from welmity_admin.whatsapp_live_inbox_control where singleton'
   )).rows[0];

   if(!control?.enabled)
    fail(409,'Live inbox is OFF.');

   if(action==='status'&&status==='archived')await allowed(c,'delete_chat');
   if(!(await c.query('select id from welmity_admin.whatsapp_live_conversations where id=$1',[conversationId])).rowCount)fail(404,'Conversation unavailable.');
   const result=action==='mark_read'
    ?await c.query(
     'select welmity_admin.whatsapp_live_mark_read($1,$2,$3) as revision',
     [conversationId,revision,messageId]
    )
    :await c.query(
     'select welmity_admin.whatsapp_live_manage_conversation($1,$2,$3,$4,$5,$6) as revision',
     [
      conversationId,
      revision,
      action,
      action==='status'?status:null,
      action==='assign'?assignee:null,
      null
     ]
    );

   return {
    ok:true,
    conversationId,
    operation:action,
    revision:result.rows[0].revision
   };
  });

  return out(result);

 }catch(e){
  const code=(e as {code?:string})?.code;

  if(code==='40001')
   fail(409,'Conversation changed. Refresh before retrying.');

  if(code==='P0002')
   fail(404,'Conversation not found.');

  if(code==='22023')
   fail(409,'Conversation operation rejected.');

  if(code==='42501')
   fail(403,'Owner access required.');

  throw e;
 }
}

  if(['contacts','contact','save_contact','archive_contact','restore_contact','start_thread'].includes(String(b.action)))return out(await contactRequest(r,b));
if(b.action==='save_profile'){

 const recipientId=b.recipientId;
 const revision=b.revision;

 if(typeof recipientId!=='string'||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(recipientId))
  fail(400,'Invalid recipient identifier.');

 if(revision!==null&&(
  typeof revision!=='number'||
  !Number.isSafeInteger(revision)||
  revision<0||revision>=2147483647
 ))
  fail(400,'Invalid profile revision.');

 const profile=validateCustomerProfile(b.profile);

 if(!profile)fail(400,'Invalid customer profile.');

 const result=await transaction(async c=>{
  await actor(c,r);

  if(typeof recipientId!=='string')
   throw new Error('Invalid recipient identifier.');

  const sealed=sealCustomerProfile(recipientId,profile);

  try{
   const saved=await c.query(
    `select welmity_admin.whatsapp_live_save_customer_profile(
     $1,$2,$3,$4
    ) as revision`,
    [
     recipientId,
     revision,
     sealed.ciphertext,
     sealed.keyFingerprint
    ]
   );

   return {
    ok:true,
    recipientId,
    revision:saved.rows[0].revision
   };

  }catch(e){
   const code=(e as {code?:string}).code;

   if(code==='40001')
    fail(409,'Profile changed. Refresh before editing.');

   if(code==='P0002')
    fail(404,'Recipient not found.');

   if(code==='22023')
    fail(409,'Profile update rejected.');

   if(code==='42501')
    fail(403,'Access denied.');

   throw e;
  }
 });

 return out(result);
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
    const evidence=String(b.evidence??'').trim(),date=String(b.obtained??'');
    if(b.confirm!==true||typeof b.evidence!=='string'||!/^[-a-zA-Z0-9_.:/]{3,100}$/.test(evidence)||
      !/^\d{4}-\d\d-\d\d$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date||
      date<'1970-01-01'||date>new Date(Date.now()+19800000).toISOString().slice(0,10))fail(400,'Confirm a genuine evidence reference and date (IST).');
    const valid=(row.consent_state==='not_recorded'&&['granted','declined'].includes(state))
      ||(row.consent_state==='granted'&&state==='withdrawn')
      ||(['declined','withdrawn'].includes(row.consent_state)&&state==='granted');
    if(!valid)fail(409,'Invalid consent transition.');
    const rev=row.revision+1;
    await c.query('update welmity_admin.whatsapp_live_recipients set consent_state=$2,consent_source=$3,revision=$4,updated_by=$5,updated_at=now() where id=$1',[recipientId,state,source,rev,id]);
    await c.query('insert into welmity_admin.whatsapp_live_recipient_consent_events(recipient_id,previous_state,state,source,revision,recorded_by,obtained_on,evidence_ciphertext) values($1,$2,$3,$4,$5,$6,$7,$8)',[recipientId,row.consent_state,state,source,rev,id,date,sealContactField('consent/'+String(recipientId).toLowerCase()+'/'+rev,evidence)]);
    return {ok:true};
   }));
  }


  if(b.action==='experience')return out(await experience(r,b));
  if(b.action==='prepare_forward')return out(await prepareForward(r,b));
  if(b.action==='send_freeform'||b.action==='send_outbound_attachment'){
   const media=b.action==='send_outbound_attachment';
   const requestId=typeof b.requestId==='string'?b.requestId.toLowerCase():'';
   const recipientId=typeof b.recipientId==='string'?b.recipientId.toLowerCase():'';
   const text=typeof b.text==='string'?b.text:'';

   if(!uuid(requestId)||!uuid(recipientId)||
      (!media&&!text.trim())||text.length>1600||(media&&!uuid(b.conversationId)))
    fail(400,'Invalid free-form message.');

   const correlation=newDispatchCorrelation();
   const mediaProof=media?newMediaProof():null;
   const reservation=await transaction(async c=>{
    const id=await actor(c,r);

    await c.query('select pg_advisory_xact_lock(28410,77)');

    const prior=(await c.query(
     'select request_id,recipient_id,message_type,outcome,provider_message_sid,provider_status from welmity_admin.whatsapp_live_dispatch where request_id=$1',
     [requestId]
    )).rows[0];

    if(prior){
     if(prior.recipient_id!==recipientId||
        prior.message_type!=='freeform')
      fail(409,'Dispatch request ID already used.');

     const stored=(await c.query(
      `select m.body_ciphertext,m.key_fingerprint,m.content_removed_at,m.conversation_id,
       exists(select 1 from welmity_admin.whatsapp_live_attachments a where a.message_id=m.id and a.media_sid is null) as media
       from welmity_admin.whatsapp_live_messages m where dispatch_request_id=$1 and direction='outbound'`,
      [requestId]
     )).rows[0];

     if(!stored)
      fail(409,'Original dispatch content unavailable.');
     if(stored.media!==media||(media&&stored.conversation_id!==String(b.conversationId).toLowerCase()))fail(409,'Dispatch request ID already used.');

     if(stored.content_removed_at!==null)fail(409,'Original dispatch content was removed. Request cannot be replayed.');
     const original=openInboxText(
      requestId,
      stored.body_ciphertext,
      stored.key_fingerprint,
      'outbound'
     );

     if(original!==(media&&!text?' ':text))
      fail(409,'Request ID already used with different content.');

     return {replay:true as const,prior};
    }

     const {features}=await readRelease(c);
     const feature=features[media?'outboundMedia':'freeform'];
     if(!feature.effective)fail(409,feature.reasons.join(' '));

    const rec=(await c.query(
     'select id,phone_ciphertext,consent_state,archived from welmity_admin.whatsapp_live_recipients where id=$1 for update',
     [recipientId]
    )).rows[0];

    if(!rec||rec.archived||rec.consent_state!=='granted')
     fail(409,'Granted live consent required.');

    const window=(await c.query(
     'select status,last_verified_inbound_at::text as last_verified_inbound_at,welmity_admin.whatsapp_service_window_open(last_verified_inbound_at) as eligible from welmity_admin.whatsapp_live_conversations where recipient_id=$1',
     [recipientId]
    )).rows[0];

    if(window?.status==='archived')
     fail(409,'Reopen archived conversation first.');

    if(!window?.eligible)
     fail(409,'Service window closed. Use an approved template.');

    let mediaMime:string|undefined;
    if(mediaProof){
     const file=(await c.query(`select u.mime,u.forwarded_attachment,u.actor_id from welmity_admin.whatsapp_outbound_uploads u
      join welmity_admin.whatsapp_live_conversations c on c.id=u.conversation_id
      where u.id=$1 and u.conversation_id=$2 and c.recipient_id=$3 and u.state='ready'
      and u.created_at>clock_timestamp()-interval '30 minutes' for update of u`,[requestId,b.conversationId,recipientId])).rows[0];
     if(!file||!outboundMime(file.mime))fail(409,'Attachment is not ready for this conversation.');
     if(file.actor_id!==id||file.forwarded_attachment!==(b.forwardAttachment??null))fail(403,'Invalid attachment context.');
     if(text&&!canCaption(file.mime))fail(400,'Captions are only supported for JPEG and PNG.');
     mediaMime=file.mime;
     outboundMediaUrl(requestId,mediaProof.value);
    }

    const pending=(await c.query(
     "select request_id from welmity_admin.whatsapp_live_dispatch where recipient_id=$1 and outcome in ('reserved','uncertain') limit 1",
     [recipientId]
    )).rows[0];

    if(pending)
     fail(409,'Unresolved dispatch exists. Reconcile before sending again.');

    correlatedStatusUrl(requestId,correlation.value);
    await c.query("select welmity_admin.whatsapp_live_budget_check('freeform')");
    const source=await validateContext(c,r,b,id,recipientId,media,text);
    const sealed=sealInboxText(String(requestId),media&&!text?' ':text,'outbound');

    await c.query(
     "insert into welmity_admin.whatsapp_live_dispatch(request_id,recipient_id,purpose,content_sid,template_revision,created_by,message_type,service_window_verified_at,callback_correlation_digest) values($1,$2,'customer_service',null,null,$3,'freeform',$4,$5)",
     [requestId,recipientId,id,window.last_verified_inbound_at,correlation.digest]
    );

    const stored=await c.query(
     'select welmity_admin.whatsapp_live_store_outbound($1,$2,$3) as id',
     [requestId,sealed.ciphertext,sealed.fingerprint]
    );
    if(source)await c.query('insert into welmity_admin.wa_context(message_id,source_id,forwarded) values($1,$2,$3)',[stored.rows[0].id,source,!!b.forwardId]);
    if(mediaProof)await c.query('select welmity_admin.whatsapp_outbound_bind($1,$2,$3)',[requestId,stored.rows[0].id,mediaProof.digest]);

    return {
     replay:false as const,
     phone:openLivePhone(rec.phone_ciphertext),mediaMime
    };
   });

   if(reservation.replay){
    const prior=reservation.prior;
    const submission=media?await transaction(async c=>{
     await actor(c,r);
     return (await c.query('select submission from welmity_admin.whatsapp_outbound_uploads where request_id=$1',[requestId])).rows[0]?.submission;
    }):undefined;
    return out({
     ok:true,
     replayed:true,
     outcome:prior.outcome,
     providerMessageSid:prior.provider_message_sid,
     providerStatus:prior.provider_status,
     submission
    });
   }

   let result:{messageSid:string,status:string}|null=null;
   let blocked=false;
   let rejection:'rate_limited'|'rejected'|undefined;
   let attempting=false;

   try{
    const submission=await transaction(async c=>{
     await actor(c,r);
      await c.query('select pg_advisory_xact_lock(28410,77)');
      if(!(await readRelease(c)).features[media?'outboundMedia':'freeform'].effective)return null;

     const row=(await c.query(
      "select c.last_verified_inbound_at from welmity_admin.whatsapp_live_dispatch d join welmity_admin.whatsapp_live_recipients r on r.id=d.recipient_id join welmity_admin.whatsapp_live_conversations c on c.recipient_id=r.id cross join welmity_admin.whatsapp_live_release_control ctl cross join welmity_admin.whatsapp_live_inbox_control i where d.request_id=$1 and d.outcome='reserved' and d.message_type='freeform' and r.consent_state='granted' and not r.archived and ctl.singleton and ctl.outbound_enabled and ctl.real_contacts_enabled and i.singleton and i.enabled and i.freeform_enabled and c.status<>'archived' and welmity_admin.whatsapp_service_window_open(c.last_verified_inbound_at)",
      [requestId]
     )).rows[0];

     if(!row||(media&&!outboundEnabled()))return null;
     attempting=true;
     // Start the provider request while holding the policy lock, but do not
     // hold a DB connection or lock while waiting for the network response.
     const pending=sendLiveFreeform(reservation.phone,text,new Date(row.last_verified_inbound_at).toISOString(),requestId,correlation.value,
      mediaProof&&reservation.mediaMime?{mime:reservation.mediaMime,proof:mediaProof.value}:undefined);
     void pending.catch(()=>{});
     return {pending};
    });

    if(!submission)blocked=true;
    else result=await submission.pending;
   }catch(e){if(media&&e instanceof DefiniteMediaRejection)rejection=e.reason;else if(media&&!attempting)blocked=true;}

   const final=await finalizeCorrelatedDispatch(r,requestId,result,blocked,media,rejection);
   const denied=blocked&&final.outcome==='failed'&&!final.provider_message_sid;
   return out({ok:!denied,replayed:false,outcome:final.outcome,providerMessageSid:final.provider_message_sid,providerStatus:final.provider_status,submission:final.submission},denied?409:final.outcome==='uncertain'||final.outcome==='reserved'?202:200);
  }

  if(b.action==='send'){
   const requestId=typeof b.requestId==='string'?b.requestId.toLowerCase():'';
   const recipientId=typeof b.recipientId==='string'?b.recipientId.toLowerCase():'';
   const purpose=typeof b.purpose==='string'?b.purpose:'';
   if(!uuid(requestId)||!uuid(recipientId)||!purposes.includes(purpose as typeof purposes[number]))fail(400,'Invalid dispatch request.');

   const correlation=newDispatchCorrelation();
   const reservation=await transaction(async c=>{
    const id=await actor(c,r);
    await c.query('select pg_advisory_xact_lock(28410,77)');
    const prior=(await c.query('select request_id,recipient_id,purpose,message_type,outcome,provider_message_sid,provider_status from welmity_admin.whatsapp_live_dispatch where request_id=$1',[requestId])).rows[0];
    if(prior){
     if(prior.recipient_id!==recipientId||
        prior.purpose!==purpose||
        prior.message_type!=='template')
      fail(409,'Dispatch request ID already used.');
     return {replay:true,...prior};
    }

     const {features}=await readRelease(c);
     if(!features.template.effective)fail(409,features.template.reasons.join(' '));

    const rec=(await c.query("select id,phone_ciphertext,consent_state,archived from welmity_admin.whatsapp_live_recipients where id=$1 for update",[recipientId])).rows[0];
    if(!rec||rec.archived||rec.consent_state!=='granted')fail(409,'Granted live consent required.');

    const conversation=(await c.query(
     'select status from welmity_admin.whatsapp_live_conversations where recipient_id=$1',
     [recipientId]
    )).rows[0];

    if(conversation?.status==='archived')
     fail(409,'Reopen archived conversation first.');


    const pending=(await c.query(
     "select request_id from welmity_admin.whatsapp_live_dispatch where recipient_id=$1 and outcome in ('reserved','uncertain') limit 1",
     [recipientId]
    )).rows[0];

    if(pending)
     fail(409,'Unresolved dispatch exists. Reconcile before sending again.');


    const tpl=(await c.query('select content_sid,provider_verified,revision from welmity_admin.whatsapp_operational_templates where purpose=$1',[purpose])).rows[0];
    if(!tpl?.content_sid||!tpl.provider_verified)fail(409,'Approved operational template required.');
    if(b.mappingRevision!==undefined&&tpl.revision!==b.mappingRevision)fail(409,'Operational template changed. Reopen Templates.');

    correlatedStatusUrl(requestId,correlation.value);
    await c.query("select welmity_admin.whatsapp_live_budget_check('template')");
    await c.query('insert into welmity_admin.whatsapp_live_dispatch(request_id,recipient_id,purpose,content_sid,template_revision,created_by,callback_correlation_digest) values($1,$2,$3,$4,$5,$6,$7)',[requestId,recipientId,purpose,tpl.content_sid,tpl.revision,id,correlation.digest]);
    return {replay:false,phone:openLivePhone(rec.phone_ciphertext),contentSid:String(tpl.content_sid)};
   });

   if(reservation.replay)return out({ok:true,replayed:true,outcome:reservation.outcome,providerMessageSid:reservation.provider_message_sid,providerStatus:reservation.provider_status});

   let result:{messageSid:string,status:string}|null=null;
   let blocked=false;

   try{
    const submission=await transaction(async c=>{
     await actor(c,r);
      await c.query('select pg_advisory_xact_lock(28410,77)');
      if(!(await readRelease(c)).features.template.effective)return null;

     const row=(await c.query(
      `select d.request_id
       from welmity_admin.whatsapp_live_dispatch d
       join welmity_admin.whatsapp_live_recipients r
        on r.id=d.recipient_id
       join welmity_admin.whatsapp_operational_templates t
        on t.purpose=d.purpose
       left join welmity_admin.whatsapp_live_conversations v
        on v.recipient_id=r.id
       cross join welmity_admin.whatsapp_live_release_control ctl
       where d.request_id=$1
        and d.outcome='reserved'
        and d.message_type='template'
        and not r.archived
        and r.consent_state='granted'
        and v.status is distinct from 'archived'
        and ctl.singleton
        and ctl.outbound_enabled
        and ctl.real_contacts_enabled
        and t.provider_verified
        and t.content_sid=d.content_sid
        and t.revision=d.template_revision`,
      [requestId]
     )).rows[0];
     if(!row||process.env.WELMITY_WHATSAPP_ENABLED!=='true')return null;
     const pending=sendLiveOperationalTemplate(reservation.phone,reservation.contentSid,requestId,correlation.value);
     void pending.catch(()=>{});
     return {pending};
    });

    if(!submission)blocked=true;
    else result=await submission.pending;
   }catch{}

   const final=await finalizeCorrelatedDispatch(r,requestId,result,blocked);
   const denied=blocked&&final.outcome==='failed'&&!final.provider_message_sid;
   return out({ok:!denied,replayed:false,outcome:final.outcome,providerMessageSid:final.provider_message_sid,providerStatus:final.provider_status},denied?409:final.outcome==='uncertain'||final.outcome==='reserved'?202:200);
  }

  fail(400,'Unknown action.');
 }catch(e){return error(e)}
}

function error(e:unknown){
 if(e instanceof MessagingError)return out({error:e.message},409);
 if(e instanceof RequestError)return out({error:e.message},e.status);
 const code=e&&typeof e==='object'&&'code' in e?e.code:null;
 if(code==='23505'&&e&&typeof e==='object'&&'constraint' in e&&e.constraint==='whatsapp_live_dispatch_one_unresolved')return out({error:'Unresolved dispatch exists. Reconcile before sending again.'},409);
 if(code==='40001'||code==='23505'||code==='22023')return out({error:'Record changed or already linked. Refresh before retrying.'},409);
 if(code==='42501')return out({error:'Operation not permitted.'},403);
 if(code==='PWQ01')return out({error:'Invalid dispatch review.'},400);
 if(code==='PWQ02')return out({error:'Dispatch review snapshot changed or review already recorded. Refresh first.'},409);
 if(code==='PWP01')return out({error:'Invalid role permission plan.'},400);
 if(code==='PWP02')return out({error:'Role permissions changed. Refresh first.'},409);
 if(code==='PWC02')return out({error:'Invalid retention confirmation.'},400);
 if(code==='PWC03')return out({error:'Conflicting retention request. Refresh audit before proceeding.'},409);
 if(code==='PWC04')return out({error:'Content removal requires the maintenance release and all live gates OFF.'},409);
 if(code==='PWC05')return out({error:'Retention preview changed or expired. Refresh and review.'},409);
 if(code==='PWR01')return out({error:'Invalid retention plan.'},400);
 if(code==='PWR02')return out({error:'Retention plan changed. Refresh first.'},409);
 if(code==='PWR03')return out({error:'Retention control unavailable.'},503);
 if(code==='PWB01')return out({error:'Invalid budget or month changed. Refresh first.'},400);
 if(code==='PWB02')return out({error:'Budget changed. Refresh first.'},409);
 if(code==='PWB03')return out({error:'Monthly rates are locked after reservations.'},409);
 if(code==='PWB04')return out({error:'Monthly reservation budget is missing or paused.'},409);
 if(code==='PWB05')return out({error:'Estimated monthly reservation budget reached.'},429);
 if(code==='PWO01'||code==='22P02'||code==='23514')return out({error:'Invalid live configuration or reservation.'},400);
 if(code==='PWO02')return out({error:'Configuration changed. Refresh before saving.'},409);
 if(code==='PWO03')return out({error:'Live dispatch is paused.'},409);
 if(code==='PWL01')return out({error:'Retained: check recovery period, dependencies, independent policy clearance, holds and reconciliation.'},409);
 if(code==='PWL02')return out({error:'Withdraw granted consent with evidence first, or refresh the contact.'},409);
 if(code==='PWO04')return out({error:'Global daily dispatch limit reached.'},429);
 if(code==='PWO05')return out({error:'Recipient daily dispatch limit reached.'},429);
 console.error('WhatsApp live admin request failed');
 return out({error:'WhatsApp live operation unavailable.'},503);
}

// L11B. Only called after actor() has established an owner-bound transaction.
type ContactRow=Record<string,any>;
function historyOffset(r:NextRequest){
 const page=Number(r.nextUrl.searchParams.get('historyPage')??0);
 if(!Number.isSafeInteger(page)||page<0||page>10000)fail(400,'Invalid history page.');
 return page*100;
}
async function experience(r:NextRequest,b:ContactRow){
 return transaction(async c=>{
  const owner=await actor(c,r);
  if(!(await c.query('select 1 from welmity_admin.whatsapp_live_inbox_control where singleton and enabled')).rowCount)fail(409,'Inbox paused.');
  if(b.op==='gallery'){
   if(!uuid(b.conversationId)||!Number.isSafeInteger(b.page)||b.page<0||b.page>10000)fail(400,'Invalid gallery.');
   await allowed(c,'attachments');
   const rows=(await c.query(`select m.id,m.occurred_at from welmity_admin.whatsapp_live_messages m
    join welmity_admin.whatsapp_live_conversations t on t.id=m.conversation_id cross join welmity_admin.whatsapp_live_inbox_control i
    where t.id=$1 and i.singleton and i.enabled and m.content_removed_at is null and m.created_at>now()-make_interval(days=>i.retention_days)
    and exists(select from welmity_admin.whatsapp_live_attachments a where a.message_id=m.id and a.state='ready')
    order by m.occurred_at desc,m.id desc limit 101 offset $2`,[b.conversationId,b.page*100])).rows;
   const files=await attachmentLists(c,rows.slice(0,100).map(m=>m.id));
   return {ok:true,more:rows.length>100,items:rows.slice(0,100).map(m=>({occurredAt:m.occurred_at,attachments:files.get(m.id)??[]}))};
  }
  if(b.op==='preference'){
   const {kind,enabled}=b;
   const target=['sound','browser'].includes(kind)?owner:b.target;
   if(!uuid(target)||!['pin','star','mute','sound','browser'].includes(kind)||typeof enabled!=='boolean')fail(400,'Invalid preference.');
   if(kind==='star'){
    if(!uuid(b.conversationId)||!(await c.query(`select 1 from welmity_admin.whatsapp_live_messages m cross join welmity_admin.whatsapp_live_inbox_control i
     where i.singleton and m.id=$1 and m.conversation_id=$2 and m.content_removed_at is null and m.created_at>now()-make_interval(days=>i.retention_days)`,[target,b.conversationId])).rowCount)fail(404,'Message unavailable.');
   }else if(['pin','mute'].includes(kind)&&!(await c.query('select 1 from welmity_admin.whatsapp_live_conversations where id=$1',[target])).rowCount)fail(404,'Chat unavailable.');
   await c.query(enabled?'insert into welmity_admin.wa_preferences(actor,kind,target) values($1,$2,$3) on conflict do nothing':'delete from welmity_admin.wa_preferences where actor=$1 and kind=$2 and target=$3',[owner,kind,target]);
   return {ok:true};
  }
  if(b.op==='list'){
   const rows=(await c.query('select * from welmity_admin.wa_quick order by id')).rows;
   return {ok:true,items:rows.map(v=>({...JSON.parse(openContactField('quick/'+v.actor+'/'+v.id,v.envelope)),id:v.id,revision:v.revision,shared:v.shared,mine:v.actor===owner}))};
  }
  const id=b.id??crypto.randomUUID();
  if(!uuid(id)||!['save','delete'].includes(b.op))fail(400,'Invalid quick reply.');
  if(b.op==='delete'){
   if(!(await c.query('delete from welmity_admin.wa_quick where id=$1 and actor=$2 and revision=$3',[id,owner,b.revision])).rowCount)fail(409,'Not editable or changed.');
  }else{
   const {title,category,shortcut,content,shared}=b;
   if([title,category,shortcut,content].some((v,i)=>typeof v!=='string'||!v.trim()||v.length>[80,60,32,1600][i])||typeof shared!=='boolean')fail(400,'Complete all quick reply fields.');
   const raw=JSON.stringify({title,category,shortcut,content});
   if(Buffer.byteLength(raw)>8192)fail(400,'Quick reply too long.');
   const sealed=sealContactField('quick/'+owner+'/'+id.toLowerCase(),raw);
   if(b.id){
    if(!(await c.query('update welmity_admin.wa_quick set shared=$3,envelope=$4,revision=revision+1 where id=$1 and actor=$2 and revision=$5',[id,owner,shared,sealed,b.revision])).rowCount)fail(409,'Not editable or changed.');
   }else await c.query('insert into welmity_admin.wa_quick(id,actor,shared,envelope) values($1,$2,$3,$4)',[id,owner,shared,sealed]);
  }
  return {ok:true};
 });
}

async function validateContext(c:PoolClient,r:NextRequest,b:ContactRow,owner:string,recipient:string,media:boolean,text:string){
 if(!b.replyTo&&!b.forwardId&&!b.forwardAttachment)return;
 const source=b.replyTo||b.forwardId;
 if(!uuid(source)||!uuid(b.sourceChat)||!!b.replyTo===!!b.forwardId||!!b.forwardAttachment!==(media&&!!b.forwardId))fail(400,'Invalid message context.');
 const m=(await c.query(`select m.*,t.recipient_id from welmity_admin.whatsapp_live_messages m
  join welmity_admin.whatsapp_live_conversations t on t.id=m.conversation_id cross join welmity_admin.whatsapp_live_inbox_control i
  where m.id=$1 and t.id=$2 and i.singleton and i.enabled and m.content_removed_at is null
  and m.created_at>clock_timestamp()-make_interval(days=>i.retention_days)`,[source,b.sourceChat])).rows[0];
 if(!m||!m.recipient_id||(m.recipient_id===recipient)!==!!b.replyTo)fail(403,'Message context unavailable.');
 if(b.forwardId){
  if(media){
   await forwardFile(c,r,b,owner);
   if(text)fail(400,'Forward files without a caption.');
  }else if(openInboxText(m.direction==='inbound'?m.provider_message_sid:m.dispatch_request_id,m.body_ciphertext,m.key_fingerprint,m.direction)!==text)fail(409,'Forward content changed.');
 }
 return source;
}
async function forwardFile(c:PoolClient,r:NextRequest,b:ContactRow,owner:string){
 await allowed(c,'attachments');
 if(!attachmentsEnabled()||![b.forwardId,b.forwardAttachment,b.sourceChat,b.conversationId,b.requestId].every(uuid))fail(400,'Invalid attachment.');
 const file=(await c.query(`select a.*,m.occurred_at,m.conversation_id,m.provider_message_sid as message_sid from welmity_admin.whatsapp_live_attachments a
  join welmity_admin.whatsapp_live_messages m on m.id=a.message_id join welmity_admin.whatsapp_live_conversations t on t.id=m.conversation_id
  cross join welmity_admin.whatsapp_live_inbox_control i where a.id=$1 and m.id=$2 and t.id=$3 and t.id<>$4 and t.recipient_id is not null
  and a.state='ready' and i.singleton and i.enabled and m.content_removed_at is null and m.created_at>clock_timestamp()-make_interval(days=>i.retention_days)`,[b.forwardAttachment,b.forwardId,b.sourceChat,b.conversationId])).rows[0];
 if(!file||!outboundMime(file.mime))fail(404,'File unavailable.');
 if(file.mime==='application/pdf'){
  if(b.authorizeDocument!==true)fail(403,'Explicit document authorization required.');
  await recentOwner(c,r,owner);
 }
 return file;
}
async function prepareForward(r:NextRequest,b:ContactRow){
 const authorize=async(c:PoolClient)=>{
  const owner=await actor(c,r);
  if(!(await readRelease(c)).features.outboundMedia.effective)fail(409,'Outbound media paused.');
  const file=await forwardFile(c,r,b,owner);
  return {file,owner};
 };
 const {file}=await transaction(async c=>{
  const result=await authorize(c);
  if(!(await c.query('select welmity_admin.whatsapp_attachment_audit($1) ok',[result.file.id])).rows[0]?.ok)fail(403,'Attachment unavailable.');
  return result;
 });
 const bytes=await readAttachment(file);
 if(!validOutboundBytes(file.mime,bytes))fail(415,'Not eligible for forwarding.');
 const state=await uploadOutbound(async c=>(await authorize(c)).owner,b.requestId,b.conversationId,file.mime,bytes,file.id);
 if(state!=='ready')fail(409,'File could not be prepared.');
 return {ok:true};
}
function verifiedNumber(row:ContactRow){
 const phone=openLivePhone(row.phone_ciphertext);
 if(row.key_fingerprint!==liveRecipientKeyFingerprint()||livePhoneDigest(phone)!==row.phone_digest||row.phone_suffix!==phone.slice(-4))
  throw new RequestError(409,'Contact verification unavailable.');
 return phone;
}
async function matchesFor(c:PoolClient,phone:string,key?:string){
 return (await c.query(directoryCandidates+`select source||':'||reference as key,name,category from candidates
  where regexp_replace(trim(phone),'[() .-]','','g')=$1 and ($2::text is null or source||':'||reference=$2)
  order by source,reference limit 50`,[phone,key??null])).rows;
}
const fields={firstName:80,lastName:80,alternate:35,email:180,channel:20,state:100,city:100,tags:160,notes:600};
function extraFields(input:ContactRow){
 const values:Record<string,string>={};
 for(const [key,max] of Object.entries(fields)){
  const value=input[key]??'';
  if(typeof value!=='string'||value.length>max||/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(value))fail(400,'Invalid or oversized contact field.');
  values[key]=value.trim().normalize('NFC');
 }
 if(values.email&&!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(values.email))fail(400,'Invalid email.');
 if(!['','WhatsApp','Email','Phone'].includes(values.channel))fail(400,'Invalid channel.');
 if(values.alternate)values.alternate=normalizeDirectoryPhone(values.alternate)??fail(400,'Invalid alternate number.');
 return values;
}
async function contactInfo(c:PoolClient,row:ContactRow){
 const id=row.recipient_id;
 const legacy=row.profile_ciphertext?openCustomerProfile(id,row.profile_ciphertext,row.profile_key):{displayName:'',country:'',organization:'',language:''};
 const extra=row.details_ciphertext?extraFields(JSON.parse(openContactField('details/'+id,row.details_ciphertext))):extraFields({});
 const link=row.directory_key?(await matchesFor(c,verifiedNumber(row),row.directory_key))[0]:null;
 return {...extra,...legacy,email:extra.email,tags:extra.tags,displayName:link?.name||legacy.displayName||[extra.firstName,extra.lastName].filter(Boolean).join(' '),
  preferred:legacy.displayName,directoryKey:row.directory_key??'',linkedName:link?.name??''};
}
const contactSql=`select r.id as recipient_id,r.reference,r.category,r.phone_ciphertext,r.key_fingerprint,r.phone_digest,r.phone_suffix,
 r.archived,r.revision,r.consent_state,r.consent_source,r.details_ciphertext,r.directory_key,r.created_at,r.updated_at,(select obtained_on::text from welmity_admin.whatsapp_live_recipient_consent_events e where e.recipient_id=r.id order by revision desc limit 1) obtained,
 p.profile_ciphertext,p.key_fingerprint as profile_key,p.revision as profile_revision,t.id as conversation_id,t.status,
 welmity_admin.whatsapp_service_window_open(t.last_verified_inbound_at) as window_open,
 (select max(occurred_at) from welmity_admin.whatsapp_live_messages m where m.conversation_id=t.id) as activity
 from welmity_admin.whatsapp_live_recipients r left join welmity_admin.whatsapp_live_customer_profiles p on p.recipient_id=r.id
 left join welmity_admin.whatsapp_live_conversations t on t.recipient_id=r.id`;
async function projectContact(c:PoolClient,row:ContactRow,full:boolean){
 const {recipient_id:id,category,archived,consent_state:consent,activity,conversation_id:conversationId}=row;
 const base={id,category,archived,consent,activity,conversationId,revision:row.revision};
 const phone=verifiedNumber(row),profile=await contactInfo(c,row);
 const summary={...base,phone,name:profile.displayName,email:profile.email,country:profile.country};
 if(full)return {...summary,...profile,reference:row.reference,revision:row.revision,profileRevision:row.profile_revision,
  source:row.consent_source,status:row.status,windowOpen:row.window_open,created:row.created_at};
 return {...summary,tags:profile.tags,reference:row.reference,directoryKey:profile.directoryKey,organization:profile.organization};
}
async function directoryPage(c:PoolClient,b:ContactRow){
 const page=b.page??0,filter=b.filter??'all';
 if(!Number.isSafeInteger(page)||page<0||page>100000||typeof b.query!=='string'||b.query.length>100||
  !['all','active','archived','granted','not_recorded','declined','withdrawn'].includes(filter))fail(400,'Invalid search.');
 const needle=(normalizeDirectoryPhone(b.query)??b.query.trim()).normalize('NFC').toLowerCase();
 const metrics=(await c.query(`select count(*)::int as total,count(*) filter(where not archived)::int as active,
  count(*) filter(where not archived and consent_state='granted')::int as granted from welmity_admin.whatsapp_live_recipients`)).rows[0];
 const items=[];
 let offset=needle?0:page*20,skip=needle?page*20:0;
 const size=needle?64:21;
 // No plaintext index. Decrypt bounded batches only for a requested search.
 while(items.length<21){
  const rows=(await c.query(contactSql+` where $1='all' or ($1='archived' and r.archived) or ($1='active' and not r.archived) or r.consent_state=$1
   order by r.created_at desc,r.id limit $2 offset $3`,[filter,size,offset])).rows;
  for(const row of rows){
   const item=await projectContact(c,row,false);
   if(needle&&!Object.values(item).some(v=>typeof v==='string'&&v.toLowerCase().includes(needle)))continue;
   if(skip){skip--;continue;}
   items.push(item);if(items.length===21)break;
  }
  if(rows.length<size)break;
  offset+=size;
 }
 return {ok:true,metrics,items:items.slice(0,20),more:items.length>20};
}
async function startEligible(c:PoolClient,row:ContactRow){
 if(row.archived||row.conversation_id||row.consent_state!=='granted')return false;
 const {control,features}=await readRelease(c);
 if(!features.template.effective)return false;
 const stats=(await c.query(`select count(*)::int as total,count(*) filter(where recipient_id=$1)::int as used,
  exists(select from welmity_admin.whatsapp_live_inbox_control where singleton and enabled) and
  exists(select from welmity_admin.whatsapp_operational_templates where provider_verified and content_sid is not null) and
  not exists(select from welmity_admin.whatsapp_live_dispatch where recipient_id=$1 and outcome in ('reserved','uncertain')) as ready
  from welmity_admin.whatsapp_live_dispatch where dispatch_day=(now() at time zone 'Asia/Kolkata')::date`,[row.recipient_id])).rows[0];
 return stats.ready&&!dailyRestrictions(control,stats.total,stats.used).length&&!budgetRestriction((await liveAccounting(c)).budget,control.budget_enabled,'template');
}
async function contactRequest(r:NextRequest,b:ContactRow){
 return transaction(async c=>{
  if(b.action==='contact'||b.action==='contacts')await c.query('set transaction isolation level repeatable read, read only');
  const owner=await actor(c,r);
  if(b.action==='contacts')return directoryPage(c,b);
  if(b.action==='save_contact')return saveContact(c,b,owner);
  if(!uuid(b.recipientId))fail(400,'Invalid contact.');
  const row=(await c.query(contactSql+' where r.id=$1'+(b.action==='contact'?'':' for update of r'),[b.recipientId])).rows[0];
  if(!row)fail(404,'Contact not found.');
  if(b.action==='contact'){
   const events=(await c.query(`select operation,created_at from welmity_admin.whatsapp_contact_activity where recipient_id=$1 order by created_at desc limit 50`,[row.recipient_id])).rows;
   const consentHistory=(await c.query(`select state,source,created_at,obtained_on::text,revision,evidence_ciphertext from welmity_admin.whatsapp_live_recipient_consent_events where recipient_id=$1 order by revision desc limit 100`,[row.recipient_id])).rows.map(({evidence_ciphertext,...event})=>({...event,evidence:evidence_ciphertext?openContactField('consent/'+row.recipient_id+'/'+event.revision,evidence_ciphertext):null}));
   return {ok:true,item:await projectContact(c,row,true),events,consentHistory,canStart:await startEligible(c,row),matches:await matchesFor(c,verifiedNumber(row))};
  }
  if(row.revision!==b.revision)fail(409,'Contact changed. Refresh.');
  if(b.action==='start_thread'){
   verifiedNumber(row);
   if(!await startEligible(c,row))fail(409,'No eligible template dispatch.');
   return {ok:true,conversationId:(await c.query('select welmity_admin.whatsapp_start_thread($1,$2) id',[row.recipient_id,row.revision])).rows[0].id};
  }
  const archive=b.action==='archive_contact';
  if(!archive&&b.action!=='restore_contact')fail(400,'Invalid action.');
  await allowed(c,'delete_contact');
  if(row.archived===archive||row.consent_state==='granted'||b.confirm!==true)fail(409,'Withdraw consent before archiving.');
  await c.query('update welmity_admin.whatsapp_live_recipients set archived=$2,revision=revision+1,updated_by=$3,updated_at=now() where id=$1',[row.recipient_id,archive,owner]);
  return {ok:true};
 });
}

async function saveContact(c:PoolClient,b:ContactRow,actorId:string){
 const phone=normalizeDirectoryPhone(b.phone);
 if(!phone||/^\+120255501\d{2}$/.test(phone)||!categories.includes(b.category))throw new RequestError(400,'Enter a valid international WhatsApp number and category.');
 if(b.recipientId!=null&&!uuid(b.recipientId)||b.unknownId!=null&&!uuid(b.unknownId)||b.recipientId&&b.unknownId)fail(400,'Invalid contact selection.');
 const profile=validateCustomerProfile({displayName:b.displayName,country:b.country??'',language:b.language??'',organization:b.organization??''});
 const extras=extraFields(b);
 const digest=livePhoneDigest(phone);
 await c.query('select pg_advisory_xact_lock(28412,0)');
 const existing=(await c.query('select id from welmity_admin.whatsapp_live_recipients where phone_digest=$1',[digest])).rows[0];
 if(existing&&!b.recipientId)return {ok:false,existing:existing.id,error:'Number already saved. Review the existing profile instead.'};
 const matchKey=b.directoryKey||null;
 const matches=await matchesFor(c,phone);
 if(matchKey&&!matches.some(m=>m.key===matchKey))fail(409,'Directory identity changed. Review the exact match again.');
 if(matches.length&&!matchKey&&b.distinct!==true)return {ok:false,matches,error:'Review directory matches. No consent is transferred.'};
 if(!profile)fail(400,'Enter a display name of 2–150 characters and check profile fields.');
 let id:string;
 if(b.recipientId){
  const row=(await c.query(contactSql+' where r.id=$1 for update of r',[b.recipientId])).rows[0];
  if(!row||row.archived||row.revision!==b.revision||row.profile_revision!==b.profileRevision||verifiedNumber(row)!==phone)fail(409,'Contact changed. Reopen before editing.');
  id=row.recipient_id;
 }else if(b.unknownId){
  const row=(await c.query('select * from welmity_admin.whatsapp_live_unknown_contacts where id=$1',[b.unknownId])).rows[0];
  if(!row||row.state!=='pending'||b.confirm!==true||b.unknownRevision!==row.revision||row.conversation_id!==b.conversationId||verifiedNumber(row)!==phone)fail(409,'Review the current sender and original WhatsApp number.');
  const review=(await c.query("select welmity_admin.whatsapp_live_review_unknown($1,$2,'review') rev",[b.unknownId,row.revision])).rows[0];
  id=(await c.query('select welmity_admin.whatsapp_live_convert_unknown($1,$2,$3,$4,$5) id',[b.unknownId,review.rev,b.category,row.key_fingerprint,digest])).rows[0].id;
 }else{
  const unknown=(await c.query(`select u.conversation_id from welmity_admin.whatsapp_live_unknown_contacts u
   where u.phone_digest=$1 and u.state<>'converted'`,[digest])).rows[0];
  if(unknown)return {ok:false,conversationId:unknown.conversation_id,error:'Existing sender. Review the original conversation to add this number.'};
  id=(await c.query(`insert into welmity_admin.whatsapp_live_recipients(reference,category,phone_ciphertext,phone_digest,phone_suffix,key_fingerprint,created_by,updated_by)
   values($1,$2,$3,$4,$5,$6,$7,$7) returning id`,['WA-LIVE-'+randomBytes(6).toString('hex').toUpperCase(),b.category,sealLivePhone(phone),digest,phone.slice(-4),liveRecipientKeyFingerprint(),actorId])).rows[0].id;
 }
 const sealed=sealCustomerProfile(id,profile);
 await c.query('select welmity_admin.whatsapp_live_save_customer_profile($1,$2,$3,$4)',[id,b.recipientId?b.profileRevision:null,sealed.ciphertext,sealed.keyFingerprint]);
 await c.query(`update welmity_admin.whatsapp_live_recipients set category=$2,details_ciphertext=$3,directory_key=$4,
  updated_by=$5,revision=revision+1,updated_at=now() where id=$1`,[id,b.category,sealContactField('details/'+id,JSON.stringify(extras)),matchKey,actorId]);
 return {ok:true,recipientId:id};
}

async function allowed(c:PoolClient,permission:string){
 if(!(await c.query('select welmity_admin.wa_can($1) ok',[permission])).rows[0].ok)fail(403,'Permission denied.');
}
async function exportPacket(c:PoolClient,b:ContactRow,ids:string[],signal:AbortSignal){
 const date=new Date().toISOString(),stamp=date.slice(0,10),format=b.format;
 if(['xlsx','csv','vcf'].includes(format)){
  await allowed(c,'export');
  const {fields:labels}=await import('../../../lib/admin/whatsapp-export');
  const columns=b.fields;
  if(!Array.isArray(columns)||!columns.length||columns.length>22||columns.some(k=>typeof k!=='string'||!Object.hasOwn(labels,k)))fail(400,'Select contact fields.');
  if(columns.includes('notes'))await allowed(c,'notes');
  const selected=b.scope==='selected',filtered=b.scope==='filtered';
  if(!(selected||filtered||b.scope==='all')||selected&&!ids.length)fail(400,'Choose contacts.');
  if(!selected||ids.length>1)await allowed(c,'bulk_export');
  const rows=[];let offset=0;
  const filter=filtered?b.filter:'all',query=filtered?b.query:'';
  if(typeof query!=='string'||query.length>100||!['all','active','archived','granted','not_recorded','declined','withdrawn'].includes(filter))fail(400,'Invalid filter.');
  const needle=(normalizeDirectoryPhone(query)??query.trim()).normalize('NFC').toLowerCase();
  for(;;){
   signal.throwIfAborted();
   const batch=(await c.query(contactSql+` where ($1='all' or ($1='archived' and r.archived) or ($1='active' and not r.archived) or r.consent_state=$1) and ($2::uuid[] is null or r.id=any($2)) order by r.created_at desc,r.id limit 100 offset $3`,[filter,selected?ids:null,offset])).rows;
   for(const row of batch){
    const item:ContactRow=await projectContact(c,row,true);
    if(needle&&!Object.values(await projectContact(c,row,false)).some(v=>typeof v==='string'&&v.toLowerCase().includes(needle)))continue;
    Object.assign(item,{status:item.archived?'Archived':'Active',updated:row.updated_at,obtained:row.obtained});
    rows.push(Object.fromEntries(columns.map((k:string)=>[k,item[k] instanceof Date?item[k].toISOString():String(item[k]??'')])));
    if(rows.length>5000)fail(413,'Over 5,000 contacts. Narrow the filter.');
   }
   offset+=batch.length;if(batch.length<100)break;
  }
  if(selected&&rows.length!==ids.length)fail(409,'Selection changed.');
  return {name:`WELMITY_Contacts_${stamp}.${format}`,format,columns,rows:b.preview?rows.slice(0,3):rows,count:rows.length};
 }
 if(!['pdf','json','txt','zip'].includes(format)||!uuid(b.chat)||!['entire','range','selected'].includes(b.scope)||b.scope==='selected'&&!ids.length||b.attachments&&format!=='zip')fail(400,'Invalid conversation scope.');
 await allowed(c,'chat_export');if(b.attachments)await allowed(c,'attachments');
 const ranged=b.scope==='range';
 if(ranged&&(![b.from,b.to].every(v=>typeof v==='string'&&/^\d{4}-\d\d-\d\d$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().startsWith(v))||b.from>b.to))fail(400,'Select a valid UTC range.');
 const thread=(await c.query(`select t.recipient_id,coalesce(u.phone_ciphertext,g.phone_ciphertext) phone_ciphertext,coalesce(u.key_fingerprint,g.key_fingerprint) key_fingerprint,coalesce(u.phone_digest,g.phone_digest) phone_digest,coalesce(u.phone_suffix,g.phone_suffix) phone_suffix from welmity_admin.whatsapp_live_conversations t left join welmity_admin.whatsapp_live_unknown_contacts u on u.id=t.unknown_contact_id left join lateral welmity_admin.wa_removed_phone(t.recipient_id) g on true where t.id=$1 and exists(select from welmity_admin.whatsapp_live_inbox_control where singleton and enabled)`,[b.chat])).rows[0];
 if(!thread)fail(404,'Conversation unavailable.');
 let title='WhatsApp conversation',label='Private';
 if(b.details){const row=thread.recipient_id?(await c.query(contactSql+' where r.id=$1',[thread.recipient_id])).rows[0]??thread:thread;
  const name=(await contactInfo(c,row)).displayName||'Unsaved';title=name+' · '+verifiedNumber(row);label=name.replace(/[^\p{L}\p{N}_-]/gu,'_').slice(0,50)||'Contact';}
 const rows=(await c.query(`select m.*,d.provider_status,d.outcome from welmity_admin.whatsapp_live_messages m left join welmity_admin.whatsapp_live_dispatch d on d.request_id=m.dispatch_request_id where m.conversation_id=$1 and ($2::uuid[] is null or m.id=any($2)) and ($3::timestamptz is null or m.occurred_at >=$3) and ($4::timestamptz is null or m.occurred_at<$4) order by m.occurred_at,m.id limit 2001`,[b.chat,b.scope==='selected'?ids:null,ranged?b.from+'T00:00:00Z':null,ranged?new Date(Date.parse(b.to)+86400000):null])).rows;
 if(b.scope==='selected'&&rows.length!==ids.length)fail(409,'Messages do not match this thread.');
 if(!rows.length||rows.length>2000)fail(400,'Select between 1 and 2,000 messages.');
 const messages=[],files:ContactRow[]=[];let size=0;
 const media=(await c.query(`select a.*,m.conversation_id,m.occurred_at,(m.content_removed_at is null and m.created_at>clock_timestamp()-make_interval(days=>i.retention_days)) eligible from welmity_admin.whatsapp_live_attachments a join welmity_admin.whatsapp_live_messages m on m.id=a.message_id cross join welmity_admin.whatsapp_live_inbox_control i where i.singleton and i.enabled and m.id=any($1::uuid[]) order by a.id`,[rows.map(m=>m.id)])).rows;
 for(const m of rows){
  signal.throwIfAborted();const inbound=m.direction==='inbound',names=[];
  let text='[Content removed]';if(!m.content_removed_at)text=openInboxText(inbound?m.provider_message_sid:m.dispatch_request_id,m.body_ciphertext,m.key_fingerprint,m.direction);
  for(const a of media.filter(x=>x.message_id===m.id)){
   const ext=validMime(a.mime)?ATTACHMENT_TYPES[a.mime as keyof typeof ATTACHMENT_TYPES]:'bin';const path=`Attachments/${ext==='pdf'?'Documents':ext==='bin'?'Other':'Images'}/File_${files.length+1}.${ext}`;
   const f:ContactRow={path,state:!a.eligible?'Expired or removed':a.state!=='ready'||!attachmentsEnabled()?'Unavailable':b.attachments?'Pending':'Excluded'};
   if(f.state==='Pending'){
    if(files.length>=50||(size+=Number(a.size_bytes))>24*1024*1024)fail(413,'Limit: 50 attachments, 24 MiB. Narrow the date range.');
    try{const data=await readAttachment(a);signal.throwIfAborted();if(!(await c.query('select welmity_admin.whatsapp_attachment_audit($1) ok',[a.id])).rows[0].ok)fail(403,'Attachment access denied.');f.bytes=Buffer.from(data).toString('base64');f.state='Included';}catch(e){if(e instanceof RequestError||signal.aborted)throw e;f.state='Unavailable';}
   }
   names.push(path+' — '+f.state);files.push(f);
  }
  messages.push({time:new Date(m.occurred_at).toISOString(),sender:inbound?'Incoming':'Outgoing • WELMITY',text,files:names,status:b.delivery?(inbound?'Received':m.provider_status||m.outcome||'Unknown'):undefined});
 }
 // Recheck after storage I/O. Never return a stale body after concurrent removal.
 const visible=await c.query(`select m.id from welmity_admin.whatsapp_live_messages m
  join welmity_admin.whatsapp_live_conversations t on t.id=m.conversation_id
  join welmity_admin.whatsapp_live_inbox_control i on i.singleton and i.enabled
  where m.conversation_id=$1 and m.id=any($2::uuid[]) and (m.content_removed_at is null or m.id=any($3::uuid[]))
  and (not (m.id=any($4::uuid[])) or m.created_at>clock_timestamp()-make_interval(days=>i.retention_days))`,
  [b.chat,rows.map(m=>m.id),rows.filter(m=>m.content_removed_at).map(m=>m.id),media.filter(a=>b.attachments&&a.eligible).map(a=>a.message_id)]);
 if(visible.rowCount!==rows.length)fail(409,'Conversation or retention changed. Refresh and retry.');
 return {format,name:`WELMITY_Chat_${label}_${stamp}.${format}`,date,title,range:ranged?`${b.from} – ${b.to} UTC`:`${b.scope==='selected'?'Selection':'Entire'}: ${messages[0].time.slice(0,10)} – ${messages.at(-1)!.time.slice(0,10)} UTC`,messages,files,count:messages.length};
}
async function lifecycle(r:NextRequest,b:ContactRow){
 const ids:string[]=b.ids??[],op=b.op;
 if(!Array.isArray(ids)||ids.length>100||!ids.every(uuid)||new Set(ids).size!==ids.length||!['export','remove','remove_chat','archive','unarchive','clear','messages','chat','archive_chat','open_chat','bin','restore','period','purge','review'].includes(op))fail(400,'Choose up to 100 distinct items.');
 const audit=async(c:PoolClient,owner:string,count:number,outcome:string)=>{
  const scope=['all','filtered','entire','selected','range'].includes(b.scope)?b.scope:'selection';
  await c.query(`insert into welmity_admin.wa_lifecycle_audit(actor,operation,scope,amount,format,outcome,reason) values($1,$2,$3,$4,$5,$6,$7)`,[owner,op,scope,count,['xlsx','csv','vcf','txt','json','zip','pdf'].includes(b.format)?b.format:null,outcome,['privacy','duplicate','requested','housekeeping','mistake'].includes(b.reason)?b.reason:null]);
 };
 try{return out(await transaction(async c=>{
  if(op==='export'&&['csv','xlsx','vcf'].includes(b.format))await c.query('set transaction isolation level repeatable read');
  const owner=await actor(c,r);
  if(op==='export'){
   const data=await exportPacket(c,b,ids,r.signal);r.signal.throwIfAborted();
   if('messages' in data){await actor(c,r);await allowed(c,'chat_export');if(b.attachments)await allowed(c,'attachments');}
   if(Buffer.byteLength(JSON.stringify(data))>40*1024*1024)fail(413,'Export too large. Narrow the range.');
   await audit(c,owner,data.count,b.preview?'preview':'released');return {ok:true,...data};
  }
  if(op==='review'){
   await allowed(c,'delete_contact');
   const items=(await c.query(contactSql+' where r.id=any($1::uuid[])',[ids])).rows;
   if(items.length!==ids.length)fail(409,'Selection changed.');
   return {ok:true,items:await Promise.all(items.map(async row=>({name:(await contactInfo(c,row)).displayName||verifiedNumber(row),link:row.directory_key?.split(':')[0],consent:row.consent_state,chat:!!row.conversation_id})))};
  }
  if(op==='bin'){
   await allowed(c,'bin');
   const items=(await c.query(`select b.id,b.kind,b.created,b.expires,b.amount,b.state,b.state='recoverable' and b.expires>now() recoverable,u.display_name actor,
    coalesce(r.phone_suffix,g.phone_suffix,x.phone_suffix) suffix,coalesce(not h.legal_hold and not h.dispute and h.retain_until<=now() and h.approved_until>now(),false) cleared,
    (select string_agg(distinct state,', ') from welmity_admin.wa_storage_queue where item=b.id) storage
    from welmity_admin.wa_recovery b join welmity_admin.users u on u.id=b.actor left join welmity_admin.wa_clearance h on h.item=b.id
    left join welmity_admin.whatsapp_live_conversations t on t.id=b.thread left join welmity_admin.whatsapp_live_unknown_contacts x on x.id=t.unknown_contact_id
    left join welmity_admin.whatsapp_live_recipients r on r.id=coalesce(b.recipient,t.recipient_id) left join lateral welmity_admin.wa_removed_phone(coalesce(b.recipient,t.recipient_id)) g on true
    where b.state<>'restored' order by b.created desc,b.id`)).rows;
   return {ok:true,items,days:(await c.query('select days from welmity_admin.wa_lifecycle_settings')).rows[0].days};
  }
  if(op==='period'&&(ids.length||!integer(b.days,1,365)))fail(400,'Choose 1–365 days.');
  const count=(await c.query('select welmity_admin.wa_change($1,$2,$3,$4,$5,$6,$7) n',[op,ids,b.chat??null,b.days??null,sha(r.cookies.get('welmity_admin_session')!.value),b.confirm,b.reason])).rows[0].n;
  return {ok:true,count};
 }));}catch(e){await transaction(async c=>audit(c,await actor(c,r),ids.length,'denied')).catch(()=>{});throw e;}
}
