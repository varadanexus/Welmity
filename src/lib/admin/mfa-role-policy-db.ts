import {productionTotp} from './otp-login';
import type {PoolClient} from 'pg';
import {rolePolicyEnabled,methodAllowed,type RoleMethod} from './mfa-role-policy';
const S='welmity_admin.';
export type EffectivePolicy={required:boolean;methods:RoleMethod[]};
// A named policy remains individual unless the owner applies a role-wide policy.
// Drafts for other accounts/roles do not change authentication.
export async function effectiveRolePolicy(c:PoolClient,user:string):Promise<EffectivePolicy|null>{
 if(!productionTotp(process.env)&&!rolePolicyEnabled(process.env))return null;
 if(productionTotp(process.env))return (await c.query<EffectivePolicy>(`select p.required,p.methods from welmity_admin.admin_mfa_role_policies p join welmity_admin.users u on u.role_id=p.role_id join welmity_admin.roles r on r.id=u.role_id where u.id=$1 and u.active and not u.qa_account and not r.is_owner and (p.trial_user_id=u.id or to_jsonb(p)->>'role_wide'='true')`,[user])).rows[0]??null;
 return (await c.query<EffectivePolicy>(`select p.required,p.methods from ${S}admin_mfa_role_policies p join ${S}users u on u.id=p.trial_user_id and u.role_id=p.role_id join ${S}roles r on r.id=u.role_id join ${S}admin_mfa_active a on a.user_id=u.id where u.id=$1 and u.email=$2 and u.email_verified_at is not null and u.active and not r.is_owner`,[user,process.env.WELMITY_ADMIN_OTP_TEST_EMAIL??''])).rows[0]??null;
}
export async function pendingRolePolicy(c:PoolClient,hash:string):Promise<EffectivePolicy|null>{
 if(!productionTotp(process.env)&&!rolePolicyEnabled(process.env))return null;
 const row=(await c.query<{user_id:string}>(`select p.user_id from ${S}admin_mfa_pending p join ${S}users u on u.id=p.user_id join ${S}roles r on r.id=u.role_id where p.token_hash=$1 and p.expires_at>clock_timestamp() and p.attempts<5 and p.account_revision=u.xmin::text||':'||r.xmin::text`,[hash])).rows[0];
 return row?effectiveRolePolicy(c,row.user_id):null;
}
export async function roleMethodAllowed(c:PoolClient,user:string,method:RoleMethod){return methodAllowed(await effectiveRolePolicy(c,user),method);}
