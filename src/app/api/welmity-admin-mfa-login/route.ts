import {adminMaintenanceEnabled,adminMaintenanceResponse} from '../../../lib/admin/maintenance';
import {NextRequest,NextResponse} from 'next/server';
import {withAutoAlerts} from '../../../lib/admin/auto-alert-delivery';
import {authTransaction as transaction} from '../../../lib/admin/db';
import {deviceCookie} from '../../../lib/admin/device-policy';
import {sha} from '../../../lib/admin/security';
import {productionTotp,validBrowserToken} from '../../../lib/admin/otp-login';
import {mfaLocal} from '../../../lib/admin/mfa-policy';
import {recoveryCodesEnabled,normalizeRecoveryCode} from '../../../lib/admin/mfa-recovery-codes';
import {dispatchSecurityNotice} from '../../../lib/admin/security-notifications';
import {contactMfaEnabled} from '../../../lib/admin/mfa-contact-policy';
import {pendingRolePolicy} from '../../../lib/admin/mfa-role-policy-db';
import {methodAllowed} from '../../../lib/admin/mfa-role-policy';
import {contactOptions,prepareContact,recordContactDelivery} from '../../../lib/admin/mfa-contact';
import {sendEmailOtp} from '../../../lib/server/messaging';
import {sendWhatsAppTemplateOtp} from '../../../lib/server/whatsapp-messaging';
import {pendingHash,mfaLock,finishMfa,pendingCookie,clearPending} from '../../../lib/admin/mfa-enforcement';
export const runtime='nodejs';export const dynamic='force-dynamic';
const out=(v:unknown,status=200)=>NextResponse.json(v,{status,headers:{'Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer'}});
export async function GET(r:NextRequest){
 if(adminMaintenanceEnabled())return adminMaintenanceResponse();
try{if(productionTotp(process.env)){
 const challenge=r.cookies.get(pendingCookie)?.value;
 if(!validBrowserToken(challenge))return out({error:'Sign in again.'},401);
 return out(await transaction(async c=>{
  const hash=pendingHash(challenge);
  const available=(await c.query(`select exists(select from welmity_admin.admin_mfa_pending p join welmity_admin.admin_mfa_recovery_codes x on x.factor_id=p.factor_id where p.token_hash=$1 and p.expires_at>clock_timestamp() and p.attempts<5 and x.used_at is null) available`,[hash])).rows[0].available;
  return {contacts:{},recoveryCodes:available&&recoveryCodesEnabled(process.env)&&methodAllowed(await pendingRolePolicy(c,hash),'recovery')};
 }));
}if(!mfaLocal(process.env))return out({recoveryCodes:false,contacts:{}});const pending=r.cookies.get(pendingCookie)?.value;const options=validBrowserToken(pending)?await transaction(async c=>{await mfaLock(c);const policy=await pendingRolePolicy(c,sha(pending));return {recoveryCodes:recoveryCodesEnabled(process.env)&&methodAllowed(policy,'recovery'),contacts:contactMfaEnabled(process.env)?await contactOptions(c,pending):{}}}):{recoveryCodes:recoveryCodesEnabled(process.env),contacts:{}};return out(options);}catch{return out({error:'MFA options unavailable.'},503)}}
export async function POST(r:NextRequest){
 if(adminMaintenanceEnabled())return adminMaintenanceResponse();
try{
 const production=productionTotp(process.env);
 if(!production&&!mfaLocal(process.env))return out({error:'MFA disabled.'},404);
 if(r.headers.get('origin')!==process.env.WELMITY_ADMIN_ORIGIN)return out({error:'Invalid request origin.'},403);
 if(!r.headers.get('content-type')?.startsWith('application/json'))return out({error:'JSON required.'},415);
 const raw=await r.text();if(raw.length>1000)return out({error:'Request too large.'},413);
 let b:Record<string,unknown>;try{const v=JSON.parse(raw);if(!v||typeof v!=='object'||Array.isArray(v))throw Error();b=v;}catch{return out({error:'Invalid request.'},400)}
 const pending=r.cookies.get(pendingCookie)?.value;
 if(b.action==='cancel'){if(validBrowserToken(pending))await transaction(async c=>{await mfaLock(c);await c.query('delete from welmity_admin.admin_mfa_pending where token_hash=$1',[pendingHash(pending)]);});return clearPending(out({ok:true}));}
 if(production&&(b.action!=='verify'||(b.kind!==undefined&&b.kind!=='totp'&&b.kind!=='recovery')))return out({error:'Authenticator code required.'},403);
 if(b.action==='send-contact'){
  if(!contactMfaEnabled(process.env)||!validBrowserToken(pending)||b.consent!==true||(b.channel!=='email'&&b.channel!=='whatsapp'))return out({error:'This verification method is unavailable.'},403);
  const channel=b.channel;const prepared=await transaction(async c=>{await mfaLock(c);return prepareContact(c,pending,channel)});
  if(prepared.status==='denied')return out({error:'This verification method is unavailable or the challenge expired.'},403);
  if(prepared.status==='limited'){const response=out({error:'Please wait before requesting another code.',retryAfter:prepared.retryAfter},429);response.headers.set('Retry-After',String(prepared.retryAfter));return response;}
  let accepted=false;try{if(channel==='email')await sendEmailOtp(prepared.to,prepared.code);else await sendWhatsAppTemplateOtp(prepared.to,prepared.code);accepted=true;}catch{/* No provider details or secrets in logs. No automatic retry. */}
  const valid=await transaction(async c=>{await mfaLock(c);return recordContactDelivery(c,prepared,accepted)});
  if(!valid)return out({error:'Delivery could not be confirmed or the sign-in challenge changed. Try another method or request a fresh code after the cooldown.'},503);
  return out({ok:true,retryAfter:30,message:'Code request accepted by provider. Use only the latest requested code before your original sign-in challenge expires.'});
 }
 const kind=b.kind===undefined||b.kind==='totp'?'totp':b.kind==='recovery'?'recovery':b.kind==='email'||b.kind==='whatsapp'?b.kind:null;
 if(b.action!=='verify'||!kind||typeof b.code!=='string'||(kind==='recovery'?(!recoveryCodesEnabled(process.env)||!normalizeRecoveryCode(b.code)):!/^\d{6}$/.test(b.code))||((kind==='email'||kind==='whatsapp')&&!contactMfaEnabled(process.env))||!validBrowserToken(pending))return out({error:'Invalid or expired authentication challenge. Start sign-in again.'},401);
 const code=b.code;const result=await withAutoAlerts(async c=>{await mfaLock(c);return finishMfa(c,pending,code,kind,r.headers.get('user-agent')??'',r.cookies.get(deviceCookie)?.value)});
 if(!result)return out({error:'Invalid, expired or already used code. Start sign-in again if the attempt limit is reached.'},401);
 await dispatchSecurityNotice(result.notice);const response=clearPending(out({ok:true}));response.cookies.set('welmity_admin_session',result.session,{httpOnly:true,sameSite:'strict',secure:production,path:'/',maxAge:3600});return response;
 }catch{console.error('Welmity MFA verification unavailable');return out({error:'MFA verification unavailable.'},503)}}
