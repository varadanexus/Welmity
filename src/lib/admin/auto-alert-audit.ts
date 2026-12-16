import type {PoolClient} from 'pg';
import {isExtraSecurityEvent} from './security-notice';
// Scope capture to the actual checked-out transaction client, not a global event scan.
const captures=new WeakMap<PoolClient,string[]>();
export function startAlertCapture(c:PoolClient,ids:string[]){captures.set(c,ids);}
export function stopAlertCapture(c:PoolClient){captures.delete(c);}
export async function recordAlertAudit(c:PoolClient,user:string,action:string,capture=true){
 const ids=captures.get(c);
 if(ids&&capture&&isExtraSecurityEvent(action)){
  const event=(await c.query<{id:string}>(`insert into welmity_admin.audit(actor_id,action,module,target) values($1,$2,'users','') returning id`,[user,action])).rows[0];
  if(event)ids.push(event.id);
 }else await c.query(`insert into welmity_admin.audit(actor_id,action,module,target) values($1,$2,'users','')`,[user,action]);
}
