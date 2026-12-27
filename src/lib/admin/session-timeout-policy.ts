import {productionTotp} from './security-environment';
export function sessionTimeoutEnabled(env:Record<string,string|undefined>){return productionTotp(env)&&(env.WELMITY_ADMIN_SESSION_TIMEOUT_ENABLED??'true')==='true'||env.NODE_ENV==='development'&&env.WELMITY_ADMIN_ORIGIN==='http://localhost:3000'&&env.WELMITY_ADMIN_MFA_ENFORCEMENT_ENABLED==='true'&&env.WELMITY_ADMIN_SESSION_CENTRE_ENABLED==='true'&&env.WELMITY_ADMIN_SESSION_TIMEOUT_ENABLED==='true';}
export type TimeoutPolicy={absoluteMinutes:number;idleMinutes:number;trial:boolean};
export function parseTimeoutPolicy(input:unknown):TimeoutPolicy|null{
 if(!input||typeof input!=='object'||Array.isArray(input))return null;
 const p=input as Record<string,unknown>;const a=p.absoluteMinutes,i=p.idleMinutes;
 if(typeof a!=='number'||typeof i!=='number'||!Number.isSafeInteger(a)||!Number.isSafeInteger(i)||a<1||a>60||i<1||i>a||typeof p.trial!=='boolean')return null;
 return {absoluteMinutes:a,idleMinutes:i,trial:p.trial};
}
