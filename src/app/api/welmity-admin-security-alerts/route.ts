import {requireSecurity} from '../../../lib/admin/security-centre';
import {adminMaintenanceEnabled,adminMaintenanceResponse} from '../../../lib/admin/maintenance';
import {NextRequest,NextResponse} from 'next/server';
import type {PoolClient} from 'pg';
import {authTransaction as transaction,adminOrigin} from '../../../lib/admin/db';
import {sha} from '../../../lib/admin/security';
import {mfaEligible,mfaSessionToken} from '../../../lib/admin/mfa-policy';
import {mfaLock} from '../../../lib/admin/mfa-enforcement';
import {noticeEnabled,buildSecurityNotice,alertCentreEnabled,alertDeliveryRequested,dailyManualAlertLimit,extraSecurityKinds,isExtraSecurityEvent,validAlertId,type ExtraSecurityEvent} from '../../../lib/admin/security-notice';
import {sendSecurityNotice} from '../../../lib/server/messaging';
export const runtime='nodejs';export const dynamic='force-dynamic';
const S='welmity_admin.';
const out=(v:unknown,status=200)=>NextResponse.json(v,{status,headers:{'Cache-Control':'no-store, private','Vary':'Cookie','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer'}});
class Denied extends Error{constructor(readonly status:number,message:string){super(message)}}
function fail(status:number,message:string):never{throw new Denied(status,message);}
function error(e:unknown){if(e instanceof Denied)return out({error:e.message},e.status);console.error('Welmity security alert centre unavailable');return out({error:'Security alert centre unavailable.'},503);}
async function account(c:PoolClient,r:NextRequest){
 await requireSecurity(c,r,'security/alerts',fail);
 
 const t=r.cookies.get('welmity_admin_session')?.value;if(!mfaSessionToken(t,process.env))fail(401,'Sign in with MFA first.');
 const row=(await c.query<{id:string;email:string;verified:boolean;is_owner:boolean}>(`select u.id,u.email,u.email_verified_at is not null as verified,r.is_owner from ${S}sessions s join ${S}users u on u.id=s.user_id join ${S}roles r on r.id=u.role_id join ${S}admin_mfa_active a on a.user_id=u.id where s.token_hash=$1 and s.expires_at>clock_timestamp() and u.active and not u.must_change_password for update of u,r,a`,[sha(t)])).rows[0];
 if(!row||!mfaEligible(process.env,row.email,row.verified,row.is_owner))fail(403,'Account not eligible.');return row;
}
function live(u:{email:string;verified:boolean;is_owner:boolean}){return alertDeliveryRequested(process.env)&&noticeEnabled(process.env,u.email,u.verified,u.is_owner);}
async function optedIn(c:PoolClient,user:string){return (await c.query<{manual_email_enabled:boolean}>(`select manual_email_enabled from ${S}admin_alert_preferences where user_id=$1`,[user])).rows[0]?.manual_email_enabled===true;}
async function used(c:PoolClient,user:string){return (await c.query<{n:number}>(`select count(*)::int as n from ${S}admin_alert_deliveries where user_id=$1 and claimed_at>clock_timestamp()-interval '24 hours'`,[user])).rows[0].n;}
async function ownEvent(c:PoolClient,user:string,id:string){return (await c.query<{id:string;action:ExtraSecurityEvent;created_at:Date}>(`select id,action,created_at from ${S}admin_alert_event_scope where recipient_id=$1::text and id=$2 and action=any($3::text[]) and created_at>clock_timestamp()-interval '24 hours'`,[user,id,extraSecurityKinds])).rows[0];}
export async function GET(r:NextRequest){
 if(adminMaintenanceEnabled())return adminMaintenanceResponse();
try{return out(await transaction(async c=>{await mfaLock(c);const u=await account(c,r);
 if(r.nextUrl.searchParams.get('view')==='count')return (await c.query(`select count(*)::int as count from welmity_admin.admin_alert_event_scope where recipient_id=$1::text and action=any($2::text[]) and created_at>clock_timestamp()-interval '24 hours'`,[u.id,extraSecurityKinds])).rows[0];
 const events=(await c.query(`select a.id,a.action,a.created_at,d.status,d.claimed_at,d.finished_at from ${S}admin_alert_event_scope a left join ${S}admin_alert_deliveries d on d.event_id=a.id and d.user_id::text=a.recipient_id where a.recipient_id=$1::text and a.action=any($2::text[]) and a.created_at>clock_timestamp()-interval '24 hours' order by a.created_at desc limit 100`,[u.id,extraSecurityKinds])).rows;
 const history=(await c.query(`select d.event_id,a.action,a.created_at,d.status,d.claimed_at,d.finished_at from ${S}admin_alert_deliveries d join ${S}admin_alert_event_scope a on a.id=d.event_id and a.recipient_id=d.user_id::text where d.user_id=$1 order by d.claimed_at desc limit 100`,[u.id])).rows;
 const legacy=(await c.query(`select target as event_id,min(created_at) as created_at,max(created_at) as last_at,case when bool_or(action='security_notice_provider_accepted') then 'provider_accepted' when bool_or(action='security_notice_unknown') then 'unknown' when bool_or(action='security_notice_claimed') then 'claimed' else 'prepared' end as status from ${S}audit where actor_id=$1 and module='users' and action=any($2::text[]) and target ~ '^[a-f0-9-]{36}$' group by target order by max(created_at) desc limit 100`,[u.id,['security_notice_prepared','security_notice_claimed','security_notice_provider_accepted','security_notice_unknown']])).rows;
 const holds=u.is_owner?(await c.query("select id,created_at,target from welmity_admin.audit where module='whatsapp-campaigns' and action='authorization_hold' order by created_at desc,id desc limit 100")).rows:[];
  return {holds,events,history,legacy,manualEmailEnabled:await optedIn(c,u.id),liveDeliveryEnabled:live(u),remaining:Math.max(0,dailyManualAlertLimit-await used(c,u.id)),limit:dailyManualAlertLimit};}));}catch(e){return error(e)}}
