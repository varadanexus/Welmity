import {productionTotp} from './security-environment';
import {createHash,randomBytes} from 'node:crypto';
export const RECOVERY_CODE_COUNT=10;
export function recoveryCodesEnabled(env:Record<string,string|undefined>){return productionTotp(env)&&(env.WELMITY_ADMIN_MFA_RECOVERY_CODES_ENABLED??'true')==='true'||env.NODE_ENV==='development'&&env.WELMITY_ADMIN_ORIGIN==='http://localhost:3000'&&env.WELMITY_ADMIN_MFA_ENFORCEMENT_ENABLED==='true'&&env.WELMITY_ADMIN_MFA_RECOVERY_CODES_ENABLED==='true';}
// 128 random bits per code; formatting is purely for legibility.
export function normalizeRecoveryCode(input:unknown):string|null{
 if(typeof input!=='string'||input.length>64)return null;
 const s=input.trim();if(!/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{8}){3})$/i.test(s))return null;
 return s.replace(/-/g,'').toLowerCase();
}
export function recoveryCodeDigest(user:string,factor:string,code:string){const normalized=normalizeRecoveryCode(code);if(!normalized)throw Error('Invalid recovery code format');return createHash('sha256').update(JSON.stringify(['welmity-mfa-recovery-v1',user,factor,normalized])).digest('hex');}
export function generateRecoveryCodes(){const codes=new Set<string>();while(codes.size<RECOVERY_CODE_COUNT){const hex=randomBytes(16).toString('hex').toUpperCase();codes.add(hex.match(/.{8}/g)!.join('-'));}return [...codes];}
