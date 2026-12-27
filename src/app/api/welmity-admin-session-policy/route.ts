import {requireSecurity} from '../../../lib/admin/security-centre';
import {adminMaintenanceEnabled,adminMaintenanceResponse} from '../../../lib/admin/maintenance';
import {NextRequest,NextResponse} from 'next/server';
import {withAutoAlerts} from '../../../lib/admin/auto-alert-delivery';
import {recordOwnerPolicyAlert} from '../../../lib/admin/auto-alert-audit';
import type {PoolClient} from 'pg';
import {authTransaction as transaction,adminOrigin} from '../../../lib/admin/db';
import {sha,verifyPassword} from '../../../lib/admin/security';
import {validAdminSessionToken,productionTotp} from '../../../lib/admin/otp-login';
import {mfaLock,mfaReserve} from '../../../lib/admin/mfa-enforcement';
import {sessionTimeoutEnabled,parseTimeoutPolicy} from '../../../lib/admin/session-timeout-policy';
export const runtime='nodejs';export const dynamic='force-dynamic';
const S='welmity_admin.';
const out=(v:unknown,status=200)=>NextResponse.json(v,{status,headers:{'Cache-Control':'no-store, private','Vary':'Cookie','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer'}});
class Denied extends Error{constructor(readonly status:number,message:string){super(message)}}
function fail(status:number,message:string):never{throw new Denied(status,message)}
function error(e:unknown){if(e instanceof Denied)return out({error:e.message},e.status);console.error('Welmity session policy unavailable');return out({error:'Session policy unavailable.'},503);}
async function owner(c:PoolClient,r:NextRequest){
 await requireSecurity(c,r,'security/session-policies',fail);
 const t=r.cookies.get('welmity_admin_session')?.value;if(!validAdminSessionToken(t,process.env.NODE_ENV,adminOrigin().origin,process.env.WELMITY_ADMIN_OTP_LOGIN_ENABLED))fail(401,'Owner sign-in required.');const a=(await c.query<{id:string;password_hash:string}>(`select u.id,u.password_hash from ${S}sessions s join ${S}users u on u.id=s.user_id join ${S}roles r on r.id=u.role_id where s.token_hash=$1 and s.expires_at>clock_timestamp() and u.active and not u.must_change_password and r.is_owner for update of u,r`,[sha(t)])).rows[0];if(!a)fail(403,'Only the owner can manage session policies.');return a;}
