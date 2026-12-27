import {adminMaintenanceEnabled,adminMaintenanceResponse} from '../../../lib/admin/maintenance';
import {NextRequest,NextResponse} from 'next/server';
import {authTransaction as transaction,adminOrigin} from '../../../lib/admin/db';
import {sha} from '../../../lib/admin/security';
import {validAdminSessionToken} from '../../../lib/admin/otp-login';
import {mfaSessionToken,mfaEligible} from '../../../lib/admin/mfa-policy';
import {sessionTimeoutEnabled} from '../../../lib/admin/session-timeout-policy';
import {mfaLock} from '../../../lib/admin/mfa-enforcement';
export const runtime='nodejs';export const dynamic='force-dynamic';
const S='welmity_admin.';
const out=(v:unknown,status=200)=>NextResponse.json(v,{status,headers:{'Cache-Control':'no-store, private','Vary':'Cookie','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer'}});
type Row={id:string;email:string;verified:boolean;is_owner:boolean;expires_at:Date;trial_absolute_until:Date|null;trial_idle_minutes:number|null;now_at:Date};
async function handle(r:NextRequest,extend:boolean){try{
 if(!sessionTimeoutEnabled(process.env))return out({managed:false},404);
 if(extend&&(r.headers.get('origin')!==adminOrigin().origin||!r.headers.get('content-type')?.startsWith('application/json')))return out({error:'Invalid request.'},403);
 if(extend){const raw=await r.text();if(raw.length>100||raw!==JSON.stringify({action:'continue'}))return out({error:'Invalid action.'},400);}
 const t=r.cookies.get('welmity_admin_session')?.value;if(!validAdminSessionToken(t,process.env.NODE_ENV,adminOrigin().origin,process.env.WELMITY_ADMIN_OTP_LOGIN_ENABLED))return out({managed:false});
 const hash=sha(t);
 return await transaction(async c=>{if(extend)await mfaLock(c);
 const row=(await c.query<Row>(`select u.id,u.email,u.email_verified_at is not null as verified,r.is_owner,s.expires_at,s.trial_absolute_until,s.trial_idle_minutes,clock_timestamp() as now_at from ${S}sessions s join ${S}users u on u.id=s.user_id join ${S}roles r on r.id=u.role_id left join ${S}admin_mfa_active a on a.user_id=u.id where s.token_hash=$1 and u.active and not u.qa_account and not u.must_change_password and (a.user_id is null or $2::boolean)`,[hash,mfaSessionToken(t,process.env)])).rows[0];
 if(!row||process.env.NODE_ENV!=='production'&&!mfaEligible(process.env,row.email,row.verified,row.is_owner))return out({managed:false},401);
 if(!row.trial_absolute_until||!row.trial_idle_minutes)return out({managed:false});
 if(row.expires_at<=row.now_at)return out({managed:true,expired:true},401);
 let expires=row.expires_at,now=row.now_at;
 if(extend){const changed=(await c.query<{expires_at:Date;now_at:Date}>(`update ${S}sessions set expires_at=greatest(expires_at,least(trial_absolute_until,statement_timestamp()+make_interval(mins=>trial_idle_minutes))) where token_hash=$1 and user_id=$2 and trial_absolute_until is not null and expires_at>clock_timestamp() returning expires_at,clock_timestamp() as now_at`,[hash,row.id])).rows[0];if(!changed)return out({managed:true,expired:true},401);expires=changed.expires_at;now=changed.now_at;}
 return out({managed:true,expiresAt:expires.toISOString(),absoluteAt:row.trial_absolute_until.toISOString(),serverNow:now.toISOString(),idleMinutes:row.trial_idle_minutes});
 });
 }catch{console.error('Welmity session timeout unavailable');return out({error:'Session timeout unavailable.'},503);}}
export function GET(r:NextRequest){
 if(adminMaintenanceEnabled())return adminMaintenanceResponse();
return handle(r,false);}
export function POST(r:NextRequest){
 if(adminMaintenanceEnabled())return adminMaintenanceResponse();
return handle(r,true);}
