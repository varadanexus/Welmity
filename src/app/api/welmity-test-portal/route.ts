import {NextRequest,NextResponse} from 'next/server';
import {adminOrigin,transaction} from '../../../lib/admin/db';
import {randomInt,randomUUID} from 'node:crypto';
import type {PoolClient} from 'pg';
import {sha,token,verifyPassword,dummyHash,hashPortalOtp} from '../../../lib/admin/security';
import {isTestUsername,isTestEmail,isTestMobile,normalizeIdentifier,isPortalKind,readTestPortal} from '../../../lib/admin/test-portals';
export const runtime='nodejs';export const dynamic='force-dynamic';
const cookie='welmity_test_portal_session';
const out=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'no-store, private','X-Robots-Tag':'noindex, nofollow','Vary':'Cookie','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
const enabled=()=>process.env.NODE_ENV==='development'&&adminOrigin().origin==='http://localhost:3000';
function responseCookie(r:NextResponse,t:string){r.cookies.set(cookie,t,{httpOnly:true,sameSite:'strict',secure:false,path:'/api/welmity-test-portal',maxAge:t?3600:0});return r}
async function reserve(username:string){return transaction(async c=>{let allowed=true;for(const [bucket,max] of [['portal-test:global',30],['portal-test:'+sha(username),6]] as const){const {rows}=await c.query(`insert into welmity_admin.login_limits as lim(bucket,attempts,expires_at) values($1,1,now()+interval '15 minutes') on conflict(bucket) do update set attempts=case when lim.expires_at<=now() then 1 else least(lim.attempts+1,100000) end,expires_at=case when lim.expires_at<=now() then excluded.expires_at else lim.expires_at end returning attempts`,[bucket]);if(rows[0].attempts>max)allowed=false}return allowed})}
const otpEnabled=()=>enabled()&&process.env.WELMITY_TEST_OTP_ENABLED==='true';
const validChallenge=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(v);
const otpPassword=(channel:string,identifier:string,code:string)=>'welmity-local-otp:'+channel+':'+identifier+':'+code;
async function issueSession(c:PoolClient,id:string){const session=token();await c.query('delete from welmity_admin.portal_test_sessions where expires_at<=now() or account_id=$1',[id]);await c.query("insert into welmity_admin.portal_test_sessions(token_hash,account_id,expires_at) values($1,$2,now()+interval '1 hour')",[sha(session),id]);return session}
export async function GET(r:NextRequest){try{if(!enabled())return out({error:'Test portal disabled.'},404);const t=r.cookies.get(cookie)?.value;if(!t||!/^[\w-]{43}$/.test(t))return out({error:'Sign in required.'},401);const record=await transaction(c=>readTestPortal(c,sha(t)));return record?out({record}):out({error:'Session expired.'},401)}catch{return out({error:'Test portal unavailable.'},503)}}
export async function POST(r:NextRequest){try{if(!enabled())return out({error:'Test portal disabled.'},404);if(r.headers.get('origin')!==adminOrigin().origin)return out({error:'Invalid origin.'},403);if(!r.headers.get('content-type')?.startsWith('application/json'))return out({error:'JSON required.'},415);const raw=await r.text();if(raw.length>2000)return out({error:'Request too large.'},413);let b:Record<string,unknown>;try{const v:unknown=JSON.parse(raw);if(!v||typeof v!=='object'||Array.isArray(v))throw Error();b=v as Record<string,unknown>}catch{return out({error:'Invalid request.'},400)}
 if(b.action==='logout'){const t=r.cookies.get(cookie)?.value;if(t&&/^[\w-]{43}$/.test(t))await transaction(c=>c.query('delete from welmity_admin.portal_test_sessions where token_hash=$1',[sha(t)]));return responseCookie(out({ok:true}),'')}
 if(!isPortalKind(b.kind))return out({error:'Invalid credentials.'},400);
 const kind=b.kind,identifier=normalizeIdentifier(b.identifier??b.username);
 if(b.action==='otp-request'||b.action==='otp-check'){
  if(!otpEnabled())return out({error:'Local OTP simulation is disabled.'},503);
  const channel=b.channel??'mobile';
  if(channel!=='mobile'&&channel!=='email')return out({error:'Invalid OTP channel.'},400);
  if(channel==='email'?!isTestEmail(identifier):!isTestMobile(identifier))return out({error:channel==='email'?'Use a fictional test email address.':'Use a reserved fictional test mobile number.'},400);
  const field=channel==='email'?'email':'mobile';
  if(!await reserve('otp:'+identifier))return out({error:'Too many attempts. Try later.'},429);
  if(b.action==='otp-request'){
   const challenge=randomUUID(),code=String(randomInt(0,1000000)).padStart(6,'0');
   const hash=await hashPortalOtp(otpPassword(channel,identifier,code));
   const issued=await transaction(async c=>{await c.query('select pg_advisory_xact_lock(784392613)');const u=(await c.query(`select id,version from welmity_admin.portal_test_accounts where ${field}=$1 and kind=$2 and active for update`,[identifier,kind])).rows[0];if(!u)return false;await c.query('delete from welmity_admin.portal_test_otp where expires_at<=now() or account_id=$1',[u.id]);await c.query("insert into welmity_admin.portal_test_otp(id,account_id,account_version,code_hash,expires_at) values($1,$2,$3,$4,now()+interval '5 minutes')",[challenge,u.id,u.version,hash]);return true});
   // Never send a message or return the code to the browser. Explicitly enabled local test only.
   if(issued)console.info(`[WELMITY LOCAL TEST OTP] ${challenge}: ${code} (${channel})`);
   return out({challenge,message:'If the test account is eligible, its code is available in the local development terminal.'});
  }
  if(!validChallenge(b.challenge)||typeof b.code!=='string'||!/^\d{6}$/.test(b.code))return out({error:'Enter a six-digit code.'},400);
  const challenge=b.challenge,code=b.code;
  const t=await transaction(async c=>{await c.query('select pg_advisory_xact_lock(784392613)');const u=(await c.query(`select a.id,o.code_hash,o.attempts from welmity_admin.portal_test_otp o join welmity_admin.portal_test_accounts a on a.id=o.account_id where o.id=$1 and a.${field}=$2 and a.kind=$3 and a.active and a.version=o.account_version and o.expires_at>now() and o.attempts<5 for update of a,o`,[challenge,identifier,kind])).rows[0];const ok=await verifyPassword(otpPassword(channel,identifier,code),u?.code_hash??dummyHash);if(!u)return null;if(!ok){await c.query('update welmity_admin.portal_test_otp set attempts=attempts+1 where id=$1',[challenge]);return null}await c.query('delete from welmity_admin.portal_test_otp where id=$1',[challenge]);return issueSession(c,u.id)});
  return t?responseCookie(out({ok:true}),t):out({error:'Invalid or expired code.'},401);
 }
 if(b.action!=='login'||(!isTestUsername(identifier)&&!isTestEmail(identifier))||typeof b.password!=='string'||Buffer.byteLength(b.password)>256)return out({error:'Invalid credentials.'},400);
 const password=b.password;if(!await reserve(identifier))return out({error:'Too many attempts. Try later.'},429);
 const t=await transaction(async c=>{await c.query('select pg_advisory_xact_lock(784392613)');const u=(await c.query('select id,kind,active,password_hash from welmity_admin.portal_test_accounts where username=$1 or email=$1 for update',[identifier])).rows[0];const ok=await verifyPassword(password,u?.password_hash??dummyHash);if(!u||!ok||!u.active||u.kind!==kind)return null;return issueSession(c,u.id)});return t?responseCookie(out({ok:true}),t):out({error:'Invalid credentials.'},401);
 }catch{return out({error:'Test portal unavailable.'},503)}}
