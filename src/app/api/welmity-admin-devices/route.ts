import {adminMaintenanceEnabled,adminMaintenanceResponse} from '../../../lib/admin/maintenance';
import {NextRequest,NextResponse} from 'next/server';
import {withAutoAlerts} from '../../../lib/admin/auto-alert-delivery';
import type {PoolClient} from 'pg';
import {authTransaction as transaction,adminOrigin} from '../../../lib/admin/db';
import {sha,verifyPassword} from '../../../lib/admin/security';
import {mfaEligible,mfaSessionToken} from '../../../lib/admin/mfa-policy';
import {mfaLock,mfaReserve,verifyFactor,type Factor} from '../../../lib/admin/mfa-enforcement';
import {deviceCookie,deviceLifetime,devicesEnabled,deviceName,deviceId} from '../../../lib/admin/device-policy';
import {listDevices,registerDevice,renameDevice,removeDevice,auditDevice} from '../../../lib/admin/recognized-devices';
export const runtime='nodejs';export const dynamic='force-dynamic';
const out=(v:unknown,status=200)=>NextResponse.json(v,{status,headers:{'Cache-Control':'no-store, private','Vary':'Cookie','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer'}});
class Denied extends Error{constructor(readonly status:number,message:string){super(message)}}
function fail(status:number,message:string):never{throw new Denied(status,message);}
function error(e:unknown){if(e instanceof Denied)return out({error:e.message},e.status);console.error('Welmity recognized devices unavailable');return out({error:'Recognized devices unavailable.'},503);}
function gate(){if(!devicesEnabled(process.env)||adminOrigin().origin!=='http://localhost:3000')fail(404,'Device recognition trial disabled.');}
function cookie(r:NextResponse,name:string,value:string,maxAge:number){r.cookies.set(name,value,{httpOnly:true,sameSite:'strict',secure:false,path:'/',maxAge});}
async function account(c:PoolClient,r:NextRequest){const t=r.cookies.get('welmity_admin_session')?.value;if(!mfaSessionToken(t,process.env))fail(401,'Sign in with MFA first.');const hash=sha(t);const u=(await c.query<Factor&{id:string;email:string;verified:boolean;is_owner:boolean;password_hash:string}>(`select u.id,u.email,u.email_verified_at is not null as verified,r.is_owner,u.password_hash,a.factor_id,a.encrypted_secret,a.last_step,(extract(epoch from clock_timestamp())*1000)::bigint::text as now_ms from welmity_admin.sessions s join welmity_admin.users u on u.id=s.user_id join welmity_admin.roles r on r.id=u.role_id join welmity_admin.admin_mfa_active a on a.user_id=u.id where s.token_hash=$1 and s.expires_at>clock_timestamp() and u.active and not u.must_change_password for update of u,r,a`,[hash])).rows[0];if(!u||!mfaEligible(process.env,u.email,u.verified,u.is_owner))fail(403,'Account not eligible for this trial.');return {...u,hash};}
export async function GET(r:NextRequest){
 if(adminMaintenanceEnabled())return adminMaintenanceResponse();
try{gate();return out(await transaction(async c=>{await mfaLock(c);const u=await account(c,r);return {devices:await listDevices(c,u.id,u.factor_id,u.hash,r.cookies.get(deviceCookie)?.value)};}));}catch(e){return error(e)}}
export async function POST(r:NextRequest){
 if(adminMaintenanceEnabled())return adminMaintenanceResponse();
try{gate();if(r.headers.get('origin')!=='http://localhost:3000')fail(403,'Invalid request origin.');if(!r.headers.get('content-type')?.startsWith('application/json'))fail(415,'JSON required.');const raw=await r.text();if(raw.length>2000)fail(413,'Request too large.');let b:Record<string,unknown>;try{const v=JSON.parse(raw);if(!v||typeof v!=='object'||Array.isArray(v))throw Error();b=v;}catch{fail(400,'Invalid request.');}
 const action=b.action,id=b.id,name=deviceName(b.name),password=b.password,code=b.code,deviceToken=r.cookies.get(deviceCookie)?.value;
 if(b.confirm!==true||(action!=='register'&&action!=='rename'&&action!=='remove'))fail(400,'Confirm a valid device action.');
 if(action==='register'){
 if(!name||typeof password!=='string'||Buffer.byteLength(password)>256||typeof code!=='string'||!/^\d{6}$/.test(code))fail(400,'Device name, current password and fresh authenticator code required.');
 const result=await withAutoAlerts(async c=>{await mfaLock(c);const u=await account(c,r);if(!await mfaReserve(c,u.id,'manage'))return {status:'limited'} as const;const step=await verifyPassword(password,u.password_hash)?verifyFactor(u.id,u,code):null;if(step===null){await auditDevice(c,u.id,'device_registration_invalid');return {status:'invalid'} as const;}
 const result=await registerDevice(c,u.id,u.factor_id,u.hash,name,r.headers.get('user-agent')??'',deviceToken);if(result.status==='ok')await c.query('update welmity_admin.admin_mfa_active set last_step=$2 where user_id=$1',[u.id,step]);return result;});
 if(result.status==='limited')fail(429,'Too many attempts. Try later.');if(result.status==='invalid')fail(403,'Incorrect password or invalid or used authenticator code.');if(result.status!=='ok')fail(409,result.status==='exists'?'This browser or session is already linked. Remove the old device first.':result.status==='limit'?'Device limit reached. Remove a device first.':'Sign out and sign in again to create session metadata.');
 const response=out({ok:true});cookie(response,deviceCookie,result.rawToken,deviceLifetime);return response;
 }
 if(!deviceId(id))fail(400,'Invalid device identifier.');
 if(action==='rename'){if(!name)fail(400,'Enter a valid device name.');const ok=await transaction(async c=>{await mfaLock(c);const u=await account(c,r);return renameDevice(c,u.id,u.factor_id,id,name);});if(!ok)fail(404,'Device not found.');return out({ok:true});}
 const result=await withAutoAlerts(async c=>{await mfaLock(c);const u=await account(c,r);return removeDevice(c,u.id,u.factor_id,u.hash,id,deviceToken);});if(!result)fail(404,'Device not found.');const response=out({ok:true,count:result.count,signedOut:result.signedOut});if(result.clearDevice)cookie(response,deviceCookie,'',0);if(result.signedOut)cookie(response,'welmity_admin_session','',0);return response;
 }catch(e){return error(e)}}
