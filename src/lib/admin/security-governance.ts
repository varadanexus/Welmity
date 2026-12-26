import type {PoolClient} from 'pg';
import {effectiveGrants} from './staff-access-db';
import {allowsOperation} from './operation-contract';
import {sessionHandle} from './session-policy';
import {verifyPassword} from './security';
import {employeeProjection,scopedMutationReady} from './employee-projection';

type Actor={id:string;is_owner:boolean;permissions:string[];must_change_password:boolean;qa_account?:boolean};
type Fail=(code:number,message:string)=>never;
const S='welmity_admin.';
const privilege=['users.write','roles.write','staff_admin.role_edit','staff_admin.assign','staff_admin.exception','staff_admin.activate','staff_admin.suspend','staff_sessions.revoke'];
const events=['login_password_denied','login_otp_attempts_exhausted','mfa_challenge_invalid','mfa_challenge_exhausted','device_unrecognized_login','device_registration_invalid','mfa_role_policy_changed','session_role_policy_changed','permission_term','delegated_role_grants','governance_denied','governance_step_failed','governance_revoke','governance_suspend','governance_forget','governance_review','governance_policy'];
export async function governance(c:PoolClient,a:Actor,b:Record<string,unknown>,fail:Fail){
 const op=String(b.op);
 if(process.env.NODE_ENV!=='development'||process.env.WELMITY_ADMIN_ORIGIN!=='http://localhost:3000'||a.qa_account||a.must_change_password)fail(403,'Governance unavailable.');
 const audit=(action:string,target='',detail?:object)=>c.query(`insert into ${S}audit(actor_id,module,action,target,access_change) values($1,'security-governance',$2,$3,$4)`,[a.id,action,target,detail?JSON.stringify(detail):null]);
 if(!a.is_owner&&!allowsOperation(a,'security-governance',op)){await audit('governance_denied');return {denied:true};}
 const policy=a.is_owner?null:await employeeProjection(c,op==='review');
 const scoped=policy?.restricted===true;
 const employees=`from ${S}users u join ${S}roles r on r.id=u.role_id where not u.qa_account${scoped?' and welmity_admin.employee_visible(u.id)':''}`;
 if(scoped&&op==='overview')return {metrics:(await c.query(`select count(*)::int active_accounts ${employees} and u.active`)).rows[0]};
 if(scoped&&op==='events')return {rows:(await c.query(`select a.action,a.created_at,case when $2::int>=2 then u.display_name when $2=1 then '••••' end actor from ${S}audit a join ${S}users u on u.id=a.actor_id where $3::int>=2 and a.action=any($1) and welmity_admin.employee_visible(u.id) and exists(select from ${S}users t where t.id::text=a.target and welmity_admin.employee_visible(t.id)) and a.created_at>=now()-interval '30 days' order by a.created_at desc,a.id desc limit 100`,[events,policy.name,policy.security])).rows};
 if(scoped&&['directory','register','inspect','review'].includes(op)&&((policy.name??0)<2||(policy.security??0)<2))fail(403,'Employee name and security evidence are not readable.');
 if(op==='overview')return {metrics:(await c.query(`with staff as (select u.*,r.is_owner,${effectiveGrants} grants ${employees} and u.active) select
 (select count(*)::int from staff) active_accounts,(select count(*)::int from staff join ${S}sessions s on s.user_id=staff.id where s.expires_at>now()) active_sessions,
 (select count(*)::int from staff join ${S}admin_recognized_devices d on d.user_id=staff.id join ${S}admin_mfa_active m on m.user_id=staff.id and m.factor_id=d.factor_id where d.expires_at>now()) recognized_devices,
 count(*) filter(where exists(select from ${S}admin_mfa_active m where m.user_id=staff.id))::int authenticator_enrolled,
 count(*) filter(where email_verified_at is not null)::int email_verified,count(*) filter(where mobile_verified_at is not null)::int mobile_verified,
 count(*) filter(where is_owner or grants && $1::text[])::int privileged_accounts,count(*) filter(where last_login_at<now()-interval '90 days')::int dormant_90_days,count(*) filter(where last_login_at is null)::int no_login_record,
 (select count(*)::int from ${S}staff_permission_terms t join staff p on p.id=t.user_id where effect='grant' and starts_at<=now() and ends_at between now() and now()+interval '30 days') expiring_grants,
 (select count(*)::int from ${S}audit where action=any($2) and created_at>now()-interval '24 hours') recorded_signals_24h from staff`,[privilege,events.slice(0,6)])).rows[0]};
 if(op==='events')return {rows:(await c.query(`select a.action,a.created_at,coalesce(u.display_name,'Not attributed') actor from ${S}audit a left join ${S}users u on u.id=a.actor_id where a.action=any($1) and a.created_at>=now()-interval '30 days' order by a.created_at desc,a.id desc limit 100`,[events])).rows};
 if(op==='directory'||op==='register'){const search=typeof b.search==='string'?b.search.slice(0,100):'';return {rows:(await c.query(`select u.id,u.display_name name,r.name role,u.active,r.is_owner, (r.is_owner or (${effectiveGrants}) && $2::text[]) privileged, (select min(t.ends_at) from ${S}staff_permission_terms t where t.user_id=u.id and t.effect='grant' and t.starts_at<=now() and t.ends_at>now() and t.ends_at<=now()+interval '30 days') expiring ${employees} and strpos(lower(u.display_name||' '||r.name),lower($1))>0 and ($3::boolean or r.is_owner or (${effectiveGrants}) && $2::text[] or exists(select from ${S}staff_permission_terms t where t.user_id=u.id and t.effect='grant' and t.starts_at<=now() and t.ends_at between now() and now()+interval '30 days')) order by u.display_name,u.id limit 100`,[search,privilege,op==='directory'])).rows};}
 if(op==='roles'){if(!(await c.query("select to_regclass('welmity_admin.governance_session_policy') is not null ready")).rows[0].ready)fail(409,'Session policy migration required.');return {rows:(await c.query(`select r.id,r.name,p.absolute_minutes,p.idle_minutes,p.require_mfa,p.block_transfers,p.start_hour,p.end_hour,p.revision from ${S}roles r left join ${S}governance_session_policy p on p.role_id=r.id where not r.is_owner and not exists(select from ${S}users u where u.role_id=r.id and u.qa_account) order by r.name,r.id`)).rows};}
 if(!['inspect','review','sessions','revoke','forget','suspend','policy'].includes(op))fail(400,'Unknown governance action.');
 const id=String(b.id??'');if(!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id))fail(400,'Choose a record first.');
 const target=op==='policy'?null:(await c.query(`select u.id,u.active,u.must_change_password,u.display_name name,r.is_owner,r.name role,r.permissions role_grants,${effectiveGrants} effective ${employees} and u.id=$1 for share of u,r`,[id])).rows[0];
 if(op!=='policy'&&!target)fail(404,'Account unavailable.');
 const terms=async()=>(await c.query(`select permission,effect,starts_at,ends_at,starts_at<=now() and ends_at>now() current from ${S}staff_permission_terms where user_id=$1 order by permission`,[id])).rows;
 const evidence=async()=>{
  const t=await terms();let governanceSources:Record<string,string>={};
  if((await c.query("select to_regprocedure('welmity_admin.governance_review_grants(uuid)') is not null ready")).rows[0].ready){
   governanceSources=(await c.query('select welmity_admin.governance_review_grants($1) sources',[id])).rows[0].sources;
   if(!target.is_owner)target.effective=[...target.effective.filter((k:string)=>!Object.hasOwn(governanceSources,k)),...Object.keys(governanceSources).filter(k=>['primary','individual','layer'].includes(governanceSources[k]))];
  }
  const version=JSON.stringify([id,policy?.revision,target.active,target.must_change_password,target.role,[...target.role_grants].sort(),[...target.effective].sort(),t,governanceSources]);return {target,terms:t,version,governanceSources};};
 if(op==='inspect')return evidence();
 if(op==='review'){
  const snap=await evidence();if(b.confirm!==true||snap.version!==b.version)fail(409,'Access changed. Inspect the employee again.');
  const detail={role:target.role,permissions:target.effective,terms:snap.terms};
  if(scoped){
   const current=await scopedMutationReady(c)?`${S}employee_review_current()`:`${S}governance_review_grants($1)->>'security_governance.review' in ('primary','individual','layer')`;
   const result=await c.query(`insert into ${S}audit(actor_id,module,action,target,access_change) select $1,'security-governance','governance_review',$2,$3 where ${S}employee_visible($2::text::uuid) and ${current}`,[a.id,id,JSON.stringify(detail)]);
   if(!result.rowCount)fail(409,'Review authority expired. Inspect the employee again.');
  }else await audit('governance_review',id,detail);
  return {message:'Access review recorded. No permissions changed.'};
 }
 if(op!=='policy'&&(target.is_owner||id===a.id))fail(403,'Protected account. Use personal session management for your own account.');
 const sessions=async()=>(await c.query(`select s.token_hash,s.created_at,s.expires_at,m.browser,m.os from ${S}sessions s left join ${S}admin_session_metadata m using(token_hash) where s.user_id=$1 and s.expires_at>now() order by s.created_at desc limit 100`,[id])).rows;
 if(op==='sessions')return {sessions:(await sessions()).map(({token_hash,...s})=>({...s,id:sessionHandle(token_hash)})),devices:(await c.query(`select id,name,browser,expires_at from ${S}admin_recognized_devices where user_id=$1 and expires_at>now() order by created_at desc limit 100`,[id])).rows};
 if(b.confirm!==true||typeof b.password!=='string'||Buffer.byteLength(b.password)>256)fail(400,'Confirm with your current password.');
 if((await c.query(`select count(*)::int n from ${S}audit where actor_id=$1 and action='governance_step_failed' and created_at>now()-interval '15 minutes'`,[a.id])).rows[0].n>=5)fail(429,'Step-up temporarily limited.');
 const password=(await c.query(`select u.password_hash from ${S}users u join ${S}roles r on u.role_id=r.id where u.id=$1 and u.active and not u.qa_account and not u.must_change_password and r.is_owner for share of u,r`,[a.id])).rows[0];
 if(!password||!await verifyPassword(b.password,password.password_hash)){await audit('governance_step_failed');return {denied:true};}
 if(op==='policy'){
  const {absolute,idle,start,end,revision,mfa}=b;const valid=(x:unknown,min:number,max:number):x is number=>typeof x==='number'&&Number.isInteger(x)&&x>=min&&x<=max;
  if(!valid(absolute,5,1440)||!valid(idle,1,absolute)||!valid(start,0,23)||!valid(end,1,24)||end<=start||!valid(revision,0,2147483646)||typeof mfa!=='boolean')fail(400,'Invalid policy bounds (UTC).');
  if(!(await c.query(`select r.id from ${S}roles r where r.id=$1 and not r.is_owner and not exists(select from ${S}users u where u.role_id=r.id and u.qa_account) for update`,[id])).rowCount)fail(403,'Protected role.');
  const current=(await c.query(`select revision from ${S}governance_session_policy where role_id=$1 for update`,[id])).rows[0];if((current?.revision??0)!==revision)fail(409,'Role policy changed. Reload the role.');
  if(b.remove===true)await c.query(`delete from ${S}governance_session_policy where role_id=$1`,[id]);else await c.query(`insert into ${S}governance_session_policy(role_id,absolute_minutes,idle_minutes,require_mfa,start_hour,end_hour,revision,block_transfers) values($1,$2,$3,$4,$5,$6,$7,$8) on conflict(role_id) do update set absolute_minutes=excluded.absolute_minutes,idle_minutes=excluded.idle_minutes,require_mfa=excluded.require_mfa,start_hour=excluded.start_hour,end_hour=excluded.end_hour,revision=excluded.revision,block_transfers=excluded.block_transfers`,[id,absolute,idle,mfa,start,end,revision+1,b.blockTransfers===true]);
  await c.query(`delete from ${S}sessions s using ${S}users u where s.user_id=u.id and u.role_id=$1 and not u.qa_account`,[id]);await audit('governance_policy',id,{absolute,idle,mfa,start,end,blockTransfers:b.blockTransfers===true,removed:b.remove===true});return {message:'Policy changed. Existing role sessions ended.'};
 }
 if(op==='suspend'){await c.query(`update ${S}users set active=false,inactive_reason='suspended' where id=$1`,[id]);await c.query(`delete from ${S}sessions where user_id=$1`,[id]);}
 if(op==='revoke'){if(b.all===true)await c.query(`delete from ${S}sessions where user_id=$1`,[id]);else{const s=(await sessions()).find(x=>sessionHandle(x.token_hash)===b.handle);if(!s)fail(409,'Session changed.');await c.query(`delete from ${S}sessions where user_id=$1 and token_hash=$2`,[id,s.token_hash]);}}
 if(op==='forget'){const d=String(b.device??'');if(!(await c.query(`select id from ${S}admin_recognized_devices where user_id=$1 and id::text=$2 for update`,[id,d])).rowCount)fail(409,'Device unavailable.');await c.query(`delete from ${S}sessions s using ${S}admin_session_metadata m where m.token_hash=s.token_hash and s.user_id=$1 and m.recognized_device_id::text=$2`,[id,d]);await c.query(`delete from ${S}admin_recognized_devices where user_id=$1 and id::text=$2`,[id,d]);}
 await audit('governance_'+op,id);return {message:'Action recorded. Refresh to review current state.'};
}