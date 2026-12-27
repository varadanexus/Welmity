import {adminMaintenanceEnabled,adminMaintenanceResponse} from '../../../lib/admin/maintenance';
import {effectiveGrants,staffReadMode,staffReadReleased} from '../../../lib/admin/staff-access-db';
import {resolveAdministrator} from '../../../lib/admin/administrator';
const released=async(c:PoolClient)=>process.env.WELMITY_WHATSAPP_STAFF_SEND_ENABLED==='true'&&
 (await c.query("select to_regprocedure('welmity_admin.staff_delivery_v1()') is not null ready")).rows[0]?.ready===true&&
 (await c.query('select welmity_admin.staff_delivery_v1() ready')).rows[0]?.ready===true;

import {assignedInboxAccess,communicationKeys,permitsCommunication,type CommunicationAction} from '../../../lib/admin/communication-access';
import {randomBytes,randomUUID,createHmac,createHash} from 'node:crypto';
import type {PoolClient} from 'pg';
import {sealInboxText} from '../../../lib/server/whatsapp-live-inbox-crypto';
import {CatalogueError,catalogueIdentity,fingerprint} from '../../../lib/server/whatsapp-content-api';
import {confirmProvider,projectChoice} from '../../../lib/server/whatsapp-template-access';
import {personalize,schemaKeys,validFields} from '../../../lib/admin/whatsapp-template-messaging';
import {verifiedNumber} from '../../../lib/server/whatsapp-directory-access';
import {correlatedStatusUrl,newDispatchCorrelation} from '../../../lib/server/whatsapp-live-callback-security';
import {sendLiveFreeform,sendLiveOperationalTemplate,TemplateRejection} from '../../../lib/server/whatsapp-live-transport';
import {environmentStatus} from '../../../lib/server/whatsapp-live-controls';
import {attachmentsEnabled,readAttachment,storeOutboundAttachment} from '../../../lib/server/whatsapp-attachment-storage';
import {outboundMime,outboundLimit} from '../../../lib/admin/whatsapp-outbound-media';
import {boundedBytes,digestBytes} from '../../../lib/server/whatsapp-attachment-crypto';
import {newMediaProof,validOutboundBytes} from '../../../lib/server/whatsapp-outbound-media';
import {DefiniteMediaRejection} from '../../../lib/server/whatsapp-live-transport';
import {sealContactField,sealCustomerProfile,openCustomerProfile} from '../../../lib/server/whatsapp-customer-profile-crypto';
import {changeDraft} from '../../../lib/server/whatsapp-template-drafts';
import {fixedUtility} from '../../../lib/admin/whatsapp-template-builder';
import {sealLivePhone,livePhoneDigest,liveRecipientKeyFingerprint} from '../../../lib/admin/whatsapp-live-recipient-crypto';
import {NextRequest,NextResponse} from 'next/server';
import {transaction,adminOrigin} from '../../../lib/admin/db';
import {sha} from '../../../lib/admin/security';
import {validAdminSessionToken} from '../../../lib/admin/otp-login';
import {openInboxText} from '../../../lib/server/whatsapp-live-inbox-crypto';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const out=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'no-store, private','X-Robots-Tag':'noindex, nofollow','Cross-Origin-Resource-Policy':'same-origin'}});
const uuid=(v:string)=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
type Thread={id:string;reference:string;category:string;status:string;updated_at:string;pending_sender?:boolean};
type Stored={id:string;direction:'inbound'|'outbound';provider_message_sid:string;dispatch_request_id:string;body_ciphertext:string;key_fingerprint:string;occurred_at:string;content_removed_at:string|null};
const project=(t:Thread)=>({id:t.id,reference:'',category:t.category,status:t.status,updatedAt:t.updated_at,pendingSender:t.pending_sender===true});
// Preserve PostgreSQL microseconds. Cursors position a fresh authorized read only.
const stamp=(s:string)=>/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?(?:Z|[+-]\d\d:\d\d)$/.test(s)&&Number.isFinite(Date.parse(s));
class StalePage extends Error{}
function cursor(raw:string|null):{time:string;id:string}|null|false{
 if(raw===null)return null;
 const [time,id,...rest]=raw.split('|');
 return !rest.length&&stamp(time)&&uuid(id)?{time,id}:false;
}
function windowPage<T extends {id:string}>(rows:T[],edge:ReturnType<typeof cursor>,seek:boolean,size:number,time:(row:T)=>string){
 const start=edge&&!seek?rows.findIndex(t=>t.id===edge.id&&time(t)===edge.time)+1:0;
 if(edge&&!seek&&(!start||start>=100))throw new StalePage();
 const end=start+size,items=rows.slice(start,Math.min(end,seek?end:100));
 const limited=!seek&&end>=100&&rows.length>100;
 const last=items.at(-1);
 return {items,limited,next:!limited&&last&&rows.length>end?time(last)+'|'+last.id:null};
}
export async function GET(r:NextRequest){
 if(adminMaintenanceEnabled())return adminMaintenanceResponse();

 try{
  const origin=r.headers.get('origin'),site=r.headers.get('sec-fetch-site');
  if((origin&&origin!==adminOrigin().origin)||(site&&site!=='same-origin'&&site!=='none'))return out({error:'Assigned inbox unavailable.'},403);
  const token=r.cookies.get('welmity_admin_session')?.value;
  if(!token||!validAdminSessionToken(token,process.env.NODE_ENV,adminOrigin().origin,process.env.WELMITY_ADMIN_OTP_LOGIN_ENABLED))return out({error:'Sign in first.'},401);
  const id=r.nextUrl.searchParams.get('conversation');
  if(id!==null&&!uuid(id))return out({error:'Invalid request.'},400);
  return await transaction(async c=>{
   const staff=(await c.query(`select u.id,r.is_owner,u.must_change_password,${effectiveGrants} as permissions from welmity_admin.sessions s
   join welmity_admin.users u on u.id=s.user_id join welmity_admin.roles r on r.id=u.role_id
   where s.token_hash=$1 and s.expires_at>now() and u.active and not u.qa_account and not u.must_change_password and not r.is_owner`,[sha(token)])).rows[0];
   const wide=r.nextUrl.searchParams.get('scope')==='all';
   if(!staff)return out({error:'Assigned inbox unavailable.'},403);
   await c.query("select set_config('welmity.whatsapp_actor',$1,true),set_config('welmity.register_session',$2,true)",[staff.id,sha(token)]);
   await resolveAdministrator(c,staff);
   if(r.nextUrl.searchParams.has('scan')&&!permitsCommunication(staff,'whatsapp-inbox.search'))return out({error:'Search unavailable.'},403);
   if(wide?!permitsCommunication(staff,'whatsapp-inbox.all'):!assignedInboxAccess(staff))return out({error:'Assigned inbox unavailable.'},403);
   const mode=await staffReadMode(c);
   if(!mode)return out({error:'Staff read release unavailable.'},403);
   const reviewed=async(target:string|null=id)=>(await c.query('select welmity_admin.rbac_inbox_v1($1,$2) v',[target,wide])).rows[0].v;
   const all=async(target:string|null=id)=>(await c.query("select welmity_admin.wa_daily('whatsapp-inbox.all',$1) v",[JSON.stringify({id:target,all:true})])).rows[0].v;
   const workspace=r.nextUrl.searchParams.get('workspace')==='1';
   const parts=r.nextUrl.searchParams.get('after')?.split('|');
   if(parts&&(parts.length!==3||!/^([a-f0-9]{64})$/.test(parts[2])))throw new StalePage();
   const after=cursor(parts?parts.slice(0,2).join('|'):null),before=cursor(r.nextUrl.searchParams.get('before')),asOf=r.nextUrl.searchParams.get('asOf');
   if(after===false||before===false||asOf!==null&&!stamp(asOf)||!workspace&&(after||before||asOf)||!id&&(before||asOf))return out({error:'Invalid page.'},400);
   const features=workspace?(await c.query(`select to_regprocedure('welmity_admin.workspace_threads_v1(boolean,boolean,boolean)') is not null enriched,
    to_regprocedure('welmity_admin.wa_activity_page_v1(boolean,timestamptz,uuid)') is not null pages,
    to_regprocedure('welmity_admin.wa_activity_history_v1(uuid,boolean,timestamptz,uuid,timestamptz)') is not null history`)).rows[0]:undefined;
   if(workspace&&(!features?.pages||!features?.history))return out({error:'Inbox migration unavailable.'},503);
   if(asOf&&!features?.history||before&&features?.history&&!asOf)return out({error:'Refresh history.'},409);
    const personal=workspace&&(await c.query("select to_regprocedure('welmity_admin.inbox_personal_v1(boolean,uuid[],text,uuid,boolean)') is not null ready")).rows[0].ready;
     let sidebar:{items:ReturnType<typeof project>[];hasMore:boolean;next?:string|null;limited?:boolean;preferences?:{kind:string;target:string}[];personal?:boolean;manage?:boolean}={items:[],hasMore:false};
   const selectedFields:{phone?:string;unread?:number;windowOpen?:boolean;verifiedInbound?:string|null}={};
   if(id===null||workspace){
    const contacts=permitsCommunication(staff,'whatsapp-live-contacts.view');
    const args=[wide,contacts,contacts&&permitsCommunication(staff,'whatsapp-live-contacts.profile')];
    const v=(features?.pages?(await c.query('select welmity_admin.wa_activity_page_v1($1,$2,$3) v',[wide,after?.time,after?.id])).rows[0].v:
     features?.enriched?(await c.query('select welmity_admin.workspace_threads_v1($1,$2,$3) v',args)).rows[0].v:mode==='role'?await reviewed(null):wide?await all(null):(await c.query('select welmity_admin.whatsapp_live_staff_threads() as value')).rows[0]?.value) as {items:(Thread&{suffix?:string;last?:Stored;profile?:{id:string;cipher:string;fp:string}})[]}|null;
    if(!v)return out({error:'Assigned inbox unavailable.'},403);
    const ordering='ordering' in v?v.ordering:null;
    if(workspace&&(typeof ordering!=='string'||!/^[a-f0-9]{64}$/.test(ordering)))throw Error('Invalid inbox ordering');
    if(parts&&parts[2]!==ordering)throw new StalePage();
    const threads=windowPage(v.items,after,!!features?.pages,100,t=>t.updated_at);
    if(workspace&&threads.next)threads.next+='|'+ordering;
    sidebar={items:threads.items.map(t=>{
     let name='',preview='';const m=t.last,p=t.profile;
      if(p&&contacts&&permitsCommunication(staff,'whatsapp-live-contacts.profile'))try{name=openCustomerProfile(p.id,p.cipher,p.fp).displayName}catch{}
     if(m&&m.content_removed_at===null)try{preview=openInboxText(m.direction==='inbound'?m.provider_message_sid:m.dispatch_request_id,m.body_ciphertext,m.key_fingerprint,m.direction).slice(0,100)}catch{}
      return {...project(t),...(workspace?{reference:contacts&&permitsCommunication(staff,'whatsapp-inbox.search')?t.reference:'',name,preview,phone:contacts&&t.suffix?'•••• '+t.suffix:''}:{})};
    }),hasMore:workspace?!!threads.next:v.items.length>100,...(workspace?{next:threads.next,limited:threads.limited}:{})};
     if(personal){
       const ids=[...new Set([...threads.items.filter(t=>!t.pending_sender).map(t=>t.id),...(id?[id]:[])])];
      const extra=(await c.query('select welmity_admin.inbox_personal_v1($1,$2,null,null,null) v',[wide,ids])).rows[0].v;
      sidebar.personal=true;sidebar.preferences=extra.preferences;sidebar.manage=mode==='role'||mode==='legacy';
      if(id&&!sidebar.items.some(t=>t.id===id)){
       const selected=extra.chats[id];
        if(selected)Object.assign(selectedFields,{windowOpen:selected.windowOpen,verifiedInbound:selected.verifiedInbound});
       if(selected?.number&&contacts&&permitsCommunication(staff,'whatsapp-inbox.phone'))selectedFields.phone=verifiedNumber(selected.number);
       if(selected&&permitsCommunication(staff,'whatsapp-inbox.read_status'))selectedFields.unread=selected.unread;
      }
      for(const item of sidebar.items){
       const row=extra.chats[item.id];if(!row)continue;
        Object.assign(item,{assigned:row.assigned,windowOpen:row.windowOpen,verifiedInbound:row.verifiedInbound});
       if(row.number&&contacts&&permitsCommunication(staff,'whatsapp-inbox.phone'))Object.assign(item,{phone:verifiedNumber(row.number)});
       if(permitsCommunication(staff,'whatsapp-inbox.read_status'))Object.assign(item,{unread:row.unread});
      }
     }
     if(!id)return out({ok:true,...sidebar});
   }
   if(!id)return out({error:'Conversation unavailable.'},404);
   let v=(features?.history?(await c.query('select welmity_admin.wa_activity_history_v1($1,$2,$3,$4,$5) v',[id,wide,before?.time,before?.id,asOf])).rows[0].v:
    mode==='role'?await reviewed():wide?await all():(await c.query('select welmity_admin.whatsapp_live_staff_thread($1::uuid) as value',[id])).rows[0]?.value) as {asOf?:string;conversation:Thread & {revision?:number;assigned?:boolean};messages:Stored[]}|null;
   if(!v&&workspace&&permitsCommunication(staff,'whatsapp-inbox.unsaved_history')){
    v=(await c.query('select welmity_admin.wa_pending_history_v1($1,$2,$3,$4,$5) v',[id,wide,before?.time,before?.id,asOf])).rows[0].v;
   }
   if(!v)return out({error:'Conversation unavailable.'},404);
   const pending=v.conversation.pending_sender===true;
   if(pending&&(!workspace||!permitsCommunication(staff,'whatsapp-inbox.unsaved_history')))return out({error:'Conversation unavailable.'},403);
   const history=windowPage(v.messages,before,!!features?.history,workspace?50:100,m=>m.occurred_at);
    const stars=new Set(sidebar.preferences?.filter(p=>p.kind==='star').map(p=>p.target));
     const statusByRequest=features?.history?null:await dispatchStatusMap(c,history.items);
     const messages=history.items.reverse().map(m=>{
    let text:string|null=null;
    if(m.content_removed_at===null)try{text=openInboxText(m.direction==='inbound'?m.provider_message_sid:m.dispatch_request_id,m.body_ciphertext,m.key_fingerprint,m.direction)}catch{}
      if(pending&&text){
       const normalized=text.normalize('NFKC').replace(/[\p{Cf}\p{Mn}]/gu,'');
       // Preserve ordinary dates, quantities and phone numbers. Withhold standalone
       // challenges, authentication links, secrets and labelled codes before serialization.
       const challenge=/^\s*(?:\p{Nd}[\s.\-]*){4,8}[.!]?\s*$/u.test(normalized);
       const sensitive=/\bo[\s.-]*t[\s.-]*p|pass[\s-]?(word|code)|one[\s-]?time|verif(?:y|ication)|authenticat|\b(?:pin|token|secret|login|security|sign[ -]?in|2fa|mfa|totp)\b|\bcode\b[\s\S]{0,30}\p{Nd}|\p{Nd}[\s\S]{0,30}\bcode\b|https?:\/\/|[a-z\d_-]{24,}/iu.test(normalized);
       if(m.direction!=='inbound'||challenge||sensitive)text=null;
      }
      const status=statusByRequest?statusByRequest.get(m.dispatch_request_id):m as Stored & {providerStatus:string|null;outcome:string|null;submission:string|null};
      return {id:m.id,direction:m.direction,text,starred:stars.has(m.id),occurredAt:m.occurred_at,contentRemoved:m.content_removed_at!==null,
       template:'template' in m&&m.template===true,outcome:status?.outcome??null,providerStatus:status?.providerStatus??null,submission:status?.submission??null};
   });
   if(pending)return out({ok:true,...sidebar,conversation:{...project(v.conversation),phone:'suffix' in v.conversation&&v.conversation.suffix?'•••• '+v.conversation.suffix:''},messages,older:history.next,hasOlder:!!history.next,asOf:v.asOf,reply:false,initiate:false,attach:false,media:false});
   const manage=mode==='role'||mode==='legacy';
   const send=workspace&&permitsCommunication(staff,'whatsapp-inbox.send');
   const release=send&&await released(c);
   const readiness=await templateReadiness(c,staff,workspace,id,wide,send,release);
   const env=release?environmentStatus():null;
   const reply=!!env?.provider&&env.gates.freeform&&permitsCommunication(staff,'whatsapp-inbox.reply');
   const attach=reply&&!!env?.driveConfigured&&env.gates.outboundMedia&&permitsCommunication(staff,'whatsapp-inbox.attach');
    return out({ok:true,...(workspace?{...sidebar,reply,...readiness,attach,older:history.next,historyLimited:history.limited,asOf:v.asOf,manage,media:permitsCommunication(staff,'whatsapp-inbox.media')&&attachmentsEnabled()}:{}),conversation:{...project(v.conversation),...(workspace?{...selectedFields,...sidebar.items.find(t=>t.id===id),reference:permitsCommunication(staff,'whatsapp-inbox.search')?v.conversation.reference:''}:{}),revision:v.conversation.revision,assigned:v.conversation.assigned},messages,hasOlder:workspace?!!history.next:v.messages.length>100});
  });
  }catch(e){return e instanceof StalePage?out({error:'Page changed. Return to the latest entries.'},409):out({error:'Assigned inbox unavailable.'},503)}
}

