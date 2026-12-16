import type {PoolClient} from 'pg';
import {randomUUID} from 'node:crypto';
import {allowlisted,normalizeOtpLogin} from './otp-login';
import {mfaEligible} from './mfa-policy';
import {contactChannelAllowed,contactDigest,maskContact,type ContactChannel} from './mfa-contact-policy';
import {makeOtp,sameDigest} from './email-otp';
import {sha} from './security';
import {effectiveRolePolicy,type EffectivePolicy} from './mfa-role-policy-db';
import {methodAllowed} from './mfa-role-policy';
const S='welmity_admin.';
type Account={user_id:string;method:string;email:string;verified:boolean;is_owner:boolean;mobile_e164:string|null;mobile_verified:boolean;policy?:EffectivePolicy|null;};
// All calls occur under the existing shared MFA transaction lock.
async function account(c:PoolClient,pendingHash:string):Promise<Account|null>{
 const u=(await c.query<Account>(`select p.user_id,p.method,u.email,u.email_verified_at is not null as verified,r.is_owner,u.mobile_e164,u.mobile_verified_at is not null as mobile_verified from ${S}admin_mfa_pending p join ${S}admin_mfa_active a on a.user_id=p.user_id and a.factor_id=p.factor_id join ${S}users u on u.id=p.user_id join ${S}roles r on r.id=u.role_id where p.token_hash=$1 and p.expires_at>clock_timestamp() and p.attempts<5 and p.account_revision=u.xmin::text||':'||r.xmin::text and u.active and not u.must_change_password for update of p,a,u,r`,[pendingHash])).rows[0];return u&&mfaEligible(process.env,u.email,u.verified,u.is_owner)?{...u,policy:await effectiveRolePolicy(c,u.user_id)}:null;
}
function destination(u:Account,channel:ContactChannel){const to=channel==='email'?u.email:u.mobile_e164;return methodAllowed(u.policy??null,channel)&&contactChannelAllowed(u.method,channel,process.env)&&to&&normalizeOtpLogin(channel,to)===to&&allowlisted(channel,to,process.env)&&(channel==='email'?u.verified:u.mobile_verified)?to:null;}
export async function contactOptions(c:PoolClient,pending:string){const u=await account(c,sha(pending));if(!u)return {};const result:Partial<Record<ContactChannel,string>>={};for(const channel of ['email','whatsapp'] as const){const to=destination(u,channel);if(to)result[channel]=maskContact(channel,to);}return result;}
async function reserve(c:PoolClient,user:string,channel:ContactChannel){
 const cooldown=`admin-mfa-contact:cooldown:${user}:${channel}`,limit=`admin-mfa-contact:send:${user}`;
 const wait=(await c.query<{remaining:number}>(`select greatest(1,ceil(extract(epoch from (expires_at-clock_timestamp()))))::int as remaining from ${S}login_limits where bucket=$1 and expires_at>clock_timestamp()`,[cooldown])).rows[0];if(wait)return Math.min(30,wait.remaining);
 const count=(await c.query<{attempts:number;remaining:number}>(`select attempts,greatest(1,ceil(extract(epoch from (expires_at-clock_timestamp()))))::int as remaining from ${S}login_limits where bucket=$1 and expires_at>clock_timestamp()`,[limit])).rows[0];if(count&&count.attempts>=5)return Math.min(900,count.remaining);
 await c.query(`insert into ${S}login_limits as lim(bucket,attempts,expires_at) values($1,1,clock_timestamp()+interval '15 minutes') on conflict(bucket) do update set attempts=case when lim.expires_at<=clock_timestamp() then 1 else lim.attempts+1 end,expires_at=case when lim.expires_at<=clock_timestamp() then excluded.expires_at else lim.expires_at end`,[limit]);
 await c.query(`insert into ${S}login_limits(bucket,attempts,expires_at) values($1,1,clock_timestamp()+interval '30 seconds') on conflict(bucket) do update set attempts=1,expires_at=excluded.expires_at`,[cooldown]);return 0;
}
export type SendResult={status:'denied'}|{status:'limited';retryAfter:number}|{status:'send';user:string;pendingHash:string;id:string;channel:ContactChannel;to:string;code:string};
export async function prepareContact(c:PoolClient,pending:string,channel:ContactChannel):Promise<SendResult>{
 const pendingHash=sha(pending),u=await account(c,pendingHash);if(!u)return {status:'denied'};const to=destination(u,channel);if(!to)return {status:'denied'};const retryAfter=await reserve(c,u.user_id,channel);if(retryAfter)return {status:'limited',retryAfter};
 const id=randomUUID(),code=makeOtp(),digest=contactDigest(process.env.WELMITY_ADMIN_OTP_PEPPER??'',u.user_id,pendingHash,id,channel,to,code);
 await c.query(`insert into ${S}admin_mfa_contact_challenges(user_id,pending_hash,id,channel,code_hash,status) values($1,$2,$3,$4,$5,'pending') on conflict(user_id) do update set pending_hash=excluded.pending_hash,id=excluded.id,channel=excluded.channel,code_hash=excluded.code_hash,status='pending'`,[u.user_id,pendingHash,id,channel,digest]);
 await c.query(`insert into ${S}audit(actor_id,action,module,target) values($1,$2,'users','')`,[u.user_id,'mfa_contact_requested_'+channel]);return {status:'send',user:u.user_id,pendingHash,id,channel,to,code};
}
export async function recordContactDelivery(c:PoolClient,s:Extract<SendResult,{status:'send'}>,accepted:boolean){
 const u=await account(c,s.pendingHash);const valid=!!u&&u.user_id===s.user&&destination(u,s.channel)===s.to;const status=accepted&&valid?'accepted':'failed';
 const result=await c.query(`update ${S}admin_mfa_contact_challenges set status=$4,code_hash=case when $4='accepted' then code_hash else null end where user_id=$1 and pending_hash=$2 and id=$3 and status='pending' returning user_id`,[s.user,s.pendingHash,s.id,status]);
 if(result.rowCount)await c.query(`insert into ${S}audit(actor_id,action,module,target) values($1,$2,'users','')`,[s.user,status==='accepted'?'mfa_contact_provider_accepted':'mfa_contact_delivery_failed']);return status==='accepted'&&!!result.rowCount;
}
// Existing finishMfa owns attempt accounting, challenge deletion and session issuance.
export async function verifyContact(c:PoolClient,user:string,pending:string,channel:ContactChannel,code:string){
 const hash=sha(pending),u=await account(c,hash);if(!u||u.user_id!==user)return false;const to=destination(u,channel);if(!to)return false;
 const row=(await c.query<{id:string;code_hash:string}>(`select id,code_hash from ${S}admin_mfa_contact_challenges where user_id=$1 and pending_hash=$2 and channel=$3 and status='accepted' for update`,[user,hash,channel])).rows[0];return !!row&&sameDigest(row.code_hash,contactDigest(process.env.WELMITY_ADMIN_OTP_PEPPER??'',user,hash,row.id,channel,to,code));
}