export async function POST(r:NextRequest){
 if(adminMaintenanceEnabled())return adminMaintenanceResponse();
try{if(r.headers.get('origin')!==adminOrigin().origin)fail(403,'Invalid request origin.');if(!r.headers.get('content-type')?.startsWith('application/json'))fail(415,'JSON required.');const raw=await r.text();if(raw.length>1000)fail(413,'Request too large.');let b:Record<string,unknown>;try{const v=JSON.parse(raw);if(!v||typeof v!=='object'||Array.isArray(v))throw Error();b=v;}catch{fail(400,'Invalid request.');}
 if(b.action==='preferences'){const enabled=b.enabled;if(typeof enabled!=='boolean'||b.confirm!==true)fail(400,'Confirm your preference.');await transaction(async c=>{await mfaLock(c);const u=await account(c,r);await c.query(`insert into ${S}admin_alert_preferences(user_id,manual_email_enabled) values($1,$2) on conflict(user_id) do update set manual_email_enabled=excluded.manual_email_enabled,updated_at=clock_timestamp()`,[u.id,enabled]);});return out({ok:true});}
 const id=b.eventId;if(!validAlertId(id))fail(400,'Choose a valid event.');
 if(b.action==='preview'){return out(await transaction(async c=>{await mfaLock(c);const u=await account(c,r);const e=await ownEvent(c,u.id,id);if(!e||!isExtraSecurityEvent(e.action))fail(404,'Event unavailable.');const v=buildSecurityNotice(e.action,e.created_at.toISOString(),e.id);return {subject:v.subject,text:v.textbody};}));}
 if(b.action!=='send'||b.confirm!==true)fail(400,'Explicit email confirmation required.');
 // Claims are serialized with authentication writers. Commit before contacting the provider.
 const claim=await transaction(async c=>{await mfaLock(c);const u=await account(c,r);if(!live(u)||!await optedIn(c,u.id))fail(403,'Live delivery is disabled or not opted in.');const e=await ownEvent(c,u.id,id);if(!e||!isExtraSecurityEvent(e.action))fail(404,'Event unavailable.');if(await used(c,u.id)>=dailyManualAlertLimit)fail(429,'Manual security email limit reached for the last 24 hours.');const added=await c.query(`insert into ${S}admin_alert_deliveries(event_id,user_id) values($1,$2) on conflict(event_id) do nothing returning event_id`,[id,u.id]);if(!added.rowCount)fail(409,'An email attempt has already been recorded for this event.');return {user:u.id,email:u.email,kind:e.action,at:e.created_at.toISOString()};});
 let status:'provider_accepted'|'unknown'|'cancelled'='unknown';
 try{
  // Recheck current session and preference immediately before the single provider call.
  const allowed=await transaction(async c=>{await mfaLock(c);const u=await account(c,r);return u.id===claim.user&&u.email===claim.email&&live(u)&&await optedIn(c,u.id);}).catch(()=>false);
  if(!allowed)status='cancelled';else{await sendSecurityNotice(claim.email,claim.kind,claim.at,id);status='provider_accepted';}
 }catch{/* Provider outcome may be ambiguous. Do not retry. */}
 let recorded=false;try{recorded=!!(await transaction(async c=>c.query(`update ${S}admin_alert_deliveries set status=$3,finished_at=clock_timestamp() where event_id=$1 and user_id=$2 and status='claimed'`,[id,claim.user,status]))).rowCount;}catch{/* Claim remains and blocks duplicate delivery. */}
 return out({ok:true,status:recorded?status:'claimed'});
 }catch(e){return error(e)}}
