import type {PoolClient} from 'pg';
import type {Channel} from '../admin/outbound';
import {digest} from './outbound-provider';
type Event='delivered'|'bounce'|'softbounce'|'complaint'|'failed'|'open'|'click'|'unsubscribe';
// Called only after provider authentication, or proof of possession of a per-job unsubscribe URL.
export async function recordEvent(c:PoolClient,channel:Channel,id:string,kind:Event,reference?:string){
 const j=(await c.query(`select j.id,j.item,j.email,j.reference from welmity_admin.om_job j join welmity_admin.om_item i on i.id=j.item where i.channel=$1 and j.id=$2 and j.attempts>0 for update of j`,[channel,id])).rows[0];
 if(!j||reference&&j.reference&&j.reference!==reference)return;
 if(!(await c.query(`insert into welmity_admin.om_event(id,item,job,kind) values($1,$2,$3,$4) on conflict do nothing`,[digest([channel,id,kind].join(':')),j.item,id,kind])).rowCount)return;
 if(['unsubscribe','bounce','complaint'].includes(kind)&&channel==='campaign')await c.query(`insert into welmity_admin.om_stop(email,reason) values($1,$2) on conflict do nothing`,[j.email,kind]);
 if(['delivered','bounce','complaint','failed'].includes(kind))await c.query(`update welmity_admin.om_job set state=$2,reference=coalesce(reference,$3),updated=now() where id=$1 and state<>'complaint' and (state not in ('bounce','failed') or $2='complaint')`,[id,kind,reference??null]);
}