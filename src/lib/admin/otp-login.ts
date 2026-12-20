import {createHmac} from 'node:crypto';
export type LoginChannel='email'|'whatsapp';
export const isChannel=(v:unknown):v is LoginChannel=>v==='email'||v==='whatsapp';
export const localOtpLogin=(nodeEnv:string|undefined,origin:string,flag:string|undefined)=>nodeEnv==='development'&&origin==='http://localhost:3000'&&flag==='true';
export function channelEnabled(channel:LoginChannel,env:Record<string,string|undefined>){return localOtpLogin(env.NODE_ENV,env.WELMITY_ADMIN_ORIGIN??'',env.WELMITY_ADMIN_OTP_LOGIN_ENABLED)&&(channel==='email'?env.WELMITY_EMAIL_ENABLED==='true':env.WELMITY_WHATSAPP_ENABLED==='true');}
export function normalizeOtpLogin(channel:LoginChannel,input:unknown):string|null{if(typeof input!=='string'||input.length>254)return null;const s=input.trim();return channel==='email'?(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)?s.toLowerCase():null):(/^\+[1-9]\d{7,14}$/.test(s)?s:null);}
export function allowlisted(channel:LoginChannel,identifier:string,env:Record<string,string|undefined>){const email=env.WELMITY_ADMIN_OTP_TEST_EMAIL;const mobile=env.WELMITY_ADMIN_MOBILE_TEST_RECIPIENT;return typeof email==='string'&&normalizeOtpLogin('email',email)===email&&!/@(?:example\.(?:com|net|org)|[^@]*\.(?:invalid|test|localhost)|localhost)$/i.test(email)&& (channel==='email'?identifier===email:typeof mobile==='string'&&identifier===mobile&&!/^\+120255501\d{2}$/.test(mobile));}
export const validBrowserToken=(v:unknown):v is string=>typeof v==='string'&&/^[\w-]{43}$/.test(v);
// A distinct local session token format is rejected by the pre-existing production actor.
// Separate opt-in for existing authenticator factors. Never enables OTP login or enrollment.
export function productionTotp(env:Record<string,string|undefined>){
  return env.NODE_ENV==='production' && env.WELMITY_ADMIN_ORIGIN==='https://www.welmity.com'
    && env.WELMITY_ADMIN_PRODUCTION_TOTP_ENABLED==='true'
    && (env.CONTEXT===undefined || env.CONTEXT==='production');
}
export function validAdminSessionToken(v:unknown,nodeEnv:string|undefined,origin:string,flag:string|undefined):v is string{return validBrowserToken(v)||
 (typeof v==='string'&&/^P[\w-]{43}$/.test(v)&&nodeEnv==='production'&&origin===process.env.WELMITY_ADMIN_ORIGIN&&productionTotp(process.env))||
 (typeof v==='string'&&/^L[\w-]{43}$/.test(v)&&localOtpLogin(nodeEnv,origin,flag))||(typeof v==='string'&&/^M[\w-]{43}$/.test(v)&&nodeEnv==='development'&&origin==='http://localhost:3000'&&process.env.WELMITY_ADMIN_MFA_ENFORCEMENT_ENABLED==='true');}
export function loginDigest(key:string,channel:LoginChannel,challenge:string,user:string,browserHash:string,revision:string,identifier:string,code:string){if(!/^[A-Za-z0-9_-]{43}$/.test(key)||Buffer.from(key,'base64url').length!==32||!/^\d{6}$/.test(code)||!/^\w{8}-\w{4}-\w{4}-\w{4}-\w{12}$/.test(challenge)||!/^\w{8}-\w{4}-\w{4}-\w{4}-\w{12}$/.test(user)||! /^[a-f0-9]{64}$/.test(browserHash))throw Error('Invalid OTP configuration or input');return createHmac('sha256',Buffer.from(key,'base64url')).update(JSON.stringify(['welmity-admin-login-local-v1',channel,challenge,user,browserHash,revision,identifier,code])).digest('hex');}
