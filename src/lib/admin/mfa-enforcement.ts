import type {PoolClient} from 'pg';
import {recordAlertAudit} from './auto-alert-audit';
import {NextResponse} from 'next/server';
import {sha,token} from './security';
import {decryptSecret,matchingStep} from './mfa-enrollment';
import {productionTotp} from './otp-login';
import {mfaEligible,mfaLocal} from './mfa-policy';
import {recoveryCodesEnabled,recoveryCodeDigest,normalizeRecoveryCode} from './mfa-recovery-codes';
import {prepareSecurityNotice} from './security-notifications';
import type {SecurityNotice} from './security-notice';
import {verifyContact} from './mfa-contact';
import {roleMethodAllowed} from './mfa-role-policy-db';
import {recordMfaSession} from './session-centre';
import {recognizeMfaLogin} from './recognized-devices';
import {issueTimedMfaSession} from './session-timeout';
export type Method='password'|'email'|'whatsapp';
export const pendingCookie='welmity_admin_mfa_pending';
const S='welmity_admin.';
export async function mfaLock(c:PoolClient){await c.query('select pg_advisory_xact_lock(784392613)');}
export async function mfaAudit(c:PoolClient,user:string,action:string){await recordAlertAudit(c,user,action);}
export async function mfaActive(c:PoolClient,user:string){return !!(await c.query(`select 1 from ${S}admin_mfa_active where user_id=$1`,[user])).rowCount;}
export async function mfaReserve(c:PoolClient,user:string,action:'verify'|'manage'){
 const row=(await c.query<{attempts:number}>(`insert into ${S}login_limits as lim(bucket,attempts,expires_at) values($1,1,clock_timestamp()+interval '15 minutes') on conflict(bucket) do update set attempts=case when lim.expires_at<=clock_timestamp() then 1 else least(lim.attempts+1,100000) end,expires_at=case when lim.expires_at<=clock_timestamp() then excluded.expires_at else lim.expires_at end returning attempts`,[`admin-mfa:${action}:${user}`])).rows[0];return row.attempts<=(action==='verify'?25:10);
}
export type Factor={factor_id:string;encrypted_secret:string;last_step:string|number;now_ms:string};
export function verifyFactor(user:string,row:Factor,code:string){const secret=decryptSecret(process.env.WELMITY_ADMIN_MFA_ENCRYPTION_KEY??'',row.encrypted_secret,user,row.factor_id);try{return matchingStep(secret,code,Number(row.now_ms),Number(row.last_step));}finally{secret.fill(0);}}
export function pendingHash(value:string){
 return sha(productionTotp(process.env)?'production-totp:'+value:value);
}
function loginEligible(row:{email:string;verified:boolean;is_owner:boolean},method:Method){
 if(!productionTotp(process.env))return mfaEligible(process.env,row.email,row.verified,row.is_owner);
 const key=process.env.WELMITY_ADMIN_MFA_ENCRYPTION_KEY??'';
 return method==='password' && row.verified===true && row.is_owner===false
   && /^[A-Za-z0-9_-]{43}$/.test(key) && Buffer.from(key,'base64url').toString('base64url')===key;
}
// Called only after successful primary authentication, inside its locked transaction.
export async function beginMfa(c:PoolClient,user:string,method:Method):Promise<string|null>{
 const row=(await c.query<{factor_id:string;email:string;verified:boolean;is_owner:boolean;active:boolean;must_change_password:boolean;revision:string}>(`select a.factor_id,u.email,u.email_verified_at is not null as verified,r.is_owner,u.active,u.must_change_password,u.xmin::text||':'||r.xmin::text as revision from ${S}admin_mfa_active a join ${S}users u on u.id=a.user_id join ${S}roles r on r.id=u.role_id where a.user_id=$1`,[user])).rows[0];
 if(!row)return null;
 if(!row.active||(row.must_change_password&&method!=='password')||!loginEligible(row,method))throw Error('Active MFA account cannot sign in in this environment');
 const t=token();await c.query(`insert into ${S}admin_mfa_pending(user_id,factor_id,token_hash,account_revision,method,expires_at) values($1,$2,$3,$4,$5,clock_timestamp()+interval '5 minutes') on conflict(user_id) do update set factor_id=excluded.factor_id,token_hash=excluded.token_hash,account_revision=excluded.account_revision,method=excluded.method,attempts=0,expires_at=excluded.expires_at`,[user,row.factor_id,pendingHash(t),row.revision,method]);await mfaAudit(c,user,'mfa_challenge_started');return t;
}
export function pendingResponse(response:NextResponse,t:string){response.cookies.set(pendingCookie,t,{httpOnly:true,sameSite:'strict',secure:process.env.NODE_ENV==='production',path:'/api/welmity-admin-mfa-login',maxAge:300});response.cookies.set('welmity_admin_session','',{httpOnly:true,sameSite:'strict',secure:process.env.NODE_ENV==='production',path:'/',maxAge:0});return response;}
export function clearPending(response:NextResponse){response.cookies.set(pendingCookie,'',{httpOnly:true,sameSite:'strict',secure:process.env.NODE_ENV==='production',path:'/api/welmity-admin-mfa-login',maxAge:0});return response;}
// Only this path issues an MFA-protected session. No session exists during step one.
export async function finishMfa(c:PoolClient,pending:string,code:string,kind:'totp'|'recovery'|'email'|'whatsapp'='totp',userAgent='',recognizedDeviceToken?:string):Promise<{session:string;notice:SecurityNotice|null}|null>{
 const production=productionTotp(process.env);
 if(production?kind!=='totp':!mfaLocal(process.env))return null;
 const row=(await c.query<Factor&{user_id:string;email:string;verified:boolean;is_owner:boolean;active:boolean;must_change_password:boolean;attempts:number;method:Method}>(`select p.user_id,p.attempts,p.method,a.factor_id,a.encrypted_secret,a.last_step,u.email,u.email_verified_at is not null as verified,r.is_owner,u.active,u.must_change_password,(extract(epoch from clock_timestamp())*1000)::bigint::text as now_ms from ${S}admin_mfa_pending p join ${S}admin_mfa_active a on a.user_id=p.user_id and a.factor_id=p.factor_id join ${S}users u on u.id=p.user_id join ${S}roles r on r.id=u.role_id where p.token_hash=$1 and p.expires_at>clock_timestamp() and p.attempts<5 and p.account_revision=u.xmin::text||':'||r.xmin::text for update of p,a,u,r`,[pendingHash(pending)])).rows[0];
 if(!row||!row.active||(row.must_change_password&&row.method!=='password')||!loginEligible(row,row.method))return null;
 if(!await roleMethodAllowed(c,row.user_id,kind))return null;
 if(!await mfaReserve(c,row.user_id,'verify'))return null;
 let step:number|null=null,digest:string|null=null,valid=false;
 if(kind==='recovery'){
  if(!recoveryCodesEnabled(process.env)||!normalizeRecoveryCode(code))return null;
  digest=recoveryCodeDigest(row.user_id,row.factor_id,code);
  valid=!!(await c.query(`select 1 from ${S}admin_mfa_recovery_codes where factor_id=$1 and code_digest=$2 and used_at is null for update`,[row.factor_id,digest])).rowCount;
 }else if(kind==='email'||kind==='whatsapp'){valid=await verifyContact(c,row.user_id,pending,kind,code);}
 else{step=verifyFactor(row.user_id,row,code);valid=step!==null;}
 if(!valid){await c.query(`update ${S}admin_mfa_pending set attempts=attempts+1 where user_id=$1`,[row.user_id]);await mfaAudit(c,row.user_id,row.attempts===4?'mfa_challenge_exhausted':'mfa_challenge_invalid');return null;}
 const consumed=await c.query(`delete from ${S}admin_mfa_pending where user_id=$1 and token_hash=$2 and expires_at>clock_timestamp() returning user_id`,[row.user_id,pendingHash(pending)]);if(!consumed.rowCount)return null;
 if(kind==='recovery'){
  const used=await c.query(`update ${S}admin_mfa_recovery_codes set used_at=clock_timestamp() where factor_id=$1 and code_digest=$2 and used_at is null returning factor_id`,[row.factor_id,digest]);if(!used.rowCount)throw Error('Recovery code already used');
 }else if(kind==='totp')await c.query(`update ${S}admin_mfa_active set last_step=$2 where user_id=$1`,[row.user_id,step]);
 const session=(production?'P':'M')+token(),hash=sha(session);
 await c.query(`select set_config('welmity.mfa_session_proof',$1,true)`,[`${row.user_id}:${hash}`]);
 if(!await issueTimedMfaSession(c,row.user_id,hash))await c.query(`insert into ${S}sessions(token_hash,user_id,expires_at) values($1,$2,clock_timestamp()+interval '1 hour')`,[hash,row.user_id]);
 await recordMfaSession(c,hash,row.method,kind,userAgent);
 await recognizeMfaLogin(c,row.user_id,row.factor_id,hash,recognizedDeviceToken);
 if(kind==='recovery'){await mfaAudit(c,row.user_id,'mfa_recovery_code_used_'+row.method);return {session,notice:await prepareSecurityNotice(c,row.user_id,'mfa_recovery_code_used')};}
 await mfaAudit(c,row.user_id,kind==='email'||kind==='whatsapp'?'mfa_contact_login_'+kind+'_after_'+row.method:'mfa_login_success_'+row.method);return {session,notice:null};
}
