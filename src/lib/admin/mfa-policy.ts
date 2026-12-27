import {productionTotp} from './security-environment';
export function mfaLocal(env:Record<string,string|undefined>){return env.NODE_ENV==='development'&&env.WELMITY_ADMIN_ORIGIN==='http://localhost:3000'&&env.WELMITY_ADMIN_MFA_ENFORCEMENT_ENABLED==='true';}
export function mfaEligible(env:Record<string,string|undefined>,email:string,verified:boolean,owner:boolean){return productionTotp(env)?verified===true:mfaLocal(env)&&verified&&!owner&&!!env.WELMITY_ADMIN_OTP_TEST_EMAIL&&email===env.WELMITY_ADMIN_OTP_TEST_EMAIL;}
export function mfaSessionToken(value:unknown,env:Record<string,string|undefined>):value is string{return productionTotp(env)?typeof value==='string'&&/^P[\w-]{43}$/.test(value):typeof value==='string'&&/^M[\w-]{43}$/.test(value)&&mfaLocal(env);}
