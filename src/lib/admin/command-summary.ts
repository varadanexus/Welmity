import type {PoolClient} from 'pg';
import {communicationMetrics} from './communication-metrics-db';
import {kpiAuthorized,leadScopeForMetric,type KpiActor} from './kpi-authorization';
import {allowedPage} from './page-policy';

export type Part='work'|'activity'|'inbox';
export type Summary={
 leads?:number;assigned?:boolean;today?:number;late?:number;calls?:number;
 pending?:number;alerts?:number;enabled?:boolean;unread?:number;
 events?:{action:string;module:string;created_at:string}[];
};

// The caller has already checked the session, read fence and dashboard grant.
export async function commandSummary(c:PoolClient,a:KpiActor&{id:string},part:Part){
 const data:Summary={};
 if(part==='work'){
  const leads=await communicationMetrics(c,a,'new');
  if(leads){data.leads=leads.counts.total;data.assigned=leadScopeForMetric(a,'new')==='assigned'}
  const follow=await communicationMetrics(c,a,'follow-up-centre');
  if(follow){data.today=follow.counts.dueToday;data.late=follow.counts.overdue}
  const calls=await communicationMetrics(c,a,'call-management');
  if(calls)data.calls=calls.counts.phoneOpen;
 }else if(part==='activity'){
  if(a.is_owner&&kpiAuthorized(a,'users'))data.pending=(await c.query(`select count(*)::int as n
   from welmity_admin.users where active and not qa_account and (must_change_password or email_verified_at is null)`)).rows[0].n;
  if(allowedPage(a,'security/activity'))data.alerts=(await c.query(`select count(*)::int as n from welmity_admin.audit
   where actor_id=$1 and module='users' and action in ('recovery_otp_attempts_exhausted','login_otp_attempts_exhausted','security_notice_unknown')
   and created_at>=now()-interval '24 hours'`,[a.id])).rows[0].n;
  const enterprise=a.is_owner&&kpiAuthorized(a,'audit');
  if(enterprise||allowedPage(a,'security/activity')){
   // Never return targets, actor names, contact details or record payloads.
   data.events=(await c.query(`select action,module,created_at from welmity_admin.audit
    where ${enterprise?"module in ('users','roles','settings','cms','search') and action not like 'test%'":
     "actor_id=$1 and module='users' and action in ('login','login_otp_success_email','login_otp_success_whatsapp','password_changed','mfa_activated','mfa_deactivated')"}
    order by created_at desc,id desc limit 4`,enterprise?[]:[a.id])).rows;
  }
 }else if(a.is_owner&&allowedPage(a,'whatsapp/whatsapp-inbox')){
  // Mirror the live Owner inbox and its read watermark. No delegated fallback.
  await c.query("select set_config('welmity.whatsapp_actor',$1,true)",[a.id]);
  const {rows:[control]}=await c.query(`select enabled from welmity_admin.whatsapp_live_inbox_control where singleton`);
  if(!control)throw Error('Inbox status unavailable');
  data.enabled=control.enabled;
  if(control.enabled)data.unread=(await c.query(`select count(*)::int as n from welmity_admin.whatsapp_live_conversations c
   left join welmity_admin.whatsapp_live_recipients r on r.id=c.recipient_id
   left join welmity_admin.whatsapp_live_unknown_contacts u on u.id=c.unknown_contact_id and u.conversation_id=c.id and u.state<>'converted'
   left join lateral welmity_admin.wa_removed_phone(c.recipient_id) g on r.id is null
   where (r.id is not null or u.id is not null or g.phone_digest is not null) and exists (
    select 1 from welmity_admin.whatsapp_live_messages m where m.conversation_id=c.id and m.direction='inbound' and not m.inbox_seen
     and (c.last_read_at is null or m.occurred_at>c.last_read_at or
      (m.occurred_at=c.last_read_at and c.last_read_message_id is not null and m.id>c.last_read_message_id)))`)).rows[0].n;
 }
 return data;
}