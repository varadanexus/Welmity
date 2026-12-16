import {NextRequest,NextResponse} from 'next/server';
import {transaction} from '../../../lib/admin/db';
import {sha} from '../../../lib/admin/security';
import {validBrowserToken} from '../../../lib/admin/otp-login';
import {mfaLocal} from '../../../lib/admin/mfa-policy';
import {recoveryCodesEnabled,normalizeRecoveryCode} from '../../../lib/admin/mfa-recovery-codes';
import {dispatchSecurityNotice} from '../../../lib/admin/security-notifications';
import {mfaLock,finishMfa,pendingCookie,clearPending} from '../../../lib/admin/mfa-enforcement';
export const runtime='nodejs';export const dynamic='force-dynamic';
const out=(v:unknown,status=200)=>NextResponse.json(v,{status,headers:{'Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer'}});
export async function GET(){return out({recoveryCodes:recoveryCodesEnabled(process.env)});}
export async function POST(r:NextRequest){try{
 if(!mfaLocal(process.env))return out({error:'MFA trial disabled.'},404);
 if(r.headers.get('origin')!=='http://localhost:3000')return out({error:'Invalid request origin.'},403);
 if(!r.headers.get('content-type')?.startsWith('application/json'))return out({error:'JSON required.'},415);
 const raw=await r.text();if(raw.length>1000)return out({error:'Request too large.'},413);
 let b:Record<string,unknown>;try{const v=JSON.parse(raw);if(!v||typeof v!=='object'||Array.isArray(v))throw Error();b=v;}catch{return out({error:'Invalid request.'},400)}
 const pending=r.cookies.get(pendingCookie)?.value;
 if(b.action==='cancel'){if(validBrowserToken(pending))await transaction(async c=>{await mfaLock(c);await c.query('delete from welmity_admin.admin_mfa_pending where token_hash=$1',[sha(pending)]);});return clearPending(out({ok:true}));}
 const kind=b.kind===undefined||b.kind==='totp'?'totp':b.kind==='recovery'?'recovery':null;
 if(b.action!=='verify'||!kind||typeof b.code!=='string'||(kind==='totp'?!/^\d{6}$/.test(b.code):!recoveryCodesEnabled(process.env)||!normalizeRecoveryCode(b.code))||!validBrowserToken(pending))return out({error:'Invalid or expired authentication challenge. Start sign-in again.'},401);
 const code=b.code;const result=await transaction(async c=>{await mfaLock(c);return finishMfa(c,pending,code,kind)});
 if(!result)return out({error:'Invalid, expired or already used code. Start sign-in again if the attempt limit is reached.'},401);
 await dispatchSecurityNotice(result.notice);const response=clearPending(out({ok:true}));response.cookies.set('welmity_admin_session',result.session,{httpOnly:true,sameSite:'strict',secure:false,path:'/',maxAge:3600});return response;
 }catch{console.error('Welmity MFA verification unavailable');return out({error:'MFA verification unavailable.'},503)}}
