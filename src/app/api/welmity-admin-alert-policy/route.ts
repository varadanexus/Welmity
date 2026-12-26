import {adminMaintenanceEnabled,adminMaintenanceResponse} from '../../../lib/admin/maintenance';
import {NextRequest,NextResponse} from 'next/server';
import type {PoolClient} from 'pg';
import {authTransaction as transaction,adminOrigin} from '../../../lib/admin/db';
import {sha} from '../../../lib/admin/security';
import {mfaEligible,mfaSessionToken} from '../../../lib/admin/mfa-policy';
import {mfaLock} from '../../../lib/admin/mfa-enforcement';
import {defaultPolicy,parseAlertPolicy,policySimulationEnabled,policyKinds,simulatePolicy,type AlertPolicy,type Candidate,type Attempt} from '../../../lib/admin/alert-policy';
export const runtime='nodejs';export const dynamic='force-dynamic';
const S='welmity_admin.';
const out=(v:unknown,status=200)=>NextResponse.json(v,{status,headers:{'Cache-Control':'no-store, private','Vary':'Cookie','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer'}});
class Denied extends Error{constructor(readonly status:number,message:string){super(message)}}
function fail(status:number,message:string):never{throw new Denied(status,message);}
function error(e:unknown){if(e instanceof Denied)return out({error:e.message},e.status);console.error('Welmity alert simulation unavailable');return out({error:'Alert policy simulation unavailable.'},503);}
function gate(){if(!policySimulationEnabled(process.env)||adminOrigin().origin!=='http://localhost:3000')fail(404,'Alert policy simulation disabled.');}
async function account(c:PoolClient,r:NextRequest){
 const t=r.cookies.get('welmity_admin_session')?.value;if(!mfaSessionToken(t,process.env))fail(401,'Sign in with MFA first.');
 const u=(await c.query<{id:string;email:string;verified:boolean;is_owner:boolean}>(`select u.id,u.email,u.email_verified_at is not null as verified,r.is_owner from ${S}sessions s join ${S}users u on u.id=s.user_id join ${S}roles r on r.id=u.role_id join ${S}admin_mfa_active a on a.user_id=u.id where s.token_hash=$1 and s.expires_at>clock_timestamp() and u.active and not u.must_change_password for update of u,r,a`,[sha(t)])).rows[0];
 if(!u||!mfaEligible(process.env,u.email,u.verified,u.is_owner))fail(403,'Account not eligible for this trial.');return u.id;
}
async function stored(c:PoolClient,user:string):Promise<AlertPolicy>{
 const p=(await c.query<AlertPolicy>(`select enabled,kinds,cooldown_minutes as "cooldownMinutes",daily_limit as "dailyLimit",version from ${S}admin_alert_simulation_policies where user_id=$1`,[user])).rows[0];
 if(!p)return defaultPolicy;const valid=parseAlertPolicy(p);if(!valid)fail(503,'Stored simulation policy invalid.');return valid;
}
export async function GET(r:NextRequest){
 if(adminMaintenanceEnabled())return adminMaintenanceResponse();
try{gate();return out(await transaction(async c=>{await mfaLock(c);const user=await account(c,r);const policy=await stored(c,user);
 const now=(await c.query<{now:Date}>('select clock_timestamp() as now')).rows[0].now;
 const events=(await c.query<Omit<Candidate,'created_at'>&{created_at:Date}>(`select a.id,a.action,a.created_at,d.status from ${S}admin_alert_event_scope a left join ${S}admin_alert_deliveries d on d.event_id=a.id and d.user_id::text=a.recipient_id where a.recipient_id=$1::text and a.action=any($2::text[]) and a.created_at>$3::timestamptz-interval '24 hours' and a.created_at<=$3::timestamptz order by a.created_at desc,a.id limit 100`,[user,policyKinds,now])).rows.map(e=>({...e,created_at:e.created_at.toISOString()}));
 const attempts=(await c.query<Omit<Attempt,'claimed_at'>&{claimed_at:Date}>(`select a.action,d.claimed_at from ${S}admin_alert_deliveries d join ${S}admin_alert_event_scope a on a.id=d.event_id and a.recipient_id=d.user_id::text where d.user_id=$1 and d.claimed_at>$2::timestamptz-interval '24 hours' and d.claimed_at<=$2::timestamptz`,[user,now])).rows.map(a=>({...a,claimed_at:a.claimed_at.toISOString()}));
 const simulation=simulatePolicy(policy,events,attempts,now.getTime());return {mode:'simulation',policy,...simulation,evaluatedAt:now.toISOString()};}));}catch(e){return error(e)}}
export async function POST(r:NextRequest){
 if(adminMaintenanceEnabled())return adminMaintenanceResponse();
try{gate();if(r.headers.get('origin')!=='http://localhost:3000')fail(403,'Invalid request origin.');if(!r.headers.get('content-type')?.startsWith('application/json'))fail(415,'JSON required.');const raw=await r.text();if(raw.length>2000)fail(413,'Request too large.');let b:Record<string,unknown>;try{const v=JSON.parse(raw);if(!v||typeof v!=='object'||Array.isArray(v))throw Error();b=v;}catch{fail(400,'Invalid request.');}
 const p=parseAlertPolicy(b.policy);if(b.action!=='save'||b.confirm!==true||!p)fail(400,'Confirm a valid simulation policy.');
 await transaction(async c=>{await mfaLock(c);const user=await account(c,r);const before=await stored(c,user);if(before.version!==p.version)fail(409,'Policy changed. Refresh and try again.');
 await c.query(`insert into ${S}admin_alert_simulation_policies(user_id,enabled,kinds,cooldown_minutes,daily_limit,version) values($1,$2,$3,$4,$5,$6) on conflict(user_id) do update set enabled=excluded.enabled,kinds=excluded.kinds,cooldown_minutes=excluded.cooldown_minutes,daily_limit=excluded.daily_limit,version=excluded.version,updated_at=clock_timestamp()`,[user,p.enabled,p.kinds,p.cooldownMinutes,p.dailyLimit,p.version+1]);
 await c.query(`insert into ${S}audit(actor_id,action,module,target) values($1,$2,'users',$3)`,[user,p.enabled?'alert_simulation_policy_saved':'alert_simulation_suspended',String(p.version+1)]);});return out({ok:true,mode:'simulation'});
 }catch(e){return error(e)}}
