import {adminMaintenanceEnabled,adminMaintenanceResponse} from '../../../lib/admin/maintenance';
import {NextRequest,NextResponse} from 'next/server';
import {withAutoAlerts} from '../../../lib/admin/auto-alert-delivery';
import {recordOwnerPolicyAlert} from '../../../lib/admin/auto-alert-audit';
import type {PoolClient} from 'pg';
import {authTransaction as transaction,adminOrigin} from '../../../lib/admin/db';
import {sha,verifyPassword} from '../../../lib/admin/security';
import {validBrowserToken} from '../../../lib/admin/otp-login';
import {mfaLock,mfaReserve} from '../../../lib/admin/mfa-enforcement';
import {rolePolicyEnabled,parseRolePolicy,type RoleMethod} from '../../../lib/admin/mfa-role-policy';
export const runtime='nodejs';export const dynamic='force-dynamic';
const S='welmity_admin.';
const out=(v:unknown,status=200)=>NextResponse.json(v,{status,headers:{'Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer','Vary':'Cookie'}});
class Denied extends Error{constructor(readonly status:number,message:string){super(message)}}
function fail(status:number,message:string):never{throw new Denied(status,message)}
function error(e:unknown){if(e instanceof Denied)return out({error:e.message},e.status);console.error('Welmity role policy unavailable');return out({error:'Role policy unavailable.'},503)}
function gate(){if(!rolePolicyEnabled(process.env)||adminOrigin().origin!=='http://localhost:3000')fail(404,'Role policy trial disabled.');}
async function owner(c:PoolClient,r:NextRequest){
 const t=r.cookies.get('welmity_admin_session')?.value;if(!validBrowserToken(t))fail(401,'Owner sign-in required.');
 const row=(await c.query<{id:string;password_hash:string}>(`select u.id,u.password_hash from ${S}sessions s join ${S}users u on u.id=s.user_id join ${S}roles r on r.id=u.role_id where s.token_hash=$1 and s.expires_at>clock_timestamp() and u.active and not u.must_change_password and r.is_owner for update of u,r`,[sha(t)])).rows[0];
 if(!row)fail(403,'Only the owner can manage role policies.');return row;
}
type Stored={required:boolean;methods:RoleMethod[];grace_days:number;trial_user_id:string|null;version:number};
export async function GET(r:NextRequest){
 if(adminMaintenanceEnabled())return adminMaintenanceResponse();
try{gate();return out(await transaction(async c=>{await mfaLock(c);await owner(c,r);
 const roles=(await c.query(`select r.id,r.name,r.is_owner,coalesce(p.required,false) as required,coalesce(p.methods,array['totp','recovery','email','whatsapp']::text[]) as methods,coalesce(p.grace_days,7) as grace_days,coalesce(p.version,0) as version,p.trial_user_id is not null as trial,(select count(*)::int from ${S}users u where u.role_id=r.id and u.active) as active_users,(select count(*)::int from ${S}users u join ${S}admin_mfa_active a on a.user_id=u.id where u.role_id=r.id and u.active) as enrolled_users,exists(select 1 from ${S}users u join ${S}admin_mfa_active a on a.user_id=u.id where u.role_id=r.id and u.email=$1 and u.active and u.email_verified_at is not null and not u.must_change_password and not r.is_owner) as trial_eligible from ${S}roles r left join ${S}admin_mfa_role_policies p on p.role_id=r.id order by r.is_owner desc,r.name`,[process.env.WELMITY_ADMIN_OTP_TEST_EMAIL??''])).rows;
 const history=(await c.query(`select h.id,h.role_id,coalesce(r.name,'Removed role') as role_name,h.before_policy,h.after_policy,h.created_at from ${S}admin_mfa_role_policy_history h left join ${S}roles r on r.id=h.role_id order by h.created_at desc limit 30`)).rows;
 return {roles,history};}));}catch(e){return error(e)}}
