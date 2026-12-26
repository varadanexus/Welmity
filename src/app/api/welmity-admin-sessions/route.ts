import {adminMaintenanceEnabled,adminMaintenanceResponse} from '../../../lib/admin/maintenance';
import {NextRequest,NextResponse} from 'next/server';
import {withAutoAlerts} from '../../../lib/admin/auto-alert-delivery';
import type {PoolClient} from 'pg';
import {authTransaction as transaction,adminOrigin} from '../../../lib/admin/db';
import {sha} from '../../../lib/admin/security';
import {mfaEligible,mfaSessionToken} from '../../../lib/admin/mfa-policy';
import {mfaLock} from '../../../lib/admin/mfa-enforcement';
import {sessionCentreEnabled} from '../../../lib/admin/session-policy';
import {listOwnSessions,revokeOwnSessions} from '../../../lib/admin/session-centre';
export const runtime='nodejs';export const dynamic='force-dynamic';
const S='welmity_admin.';
const out=(v:unknown,status=200)=>NextResponse.json(v,{status,headers:{'Cache-Control':'no-store, private','Vary':'Cookie','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer'}});
class Denied extends Error{constructor(readonly status:number,message:string){super(message)}}
function fail(status:number,message:string):never{throw new Denied(status,message);}
function gate(){if(!sessionCentreEnabled(process.env)||adminOrigin().origin!=='http://localhost:3000')fail(404,'Session management trial disabled.');}
function error(e:unknown){if(e instanceof Denied)return out({error:e.message},e.status);console.error('Welmity session centre unavailable');return out({error:'Session centre unavailable.'},503);}
async function account(c:PoolClient,r:NextRequest){const t=r.cookies.get('welmity_admin_session')?.value;if(!mfaSessionToken(t,process.env))fail(401,'Sign in with MFA first.');const hash=sha(t);const u=(await c.query<{id:string;email:string;verified:boolean;is_owner:boolean}>(`select u.id,u.email,u.email_verified_at is not null as verified,r.is_owner from ${S}sessions s join ${S}users u on u.id=s.user_id join ${S}roles r on r.id=u.role_id join ${S}admin_mfa_active a on a.user_id=u.id where s.token_hash=$1 and s.expires_at>clock_timestamp() and u.active and not u.must_change_password for update of u,r,a`,[hash])).rows[0];if(!u||!mfaEligible(process.env,u.email,u.verified,u.is_owner))fail(403,'Account not eligible for this trial.');return {id:u.id,hash};}
export async function GET(r:NextRequest){
 if(adminMaintenanceEnabled())return adminMaintenanceResponse();
try{gate();return out(await transaction(async c=>{await mfaLock(c);const u=await account(c,r);return {sessions:await listOwnSessions(c,u.id,u.hash)};}));}catch(e){return error(e)}}
export async function POST(r:NextRequest){
 if(adminMaintenanceEnabled())return adminMaintenanceResponse();
try{gate();if(r.headers.get('origin')!=='http://localhost:3000')fail(403,'Invalid request origin.');if(!r.headers.get('content-type')?.startsWith('application/json'))fail(415,'JSON required.');const raw=await r.text();if(raw.length>1000)fail(413,'Request too large.');let b:Record<string,unknown>;try{const v=JSON.parse(raw);if(!v||typeof v!=='object'||Array.isArray(v))throw Error();b=v;}catch{fail(400,'Invalid request.');}
 const action=b.action,id=b.id;if((action!=='revoke'&&action!=='revoke-others')||b.confirm!==true||(action==='revoke'&&(typeof id!=='string'||!/^[a-f0-9]{64}$/.test(id))))fail(400,'Confirm a valid session management action.');
 const count=await withAutoAlerts(async c=>{await mfaLock(c);const u=await account(c,r);return revokeOwnSessions(c,u.id,u.hash,action,typeof id==='string'?id:undefined);});if(count===null)fail(404,'Other active session not found.');return out({ok:true,count});
 }catch(e){return error(e)}}
