import {productionTotp} from './security-environment';
import type {PoolClient} from 'pg';
import {isExtraSecurityEvent} from './security-notice';
// Scope capture to the actual checked-out transaction client, not a global event scan.
const captures=new WeakMap<PoolClient,string[]>();
export async function recordOwnerPolicyAlert(c:PoolClient,actor:string,recipient:string,role:string,action:'mfa_role_policy_changed'|'session_role_policy_changed'){
 const ids=captures.get(c);
 if(!ids||process.env.WELMITY_ADMIN_OWNER_POLICY_ALERTS_ENABLED!=='true'||actor===recipient)return;
 const event=(await c.query<{id:string}>(`insert into welmity_admin.audit(actor_id,action,module,target)
 select $1,$4,'policy-alerts',u.id::text from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id
 where u.id=$2 and u.role_id=$3 and u.active and not u.must_change_password and u.email_verified_at is not null and not r.is_owner and not u.qa_account and (u.email=$5 or $6::boolean)
 and exists(select 1 from welmity_admin.users o join welmity_admin.roles ro on ro.id=o.role_id where o.id=$1 and o.active and ro.is_owner) returning id`,[actor,recipient,role,action,process.env.WELMITY_ADMIN_OTP_TEST_EMAIL??'',productionTotp(process.env)])).rows[0];
 if(event)ids.push(event.id);
}

export function startAlertCapture(c:PoolClient,ids:string[]){captures.set(c,ids);}
export function stopAlertCapture(c:PoolClient){captures.delete(c);}
export async function recordAlertAudit(c:PoolClient,user:string,action:string,capture=true){
 const ids=captures.get(c);
 if(ids&&capture&&isExtraSecurityEvent(action)){
  const event=(await c.query<{id:string}>(`insert into welmity_admin.audit(actor_id,action,module,target) values($1,$2,'users','') returning id`,[user,action])).rows[0];
  if(event)ids.push(event.id);
 }else await c.query(`insert into welmity_admin.audit(actor_id,action,module,target) values($1,$2,'users','')`,[user,action]);
}
