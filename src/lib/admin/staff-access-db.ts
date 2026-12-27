import type {PoolClient} from 'pg';
import {exceptionKeys} from './staff-access';
// Bind welmity.whatsapp_actor to the authenticated employee before this check.
export async function staffReadMode(c:PoolClient){
 if((await c.query("select to_regprocedure('welmity_admin.rbac_read_v1()') is not null ready")).rows[0]?.ready){
  const decision=(await c.query('select welmity_admin.rbac_read_v1() as ready')).rows[0]?.ready;
  if(decision!==null)return decision===true?'role':null;
 }
 if(process.env.WELMITY_WHATSAPP_STAFF_READ_ENABLED!=='true')return null;
 return (await c.query(`select welmity_admin.whatsapp_live_staff_navigation() and exists(
  select from welmity_admin.whatsapp_live_release_control where singleton and master_enabled and real_contacts_enabled
 ) as allowed`)).rows[0]?.allowed===true?'legacy':null;
}
export async function staffReadReleased(c:PoolClient){return (await staffReadMode(c))!==null}
type Fail=(status:number,message:string)=>never;
// Used in both session authorization and the owner's profile preview. No materialized grants.
export const effectiveGrants=`CASE WHEN u.qa_account OR r.is_owner THEN r.permissions ELSE ARRAY(
 SELECT DISTINCT p FROM (SELECT unnest(r.permissions) original_key UNION ALL SELECT t.permission FROM welmity_admin.staff_permission_terms t WHERE t.user_id=u.id AND t.effect='grant' AND t.starts_at<=statement_timestamp() AND t.ends_at>statement_timestamp()) candidates
 CROSS JOIN LATERAL unnest(CASE WHEN original_key='cases.update' AND EXISTS(
  SELECT FROM welmity_admin.staff_permission_terms t WHERE t.user_id=u.id AND t.effect='deny' AND t.starts_at<=statement_timestamp() AND (t.ends_at IS NULL OR t.ends_at>statement_timestamp())
  AND t.permission IN ('cases.stage','cases.review','cases.close')) THEN ARRAY['cases.stage','cases.review','cases.close'] ELSE ARRAY[original_key] END) AS expanded(p)
 WHERE p IN ('pages.explicit','document_ops.explicit') OR p LIKE '%.selected' OR NOT EXISTS(SELECT FROM welmity_admin.staff_permission_terms t WHERE t.user_id=u.id AND t.effect='deny' AND t.starts_at<=statement_timestamp() AND (t.ends_at IS NULL OR t.ends_at>statement_timestamp()) AND (p=t.permission OR p=replace(t.permission,'.read','.write') OR (p IN ('cases.stage','cases.review','cases.close') AND t.permission='cases.update'))) ORDER BY p) END`;
export async function staffProfile(c:PoolClient,id:string){
 const row=(await c.query(`select ${effectiveGrants} permissions,r.permissions AS role_grants,(select max(a.created_at) from welmity_admin.audit a where a.module='users' and a.action='login' and a.actor_id=u.id and a.target=u.id::text) AS last_password_login,r.is_owner,exists(select from welmity_admin.admin_mfa_active f where f.user_id=u.id) mfa from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id=$1 and not u.qa_account`,[id])).rows[0];if(!row)return null;
 const history=(await c.query(`select a.action,a.access_change,a.created_at,coalesce(u.display_name,'System') actor from welmity_admin.audit a left join welmity_admin.users u on u.id=a.actor_id where a.module='users' and a.target=$1 order by a.created_at desc limit 50`,[id])).rows;
 const terms=(await c.query('select permission,effect,starts_at,ends_at from welmity_admin.staff_permission_terms where user_id=$1 order by permission',[id])).rows;
 return {...row,history,terms};
}
export async function changeTerm(c:PoolClient,actor:string,id:string,b:Record<string,unknown>,fail:Fail){
 if(actor===id||!exceptionKeys.includes(String(b.permission)))fail(403,'Unsupported access change.');
 if(!(await c.query('select u.id from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.id=$1 and not r.is_owner and not u.qa_account and u.active for update of u',[id])).rowCount)fail(403,'Select active, non-protected staff.');
 const previous=(await c.query('select permission,effect,starts_at,ends_at from welmity_admin.staff_permission_terms where user_id=$1 and permission=$2',[id,b.permission])).rows[0]??null;
 const expected=b.expected as Record<string,unknown>|null|undefined;
 if(expected===undefined || (previous===null ? expected!==null : !expected || expected.permission!==previous.permission || expected.effect!==previous.effect || Date.parse(String(expected.starts_at))!==new Date(previous.starts_at).getTime() || Date.parse(String(expected.ends_at))!==new Date(previous.ends_at).getTime()))fail(409,'The exception changed. Reopen this profile and review the current term.');
 if(b.effect==='remove'&&!previous)fail(409,'There is no term to revoke.');
 if(typeof b.reason!=='string'||!b.reason.trim()||b.reason.length>240)fail(400,'Use a short administrative reason.');
 let after=null;
 if(b.effect==='remove')await c.query('delete from welmity_admin.staff_permission_terms where user_id=$1 and permission=$2',[id,b.permission]);
 else{const start=Date.parse(String(b.start)),end=Date.parse(String(b.end));if(!['grant','deny'].includes(String(b.effect))||!Number.isFinite(start)||!Number.isFinite(end)||end<=Math.max(start,Date.now()))fail(400,'Choose a valid period ending in the future.');after=(await c.query(`insert into welmity_admin.staff_permission_terms(user_id,permission,effect,starts_at,ends_at) values($1,$2,$3,$4,$5) on conflict(user_id,permission) do update set effect=excluded.effect,starts_at=excluded.starts_at,ends_at=excluded.ends_at returning permission,effect,starts_at,ends_at`,[id,b.permission,b.effect,new Date(start),new Date(end)])).rows[0]}
 await c.query(`insert into welmity_admin.audit(actor_id,module,target,action,access_change) values($1,'users',$2,'permission_term',$3)`,[actor,id,JSON.stringify({before:previous,after,reason:typeof b.reason==='string'?b.reason.trim()||null:null})]);return {ok:true};
}