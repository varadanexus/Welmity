import {adminMaintenanceEnabled,adminMaintenanceResponse} from '../../../lib/admin/maintenance';
import {NextRequest,NextResponse} from 'next/server';
import {mfaSessionToken} from '../../../lib/admin/mfa-policy';
import {randomUUID} from 'node:crypto';
import type {PoolClient} from 'pg';
import {adminOrigin,authTransaction as transaction} from '../../../lib/admin/db';
import {sha,verifyPassword} from '../../../lib/admin/security';
import {verificationMode,eligibleEmail,makeOtp,validOtp,validChallenge,otpDigest,sameDigest,type OtpMode} from '../../../lib/admin/email-otp';
import {sendEmailOtp} from '../../../lib/server/messaging';
export const runtime='nodejs'; export const dynamic='force-dynamic';
const S='welmity_admin.';
const out=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'no-store, private','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Vary':'Cookie'}});
class RequestError extends Error {constructor(readonly status:number,message:string){super(message)}}
function fail(status:number,message:string):never{throw new RequestError(status,message)}
function mode():OtpMode{const m=verificationMode(process.env.NODE_ENV,adminOrigin().origin,process.env.WELMITY_ADMIN_EMAIL_SIMULATION,process.env.WELMITY_ADMIN_EMAIL_VERIFICATION_ENABLED,process.env.WELMITY_EMAIL_ENABLED);if(!m)fail(404,'Email verification disabled.');return m}
function sessionHash(r:NextRequest){const t=r.cookies.get('welmity_admin_session')?.value;if(!t||(!/^[\w-]{43}$/.test(t)&&!mfaSessionToken(t,process.env)))fail(401,'Sign in first.');return sha(t)}
type User={id:string;email:string;is_owner:boolean;password_hash:string;email_verified_at:string|null;must_change_password:boolean};
async function user(c:PoolClient,session:string,m:OtpMode):Promise<User>{const u=(await c.query<User>(`select u.id,u.email,u.password_hash,u.email_verified_at,u.must_change_password,r.is_owner from ${S}sessions s join ${S}users u on u.id=s.user_id join ${S}roles r on r.id=u.role_id where s.token_hash=$1 and s.expires_at>now() and u.active`,[session])).rows[0];if(!u)fail(401,'Sign in first.');if(u.must_change_password)fail(403,'Change your temporary password first.');if(!eligibleEmail(m,u.email,u.is_owner))fail(403,'This account is not eligible for this verification mode.');return u}
async function lock(c:PoolClient){await c.query('select pg_advisory_xact_lock(784392613)')}
async function audit(c:PoolClient,id:string,action:string,target:string){await c.query(`insert into ${S}audit(actor_id,action,module,target) values($1,$2,'users',$3)`,[id,action,target])}
async function reserve(id:string,operation:'request'|'check'){
 return transaction(async c=>{let allowed=true;for(const [bucket,max] of [[`admin-email:${operation}:global`,operation==='request'?30:200],[`admin-email:${operation}:${id}`,operation==='request'?5:25]] as const){const r=await c.query(`insert into ${S}login_limits as lim(bucket,attempts,expires_at) values($1,1,now()+interval '15 minutes') on conflict(bucket) do update set attempts=case when lim.expires_at<=now() then 1 else least(lim.attempts+1,100000) end,expires_at=case when lim.expires_at<=now() then excluded.expires_at else lim.expires_at end returning attempts`,[bucket]);if(r.rows[0].attempts>max)allowed=false;}return allowed});
}
function error(e:unknown){if(e instanceof RequestError)return out({error:e.message},e.status);console.error('Welmity admin email verification request failed');return out({error:'Email verification unavailable.'},503)}
export async function GET(r:NextRequest){
 if(adminMaintenanceEnabled())return adminMaintenanceResponse();
try{const m=mode(),s=sessionHash(r);const u=await transaction(c=>user(c,s,m));return out({mode:m,email:u.email,verified:m==='live'&&!!u.email_verified_at})}catch(e){return error(e)}}
export async function POST(r:NextRequest){
 if(adminMaintenanceEnabled())return adminMaintenanceResponse();
try{
 const m=mode(),s=sessionHash(r);if(r.headers.get('origin')!==adminOrigin().origin)fail(403,'Invalid request origin.');if(!r.headers.get('content-type')?.startsWith('application/json'))fail(415,'JSON required.');
 const raw=await r.text();if(raw.length>2000)fail(413,'Request too large.');let b:Record<string,unknown>;try{const v:unknown=JSON.parse(raw);if(!v||typeof v!=='object'||Array.isArray(v))throw Error();b=v as Record<string,unknown>}catch{fail(400,'Invalid request.')}
 const pepper=process.env.WELMITY_ADMIN_OTP_PEPPER??'';
 const account=await transaction(c=>user(c,s,m));
 if(b.action==='request'){
  const password=b.password;if(typeof password!=='string'||Buffer.byteLength(password)>256)fail(400,'Enter your current password.');
  if(!await reserve(account.id,'request'))fail(429,'Too many requests. Try again later.');
  const challenge=randomUUID(),code=makeOtp();
  const target=await transaction(async c=>{await lock(c);const u=await user(c,s,m);if(!await verifyPassword(password,u.password_hash))fail(403,'Incorrect current password.');
   const existing=(await c.query(`select requested_at>now()-interval '60 seconds' as cooling from ${S}admin_email_challenges where user_id=$1`,[u.id])).rows[0];if(existing?.cooling)fail(429,'Wait 60 seconds before requesting a new code.');
   const hash=otpDigest(pepper,m,challenge,u.id,s,u.email,code);
   await c.query(`insert into ${S}admin_email_challenges(user_id,id,session_hash,email,mode,code_hash,status,expires_at) values($1,$2,$3,$4,$5,$6,'pending',now()+interval '5 minutes') on conflict(user_id) do update set id=excluded.id,session_hash=excluded.session_hash,email=excluded.email,mode=excluded.mode,code_hash=excluded.code_hash,status='pending',attempts=0,requested_at=now(),expires_at=excluded.expires_at`,[u.id,challenge,s,u.email,m,hash]);
   await audit(c,u.id,'email_otp_requested',challenge);return {id:u.id,email:u.email};});
  let accepted=false;
  try{if(m==='live')await sendEmailOtp(target.email,code);accepted=true;}catch{/* No provider response or secret in logs. */}
  const final=await transaction(async c=>{await lock(c);const result=await c.query(`update ${S}admin_email_challenges set status=$3,code_hash=case when $3='accepted' then code_hash else null end where user_id=$1 and id=$2 and status='pending' returning id`,[target.id,challenge,accepted?'accepted':'failed']);if(!result.rowCount)return false;await audit(c,target.id,accepted?(m==='simulation'?'email_otp_simulated':'email_otp_provider_accepted'):'email_otp_delivery_failed',challenge);return accepted;});
  if(!final)fail(503,'Code delivery unavailable. Request a new code later.');
  if(m==='simulation')console.info(`[WELMITY ADMIN EMAIL SIMULATION] ${challenge}: ${code}`);
  return out({challenge,message:m==='simulation'?'Simulation code is in the local development terminal. No email sent.':'If delivery succeeds, check your email. The code expires in five minutes.'});
 }
 if(b.action==='check'){
  const challenge=b.challenge,code=b.code;if(!validChallenge(challenge)||!validOtp(code))fail(400,'Enter a valid six-digit code.');if(!await reserve(account.id,'check'))fail(429,'Too many attempts. Try again later.');
  const verified=await transaction(async c=>{await lock(c);const u=await user(c,s,m);const row=(await c.query<{code_hash:string;attempts:number}>(`select code_hash,attempts from ${S}admin_email_challenges where user_id=$1 and id=$2 and session_hash=$3 and email=$4 and mode=$5 and status='accepted' and expires_at>now() and attempts<5 for update`,[u.id,challenge,s,u.email,m])).rows[0];if(!row)return false;
   const expected=otpDigest(pepper,m,challenge,u.id,s,u.email,code);if(!sameDigest(row.code_hash,expected)){await c.query(`update ${S}admin_email_challenges set attempts=attempts+1,status=case when attempts+1>=5 then 'exhausted' else status end,code_hash=case when attempts+1>=5 then null else code_hash end where user_id=$1 and id=$2`,[u.id,challenge]);if(row.attempts===4)await audit(c,u.id,'email_otp_attempts_exhausted',challenge);return false;}
   await c.query(`update ${S}admin_email_challenges set status='consumed',code_hash=null where user_id=$1 and id=$2`,[u.id,challenge]);
   if(m==='live')await c.query(`update ${S}users set email_verified_at=now() where id=$1 and email=$2`,[u.id,u.email]);
   await audit(c,u.id,m==='simulation'?'email_otp_simulation_passed':'email_ownership_verified',challenge);return true;});
  if(!verified)fail(401,'Invalid, expired or already used code.');return out({ok:true,verified:m==='live',message:m==='simulation'?'Simulation passed. No real account verification or session change occurred.':'Email ownership verified.'});
 }
 fail(400,'Unknown operation.');
 }catch(e){return error(e)}}