function choice(row:Record<string,any>){
 const s=row.snapshot,p=s.components[0],keys=schemaKeys(p?.body??'');
 if(!keys||!validFields(keys,row.fields)||s.isolated!==false||s.category!=='utility'||s.status!=='approved'||!s.whatsappName||s.components.length!==1||p.kind!=='twilio/text'||!p.supported||p.media||p.buttons.length||p.header||p.footer||s.approvedType&&s.approvedType!=='twilio/text'||s.componentDigest!==fingerprint({'twilio/text':{body:p.body}})||JSON.stringify([...keys].sort())!==JSON.stringify(s.variables))return null;
 return {id:row.id,revision:row.revision,version:row.version,enabled:row.enabled,name:s.whatsappName,body:p.body as string,fields:row.fields};
}

type EmployeeActor={id:string;is_owner:boolean;must_change_password:boolean;permissions:string[];qa_account?:boolean};

async function employeeActor(c:PoolClient,token:string){
 const actor=(await c.query(`select u.id,r.is_owner,u.must_change_password,${effectiveGrants} permissions
  from welmity_admin.sessions s join welmity_admin.users u on u.id=s.user_id join welmity_admin.roles r on r.id=u.role_id
  where s.token_hash=$1 and s.expires_at>clock_timestamp() and u.active and not u.qa_account and not u.must_change_password and not r.is_owner`,[sha(token)])).rows[0] as EmployeeActor|undefined;
 if(!actor)return null;
 await c.query("select set_config('welmity.register_session',$1,true),set_config('welmity.whatsapp_actor',$2,true)",[sha(token),actor.id]);
 await resolveAdministrator(c,actor);
 return actor;
}

