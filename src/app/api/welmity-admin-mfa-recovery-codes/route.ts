import {adminMaintenanceEnabled,adminMaintenanceResponse} from '../../../lib/admin/maintenance';
import {NextRequest,NextResponse} from 'next/server';
import type {PoolClient} from 'pg';
import {authTransaction as transaction,adminOrigin} from '../../../lib/admin/db';
import {sha,verifyPassword} from '../../../lib/admin/security';
import {mfaEligible,mfaSessionToken} from '../../../lib/admin/mfa-policy';
import {mfaLock,mfaReserve,mfaAudit,verifyFactor,type Factor} from '../../../lib/admin/mfa-enforcement';
import {generateRecoveryCodes,recoveryCodeDigest,recoveryCodesEnabled} from '../../../lib/admin/mfa-recovery-codes';
import {prepareSecurityNotice,dispatchSecurityNotice} from '../../../lib/admin/security-notifications';
export const runtime='nodejs';export const dynamic='force-dynamic';
const S='welmity_admin.';
const out=(v:unknown,status=200)=>NextResponse.json(v,{status,headers:{'Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer','Vary':'Cookie'}});
class Denied extends Error{constructor(readonly status:number,message:string){super(message)}}
function fail(status:number,message:string):never{throw new Denied(status,message)}
function error(e:unknown){if(e instanceof Denied)return out({error:e.message},e.status);console.error('Welmity MFA recovery code management unavailable');return out({error:'Recovery code management unavailable.'},503)}
function gate(){if(!recoveryCodesEnabled(process.env)||adminOrigin().origin!=='http://localhost:3000')fail(404,'Recovery code trial disabled.');}
type Account=Factor&{id:string;email:string;verified:boolean;is_owner:boolean;password_hash:string};
async function account(c:PoolClient,r:NextRequest):Promise<Account>{
 const t=r.cookies.get('welmity_admin_session')?.value;if(!mfaSessionToken(t,process.env))fail(401,'Sign in with MFA first.');
 const u=(await c.query<Account>(`select u.id,u.email,u.email_verified_at is not null as verified,r.is_owner,u.password_hash,a.factor_id,a.encrypted_secret,a.last_step,(extract(epoch from clock_timestamp())*1000)::bigint::text as now_ms from ${S}sessions s join ${S}users u on u.id=s.user_id join ${S}roles r on r.id=u.role_id join ${S}admin_mfa_active a on a.user_id=u.id where s.token_hash=$1 and s.expires_at>clock_timestamp() and u.active and not u.must_change_password for update of u,r,a`,[sha(t)])).rows[0];
 if(!u||!mfaEligible(process.env,u.email,u.verified,u.is_owner))fail(403,'Account not eligible for recovery codes.');return u;
}
export async function GET(r:NextRequest){
 if(adminMaintenanceEnabled())return adminMaintenanceResponse();
try{gate();return out(await transaction(async c=>{await mfaLock(c);const u=await account(c,r);const row=(await c.query<{remaining:number;total:number}>(`select count(*) filter(where used_at is null)::int as remaining,count(*)::int as total from ${S}admin_mfa_recovery_codes where factor_id=$1`,[u.factor_id])).rows[0];return row;}));}catch(e){return error(e)}}
export async function POST(r:NextRequest){
 if(adminMaintenanceEnabled())return adminMaintenanceResponse();
try{
 gate();if(r.headers.get('origin')!=='http://localhost:3000')fail(403,'Invalid request origin.');if(!r.headers.get('content-type')?.startsWith('application/json'))fail(415,'JSON required.');const raw=await r.text();if(raw.length>2000)fail(413,'Request too large.');let b:Record<string,unknown>;try{const v=JSON.parse(raw);if(!v||typeof v!=='object'||Array.isArray(v))throw Error();b=v;}catch{fail(400,'Invalid request.')}
 const password=b.password,code=b.code;if(b.action!=='generate'||b.confirm!==true||typeof password!=='string'||Buffer.byteLength(password)>256||typeof code!=='string'||!/^\d{6}$/.test(code))fail(400,'Current password, fresh authenticator code and confirmation required.');
 const result=await transaction(async c=>{await mfaLock(c);const u=await account(c,r);if(!await mfaReserve(c,u.id,'manage'))return {state:'limited'} as const;
  if(!await verifyPassword(password,u.password_hash)){await mfaAudit(c,u.id,'mfa_recovery_codes_invalid');return {state:'invalid'} as const;}
  // Refresh database clock after password verification.
  u.now_ms=(await c.query<{now_ms:string}>(`select (extract(epoch from clock_timestamp())*1000)::bigint::text as now_ms`)).rows[0].now_ms;
  const step=verifyFactor(u.id,u,code);if(step===null){await mfaAudit(c,u.id,'mfa_recovery_codes_invalid');return {state:'invalid'} as const;}
  const codes=generateRecoveryCodes();const digests=codes.map(x=>recoveryCodeDigest(u.id,u.factor_id,x));
  await c.query(`delete from ${S}admin_mfa_recovery_codes where factor_id=$1`,[u.factor_id]);
  await c.query(`insert into ${S}admin_mfa_recovery_codes(factor_id,code_digest) select $1::uuid,digest from unnest($2::text[]) as codes(digest)`,[u.factor_id,digests]);
  await c.query(`update ${S}admin_mfa_active set last_step=$2 where user_id=$1`,[u.id,step]);
  await c.query(`delete from ${S}admin_mfa_pending where user_id=$1`,[u.id]);
  await mfaAudit(c,u.id,'mfa_recovery_codes_generated');const notice=await prepareSecurityNotice(c,u.id,'mfa_recovery_codes_generated');return {state:'ok',codes,notice} as const;
 });
 if(result.state==='limited')fail(429,'Too many attempts. Try again later.');if(result.state!=='ok')fail(403,'Incorrect password or invalid, expired or already used authenticator code.');
 await dispatchSecurityNotice(result.notice);return out({codes:result.codes,remaining:result.codes.length,total:result.codes.length});
 }catch(e){return error(e)}}
