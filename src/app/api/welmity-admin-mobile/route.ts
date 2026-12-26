import {adminMaintenanceEnabled,adminMaintenanceResponse} from '../../../lib/admin/maintenance';
import {NextRequest,NextResponse} from 'next/server';
import {mfaSessionToken} from '../../../lib/admin/mfa-policy';
import {randomUUID} from 'node:crypto';
import type {PoolClient} from 'pg';
import {adminOrigin,authTransaction as transaction} from '../../../lib/admin/db';
import {sha,verifyPassword} from '../../../lib/admin/security';
import {makeOtp,validOtp,validChallenge,sameDigest} from '../../../lib/admin/email-otp';
import {mobileVerificationEnabled,eligibleMobile,mobileOtpDigest} from '../../../lib/admin/mobile-otp';
import {sendWhatsAppTemplateOtp} from '../../../lib/server/whatsapp-messaging';
export const runtime='nodejs'; export const dynamic='force-dynamic';
const S='welmity_admin.';
const out=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'no-store, private','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Vary':'Cookie'}});
class RequestError extends Error {constructor(readonly status:number,message:string){super(message)}}
function fail(status:number,message:string):never{throw new RequestError(status,message)}
function assertEnabled(){if(!mobileVerificationEnabled(process.env.NODE_ENV,adminOrigin().origin,process.env.WELMITY_ADMIN_MOBILE_VERIFICATION_ENABLED,process.env.WELMITY_WHATSAPP_ENABLED))fail(404,'Mobile verification disabled.')}
function sessionHash(r:NextRequest){const t=r.cookies.get('welmity_admin_session')?.value;if(!t||(!/^[\w-]{43}$/.test(t)&&!mfaSessionToken(t,process.env)))fail(401,'Sign in first.');return sha(t)}
type User={id:string;mobile_e164:string;is_owner:boolean;password_hash:string;mobile_verified_at:string|null;must_change_password:boolean};
async function user(c:PoolClient,session:string):Promise<User>{const u=(await c.query<User>(`select u.id,u.mobile_e164,u.password_hash,u.mobile_verified_at,u.must_change_password,r.is_owner from ${S}sessions s join ${S}users u on u.id=s.user_id join ${S}roles r on r.id=u.role_id where s.token_hash=$1 and s.expires_at>now() and u.active`,[session])).rows[0];if(!u)fail(401,'Sign in first.');if(u.must_change_password)fail(403,'Change your temporary password first.');if(!eligibleMobile(u.mobile_e164,process.env.WELMITY_ADMIN_MOBILE_TEST_RECIPIENT,u.is_owner))fail(403,'This account is not eligible for this verification mode.');return u}
async function lock(c:PoolClient){await c.query('select pg_advisory_xact_lock(784392613)')}
async function audit(c:PoolClient,id:string,action:string,target:string){await c.query(`insert into ${S}audit(actor_id,action,module,target) values($1,$2,'users',$3)`,[id,action,target])}
async function reserve(id:string,operation:'request'|'check'){
 return transaction(async c=>{let allowed=true;for(const [bucket,max] of [[`admin-mobile:${operation}:global`,operation==='request'?30:200],[`admin-mobile:${operation}:${id}`,operation==='request'?5:25]] as const){const r=await c.query(`insert into ${S}login_limits as lim(bucket,attempts,expires_at) values($1,1,now()+interval '15 minutes') on conflict(bucket) do update set attempts=case when lim.expires_at<=now() then 1 else least(lim.attempts+1,100000) end,expires_at=case when lim.expires_at<=now() then excluded.expires_at else lim.expires_at end returning attempts`,[bucket]);if(r.rows[0].attempts>max)allowed=false;}return allowed});
}
function error(e:unknown){if(e instanceof RequestError)return out({error:e.message},e.status);console.error('Welmity admin mobile verification request failed');return out({error:'Mobile verification unavailable.'},503)}
export async function GET(r:NextRequest){
 if(adminMaintenanceEnabled())return adminMaintenanceResponse();
try{assertEnabled();const s=sessionHash(r);const u=await transaction(c=>user(c,s));return out({mobile_e164:u.mobile_e164,verified:!!u.mobile_verified_at})}catch(e){return error(e)}}
export async function POST(r:NextRequest){
 if(adminMaintenanceEnabled())return adminMaintenanceResponse();
try{
 assertEnabled();const s=sessionHash(r);if(r.headers.get('origin')!==adminOrigin().origin)fail(403,'Invalid request origin.');if(!r.headers.get('content-type')?.startsWith('application/json'))fail(415,'JSON required.');
 const raw=await r.text();if(raw.length>2000)fail(413,'Request too large.');let b:Record<string,unknown>;try{const v:unknown=JSON.parse(raw);if(!v||typeof v!=='object'||Array.isArray(v))throw Error();b=v as Record<string,unknown>}catch{fail(400,'Invalid request.')}
 const pepper=process.env.WELMITY_ADMIN_OTP_PEPPER??'';
 const account=await transaction(c=>user(c,s));
 if(b.action==='request'){
  if(b.consent!==true)fail(400,'Confirm you want to receive a WhatsApp verification code.');
  const password=b.password;if(typeof password!=='string'||Buffer.byteLength(password)>256)fail(400,'Enter your current password.');
  if(!await reserve(account.id,'request'))fail(429,'Too many requests. Try again later.');
  const challenge=randomUUID(),code=makeOtp();
  const target=await transaction(async c=>{await lock(c);const u=await user(c,s);if(!await verifyPassword(password,u.password_hash))fail(403,'Incorrect current password.');
   const existing=(await c.query(`select requested_at>now()-interval '60 seconds' as cooling from ${S}admin_mobile_challenges where user_id=$1`,[u.id])).rows[0];if(existing?.cooling)fail(429,'Wait 60 seconds before requesting a new code.');
   const hash=mobileOtpDigest(pepper,challenge,u.id,s,u.mobile_e164,code);
   await c.query(`insert into ${S}admin_mobile_challenges(user_id,id,session_hash,mobile_e164,code_hash,status,expires_at) values($1,$2,$3,$4,$5,'pending',now()+interval '5 minutes') on conflict(user_id) do update set id=excluded.id,session_hash=excluded.session_hash,mobile_e164=excluded.mobile_e164,provider_message_sid=null,code_hash=excluded.code_hash,status='pending',attempts=0,requested_at=now(),expires_at=excluded.expires_at`,[u.id,challenge,s,u.mobile_e164,hash]);
   await audit(c,u.id,'mobile_otp_requested',challenge);return {id:u.id,mobile_e164:u.mobile_e164};});
  let providerSid:string|null=null;
  try{providerSid=(await sendWhatsAppTemplateOtp(target.mobile_e164,code)).messageSid;}catch{/* No provider response or secret in logs. */}
  const accepted=providerSid!==null;
  const final=await transaction(async c=>{await lock(c);const result=await c.query(`update ${S}admin_mobile_challenges set status=$3,provider_message_sid=$4,code_hash=case when $3='accepted' then code_hash else null end where user_id=$1 and id=$2 and status='pending' returning id`,[target.id,challenge,accepted?'accepted':'failed',providerSid]);if(!result.rowCount)return false;await audit(c,target.id,accepted?'mobile_otp_provider_accepted':'mobile_otp_delivery_failed',challenge);return accepted;});
  if(!final)fail(503,'Code delivery unavailable. Request a new code later.');
  return out({challenge,message:'Check WhatsApp for your verification code. It expires five minutes after request.'});
 }
 if(b.action==='check'){
  const challenge=b.challenge,code=b.code;if(!validChallenge(challenge)||!validOtp(code))fail(400,'Enter a valid six-digit code.');if(!await reserve(account.id,'check'))fail(429,'Too many attempts. Try again later.');
  const verified=await transaction(async c=>{await lock(c);const u=await user(c,s);const row=(await c.query<{code_hash:string;attempts:number}>(`select code_hash,attempts from ${S}admin_mobile_challenges where user_id=$1 and id=$2 and session_hash=$3 and mobile_e164=$4 and status='accepted' and expires_at>now() and attempts<5 for update`,[u.id,challenge,s,u.mobile_e164])).rows[0];if(!row)return false;
   const expected=mobileOtpDigest(pepper,challenge,u.id,s,u.mobile_e164,code);if(!sameDigest(row.code_hash,expected)){await c.query(`update ${S}admin_mobile_challenges set attempts=attempts+1,status=case when attempts+1>=5 then 'exhausted' else status end,code_hash=case when attempts+1>=5 then null else code_hash end where user_id=$1 and id=$2`,[u.id,challenge]);if(row.attempts===4)await audit(c,u.id,'mobile_otp_attempts_exhausted',challenge);return false;}
   await c.query(`update ${S}admin_mobile_challenges set status='consumed',code_hash=null where user_id=$1 and id=$2`,[u.id,challenge]);
   await c.query(`update ${S}users set mobile_verified_at=now() where id=$1 and mobile_e164=$2`,[u.id,u.mobile_e164]);
   await audit(c,u.id,'mobile_ownership_verified',challenge);return true;});
  if(!verified)fail(401,'Invalid, expired or already used code.');return out({ok:true,verified:true,message:'Mobile ownership verified.'});
 }
 fail(400,'Unknown operation.');
 }catch(e){return error(e)}}