async function acknowledgeEmployeeInbox(c:PoolClient,token:string,b:Record<string,unknown>){
 const conversationId=b.conversationId;
 const messageIds=b.messageIds;
 const wide=b.all===true;
  if(typeof conversationId!=='string'||!uuid(conversationId)||!Array.isArray(messageIds)||messageIds.length<1||messageIds.length>100||!messageIds.every(uuid))return {body:{error:'Invalid read acknowledgement.'},status:400};
 const actor=await employeeActor(c,token);
  if(!actor)return {body:{error:'Access denied.'},status:403};
 const allowed=wide?permitsCommunication(actor,'whatsapp-inbox.all'):assignedInboxAccess(actor);
  if(!allowed||!permitsCommunication(actor,'whatsapp-inbox.read_status')||!await staffReadReleased(c))return {body:{error:'Read acknowledgement unavailable.'},status:403};
 // inbox_personal_v1 enforces assignment/all scope, active consent, retention,
 // employee identity and the employee-specific seen checkpoint atomically.
 const value=(await c.query('select welmity_admin.inbox_personal_v1($1,array[$2::uuid],$3,$4,$5) v',[wide,conversationId,'read_status',conversationId,true])).rows[0]?.v;
  return {body:{ok:true,changed:true,...(value??{})},status:200};
}

