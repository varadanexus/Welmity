import {adminMaintenanceEnabled,adminMaintenanceResponse} from '../../../lib/admin/maintenance';
import {NextRequest,NextResponse} from 'next/server';
import {withAutoAlerts} from '../../../lib/admin/auto-alert-delivery';
import type {PoolClient} from 'pg';
import {authTransaction as transaction,adminOrigin} from '../../../lib/admin/db';
import {sha,verifyPassword} from '../../../lib/admin/security';
import {validAdminSessionToken} from '../../../lib/admin/otp-login';
import {mfaLocal,mfaEligible,mfaSessionToken} from '../../../lib/admin/mfa-policy';
import {recoveryCodesEnabled} from '../../../lib/admin/mfa-recovery-codes';
import {effectiveRolePolicy} from '../../../lib/admin/mfa-role-policy-db';
import {mfaLock,mfaReserve,mfaAudit,verifyFactor,clearPending,type Factor} from '../../../lib/admin/mfa-enforcement';
export const runtime='nodejs';export const dynamic='force-dynamic';
const S='welmity_admin.';
const out=(v:unknown,status=200)=>NextResponse.json(v,{status,headers:{'Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer'}});
class Denied extends Error{constructor(readonly status:number,message:string){super(message)}}
function fail(status:number,message:string):never{throw new Denied(status,message)}
function error(e:unknown){if(e instanceof Denied)return out({error:e.message},e.status);console.error('Welmity MFA settings unavailable');return out({error:'MFA settings unavailable.'},503)}
function gate(){if(!mfaLocal(process.env)||adminOrigin().origin!=='http://localhost:3000')fail(404,'MFA enforcement trial disabled.');}
type Account={id:string;email:string;verified:boolean;is_owner:boolean;password_hash:string;revision:string;session:string};
async function account(c:PoolClient,r:NextRequest):Promise<Account>{const t=r.cookies.get('welmity_admin_session')?.value;if(!validAdminSessionToken(t,process.env.NODE_ENV,adminOrigin().origin,process.env.WELMITY_ADMIN_OTP_LOGIN_ENABLED))fail(401,'Sign in required.');const u=(await c.query<Omit<Account,'session'>>(`select u.id,u.email,u.email_verified_at is not null as verified,r.is_owner,u.password_hash,u.xmin::text||':'||r.xmin::text as revision from ${S}sessions s join ${S}users u on u.id=s.user_id join ${S}roles r on r.id=u.role_id where s.token_hash=$1 and s.expires_at>clock_timestamp() and u.active and not u.must_change_password for update of u,r`,[sha(t)])).rows[0];if(!u||!mfaEligible(process.env,u.email,u.verified,u.is_owner))fail(403,'Account not eligible for this trial.');return {...u,session:t};}
async function active(c:PoolClient,u:Account){return (await c.query<Factor>(`select factor_id,encrypted_secret,last_step,(extract(epoch from clock_timestamp())*1000)::bigint::text as now_ms from ${S}admin_mfa_active where user_id=$1 for update`,[u.id])).rows[0];}
async function trial(c:PoolClient,u:Account){return (await c.query<Factor>(`select id as factor_id,encrypted_secret,last_step,(extract(epoch from clock_timestamp())*1000)::bigint::text as now_ms from ${S}admin_mfa_enrollment where user_id=$1 and account_revision=$2 and status='verified_trial' and expires_at>clock_timestamp() for update`,[u.id,u.revision])).rows[0];}
export async function GET(r:NextRequest){
 if(adminMaintenanceEnabled())return adminMaintenanceResponse();
try{gate();return out(await transaction(async c=>{await mfaLock(c);const u=await account(c,r);const on=await active(c,u);return {active:!!on,canActivate:!on&&!!await trial(c,u),recoveryCodesEnabled:recoveryCodesEnabled(process.env),requiredByRole:!!(await effectiveRolePolicy(c,u.id))?.required};}));}catch(e){return error(e)}}
export async function POST(r:NextRequest){
 if(adminMaintenanceEnabled())return adminMaintenanceResponse();
try{gate();if(r.headers.get('origin')!=='http://localhost:3000')fail(403,'Invalid request origin.');if(!r.headers.get('content-type')?.startsWith('application/json'))fail(415,'JSON required.');const raw=await r.text();if(raw.length>2000)fail(413,'Request too large.');let b:Record<string,unknown>;try{const v=JSON.parse(raw);if(!v||typeof v!=='object'||Array.isArray(v))throw Error();b=v;}catch{fail(400,'Invalid request.')}
 const action=b.action,password=b.password,code=b.code;if((action!=='activate'&&action!=='deactivate')||typeof password!=='string'||Buffer.byteLength(password)>256||typeof code!=='string'||!/^\d{6}$/.test(code))fail(400,'Current password and six-digit authenticator code required.');
 const result=await withAutoAlerts(async c=>{await mfaLock(c);const u=await account(c,r);if(!await mfaReserve(c,u.id,'manage'))return 'limited';const current=await active(c,u);if(action==='activate'&&current)return 'state';if(action==='deactivate'&&(!current||!mfaSessionToken(u.session,process.env)))return 'state';if(action==='deactivate'&&(await effectiveRolePolicy(c,u.id))?.required)return 'required';const f=action==='activate'?await trial(c,u):current;if(!f)return 'state';if(!await verifyPassword(password,u.password_hash)){await mfaAudit(c,u.id,'mfa_settings_invalid');return 'invalid';}const step=verifyFactor(u.id,f,code);if(step===null){await mfaAudit(c,u.id,'mfa_settings_invalid');return 'invalid';}
 if(action==='activate'){const valid=await c.query(`select 1 from ${S}admin_mfa_enrollment where user_id=$1 and id=$2 and status='verified_trial' and expires_at>clock_timestamp()`,[u.id,f.factor_id]);if(!valid.rowCount)return 'state';await c.query(`insert into ${S}admin_mfa_active(user_id,factor_id,encrypted_secret,last_step) values($1,$2,$3,$4)`,[u.id,f.factor_id,f.encrypted_secret,step]);await c.query(`update ${S}admin_mfa_enrollment set expires_at=clock_timestamp() where user_id=$1`,[u.id]);}else await c.query(`delete from ${S}admin_mfa_active where user_id=$1`,[u.id]);
 await c.query(`delete from ${S}admin_mfa_pending where user_id=$1`,[u.id]);await c.query(`delete from ${S}sessions where user_id=$1`,[u.id]);await mfaAudit(c,u.id,action==='activate'?'mfa_activated':'mfa_deactivated');return 'ok';});
 if(result==='required')fail(403,'Your local role policy requires authenticator protection. Ask the owner to disable the trial policy first.');if(result==='limited')fail(429,'Too many attempts. Try again later.');if(result==='state')fail(409,'Current MFA state or trial is not eligible. Refresh settings.');if(result!=='ok')fail(403,'Incorrect password or invalid, expired or already used authenticator code.');
 const response=clearPending(out({ok:true,message:action==='activate'?'MFA activated. All sessions revoked. Sign in again.':'MFA deactivated. All sessions revoked. Sign in again.'}));response.cookies.set('welmity_admin_session','',{httpOnly:true,sameSite:'strict',secure:false,path:'/',maxAge:0});return response;
 }catch(e){return error(e)}}
