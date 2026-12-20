import {randomUUID} from 'node:crypto';
import type {PoolClient} from 'pg';
import {transaction} from '../admin/db';
import {digestBytes} from './whatsapp-attachment-crypto';
import {storeOutboundAttachment} from './whatsapp-attachment-storage';
import type {OutboundMime} from '../admin/whatsapp-outbound-media';

type Actor=(c:PoolClient)=>Promise<string>;
export const outboundEvent=(c:PoolClient,id:string,event:string)=>c.query('insert into welmity_admin.whatsapp_outbound_media_events(upload_id,event) values($1,$2)',[id,event]);

export async function uploadOutbound(actor:Actor,id:string,conversation:string,mime:OutboundMime,bytes:Buffer,source:string|null=null,filename:string|null=null){
 const lease=randomUUID(),sha=digestBytes(bytes);
 const work=await transaction(async c=>{
  const owner=await actor(c);
  await c.query('select pg_advisory_xact_lock(28410,78)');
  const eligible=(await c.query(`select 1 from welmity_admin.whatsapp_live_conversations c join welmity_admin.whatsapp_live_recipients r on r.id=c.recipient_id
   cross join welmity_admin.whatsapp_live_release_control ctl cross join welmity_admin.whatsapp_live_inbox_control i
   where c.id=$1 and c.status<>'archived' and r.consent_state='granted' and not r.archived
   and ctl.singleton and ctl.outbound_enabled and ctl.real_contacts_enabled and i.singleton and i.enabled and i.freeform_enabled
   and welmity_admin.whatsapp_service_window_open(c.last_verified_inbound_at)`,[conversation])).rowCount;
  if(!eligible)return {status:'blocked'} as const;
  const old=(await c.query("select *,created_at<=clock_timestamp()-interval '30 minutes' as expired from welmity_admin.whatsapp_outbound_uploads where id=$1 for update",[id])).rows[0];
  if(old){
   if(old.expired||old.actor_id!==owner||old.forwarded_attachment!==source||old.conversation_id!==conversation||old.source_sha!==sha||old.mime!==mime||old.size_bytes!==bytes.length)return {status:'conflict'} as const;
   if(old.state==='ready')return {status:'ready'} as const;
   if(old.state==='working'&&new Date(old.lease_until)>new Date())return {status:'working'} as const;
   if(!['working','failed'].includes(old.state)||old.attempts>=3)return {status:'conflict'} as const;
  }else{
   const count=(await c.query("select count(*)::int n from welmity_admin.whatsapp_outbound_uploads where actor_id=$1 and created_at>clock_timestamp()-interval '1 hour'",[owner])).rows[0].n;
   if(count>=40)return {status:'limited'} as const;
  }
  const row=(old?await c.query(`update welmity_admin.whatsapp_outbound_uploads set state='working',lease=$2,lease_until=clock_timestamp()+interval '90 seconds',attempts=attempts+1
   where id=$1 returning *,created_at as occurred_at`,[id,lease]):await c.query(`insert into welmity_admin.whatsapp_outbound_uploads(id,conversation_id,actor_id,mime,size_bytes,source_sha,lease,lease_until,forwarded_attachment,filename_envelope)
   values($1,$2,$3,$4,$5,$6,$7,clock_timestamp()+interval '90 seconds',$8,$9) returning *,created_at as occurred_at`,[id,conversation,owner,mime,bytes.length,sha,lease,source,filename])).rows[0];
  await outboundEvent(c,id,'upload_started');
  return {status:'claimed',row} as const;
 });
 if(work.status!=='claimed')return work.status;
 let success=false;
 try{
  await storeOutboundAttachment(work.row,bytes,v=>transaction(async c=>{
   await actor(c);
   return (await c.query(`update welmity_admin.whatsapp_outbound_uploads set drive_id=$3,drive_parent=$4,cipher_sha=$5,wrapped_key=$6,key_fingerprint=$7
    where id=$1 and state='working' and lease=$2 and lease_until>clock_timestamp()`,[id,lease,v.driveId,v.parent,v.sha,v.ciphertext,v.fingerprint])).rowCount===1;
  }));
  success=true;
 }catch{/* No file contents, provider URLs or error payloads in logs. */}
 return transaction(async c=>{
  await actor(c);
  const result=await c.query(`update welmity_admin.whatsapp_outbound_uploads set state=$3,lease=null,lease_until=null
   where id=$1 and state='working' and lease=$2 and lease_until>clock_timestamp()`,[id,lease,success?'ready':'failed']);
  if(!result.rowCount)return 'conflict';
  await outboundEvent(c,id,success?'upload_ready':'upload_failed');
  return success?'ready':'failed';
 });
}

export async function cleanupOutbound(actor:Actor,metadataOnly=false){
 // Load only on the owner maintenance path; no public/scheduled execution.
 const {outboundTrashEnabled,trashOutboundOrphan}=await import('./whatsapp-attachment-storage');
 const allow=!metadataOnly&&outboundTrashEnabled(),lease=randomUUID();
 const row=await transaction(async c=>{
  await actor(c);
  return (await c.query('select * from welmity_admin.whatsapp_outbound_cleanup_claim($1,$2)',[lease,allow])).rows[0];
 });
 if(!row)return 'empty';
 let result=row.drive_id?(allow?'cleanup_trashed':'cleanup_deferred'):'cleanup_no_file';
 if(row.drive_id&&allow){try{await trashOutboundOrphan(row);}catch{result='cleanup_failed';}}
 return transaction(async c=>{
  await actor(c);
  const saved=(await c.query('select welmity_admin.whatsapp_outbound_cleanup_finish($1,$2,$3) as ok',[row.id,lease,result])).rows[0]?.ok;
  return saved===true?result:'cleanup_failed';
 });
}