async function templateReadiness(c:PoolClient,actor:EmployeeActor,workspace:boolean,conversationId:string|null,wide:boolean,send:boolean,release:boolean){
 if(!workspace)return {initiate:false,templateReason:null as string|null};
 const env=environmentStatus();
 const initiate=send&&release&&!!env.provider&&env.gates.template&&permitsCommunication(actor,'whatsapp-inbox.initiate');
 const reasons:string[]=[];
 if(!send)reasons.push('WhatsApp Send permission is not granted.');
 else if(!release)reasons.push('Staff template dispatch release is disabled.');
 if(!env.provider)reasons.push('WhatsApp provider configuration is unavailable.');
 if(!env.gates.template)reasons.push('WhatsApp outbound deployment configuration is disabled.');
 if(!permitsCommunication(actor,'whatsapp-inbox.initiate'))reasons.push('WhatsApp Initiate permission is not granted.');
 if(conversationId){
  const row=(await c.query(`select c.status,r.consent_state,r.archived,
    exists(select 1 from welmity_admin.whatsapp_live_dispatch d where d.recipient_id=r.id and d.outcome in ('reserved','uncertain')) unresolved,
    l.daily_limit_enabled,l.daily_limit,l.recipient_limit_enabled,l.recipient_daily_limit,
    l.budget_enabled,b.cap_units,b.template_units,b.freeform_units,b.month_start,
    (select count(*)::int from welmity_admin.whatsapp_live_dispatch d where d.dispatch_day=(now() at time zone 'Asia/Kolkata')::date) global_used,
    (select count(*)::int from welmity_admin.whatsapp_live_dispatch d where d.recipient_id=r.id and d.dispatch_day=(now() at time zone 'Asia/Kolkata')::date) recipient_used,
    (select count(*)::int from welmity_admin.whatsapp_live_dispatch d where d.message_type='template' and d.dispatch_day>=b.month_start and d.dispatch_day<(b.month_start+interval '1 month')::date) template_used,
    (select count(*)::int from welmity_admin.whatsapp_live_dispatch d where d.message_type='freeform' and d.dispatch_day>=b.month_start and d.dispatch_day<(b.month_start+interval '1 month')::date) freeform_used
   from welmity_admin.whatsapp_live_conversations c join welmity_admin.whatsapp_live_recipients r on r.id=c.recipient_id
   cross join welmity_admin.whatsapp_live_release_control l left join welmity_admin.whatsapp_live_monthly_budgets b on b.month_start=date_trunc('month',now() at time zone 'Asia/Kolkata')::date
   where c.id=$1 and l.singleton and ($2 or c.assigned_to=$3)`,[conversationId,wide,actor.id])).rows[0];
  // Scoped history already established visibility. Owner-only table policies can
  // hide this advisory result; only the scoped review RPC can authorize sending.
  if(row){
   if(row.consent_state!=='granted')reasons.push('Recipient consent is unavailable.');
   if(row.archived)reasons.push('Recipient is archived.');
   if(row.status==='archived')reasons.push('Conversation is archived.');
   if(row.unresolved)reasons.push('Unresolved dispatch exists. Reconcile before sending again.');
   if(row.daily_limit_enabled&&Number(row.global_used)>=Number(row.daily_limit))reasons.push(`Global daily dispatch limit reached (${row.global_used}/${row.daily_limit}).`);
   if(row.recipient_limit_enabled&&Number(row.recipient_used)>=Number(row.recipient_daily_limit))reasons.push(`Recipient daily dispatch limit reached (${row.recipient_used}/${row.recipient_daily_limit}).`);
   if(row.budget_enabled&&row.cap_units!==null&&Number(row.template_used??0)*Number(row.template_units??0)+Number(row.freeform_used??0)*Number(row.freeform_units??0)+Number(row.template_units??0)>Number(row.cap_units))reasons.push('Monthly messaging budget exhausted.');
  }
 }
 return {initiate,templateReason:reasons.length?reasons.join(' '):null,templateReviewRequired:true};
}

class PickerBlocked extends Error {}

async function evidence(c:PoolClient,chat:string|null,wide:boolean){
 const {binding,otp}=catalogueIdentity();
 const rows=(await c.query('select welmity_admin.wa_catalogue_read_v1($1::text,$2::text,$3::uuid,$4::boolean) v',[binding,otp,chat,wide])).rows[0]?.v;
 if(!Array.isArray(rows))throw new CatalogueError('invalid_response');
 return rows.map(row=>{
  const {item,snapshot:s}=projectChoice(row,binding);
  if(row.multiple_types){
   item.enabled=false;
   item.reason=[!row.fresh?'Stale approval evidence — sync templates':'','Multiple content types — text preview only'].filter(Boolean).join(' · ');
  }
  if(chat){
   const reasons=[item.reason];
   if(row.purpose&&row.verified!==true)reasons.push('Operational mapping not verified');
   if(!row.enabled)reasons.push('Not enabled for individual messaging');
   else if(row.authorized!==row.revision)reasons.push('Current revision not authorized');
   else if(!item.enabled||!choice(row))reasons.push('Template fields or content require review');
   item.reason=reasons.filter(Boolean).join(' · ');
   return item;
  }
  return {id:item.id,revision:item.revision,utility:item,sid:'',name:s.name,whatsappName:s.whatsappName,status:s.status,
   category:s.category,language:s.language,kinds:s.components.map((p:{kind:string})=>p.kind),purpose:item.purpose,seen:row.seen,missing:row.missing,
   detail:{variables:s.variables,components:s.components,reason:s.reason,approvedType:s.approvedType,created:s.created,updated:s.updated}};
 });
}