export async function POST(r:NextRequest){
 if(adminMaintenanceEnabled())return adminMaintenanceResponse();
try{gate();if(r.headers.get('origin')!=='http://localhost:3000')fail(403,'Invalid request origin.');if(!r.headers.get('content-type')?.startsWith('application/json'))fail(415,'JSON required.');const raw=await r.text();if(raw.length>2500)fail(413,'Request too large.');let b:Record<string,unknown>;try{const v=JSON.parse(raw);if(!v||typeof v!=='object'||Array.isArray(v))throw Error();b=v;}catch{fail(400,'Invalid request.')}
 const role=b.roleId,password=b.password,version=b.version,policy=parseRolePolicy(b.policy);
 if(typeof role!=='string'||!/^([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/.test(role)||typeof password!=='string'||!password||Buffer.byteLength(password)>256||typeof version!=='number'||!Number.isSafeInteger(version)||version<0||!policy||b.confirm!==true)fail(400,'Valid role, policy, owner password and confirmation required.');
 const result=await withAutoAlerts(async c=>{await mfaLock(c);const a=await owner(c,r);if(!await mfaReserve(c,a.id,'manage'))return 'limited';if(!await verifyPassword(password,a.password_hash))return 'password';
 const target=(await c.query<{id:string;is_owner:boolean}>(`select id,is_owner from ${S}roles where id=$1 for update`,[role])).rows[0];if(!target||target.is_owner)return 'protected';
 const old=(await c.query<Stored>(`select required,methods,grace_days,trial_user_id,version from ${S}admin_mfa_role_policies where role_id=$1 for update`,[role])).rows[0];if((old?.version??0)!==version)return 'stale';
 let testUser:string|null=null;if(policy.trial){const u=(await c.query<{id:string}>(`select u.id from ${S}users u join ${S}admin_mfa_active a on a.user_id=u.id where u.role_id=$1 and u.email=$2 and u.email_verified_at is not null and u.active and not u.must_change_password for update of u,a`,[role,process.env.WELMITY_ADMIN_OTP_TEST_EMAIL??''])).rows[0];if(!u)return 'ineligible';testUser=u.id;
 if((await c.query(`select 1 from ${S}admin_mfa_role_policies where trial_user_id=$1 and role_id<>$2`,[testUser,role])).rowCount)return 'other';}
 const before=old?{required:old.required,methods:old.methods,graceDays:old.grace_days,trial:!!old.trial_user_id,version:old.version}:null;
 const after={...policy,version:version+1};
 await c.query(`insert into ${S}admin_mfa_role_policies(role_id,required,methods,grace_days,trial_user_id,version) values($1,$2,$3,$4,$5,$6) on conflict(role_id) do update set required=excluded.required,methods=excluded.methods,grace_days=excluded.grace_days,trial_user_id=excluded.trial_user_id,version=excluded.version,updated_at=clock_timestamp()`,[role,policy.required,policy.methods,policy.graceDays,testUser,after.version]);
 await c.query(`insert into ${S}admin_mfa_role_policy_history(role_id,actor_id,before_policy,after_policy) values($1,$2,$3::jsonb,$4::jsonb)`,[role,a.id,JSON.stringify(before),JSON.stringify(after)]);
 // Revoke only the selected non-owner test account, not the whole role.
 for(const id of new Set([old?.trial_user_id,testUser].filter((v):v is string=>!!v))){const safe=(await c.query(`select 1 from ${S}users u join ${S}roles r on r.id=u.role_id where u.id=$1 and u.email=$2 and not r.is_owner`,[id,process.env.WELMITY_ADMIN_OTP_TEST_EMAIL??''])).rowCount;if(safe){await c.query(`delete from ${S}admin_mfa_pending where user_id=$1`,[id]);await c.query(`delete from ${S}sessions where user_id=$1`,[id]);await recordOwnerPolicyAlert(c,a.id,id,role,'mfa_role_policy_changed');}}
 return 'ok';});
 if(result==='limited')fail(429,'Too many attempts. Try again later.');if(result==='password')fail(403,'Incorrect owner password.');if(result==='protected')fail(403,'Owner role is protected.');if(result==='stale')fail(409,'Policy changed. Refresh and try again.');if(result==='ineligible')fail(409,'This role has no eligible active MFA test account. Save as draft instead.');if(result==='other')fail(409,'Disable the previous role trial before starting another.');if(result!=='ok')fail(503,'Policy update unavailable.');return out({ok:true});
 }catch(e){return error(e)}}
