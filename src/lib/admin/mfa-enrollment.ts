import {productionTotp} from './security-environment';
import {createCipheriv,createDecipheriv,createHmac,randomBytes,timingSafeEqual} from 'node:crypto';

// Enrollment only. No session issuance or login enforcement in this module.
export function trialEnabled(env:Record<string,string|undefined>){
  return productionTotp(env)&&(env.WELMITY_ADMIN_MFA_ENROLLMENT_ENABLED??'true')==='true'||env.NODE_ENV==='development'&&env.WELMITY_ADMIN_ORIGIN==='http://localhost:3000'&&env.WELMITY_ADMIN_MFA_ENROLLMENT_ENABLED==='true';
}
export function eligible(env:Record<string,string|undefined>,email:string,verified:boolean,owner:boolean){
  return productionTotp(env)?trialEnabled(env)&&verified:trialEnabled(env)&&verified&&!owner&&!!env.WELMITY_ADMIN_OTP_TEST_EMAIL&&email===env.WELMITY_ADMIN_OTP_TEST_EMAIL;
}
const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function base32(bytes:Buffer){let acc=0,bits=0,out='';for(const b of bytes){acc=(acc<<8)|b;bits+=8;while(bits>=5){bits-=5;out+=alphabet[(acc>>>bits)&31];}}if(bits)out+=alphabet[(acc<<(5-bits))&31];return out;}
export const makeSecret=()=>randomBytes(20);
export function enrollmentUri(email:string,secret:Buffer){return `otpauth://totp/${encodeURIComponent('WELMITY:'+email)}?secret=${base32(secret)}&issuer=WELMITY&algorithm=SHA1&digits=6&period=30`;}
function encryptionKey(raw:string){if(!/^[A-Za-z0-9_-]{43}$/.test(raw))throw Error('Invalid enrollment key');const key=Buffer.from(raw,'base64url');if(key.length!==32||key.toString('base64url')!==raw)throw Error('Invalid enrollment key');return key;}
const aad=(user:string,id:string)=>Buffer.from(JSON.stringify(['welmity-mfa-enrollment-v1',user,id]));
export function encryptSecret(raw:string,secret:Buffer,user:string,id:string){if(secret.length!==20)throw Error('Invalid secret');const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',encryptionKey(raw),iv);c.setAAD(aad(user,id));const encrypted=Buffer.concat([c.update(secret),c.final()]);return Buffer.concat([iv,c.getAuthTag(),encrypted]).toString('base64url');}
export function decryptSecret(raw:string,value:string,user:string,id:string){const b=Buffer.from(value,'base64url');if(b.length!==48)throw Error('Invalid encrypted secret');const d=createDecipheriv('aes-256-gcm',encryptionKey(raw),b.subarray(0,12));d.setAAD(aad(user,id));d.setAuthTag(b.subarray(12,28));return Buffer.concat([d.update(b.subarray(28)),d.final()]);}
export function totp(secret:Buffer,step:number){if(!Number.isSafeInteger(step)||step<0)throw Error('Invalid step');const counter=Buffer.alloc(8);counter.writeBigUInt64BE(BigInt(step));const h=createHmac('sha1',secret).update(counter).digest(),offset=h[h.length-1]&15;return String((h.readUInt32BE(offset)&0x7fffffff)%1000000).padStart(6,'0');}
export function matchingStep(secret:Buffer,code:string,nowMs:number,lastStep=-1){if(!/^\d{6}$/.test(code)||!Number.isFinite(nowMs))return null;const step=Math.floor(nowMs/30000);for(const n of [step,step-1,step+1])if(n>=0&&n>lastStep&&timingSafeEqual(Buffer.from(totp(secret,n)),Buffer.from(code)))return n;return null;}