export async function GET(r:NextRequest){
 if(adminMaintenanceEnabled())return adminMaintenanceResponse();
try{return out(await transaction(async c=>{await mfaLock(c);await owner(c,r);const roles=(await c.query(`select r.id,r.name,r.is_owner,coalesce(p.absolute_minutes,60) as absolute_minutes,coalesce(p.idle_minutes,15) as idle_minutes,coalesce(p.version,0) as version,(p.trial_user_id is not null or coalesce(to_jsonb(p)->>'role_wide','false')='true') as trial,p.trial_user_id is not null as individual,($2::boolean and not r.is_owner or exists(select 1 from ${S}users u join ${S}admin_mfa_active a on a.user_id=u.id where u.role_id=r.id and u.email=$1 and u.active and u.email_verified_at is not null and not u.must_change_password and not r.is_owner)) as eligible from ${S}roles r left join ${S}admin_session_role_policies p on p.role_id=r.id order by r.is_owner desc,r.name`,[process.env.WELMITY_ADMIN_OTP_TEST_EMAIL??'',productionTotp(process.env)])).rows;const history=(await c.query(`select h.id,coalesce(r.name,'Removed role') as role_name,h.after_policy,h.created_at from ${S}admin_session_role_policy_history h left join ${S}roles r on r.id=h.role_id order by h.created_at desc limit 30`)).rows;return {roles,history};}));}catch(e){return error(e)}}
export async function POST(r:NextRequest){
 if(adminMaintenanceEnabled())return adminMaintenanceResponse();
try{if(r.headers.get('origin')!==adminOrigin().origin)fail(403,'Invalid request origin.');if(!r.headers.get('content-type')?.startsWith('application/json'))fail(415,'JSON required.');const raw=await r.text();if(raw.length>2000)fail(413,'Request too large.');let b:Record<string,unknown>;try{const v=JSON.parse(raw);if(!v||typeof v!=='object'||Array.isArray(v))throw Error();b=v;}catch{fail(400,'Invalid request.')}
 const role=b.roleId,password=b.password,version=b.version,p=parseTimeoutPolicy(b.policy);if(typeof role!=='string'||!/^([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/.test(role)||typeof password!=='string'||!password||Buffer.byteLength(password)>256||typeof version!=='number'||!Number.isSafeInteger(version)||version<0||!p||b.confirm!==true)fail(400,'Valid policy, owner password and confirmation required.');
 const result=await withAutoAlerts(async c=>{await mfaLock(c);const a=await owner(c,r);if(!await mfaReserve(c,a.id,'manage'))return 'limited';if(!await verifyPassword(password,a.password_hash))return 'password';const r0=(await c.query<{is_owner:boolean}>(`select is_owner from ${S}roles where id=$1 for update`,[role])).rows[0];if(!r0||r0.is_owner)return 'protected';const old=(await c.query<{absolute_minutes:number;idle_minutes:number;trial_user_id:string|null;version:number}>(`select absolute_minutes,idle_minutes,trial_user_id,version from ${S}admin_session_role_policies where role_id=$1 for update`,[role])).rows[0];if((old?.version??0)!==version)return 'stale';
 const production=productionTotp(process.env);
 if(production&&b.scope!=='role')fail(400,'Confirm role scope before saving.');
 if(production&&!(await c.query("select to_regprocedure('welmity_admin.security_session_bounds_v1()') is not null ready")).rows[0].ready)fail(409,'Install security migration 166 before changing role policies.');
 const wasWide=production&&(await c.query('select role_wide from welmity_admin.admin_session_role_policies where role_id=$1',[role])).rows[0]?.role_wide===true;
 let user:string|null=null;if(!production&&p.trial){const u=(await c.query<{id:string}>(`select u.id from ${S}users u join ${S}admin_mfa_active a on a.user_id=u.id where u.role_id=$1 and u.email=$2 and u.active and u.email_verified_at is not null and not u.must_change_password for update of u,a`,[role,process.env.WELMITY_ADMIN_OTP_TEST_EMAIL??''])).rows[0];if(!u)return 'ineligible';user=u.id;if((await c.query(`select 1 from ${S}admin_session_role_policies where trial_user_id=$1 and role_id<>$2`,[user,role])).rowCount)return 'other';}
 const before=old?{absoluteMinutes:old.absolute_minutes,idleMinutes:old.idle_minutes,trial:wasWide||!!old.trial_user_id,individual:!!old.trial_user_id,version:old.version}:null;const after={...p,roleWide:production&&p.trial,version:version+1};
 await c.query(`insert into ${S}admin_session_role_policies(role_id,absolute_minutes,idle_minutes,trial_user_id,version) values($1,$2,$3,$4,$5) on conflict(role_id) do update set absolute_minutes=excluded.absolute_minutes,idle_minutes=excluded.idle_minutes,trial_user_id=excluded.trial_user_id,version=excluded.version,updated_at=clock_timestamp()`,[role,p.absoluteMinutes,p.idleMinutes,user,after.version]);
 if(production)await c.query('update welmity_admin.admin_session_role_policies set role_wide=$2 where role_id=$1',[role,p.trial]);
 await c.query(`insert into ${S}admin_session_role_policy_history(role_id,actor_id,before_policy,after_policy) values($1,$2,$3::jsonb,$4::jsonb)`,[role,a.id,JSON.stringify(before),JSON.stringify(after)]);
 if(production){
  const affected=(await c.query<{id:string}>(`select id from welmity_admin.users where role_id=$1 and not qa_account and ($2::boolean or id=$3) for update`,[role,wasWide||p.trial,old?.trial_user_id??null])).rows.map(u=>u.id);
  await c.query('delete from welmity_admin.admin_mfa_pending where user_id=any($1::uuid[])',[affected]);
  await c.query('delete from welmity_admin.sessions where user_id=any($1::uuid[])',[affected]);
  for(const id of affected)await recordOwnerPolicyAlert(c,a.id,id,role,'session_role_policy_changed');
 }else for(const id of new Set([old?.trial_user_id,user].filter((v):v is string=>!!v))){if((await c.query(`select 1 from ${S}users u join ${S}roles r on r.id=u.role_id where u.id=$1 and u.email=$2 and not r.is_owner`,[id,process.env.WELMITY_ADMIN_OTP_TEST_EMAIL??''])).rowCount){await c.query(`delete from ${S}admin_mfa_pending where user_id=$1`,[id]);await c.query(`delete from ${S}sessions where user_id=$1`,[id]);await recordOwnerPolicyAlert(c,a.id,id,role,'session_role_policy_changed');}}
 return 'ok';});
 if(result==='limited')fail(429,'Too many attempts.');if(result==='password')fail(403,'Incorrect owner password.');if(result==='protected')fail(403,'Owner role is protected.');if(result==='stale')fail(409,'Policy changed. Refresh first.');if(result==='ineligible')fail(409,'No eligible test account.');if(result==='other')fail(409,'Disable previous role trial first.');if(result!=='ok')fail(503,'Policy update unavailable.');return out({ok:true});}catch(e){return error(e)}}