async function readCatalogue(token:string,id:string|null,wide:boolean){
 let stage='session';
 try{
  const rows=await transaction(async c=>{
   const actor=await employeeActor(c,token);
   if(!actor)throw new PickerBlocked('Sign in again to view templates.');
   const view=permitsCommunication(actor,'whatsapp-live-templates.view');
   if(!view&&(!id||!permitsCommunication(actor,'whatsapp-inbox.initiate')))throw new PickerBlocked('Template access is not granted.');
   if(id&&(!(wide?permitsCommunication(actor,'whatsapp-inbox.all'):assignedInboxAccess(actor))||!await staffReadReleased(c)))throw new PickerBlocked('Inbox access is unavailable for this scope.');
   stage='catalogue';
   return evidence(c,id,wide);
  });
  return out(id?{items:rows}:rows);
 }catch(e){
  if(e instanceof PickerBlocked)return out({error:e.message},403);
  if(e instanceof CatalogueError)return out({error:e.message==='invalid_response'?'Invalid stored catalogue response.':'Check the configured WhatsApp account and authentication template.'},503);
  const code=(e as {code?:string})?.code;
  if(code==='PWA01')return out({error:'No stored catalogue for this account. Check account binding and template sync.'},503);
  if(code==='PWA02')return out({error:'A stored catalogue revision is missing. Check the template sync.'},503);
  if(code==='42501'||code==='P0002')return out({error:'Catalogue access denied. Check EMS permissions and record scope.'},403);
  if(code==='40001'||code==='40P01')return out({error:'Messaging access changed. Reopen the template picker.'},409);
  console.error('WhatsApp catalogue read failed',{stage,code:code??'projection'});
  return out({error:code?'Catalogue database read failed. Check the installed WhatsApp functions.':'Stored template data could not be displayed.'},503);
 }
}

async function dispatchStatusMap(c:PoolClient,messages:Stored[]){
 const ids=messages.map(m=>m.dispatch_request_id).filter(uuid);
 if(!ids.length)return new Map<string,{outcome:string|null;providerStatus:string|null;submission:string|null}>();
 const rows=(await c.query(`select d.request_id,d.outcome,d.provider_status,
  case when u.request_id is null then null when d.provider_message_sid is not null then 'linked'
   when d.outcome in ('reserved','uncertain') then 'ambiguous' else u.submission end submission
  from welmity_admin.whatsapp_live_dispatch d left join welmity_admin.whatsapp_outbound_uploads u on u.request_id=d.request_id
  where d.request_id=any($1::uuid[])`,[ids])).rows;
 return new Map(rows.map(row=>[row.request_id,{outcome:row.outcome??null,providerStatus:row.provider_status??null,submission:row.submission??null}]));
}

