import {productionTotp} from './security-environment';
import {randomUUID} from 'node:crypto';
import type {PoolClient} from 'pg';
import {authTransaction as transaction} from './db';
import {noticeEnabled,type SecurityNotice,type SecurityNoticeKind} from './security-notice';
import {sendSecurityNotice} from '../server/messaging';

// Called once, inside the already authorized password-change transaction.
// This is an at-most-once local trial, not a retrying delivery queue.
export async function prepareSecurityNotice(c:PoolClient,userId:string,kind:SecurityNoticeKind):Promise<SecurityNotice|null>{
  if(!productionTotp(process.env)&&(process.env.NODE_ENV!=='development'||process.env.WELMITY_ADMIN_ORIGIN!=='http://localhost:3000')||process.env.WELMITY_ADMIN_SECURITY_NOTICES_ENABLED!=='true'||process.env.WELMITY_EMAIL_ENABLED!=='true')return null;
  const row=(await c.query<{email:string;verified:boolean;is_owner:boolean;active:boolean;at:Date}>(`select u.email,u.email_verified_at is not null as verified,r.is_owner,u.active,clock_timestamp() as at from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id=$1 and not u.qa_account`,[userId])).rows[0];
  if(!row?.active||!noticeEnabled(process.env,row.email,row.verified,row.is_owner))return null;
  const eventId=randomUUID();
  await c.query(`insert into welmity_admin.audit(actor_id,action,module,target) values($1,'security_notice_prepared','users',$2)`,[userId,eventId]);
  return {userId,email:row.email,eventId,kind,at:row.at.toISOString()};
}
// Called only AFTER a successful commit. No retry on timeout/ambiguous outcome.
// Delivery failure cannot undo a completed password update or hide its success.
export async function dispatchSecurityNotice(notice:SecurityNotice|null):Promise<void>{
  if(!notice)return;
  let status='security_notice_unknown';
  try{
    // Recheck current eligibility and flag, and claim once under the shared lock.
    const claimed=await transaction(async c=>{
      await c.query('select pg_advisory_xact_lock(784392613)');
      const row=(await c.query<{email:string;verified:boolean;is_owner:boolean;active:boolean}>(`select u.email,u.email_verified_at is not null as verified,r.is_owner,u.active from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id=$1 and not u.qa_account`,[notice.userId])).rows[0];
      if(!row?.active||row.email!==notice.email||!noticeEnabled(process.env,row.email,row.verified,row.is_owner))return false;
      const exists=(await c.query(`select action from welmity_admin.audit where actor_id=$1 and target=$2 and action in ('security_notice_prepared','security_notice_claimed')`,[notice.userId,notice.eventId])).rows;
      if(!exists.some(x=>x.action==='security_notice_prepared')||exists.some(x=>x.action==='security_notice_claimed'))return false;
      await c.query(`insert into welmity_admin.audit(actor_id,action,module,target) values($1,'security_notice_claimed','users',$2)`,[notice.userId,notice.eventId]);return true;
    });
    if(!claimed)return;
    try{await sendSecurityNotice(notice.email,notice.kind,notice.at,notice.eventId);status='security_notice_provider_accepted';}catch{/* Unknown provider outcome: no automatic resend. */}
    await transaction(async c=>{await c.query(`insert into welmity_admin.audit(actor_id,action,module,target) values($1,$2,'users',$3)`,[notice.userId,status,notice.eventId]);});
  }catch{console.error('Welmity security notice processing unavailable');}
}
