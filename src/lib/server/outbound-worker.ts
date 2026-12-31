import {loadCampaign} from './zoho-campaigns';
import type {PoolClient} from 'pg';
import {transaction} from '../admin/db';
import {dispatchCampaign} from './campaign-worker';
import {renderLetter,type Channel,type Letter} from '../admin/outbound';
import {permitsCommunication,type CommunicationAction} from '../admin/communication-access';
import {provider,status,released,productionWeb,embedded,type Transport,type Envelope} from './outbound-provider';

export async function service(c:PoolClient){await c.query("set local welmity.om_service='dispatch'")}
export async function usage(c:PoolClient,channel:Channel){
 return (await c.query(`select coalesce(sum(units) filter(where stamp>=date_trunc('day',now(),'UTC')),0)::int today,coalesce(sum(units),0)::int total,coalesce(sum(cost),0)::text spent from (
  select units,cost,stamp from welmity_admin.om_attempt where channel=$1
  union all select 1,cost,stamp from welmity_admin.external_mail_usage where $1='zepto'
 ) attempts where stamp>=date_trunc('month',now(),'UTC')`,[channel])).rows[0];
}
async function finish(c:PoolClient,item:string){
 await c.query(`update welmity_admin.om_item set state='finished',revision=revision+1,updated=now() where id=$1 and state in ('queued','paused') and not exists(select from welmity_admin.om_job where item=$1 and state in ('sending','waiting'))`,[item]);
}
async function claim(c:PoolClient,p:Transport,index:number,target?:string){
 await service(c);
 const channel=p.channel,marketing=channel==='campaign';
 const ctl=(await c.query('select * from welmity_admin.om_control where channel=$1 for update',[channel])).rows[0];
 if(!status(ctl,p,!target||productionWeb()).active||index>=ctl.batch)return;
 const j=(await c.query(`select j.*,i.employee,i.sender,i.address,i.authority,i.value from welmity_admin.om_job j join welmity_admin.om_item i on i.id=j.item where i.channel=$1 and i.state='queued' and j.state='waiting' and j.due<=now() and ($2::uuid is null or i.id=$2) order by j.due,j.id limit 1 for update of i,j skip locked`,[channel,target??null])).rows[0];
 if(!j)return;
 const who=(await c.query('select * from welmity_admin.om_authority($1,$2,$3)',[j.employee,j.sender,j.address])).rows[0];
 const v:Letter=j.value,page=marketing?'email-campaign-create':'email-zepto-compose';
 const allowed=(op:string)=>who&&permitsCommunication({is_owner:who.root,permissions:who.rights,must_change_password:false},(page+'.'+op) as CommunicationAction);
 const inline=!v.plain&&/<img /i.test(v.html);
 if(!ctl.domains.includes(j.address.split('@')[1])||!allowed('view')||!allowed('compose')||!['send','schedule'].some(op=>page+'.'+op===j.authority&&allowed(op))||!marketing&&(v.files.length||inline)&&!allowed('attach')||v.files.length&&!p.attachments||inline&&!p.inlineImages){
  await c.query(`update welmity_admin.om_item set state='blocked',revision=revision+1 where id=$1`,[j.item]);return null;
 }
 if(marketing&&!(await c.query(`select 1 from welmity_admin.om_member where audience=$1 and email=$2 and consent and not exists(select from welmity_admin.om_stop where email=$2)`,[v.list,j.email])).rowCount){
  await c.query(`update welmity_admin.om_job set state='suppressed',updated=now() where id=$1`,[j.id]);await finish(c,j.item);return null;
 }
 const unsubscribe=marketing?`https://www.welmity.com/api/email-unsubscribe?t=${j.unsubscribe}`:undefined;
 const rendered=renderLetter(v,who.person,j.address,marketing?{name:j.name,email:j.email}:undefined,unsubscribe);
 const mail:Envelope={channel,id:j.id,from:j.address,to:marketing?[j.email]:v.to.split(',').filter(Boolean),cc:marketing?[]:v.cc.split(',').filter(Boolean),bcc:marketing?[]:v.bcc.split(',').filter(Boolean),files:v.files,unsubscribe,subject:rendered.subject,...embedded(rendered.html)};
 const used=await usage(c,channel),units=mail.to.length+mail.cc.length+mail.bcc.length,cost=units*p.unit;
 if(used.today+units>ctl.daily||used.total+units>ctl.credits||Number(used.spent)+cost>ctl.budget)return;
 await c.query(`insert into welmity_admin.om_attempt(job,attempt,channel,units,cost) values($1,$2,$3,$4,$5)`,[j.id,j.attempts+1,channel,units,cost]);
 await c.query(`update welmity_admin.om_job set attempts=attempts+1,state='sending',updated=now(),note=null where id=$1`,[j.id]);
 return {mail,item:j.item,attempt:j.attempts+1};
}
export async function dispatch(channel:Channel,target?:string,deploy?:{context:string;published:boolean}){
 if(target?!productionWeb():deploy?.context!=='production'||!deploy.published)return;
 const start=Date.now();
 // Untargeted dispatch is exclusive to the published production scheduler.
 if(!target)await transaction(async c=>{
  await service(c);
  await c.query('update welmity_admin.om_control set heartbeat=now() where channel=$1',[channel]);
 });
 const cfg=channel==='campaign'?await transaction(async c=>{await service(c);return loadCampaign(c)}):undefined;
 const p=provider(channel,cfg);if(!p||!released(channel,!target||productionWeb())||p.channel!==channel)return;
 if(!target)await transaction(async c=>{
  await service(c);
  const ctl=(await c.query('select * from welmity_admin.om_control where channel=$1 for update',[channel])).rows[0];
  if(ctl.enabled&&!ctl.suspended&&ctl.binding===p.binding&&ctl.domains.length&&Date.parse(ctl.checked)<=Date.now()-45*60000){
   const domains=await p.verify().catch(()=>[]);
   await c.query(`update welmity_admin.om_control set domains=$2,checked=now(),suspended=suspended or cardinality($2::text[])=0,revision=revision+1 where channel=$1`,[channel,domains]);
  }
  const stale=await c.query(`update welmity_admin.om_job j set state='unknown',note='Reconcile with provider',updated=now() from welmity_admin.om_item i where i.id=j.item and i.channel=$1 and j.state='sending' and j.updated<now()-interval '5 minutes' returning j.id,j.item`,[channel]);
  for(const j of stale.rows){await c.query("update welmity_admin.om_attempt set result='unknown' where job=$1 and result='reserved'",[j.id]);await finish(c,j.item)}
 });
 if(channel==='campaign')return cfg?dispatchCampaign(cfg,p,usage,target):undefined;
 for(let i=0;i<(target?1:10)&&Date.now()-start<13000;i++){
  const task=await transaction(c=>claim(c,p,i,target));if(task===undefined)break;if(!task)continue;
  // Commit the reservation before any network I/O. Never recycle ambiguous attempts.
  const result:Awaited<ReturnType<Transport['send']>>=await p.send(task.mail).catch(()=>({state:'unknown' as const,note:'Reconcile with provider'}));
  await transaction(async c=>{
   await service(c);const args=[task.mail.id,result.state,result.reference||null,result.note||null];
   await c.query(`update welmity_admin.om_job set state=case when state='sending' then $2 else state end,reference=coalesce(reference,$3),note=$4,updated=now() where id=$1`,args);
   await c.query('update welmity_admin.om_attempt set result=$2 where job=$1 and attempt=$3',[task.mail.id,result.state,task.attempt]);
   await c.query('insert into welmity_admin.om_event(item,job,kind) values($1,$2,$3)',[task.item,task.mail.id,result.state]);await finish(c,task.item);
  });
 }
}