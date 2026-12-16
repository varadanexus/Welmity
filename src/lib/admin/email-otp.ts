import {createHmac,randomInt,timingSafeEqual} from 'node:crypto';
export const TEST_EMAIL='admin-otp-test@example.com';
export type OtpMode='simulation'|'live';
export function verificationMode(nodeEnv:string|undefined,origin:string,simulation:string|undefined,live:string|undefined,delivery:string|undefined):OtpMode|null {
 if(simulation==='true')return nodeEnv==='development'&&origin==='http://localhost:3000'&&live!=='true'&&delivery!=='true'?'simulation':null;
 if(live==='true'&&delivery==='true'&&(origin.startsWith('https://')||(nodeEnv==='development'&&origin==='http://localhost:3000')))return 'live';
 return null;
}
export function eligibleEmail(mode:OtpMode,email:string,owner:boolean){
 if(mode==='simulation')return !owner&&email===TEST_EMAIL;
 return email.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)&&!/@(?:example\.(?:com|net|org)|[^@]*\.(?:invalid|test|localhost)|localhost)$/i.test(email);
}
export const makeOtp=()=>String(randomInt(0,1000000)).padStart(6,'0');
export const validOtp=(v:unknown):v is string=>typeof v==='string'&&/^\d{6}$/.test(v);
export const validChallenge=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(v);
export function otpDigest(key:string,mode:OtpMode,id:string,user:string,sessionHash:string,email:string,code:string){
 if(!/^[A-Za-z0-9_-]{43}$/.test(key)||Buffer.from(key,'base64url').length!==32||!validOtp(code)||!validChallenge(id)||!validChallenge(user)||! /^[a-f0-9]{64}$/.test(sessionHash))throw Error('Invalid OTP configuration or input');
 return createHmac('sha256',Buffer.from(key,'base64url')).update(JSON.stringify(['welmity-admin-email-v1',mode,id,user,sessionHash,email,code])).digest('hex');
}
export function sameDigest(a:string,b:string){return /^[a-f0-9]{64}$/.test(a)&&/^[a-f0-9]{64}$/.test(b)&&timingSafeEqual(Buffer.from(a,'hex'),Buffer.from(b,'hex'));}
