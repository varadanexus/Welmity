import {productionTotp} from './security-environment';
export const ROLE_METHODS=['totp','recovery','email','whatsapp'] as const;
export type RoleMethod=typeof ROLE_METHODS[number];
export type RolePolicy={required:boolean;methods:RoleMethod[];graceDays:number;trial:boolean};
export function rolePolicyEnabled(env:Record<string,string|undefined>){return productionTotp(env)&&(env.WELMITY_ADMIN_MFA_ROLE_POLICY_ENABLED??'true')==='true'||env.NODE_ENV==='development'&&env.WELMITY_ADMIN_ORIGIN==='http://localhost:3000'&&env.WELMITY_ADMIN_MFA_ENFORCEMENT_ENABLED==='true'&&env.WELMITY_ADMIN_MFA_ROLE_POLICY_ENABLED==='true';}
export function parseRolePolicy(v:unknown):RolePolicy|null{
 if(!v||typeof v!=='object'||Array.isArray(v))return null;
 const b=v as Record<string,unknown>;
 if(typeof b.required!=='boolean'||typeof b.trial!=='boolean'||typeof b.graceDays!=='number'||!Number.isInteger(b.graceDays)||b.graceDays<0||b.graceDays>30||!Array.isArray(b.methods)||!b.methods.includes('totp')||b.methods.some(x=>!ROLE_METHODS.includes(x))||new Set(b.methods).size!==b.methods.length)return null;
 return {required:b.required,trial:b.trial,graceDays:b.graceDays,methods:ROLE_METHODS.filter(x=>(b.methods as unknown[]).includes(x))};
}
export function methodAllowed(policy:Pick<RolePolicy,'methods'>|null,method:RoleMethod){return method==='totp'||!policy||policy.methods.includes(method);}