export async function POST(r:NextRequest){
 if(adminMaintenanceEnabled())return adminMaintenanceResponse();

 try{
  const token=r.cookies.get('welmity_admin_session')?.value;
  const mime=r.headers.get('content-type'),upload=outboundMime(mime);
  if(r.headers.get('origin')!==adminOrigin().origin||!token||!validAdminSessionToken(token,process.env.NODE_ENV,adminOrigin().origin,process.env.WELMITY_ADMIN_OTP_LOGIN_ENABLED)||!upload&&!mime?.startsWith('application/json'))return out({error:'Access denied.'},403);
  const raw=upload?'':await r.text();if(raw.length>20000)return out({error:'Request too large.'},413);
   const b=upload?{key:'whatsapp-inbox.attach',id:r.nextUrl.searchParams.get('conversation'),all:r.nextUrl.searchParams.get('scope')==='all'}:JSON.parse(raw);
   if(b.action==='ack_inbox'){
    const result=await transaction(c=>acknowledgeEmployeeInbox(c,token,b));
    return out(result.body,result.status);
   }
   const key:CommunicationAction=b.key;
  if(!communicationKeys.includes(key)||!key.startsWith('whatsapp-')||key.startsWith('whatsapp-campaigns.')||key==='whatsapp-inbox.assigned'||key==='whatsapp-inbox.all')return out({error:'Unknown action.'},400);
  const inbox=key.startsWith('whatsapp-inbox.'),template=key==='whatsapp-inbox.initiate',wide=b.all===true;
  const forwarding=key==='whatsapp-inbox.forward';
  if(forwarding&&(!uuid(b.source)||!uuid(b.message)||b.source===b.id||b.text!==undefined))return out({error:'Choose a different conversation and a retained message.'},400);
  if(b.query!==undefined&&(typeof b.query!=='string'||b.query.length>120)||b.offset!==undefined&&(!Number.isSafeInteger(b.offset)||b.offset<0||b.offset>1000000))return out({error:'Invalid search.'},400);
  if(key==='whatsapp-inbox.send'||key==='whatsapp-inbox.search'||key==='whatsapp-inbox.phone'||key==='whatsapp-live-contacts.phone')return out({error:'Choose an applicable operation.'},400);
  const outbound=forwarding||template||key==='whatsapp-inbox.reply'||key==='whatsapp-inbox.attach'||key==='whatsapp-live-contacts.start';
  let who='',profiles=false,phones=false,startAllowed=false;
  async function directoryNumbers(c:PoolClient,rows:{id:string;revision:number}[],archived:boolean){
   const numbers=new Map<string,string>();
   if(!phones||!rows.length)return numbers;
   const result=await c.query('select welmity_admin.contact_numbers_v1($1::jsonb,$2) v',[JSON.stringify(rows.map(({id,revision})=>({id,revision}))),archived]);
   for(const item of result.rows[0].v)numbers.set(item.id,verifiedNumber(item));
   return numbers;
  }
  async function access(c:PoolClient){
   const a=(await c.query(`select u.id,r.is_owner,u.must_change_password,${effectiveGrants} permissions from welmity_admin.sessions s join welmity_admin.users u on u.id=s.user_id join welmity_admin.roles r on r.id=u.role_id where s.token_hash=$1 and s.expires_at>clock_timestamp() and u.active and not u.qa_account and not r.is_owner`,[sha(token!)])).rows[0];
   if(!a||who&&who!==a.id)throw new PickerBlocked('Sign in again to access messaging.');
   who=a.id;await c.query("select set_config('welmity.register_session',$1,true),set_config('welmity.whatsapp_actor',$2,true)",[sha(token!),who]);
   await resolveAdministrator(c,a);
   if(key==='whatsapp-live-contacts.convert'&&!permitsCommunication(a,'whatsapp-inbox.unsaved'))throw Error();
   if(!permitsCommunication(a,key))throw new PickerBlocked('Template initiation and send permissions are required.');
   if((inbox||key==='whatsapp-live-contacts.convert')&&!(wide?permitsCommunication(a,'whatsapp-inbox.all'):assignedInboxAccess(a)))throw new PickerBlocked('The requested inbox scope is not authorized.');
   profiles=permitsCommunication(a,'whatsapp-live-contacts.profile');
   phones=permitsCommunication(a,'whatsapp-live-contacts.phone');
   startAllowed=permitsCommunication(a,'whatsapp-live-contacts.start')&&permitsCommunication(a,'whatsapp-live-contacts.view')&&permitsCommunication(a,'whatsapp-inbox.all')&&permitsCommunication(a,'whatsapp-inbox.initiate')&&permitsCommunication(a,'whatsapp-inbox.send');
   if(key==='whatsapp-live-contacts.start'&&!startAllowed)throw Error();
   if((inbox||key.startsWith('whatsapp-live-contacts.'))&&!await staffReadReleased(c))throw new PickerBlocked('Staff read access is not released.');
   if(outbound&&(!await released(c)||!permitsCommunication(a,'whatsapp-inbox.send')))throw new PickerBlocked('Staff sending is not released or authorized.');
  }
  if(key==='whatsapp-live-templates.view')return await readCatalogue(token,null,false);
  if(template&&b.phase==='options'){
   if(typeof b.id!=='string'||!uuid(b.id))return out({error:'Select a valid conversation.'},400);
   return await readCatalogue(token,b.id.toLowerCase(),wide);
  }
  if(key==='whatsapp-inbox.unsaved_history')return out({error:'Use the scoped history read.'},400);
  const ctx={id:b.id,revision:b.revision,version:b.version,all:wide,dest:b.dest,attachment:b.attachment,month:b.month,cap:b.cap,daily:b.daily,personal:b.personal,template:b.template,query:b.query,offset:b.offset,...(template||key.startsWith('whatsapp-live-templates.')?catalogueIdentity():{})};
  if(['whatsapp-inbox.unsaved','whatsapp-inbox.status','whatsapp-inbox.archive','whatsapp-inbox.reopen','whatsapp-inbox.recycle','whatsapp-inbox.bin','whatsapp-inbox.restore'].includes(key)){
   const op=key.slice('whatsapp-inbox.'.length),listing=b.list===true;
   if(listing?!['bin','reopen','unsaved'].includes(op):(!uuid(b.id)||!Number.isSafeInteger(b.revision)||b.confirm!==true||['bin','unsaved'].includes(op)||op==='recycle'&&b.confirmation!=='DELETE 1'||op==='restore'&&!uuid(b.bucket)))return out({error:'Invalid conversation action.'},400);
   return out(await transaction(async c=>{
    await c.query('select pg_advisory_xact_lock(28412,0)');await c.query('select pg_advisory_xact_lock(28410,77)');
    await access(c);
    return (await c.query('select welmity_admin.inbox_lifecycle_v1($1,$2,$3,$4,$5,$6,$7,$8) v',[wide,op,listing?null:b.id,listing?null:b.revision,b.status,b.bucket,b.confirmation,b.offset??0])).rows[0].v;
   }));
  }
  const daily=async(extra:object={},operation:CommunicationAction=key)=>transaction(async c=>{await access(c);return (await c.query('select welmity_admin.wa_daily($1,$2) v',[operation,JSON.stringify({...ctx,confirm:b.confirm===true,...extra})])).rows[0].v;});
  if(['whatsapp-inbox.star','whatsapp-inbox.pin','whatsapp-inbox.notifications','whatsapp-inbox.read_status'].includes(key)){
   const kind=b.kind;
   if(!uuid(b.id)||typeof b.enabled!=='boolean'||!['pin','star','mute','sound','browser','read_status'].includes(kind)||key!=='whatsapp-inbox.'+(['mute','sound','browser'].includes(kind)?'notifications':kind)||kind==='star'&&!uuid(b.target)||kind==='read_status'&&!b.enabled)return out({error:'Invalid preference.'},400);
   return out(await transaction(async c=>{await access(c);return (await c.query('select welmity_admin.inbox_personal_v1($1,array[$2::uuid],$3,$4,$5) v',[wide,b.id,kind,kind==='star'?b.target:b.id,b.enabled])).rows[0].v}));
  }
  if(b.directory===true&&(key==='whatsapp-live-contacts.view'||key==='whatsapp-live-contacts.restore')){
   if(b.id!=null||b.confirm===true||!Number.isSafeInteger(b.offset))throw Error();
   return out(await transaction(async c=>{
    await access(c);
    const manage=true; // Mutations recheck their own effective EMS grant.
    const normalize=(value:string)=>value.normalize('NFC').trim().toLowerCase().replace(/[_\s]+/g,' ');
    const term=normalize(b.query??''),inactive=key==='whatsapp-live-contacts.restore';
    const seek=!!term&&(await c.query("select to_regprocedure('welmity_admin.workspace_contacts_v1(boolean,uuid)') is not null ready")).rows[0].ready;
    const edge=b.after??null;
    if(edge!==null&&(!seek||typeof edge!=='string'||!uuid(edge))||seek&&b.offset!==0)throw Error();
    // Never send profile search terms to SQL. The 152 reader already has a
    // bounded metadata window; with the proposal seek directly by recipient ID.
    const rows:{id:string;revision:number;reference:string;category:string;phone_suffix:string;consent_state:string;archived:boolean}[]=seek?
     (await c.query('select welmity_admin.workspace_contacts_v1($1,$2) v',[inactive,edge])).rows[0].v:
     (await c.query('select welmity_admin.wa_daily($1,$2) v',[key,JSON.stringify({offset:b.offset})])).rows[0].v;
    const page=rows.slice(0,term?100:25);
    const details=new Map<string,{cipher:string;fp:string;revision:number}|null>();
    const active=page.filter(row=>!row.archived).map(({id,revision})=>({id,revision}));
    if(profiles&&active.length){
     // Each candidate still passes the installed profile check in this transaction.
     await c.query('savepoint contact_profiles');
     try{
      const result=await c.query(`select item->>'id' as id,welmity_admin.wa_daily('whatsapp-live-contacts.profile',item) as profile
       from jsonb_array_elements($1::jsonb) as inputs(item)`,[JSON.stringify(active)]);
      for(const entry of result.rows)details.set(entry.id,entry.profile);
     }catch(e){
       if(term||!['42501','40001','P0001'].includes((e as {code?:string}).code??''))throw e;
      await c.query('rollback to savepoint contact_profiles');
      details.clear();
      await access(c);
     }
     await c.query('release savepoint contact_profiles');
    }
    const numbers=await directoryNumbers(c,page,inactive);
    const items=[];
    let examined=0;
    for(const row of page){
     examined++;
     const p=details.get(row.id);
     let fields:ReturnType<typeof openCustomerProfile>|undefined;
     if(p)try{fields=openCustomerProfile(row.id,p.cipher,p.fp)}catch{/* Do not offer to replace an unreadable profile. */}
     const phone=numbers.get(row.id)??'•••• '+row.phone_suffix;
     if(term&&![row.reference,phone,row.category,row.consent_state,fields?.displayName,fields?.country,fields?.organization,fields?.language].some(value=>value&&normalize(value).includes(term)))continue;
     items.push({id:row.id,revision:row.revision,category:row.category,archived:row.archived,phone,consent:row.consent_state,name:fields?.displayName??'',country:fields?.country,fields,profileReady:p===null||!!fields,profileRevision:p?.revision??null});
     if(items.length===25)break;
    }
    const more=rows.length>examined;
    const next=more?(seek?{offset:0,after:page[examined-1].id}:{offset:b.offset+examined}):undefined;
    const env=environmentStatus();
    const start=startAllowed&&!!env.provider&&env.gates.template&&await released(c)&&(await c.query("select to_regprocedure('welmity_admin.contact_start_v1(uuid,integer)') is not null ready")).rows[0].ready===true;
    return {items,more,next,examined,manage,start,metrics:{total:items.length,active:items.filter(x=>!x.archived).length,granted:items.filter(x=>x.consent==='granted').length}};
   }));
  }
  if(key==='whatsapp-operations.resume'){
   const env=environmentStatus();if(!env.provider||!env.gates.outbound||b.confirm!==true)throw Error();
  }
  if(key==='whatsapp-live-contacts.start'){
   const env=environmentStatus();
   if(!env.provider||!env.gates.template||b.confirm!==true||!uuid(b.id)||!Number.isSafeInteger(b.revision))throw Error();
   const conversationId=await transaction(async c=>{
    await access(c);
    const cid=(await c.query('select welmity_admin.contact_start_v1($1,$2) as id',[b.id,b.revision])).rows[0]?.id;
    if(!uuid(cid))throw Error();
    return cid;
   });
   return out({ok:true,conversationId});
  }
  if(key==='whatsapp-live-contacts.convert'){
   const phone=typeof b.phone==='string'?b.phone.trim():'';
   if(!uuid(b.unknownId)||!uuid(b.conversationId)||!Number.isSafeInteger(b.unknownRevision)||b.confirm!==true||!['patient','partner','general'].includes(String(b.category))||!/^\+[1-9]\d{6,14}$/.test(phone))throw Error();
   return out(await transaction(async c=>{
    await c.query('select pg_advisory_xact_lock(28412,0)');
    await c.query('select pg_advisory_xact_lock(28410,77)');
    await access(c);
    const converted=(await c.query(
     'select welmity_admin.whatsapp_live_convert_unknown_staff($1,$2,$3,$4,$5,$6,$7) as v',
     [b.unknownId,b.unknownRevision,b.category,liveRecipientKeyFingerprint(),livePhoneDigest(phone),b.conversationId,wide]
    )).rows[0]?.v;
    // An identity mismatch must throw before commit. Never return the encrypted row.
    if(!uuid(converted?.recipient_id)||verifiedNumber(converted)!==phone)throw Error();
    return {ok:true,recipientId:converted.recipient_id,consentState:'not_recorded'};
   }));
  }
  if(key==='whatsapp-live-contacts.profile'){
   if(!uuid(b.id)||!Number.isSafeInteger(b.revision))throw Error();
   return out(await transaction(async c=>{
    await access(c);
    const id=b.id.toLowerCase(),v=(await c.query("select welmity_admin.wa_daily('whatsapp-live-contacts.profile',$1) v",[JSON.stringify({id,revision:b.revision})])).rows[0].v;
    const phone=(await directoryNumbers(c,[{id,revision:b.revision}],false)).get(id);
    return {id,phone,revision:v?.revision??null,fields:v?openCustomerProfile(id,v.cipher,v.fp):null};
   }));
  }
  if(key==='whatsapp-live-contacts.edit'){
   if(!uuid(b.id)||b.confirm!==true||!(b.profileRevision===null||Number.isInteger(b.profileRevision)))throw Error();
   const v=sealCustomerProfile(b.id.toLowerCase(),b.fields);
   return out(await daily({cipher:v.ciphertext,fp:v.keyFingerprint,profileRevision:b.profileRevision}));
  }
  if(key==='whatsapp-live-templates.author'||key==='whatsapp-live-templates.submit'){
   if(key==='whatsapp-live-templates.author'&&b.action==='list')return out((await daily()).filter((d:{form:unknown})=>fixedUtility(d.form)));
   if(key==='whatsapp-live-templates.author'?b.action!=='save'||!fixedUtility(b.form):b.action!=='submit'||b.confirm!==true)throw Error();
   const saved=await changeDraft(async c=>{await access(c);return who;},b,true);
   if(b.action==='submit')return out({ok:true});
   // The installed writer acknowledges inserts without returning a revision.
   if(b.id===undefined&&!saved?.id)return out({ok:true,reopen:true});
   if(!saved||!uuid(saved.id)||!Number.isSafeInteger(saved.revision))throw Error();
   return out({ok:true,draft:{id:saved.id,revision:saved.revision,form:b.form,state:'draft',outcome:'saved',sid:null,provider:null,reason:null,created:saved.created??'',updated:saved.updated??''}});
  }
  if(key==='whatsapp-live-templates.enable'||key==='whatsapp-live-templates.disable'){
   if(b.confirm!==true)throw Error();
   const row=(await daily({},'whatsapp-live-templates.view')).find((x:Record<string,unknown>)=>x.id===b.id&&x.revision===b.revision&&x.version===b.version);
   if(!row||!choice(row))throw Error();
   if(key==='whatsapp-live-templates.enable')await confirmProvider(row);
   return out(await daily());
  }
  const media=key==='whatsapp-inbox.attach';
  const mediaGate=()=>{const e=environmentStatus();if(!e.provider||!e.driveConfigured||!e.gates.outboundMedia||process.env.WELMITY_WHATSAPP_STAFF_SEND_ENABLED!=='true')throw Error();};
  if(upload){
   if(!media||!r.body||r.headers.has('content-encoding')||!uuid(b.id))throw Error();
   mediaGate();await transaction(access);
   const bytes=await boundedBytes(new Response(r.body,{headers:r.headers}),outboundLimit(mime));
   if(!validOutboundBytes(mime,bytes))throw Error();
   const request=randomUUID(),lease=randomUUID();
   const stage=(phase:string,extra:object={})=>transaction(async c=>{
    await access(c);mediaGate();return (await c.query('select welmity_admin.wa_daily_message($1,$2,$3) v',[key,phase,JSON.stringify({...ctx,request,lease,...extra})])).rows[0].v;
   });
   const row=await stage('upload',{mime,size:bytes.length,sha:digestBytes(bytes)});
   try{await storeOutboundAttachment({...row,occurred_at:new Date(row.occurred_at)},bytes,v=>stage('store',v));}
   catch{await stage('failed');throw Error();}
   await stage('ready');return out({request});
  }
  if(key==='whatsapp-inbox.download'){
   if(!attachmentsEnabled())throw Error();const [row]=await daily();const bytes=await readAttachment(row);const [again]=await daily();
   if(!again||again.id!==row.id||again.cipher_sha!==row.cipher_sha)throw Error();
   return new NextResponse(new Uint8Array(bytes),{headers:{'Cache-Control':'private, no-store','Content-Disposition':'attachment','Content-Type':'application/octet-stream','X-Content-Type-Options':'nosniff'}});
  }
  if(key==='whatsapp-inbox.media'&&!attachmentsEnabled())throw Error();
  if(key==='whatsapp-live-contacts.enroll'){
   const phone=String(b.phone).trim();if(!['patient','partner','general'].includes(b.category))throw Error();
   return out(await daily({category:b.category,reference:'WA-LIVE-'+randomBytes(6).toString('hex').toUpperCase(),cipher:sealLivePhone(phone),digest:livePhoneDigest(phone),suffix:phone.slice(-4),fp:liveRecipientKeyFingerprint()}));
  }
  if(['whatsapp-live-contacts.withdraw','whatsapp-live-contacts.grant','whatsapp-live-contacts.decline','whatsapp-live-contacts.reinstate'].includes(key)){
   if(b.confirm!==true)throw Error();
   if(!uuid(b.id)||!Number.isInteger(b.revision)||typeof b.evidence!=='string'||!/^[-a-zA-Z0-9_.:/]{3,100}$/.test(b.evidence)||!['direct_whatsapp_opt_in','web_form_opt_in','written_consent','partner_business_contact'].includes(b.source)||!/^\d{4}-\d\d-\d\d$/.test(b.date)||b.date<'1970-01-01'||new Date(b.date).toISOString().slice(0,10)!==b.date)throw Error();
   return out(await daily({source:b.source,date:b.date,evidence:sealContactField('consent/'+b.id.toLowerCase()+'/'+(b.revision+1),b.evidence)}));
  }
  if(!template&&!media&&!forwarding&&key!=='whatsapp-inbox.reply')return out(await daily());
  const dispatchKey=forwarding?'whatsapp-inbox.reply':key;
  if(forwarding)Object.assign(ctx,{source:b.source,message:b.message});
  const mediaProof=media?newMediaProof():undefined;
  const send=b.phase==='send',request=send||media?b.request:randomUUID(),expires=send?b.expires:Date.now()+300000;
  if(!uuid(request)||!Number.isSafeInteger(expires)||!uuid(b.id)||(!send&&b.phase!=='review')||send&&b.confirm!==true)throw Error();
  const secret=randomBytes(32).toString('hex'),settlement=createHash('sha256').update(secret).digest('hex');
  const proof=newDispatchCorrelation();correlatedStatusUrl(request,proof.value);
  const prepare=async(c:PoolClient,phase:'review'|'reserve'|'handoff',sealed?:{ciphertext:string;fingerprint:string})=>{
   await access(c);const env=environmentStatus();if(process.env.WELMITY_WHATSAPP_STAFF_SEND_ENABLED!=='true'||!env.provider||!env.gates[template?'template':'freeform'])throw Error();
   if(media)mediaGate();
   const source:Stored|undefined=forwarding?(await c.query('select welmity_admin.forward_source_v1($1,$2,$3,$4) v',[wide,b.source,b.message,b.id])).rows[0].v:undefined;
   if(forwarding&&!source)throw Error();
   const row=(await c.query('select welmity_admin.wa_daily_message($1,$2,$3) v',[dispatchKey,phase,JSON.stringify({...ctx,request,settlement,proof:mediaProof?.digest,digest:proof.digest,cipher:sealed?.ciphertext,fp:sealed?.fingerprint})])).rows[0].v;
   const item=template&&row.template?.enabled===true?choice(row.template):null,payload=item?personalize(item.body,item.fields,b.values):null;
   if(template&&(!item||!payload))throw new PickerBlocked('The approved template is unavailable.');
   const text=source?openInboxText(source.direction==='inbound'?source.provider_message_sid:source.dispatch_request_id,source.body_ciphertext,source.key_fingerprint,source.direction):template?payload?.rendered:media?`Attachment: ${row.mime} · ${row.size} bytes`:b.text;
   if(typeof text!=='string'||!text.trim()||text.length>1600||!process.env.WELMITY_WHATSAPP_INBOX_KEY||expires>Date.now()+300000)throw Error();
   const ticket=createHmac('sha256',process.env.WELMITY_WHATSAPP_INBOX_KEY!).update(JSON.stringify(['staff/v1',who,key,request,expires,ctx,row,text,payload,process.env.WELMITY_WHATSAPP_FROM])).digest('hex');
   if(send&&(ticket!==b.ticket||Date.now()>expires))throw Error();
   return {row,text,ticket,phone:verifiedNumber(row),payload};
  };
  const review=await transaction(c=>prepare(c,'review'));
  if(!send)return out({request,expires,ticket:review.ticket,text:review.text,price:review.row.price});
  if(template)await confirmProvider(review.row.template);
  const checked=Date.now();await transaction(c=>prepare(c,'reserve',sealInboxText(request,review.text,'outbound')));
  let started=false,rejected=false,rejection:string|undefined,result:{messageSid:string;status:string}|null=null;
  try{
   const handoff=await transaction(async c=>{const v=await prepare(c,'handoff');if(Date.now()-checked>15000)throw Error();started=true;
    const pending=template?sendLiveOperationalTemplate(v.phone,v.row.template.sid,request,proof.value,v.payload!.variables):sendLiveFreeform(v.phone,media?'':v.text,v.row.inbound,request,proof.value,mediaProof?{mime:v.row.mime,proof:mediaProof.value}:undefined);
    void pending.catch(()=>{});return {pending};});result=await handoff.pending;
  }catch(e){if(media&&e instanceof DefiniteMediaRejection)rejection=e.reason;rejected=!!rejection||e instanceof TemplateRejection;}
  return out(await transaction(async c=>{await c.query("select set_config('welmity.whatsapp_actor',$1,true)",[who]);return (await c.query("select welmity_admin.wa_daily_message($1,'settle',$2) v",[dispatchKey,JSON.stringify({request,secret,rejection,digest:proof.digest,blocked:!started||rejected,sid:result?.messageSid,status:result?.status})])).rows[0].v;}));
 }catch(e){if(['42883','42P01','42703'].includes((e as {code?:string})?.code??''))return out({error:'WhatsApp operational proposal unavailable.'},503);return out({error:'Action unavailable or access changed. Check any pending submission before retrying.'},409);}
}
