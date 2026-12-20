import type {PoolClient} from 'pg';
import type {catalogueIdentity,fetchCatalogue} from './whatsapp-content-api';
type Identity=ReturnType<typeof catalogueIdentity>;
type Entries=Awaited<ReturnType<typeof fetchCatalogue>>;

// Never retain a pool connection during Twilio pagination. The running event is a fenced lease.
export async function reserve(c:PoolClient,binding:string,owner:string){
 await c.query(`update welmity_admin.whatsapp_live_template_sync_events set outcome='expired',finished_at=now()
   where binding=$1 and outcome='running' and started_at<now()-interval '90 seconds'`,[binding]);
 const result=await c.query(`insert into welmity_admin.whatsapp_live_template_sync_events(binding,actor_id)
   values($1,$2) on conflict do nothing returning id`,[binding,owner]);
 return result.rows[0]?.id as string|undefined;
}
export async function finish(c:PoolClient,binding:string,id:string,outcome:string,entries?:Entries){
 const lock=await c.query(`select id from welmity_admin.whatsapp_live_template_sync_events where binding=$1 and id=$2
  and actor_id::text=current_setting('welmity.whatsapp_actor',true) and outcome='running'
  and started_at>=now()-interval '90 seconds' for update`,[binding,id]);
 if(!lock.rowCount)throw Error('Expired sync');
 if(entries){
  // Compare JSONB rather than object key order. All three statements share one transaction.
  const rows=JSON.stringify(entries);
  await c.query(`insert into welmity_admin.whatsapp_live_templates(binding,content_sid,revision,last_sync)
   select $1,sid,1,$2 from jsonb_to_recordset($3::jsonb) x(sid text) on conflict(binding,content_sid) do nothing`,[binding,id,rows]);
  await c.query(`update welmity_admin.whatsapp_live_templates t set last_sync=$2,seen_at=now(),
   revision=t.revision+case when (select v.snapshot from welmity_admin.whatsapp_live_template_versions v
     where v.template_id=t.id and v.revision=t.revision) is distinct from x.snapshot then 1 else 0 end
   from jsonb_to_recordset($3::jsonb) x(sid text,snapshot jsonb)
   where t.binding=$1 and t.content_sid=x.sid and t.last_sync<>$2`,[binding,id,rows]);
  await c.query(`insert into welmity_admin.whatsapp_live_template_versions(binding,template_id,revision,sync_id,snapshot)
   select t.binding,t.id,t.revision,$2,x.snapshot from jsonb_to_recordset($3::jsonb) x(sid text,snapshot jsonb)
   join welmity_admin.whatsapp_live_templates t on t.content_sid=x.sid and t.binding=$1
   where not exists(select from welmity_admin.whatsapp_live_template_versions v where v.template_id=t.id and v.revision=t.revision)`,[binding,id,rows]);
 }
 await c.query(`update welmity_admin.whatsapp_live_template_sync_events set finished_at=clock_timestamp(),outcome=$2,records=$3 where id=$1`,[id,outcome,entries?.length??null]);
}

export async function catalogue(c:PoolClient,{binding,otp}:Identity,id:string|null){
 const success=(await c.query(`select id,finished_at from welmity_admin.whatsapp_live_template_sync_events
  where binding=$1 and outcome='success' order by started_at desc limit 1`,[binding])).rows[0];
 const events=(await c.query(`select case when outcome='running' and started_at<now()-interval '90 seconds' then 'expired' else outcome end outcome,
  started_at as started,finished_at as finished,records from welmity_admin.whatsapp_live_template_sync_events
  where binding=$1 order by started_at desc limit 10`,[binding])).rows;
 const result=await c.query(`select t.id,t.content_sid as sid,t.revision,t.seen_at as seen,t.last_sync is distinct from $3 as missing,
  m.purpose, v.snapshot->>'name' as name,v.snapshot->>'whatsappName' as "whatsappName",v.snapshot->>'category' as category,
  v.snapshot->>'language' as language,v.snapshot->>'status' as status,
  array(select part->>'kind' from jsonb_array_elements(v.snapshot->'components') part) as kinds,
  (select part->>'mediaKind' from jsonb_array_elements(v.snapshot->'components') part where part ? 'mediaKind' limit 1) as "mediaKind",
  case when $4::uuid is not null then v.snapshot-'componentDigest' end as detail
  from welmity_admin.whatsapp_live_templates t join welmity_admin.whatsapp_live_template_versions v
   on v.template_id=t.id and v.revision=t.revision
  left join welmity_admin.whatsapp_operational_templates m on lower(m.content_sid)=lower(t.content_sid)
  where t.binding=$1 and t.content_sid<>$2 and v.snapshot->>'isolated'='false' and ($4::uuid is null or t.id=$4)
  order by lower(v.snapshot->>'name'),t.id`,[binding,otp,success?.id??null,id]);
 const history=id&&result.rowCount?(await c.query(`select revision,created_at as recorded,snapshot->>'status' as status,snapshot->>'category' as category
  from welmity_admin.whatsapp_live_template_versions where binding=$1 and template_id=$2 and snapshot->>'isolated'='false'
  order by revision desc limit 20`,[binding,id])).rows:[];
 return {items:result.rows,success:success?.finished_at??null,events,history};
}