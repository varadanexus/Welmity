import type {PoolClient} from 'pg';
import {fail} from './whatsapp-directory-access';

// A callback may already have finalized this reservation. Never overwrite that evidence.
export async function settleDispatch(c:PoolClient,requestId:string,result:{messageSid:string;status:string}|null,definitelyNotSent:boolean){
 await c.query('select pg_advisory_xact_lock(28410,77)');
 const current=(await c.query('select outcome,provider_message_sid,provider_status from welmity_admin.whatsapp_live_dispatch where request_id=$1 for update',[requestId])).rows[0];
 if(!current)fail(503,'Dispatch result unavailable.');
 if(result&&current.provider_message_sid&&current.provider_message_sid!==result.messageSid)fail(409,'Provider reference conflict. Dispatch was not overwritten.');
 if(current.outcome==='reserved'){
  const outcome=definitelyNotSent?'failed':result?'accepted':'uncertain';
  await c.query('update welmity_admin.whatsapp_live_dispatch set outcome=$2,provider_message_sid=$3,provider_status=$4,updated_at=clock_timestamp() where request_id=$1 and outcome=$5',[requestId,outcome,result?.messageSid??null,result?.status??null,'reserved']);
 }
 const row=(await c.query('select outcome,provider_message_sid,provider_status from welmity_admin.whatsapp_live_dispatch where request_id=$1',[requestId])).rows[0];
 if(!row)fail(503,'Dispatch result unavailable.');
 return row;
}