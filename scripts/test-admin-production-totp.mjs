import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {randomBytes} from 'node:crypto';
import {productionTotp,validAdminSessionToken} from '../src/lib/admin/otp-login.ts';
import {encryptSecret,totp} from '../src/lib/admin/mfa-enrollment.ts';
import {sha} from '../src/lib/admin/security.ts';

// Isolated process. No database, Next runtime, real credentials or providers.
const origin='https://www.welmity.com', key=randomBytes(32).toString('base64url');
const env={NODE_ENV:'production',CONTEXT:'production',WELMITY_ADMIN_ORIGIN:origin,
 WELMITY_ADMIN_PRODUCTION_TOTP_ENABLED:'true',WELMITY_ADMIN_MFA_ENCRYPTION_KEY:key};
Object.assign(process.env,env);
for(const override of [{CONTEXT:'deploy-preview'},{CONTEXT:'branch-deploy'},{NODE_ENV:'development'},
 {WELMITY_ADMIN_ORIGIN:origin+'.invalid'},{WELMITY_ADMIN_PRODUCTION_TOTP_ENABLED:undefined}])
 assert.equal(productionTotp({...env,...override}),false);
const mocks=`
export const NextResponse={json:(body,{status})=>({body,status,cookies:{set(k,v,o){this[k]={v,...o}}}})};
export const NextRequest=class {};
export const withAutoAlerts=fn=>fn(globalThis.db), transaction=withAutoAlerts;
export const deviceCookie='device',roleMethodAllowed=()=>true, issueTimedMfaSession=()=>false;
export const recordAlertAudit=()=>{},recordMfaSession=()=>{},recognizeMfaLogin=()=>{};
export const dispatchSecurityNotice=n=>{if(n)throw Error('Unexpected notice')};
const denied=()=>{throw Error('Unexpected secondary path')};
export {denied as prepareSecurityNotice,denied as verifyContact,denied as recoveryCodesEnabled,
 denied as recoveryCodeDigest,denied as normalizeRecoveryCode,denied as contactMfaEnabled,
 denied as pendingRolePolicy,denied as methodAllowed,denied as contactOptions,denied as prepareContact,
 denied as recordContactDelivery,denied as sendEmailOtp,denied as sendWhatsAppTemplateOtp};`;
registerHooks({resolve(name,ctx,next){
 if(name.startsWith('node:')||name.endsWith('.ts'))return next(name,ctx);
 if(/\/(security|mfa-enrollment|otp-login|mfa-policy|mfa-enforcement)$/.test(name))return next(name+'.ts',ctx);
 return {url:'data:text/javascript,'+encodeURIComponent(mocks),shortCircuit:true};
}});
const {beginMfa,pendingResponse,finishMfa}=await import('../src/lib/admin/mfa-enforcement.ts');
const {GET,POST}=await import('../src/app/api/welmity-admin-mfa-login/route.ts');
const secret=randomBytes(20),step=57000000,code=totp(secret,step);
const row={user_id:'staff',factor_id:'factor',active:true,verified:true,is_owner:false,method:'password',
 email:'staff@example.invalid',attempts:0,now_ms:String(step*30000),last_step:step-1,
 encrypted_secret:encryptSecret(key,secret,'staff','factor')};
let enrolled=false,pendingHash,sessionHash,proof;
const db=globalThis.db={async query(sql,args){
 if(sql.startsWith('select a.factor_id'))return {rows:enrolled?[row]:[]};
 if(sql.includes('insert into welmity_admin.admin_mfa_pending'))pendingHash=args[2];
 else if(sql.startsWith('select p.user_id'))return {rows:pendingHash===args[0]?[row]:[]};
 else if(sql.includes('login_limits'))return {rows:[{attempts:1}]};
 else if(sql.includes('set attempts=attempts+1'))row.attempts++;
 else if(sql.startsWith('delete from')){assert.equal(args.at(-1),pendingHash);pendingHash=null;return {rowCount:1}}
 else if(sql.includes('set last_step'))row.last_step=args[1];
 else if(sql.includes('set_config'))proof=args[0];
 else if(sql.includes('insert into welmity_admin.sessions')){assert.equal(proof,'staff:'+args[0]);sessionHash=args[0]}
 else if(!sql.includes('advisory_xact_lock'))throw Error('Unexpected query');
 return {rows:[]};
}};
assert.equal(await beginMfa(db,'owner','password'),null);
assert(validAdminSessionToken(randomBytes(32).toString('base64url'),'production',origin));
enrolled=true;
for(const field of ['is_owner','verified','active']){
 row[field]=!row[field];await assert.rejects(beginMfa(db,'staff','password'));row[field]=!row[field];
}
await assert.rejects(beginMfa(db,'staff','email'));
process.env.WELMITY_ADMIN_MFA_ENCRYPTION_KEY='';
await assert.rejects(beginMfa(db,'staff','password'));
Object.assign(process.env,env);
const pending=await beginMfa(db,'staff','password');
assert(!sessionHash);
const options=await GET({});
assert.deepEqual(options.body,{contacts:{},recoveryCodes:false});
const cookies=pendingResponse(options,pending).cookies;
assert(cookies.welmity_admin_mfa_pending.secure&&cookies.welmity_admin_mfa_pending.httpOnly);
assert.equal(cookies.welmity_admin_session.maxAge,0);
const post=(body,o=origin)=>POST({cookies:{get:k=>({value:cookies[k]?.v})},
 headers:new Headers({origin:o,'content-type':'application/json'}),text:async()=>JSON.stringify(body)});
const verify={action:'verify',kind:'totp',code};
assert.equal((await post(verify,'https://example.invalid')).status,403);
for(const kind of ['email','whatsapp','recovery']){
 assert.equal((await post({...verify,kind})).status,403);
 assert.equal(await finishMfa(db,pending,code,kind),null);
}
assert.equal((await post({action:'send-contact'})).status,403);
row.is_owner=true;
assert.equal((await post(verify)).status,401);
row.is_owner=false;
assert.equal((await post({...verify,code:'invalid'})).status,401);
assert(!sessionHash);
const result=await post(verify);
assert.equal(result.status,200);
const session=result.cookies.welmity_admin_session;
assert(session.secure&&session.httpOnly&&session.sameSite==='strict'&&session.maxAge===3600);
assert.equal(result.cookies.welmity_admin_mfa_pending.maxAge,0);
assert.equal(sha(session.v),sessionHash);
assert.equal(row.last_step,step);
const accepted=t=>validAdminSessionToken(t,'production',origin);
assert(accepted(session.v)&&!accepted('M'+session.v.slice(1))&&!accepted('L'+session.v.slice(1)));
assert.equal((await post(verify)).status,401);
const fresh=await beginMfa(db,'staff','password');
assert.equal(await finishMfa(db,fresh,code),null);
assert.equal(row.attempts,1);
delete process.env.WELMITY_ADMIN_PRODUCTION_TOTP_ENABLED;
assert(!accepted(session.v));
await assert.rejects(beginMfa(db,'staff','password'));
assert.equal((await post(verify)).status,404);
console.log('PASS: production TOTP flow, scope, replay, cookies and owner branch with simulated DB');
