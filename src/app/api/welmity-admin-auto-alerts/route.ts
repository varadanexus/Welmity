import {adminMaintenanceEnabled,adminMaintenanceResponse} from '../../../lib/admin/maintenance';
import {NextRequest,NextResponse} from 'next/server';
import type {PoolClient} from 'pg';
import {authTransaction as transaction,adminOrigin} from '../../../lib/admin/db';
import {sha} from '../../../lib/admin/security';
import {mfaEligible,mfaSessionToken} from '../../../lib/admin/mfa-policy';
import {mfaLock} from '../../../lib/admin/mfa-enforcement';
import {autoAlertsEnabled,autoEmailEnabled,parseAutoSettings} from '../../../lib/admin/auto-alert-policy';
import {readAutoSettings,readAutoRules} from '../../../lib/admin/auto-alert-delivery';
import {noticeEnabled} from '../../../lib/admin/security-notice';
export const runtime='nodejs';export const dynamic='force-dynamic';
const S='welmity_admin.';
const out=(v:unknown,status=200)=>NextResponse.json(v,{status,headers:{'Cache-Control':'no-store, private','Vary':'Cookie','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer'}});
class Denied extends Error{constructor(readonly status:number,message:string){super(message)}}
function fail(status:number,message:string):never{throw new Denied(status,message);}
function error(e:unknown){if(e instanceof Denied)return out({error:e.message},e.status);console.error('Welmity automatic alerts unavailable');return out({error:'Automatic alert settings unavailable.'},503);}
function gate(){if(!autoAlertsEnabled(process.env)||adminOrigin().origin!=='http://localhost:3000')fail(404,'Automatic alert trial disabled.');}
async function account(c:PoolClient,r:NextRequest){
 const t=r.cookies.get('welmity_admin_session')?.value;if(!mfaSessionToken(t,process.env))fail(401,'Sign in with MFA first.');
 const u=(await c.query<{id:string;email:string;verified:boolean;is_owner:boolean}>(`select u.id,u.email,u.email_verified_at is not null as verified,r.is_owner from ${S}sessions s join ${S}users u on u.id=s.user_id join ${S}roles r on r.id=u.role_id join ${S}admin_mfa_active a on a.user_id=u.id where s.token_hash=$1 and s.expires_at>clock_timestamp() and u.active and not u.must_change_password for update of u,r,a`,[sha(t)])).rows[0];
 if(!u||!mfaEligible(process.env,u.email,u.verified,u.is_owner))fail(403,'Account not eligible for this trial.');return u;
}
function live(u:{email:string;verified:boolean;is_owner:boolean}){return autoEmailEnabled(process.env)&&noticeEnabled(process.env,u.email,u.verified,u.is_owner);}
export async function GET(r:NextRequest){
 if(adminMaintenanceEnabled())return adminMaintenanceResponse();
try{gate();return out(await transaction(async c=>{await mfaLock(c);const u=await account(c,r);const settings=await readAutoSettings(c,u.id),policy=await readAutoRules(c,u.id);
 const history=(await c.query(`select e.event_id,a.action,a.created_at,e.mode,e.decision,e.policy_version,e.evaluated_at,d.status,d.finished_at from ${S}admin_auto_alert_evaluations e join ${S}admin_alert_event_scope a on a.id=e.event_id and a.recipient_id=e.user_id::text left join ${S}admin_alert_deliveries d on d.event_id=e.event_id and d.user_id=e.user_id and d.source='automatic' where e.user_id=$1 order by e.evaluated_at desc limit 100`,[u.id])).rows;
 const used=(await c.query<{n:number}>(`select count(*)::int as n from ${S}admin_alert_deliveries where user_id=$1 and claimed_at>clock_timestamp()-interval '24 hours'`,[u.id])).rows[0].n;
 return {settings,policy,history,liveAvailable:live(u),used,remaining:Math.max(0,Math.min(3,policy.dailyLimit)-used)};}));}catch(e){return error(e)}}
export async function POST(r:NextRequest){
 if(adminMaintenanceEnabled())return adminMaintenanceResponse();
try{gate();if(r.headers.get('origin')!=='http://localhost:3000')fail(403,'Invalid request origin.');if(!r.headers.get('content-type')?.startsWith('application/json'))fail(415,'JSON required.');const raw=await r.text();if(raw.length>1000)return out({error:'Request too large.'},413);let b:Record<string,unknown>;try{const v=JSON.parse(raw);if(!v||typeof v!=='object'||Array.isArray(v))throw Error();b=v;}catch{fail(400,'Invalid request.');}
 const settings=parseAutoSettings(b.settings);if(b.action!=='save'||b.confirm!==true||!settings)fail(400,'Confirm valid automatic alert settings.');
 await transaction(async c=>{await mfaLock(c);const u=await account(c,r);const old=await readAutoSettings(c,u.id),policy=await readAutoRules(c,u.id);
 if(old.version!==settings.version||policy.version!==settings.policyVersion)fail(409,'Settings or policy changed. Refresh and try again.');
 if(settings.mode!=='off'&&!policy.enabled)fail(409,'Enable and save a simulation policy first.');
 if(settings.mode==='live'&&!live(u))fail(403,'Live automatic delivery is disabled.');
 await c.query(`insert into ${S}admin_auto_alert_settings(user_id,mode,version,policy_version,started_at) values($1,$2,$3,$4,clock_timestamp()) on conflict(user_id) do update set mode=excluded.mode,version=excluded.version,policy_version=excluded.policy_version,started_at=excluded.started_at`,[u.id,settings.mode,settings.version+1,policy.version]);
 await c.query(`insert into ${S}audit(actor_id,action,module,target) values($1,'auto_alert_mode_changed','users',$2)`,[u.id,settings.mode+':'+String(settings.version+1)]);
 });return out({ok:true});}catch(e){return error(e)}}
