import {randomBytes} from 'node:crypto';
import type {PoolClient} from 'pg';
import {transaction} from '../admin/db';
import {renderLetter,type Letter} from '../admin/outbound';
import {permitsCommunication,communicationDependencies,type CommunicationAction} from '../admin/communication-access';
import {digest,status,type Transport} from './outbound-provider';
import {type CampaignConfig,checkRecipients,providerKey,zoho} from './zoho-campaigns';
import {recordEvent} from './outbound-events';

type Stage={hash:string;list:string;offset:number;campaign?:string};
type Usage=(c:PoolClient,channel:'campaign')=>Promise<{today:number;total:number;spent:string}>;
async function run<T>(work:(c:PoolClient)=>Promise<T>){
 return transaction(async c=>{await c.query("set local welmity.om_service='dispatch'");return work(c)});
}
async function event(c:PoolClient,id:string,kind:string,value?:unknown){
 await c.query('insert into welmity_admin.om_event(item,kind,evidence) values($1,$2,$3)',[id,kind,JSON.stringify(value)]);
}
// Only a list that still matches the exact approved snapshot can cross the
// provider handoff. Preparation can resume across five-minute ticks.
async function prepare(c:PoolClient,cfg:CampaignConfig,p:Transport,usage:Usage,target?:string){
 const ctl=(await c.query(`select * from welmity_admin.om_control where channel='campaign' for update`)).rows[0];
 if(!status(ctl,p,true).active)return;
 const item=(await c.query(`select * from welmity_admin.om_item where channel='campaign' and state='queued' and kind='message' and due<=now()
  and ($1::uuid is null or id=$1) and exists(select 1 from welmity_admin.om_job where item=om_item.id and state='waiting')
  order by due,id limit 1 for update skip locked`,[target??null])).rows[0];
 if(!item)return;
 const {id,address,authority}=item,v:Letter=item.value;
 const block=async(kind:string)=>{
  await c.query(`update welmity_admin.om_item set state='blocked',revision=revision+1,updated=now() where id=$1`,[id]);
  await event(c,id,kind);
 };
 const who=(await c.query('select * from welmity_admin.om_authority($1,$2,$3)',[item.employee,item.sender,address])).rows[0];
 const allowed=(action:string)=>[action,...communicationDependencies(action)].every(k=>permitsCommunication({is_owner:who.root,permissions:who.rights,must_change_password:false},k as CommunicationAction));
 if(!who||!['email-campaign-create.send','email-campaign-create.schedule'].includes(authority)||!allowed(authority)||!allowed('email-campaign-create.view')||!allowed('email-campaign-create.compose')||
  !/^[^@\s]+@welmity\.com$/i.test(address)||v.files.length||(!v.plain&&/<img\b/i.test(v.html))||/\$\[/.test(v.subject+v.html))return block('campaign_policy_block');
 await c.query(`update welmity_admin.om_job j set state='suppressed',updated=now() where item=$1 and state='waiting' and
  (exists(select 1 from welmity_admin.om_stop s where s.email=j.email) or not exists(select 1 from welmity_admin.om_member m where m.audience=$2 and m.email=j.email and m.consent))`,[id,v.list]);
 const emails:string[]=(await c.query(`select email from welmity_admin.om_job where item=$1 and state='waiting' order by email`,[id])).rows.map(r=>r.email);
 if(!emails.length){await c.query(`update welmity_admin.om_item set state='finished',updated=now(),revision=revision+1 where id=$1`,[id]);return}
 const used=await usage(c,'campaign'),n=emails.length;
 if(used.today+n>ctl.daily||used.total+n>ctl.credits||Number(used.spent)+n*p.unit>ctl.budget)return block('campaign_limit');
 const hash=digest(JSON.stringify([id,p.binding,emails]));
 const prior:Stage|undefined=(await c.query(`select evidence::jsonb stage from welmity_admin.om_event where item=$1 and kind='zoho_stage' order by stamp desc limit 1`,[id])).rows[0]?.stage;
 const stage:Stage=prior?.hash===hash?prior:{hash,list:'',offset:0};
 if(stage.offset<n){
  const signal=AbortSignal.timeout(5500);
  try{
   for(let i=0;i<ctl.batch&&stage.offset<n;i++){
    const batch=emails.slice(stage.offset,stage.offset+10),emailids=batch.join(',');
    const data=stage.list?await zoho(cfg,'addlistsubscribersinbulk',{listkey:stage.list,emailids},signal):
     await zoho(cfg,'addlistandcontacts',{listname:'WM '+hash.slice(0,28),signupform:'private',mode:'newlist',emailids},signal);
    const key=providerKey(data.listkey);
    if(stage.list&&key!==stage.list)throw Error('List changed');
    stage.list=key;stage.offset+=batch.length;
    if(signal.aborted)break;
   }
  }catch{await event(c,id,'zoho_stage',stage);return block('campaign_import_check_required')}
  await event(c,id,'zoho_stage',stage);
  return {step:'continue' as const,id};
 }
 if(!stage.campaign){
  if((await c.query(`select 1 from welmity_admin.om_event where item=$1 and kind='campaign_content' and stamp>now()-interval '1 minute'`,[id])).rowCount)return;
  const rendered=renderLetter(v,who.person,address,{name:'$[FNAME|Customer|Guest]$',email:'$[EMAIL]$'},'WM_OPT_OUT');
  const html=rendered.html.replace(/<a [^>]*href="WM_OPT_OUT"[^>]*>Unsubscribe from marketing emails<\/a>/,()=>'$[LI:UNSUBSCRIBE]$');
  if(!html.includes('$[LI:UNSUBSCRIBE]$')||html.length>300000)return block('campaign_content_invalid');
  const key=randomBytes(32).toString('hex');
  await c.query(`insert into welmity_admin.om_event(id,item,kind,evidence) values($1,$2,'campaign_content',$3)`,[digest('html:'+key),id,html]);
  return {step:'create' as const,id,stage,key,subject:rendered.subject,address,person:who.person};
 }
 try{await checkRecipients(cfg,stage.list,emails,AbortSignal.timeout(6000))}catch{return block('campaign_list_mismatch')}
 // Recheck after provider I/O. A changed audience must never use this list.
 if((await c.query(`select 1 from welmity_admin.om_job j where item=$1 and state='waiting' and
   (exists(select 1 from welmity_admin.om_stop where email=j.email) or not exists(select 1 from welmity_admin.om_member where audience=$2 and email=j.email and consent)) limit 1`,[id,v.list])).rowCount)return block('campaign_consent_changed');
 await c.query(`insert into welmity_admin.om_attempt(job,attempt,channel,units,cost) select id,attempts+1,'campaign',1,$2 from welmity_admin.om_job where item=$1 and state='waiting'`,[id,p.unit]);
 await c.query(`update welmity_admin.om_job set state='sending',attempts=attempts+1,reference=$2,updated=now() where item=$1 and state='waiting'`,[id,stage.campaign]);
 await event(c,id,'zoho_handoff',{campaign:stage.campaign,account:cfg.account});
 return {step:'send' as const,id,campaign:stage.campaign};
}

export async function dispatchCampaign(cfg:CampaignConfig,p:Transport,usage:Usage,target?:string){
 const start=Date.now();
 if(!target)await reports(cfg).catch(()=>undefined);
 for(let i=0;i<3&&Date.now()-start<12000;i++){
  const task=await run(c=>prepare(c,cfg,p,usage,target));
  if(!task)return;
  const {id}=task;
  target=id;
  if(task.step==='continue')continue;
  if(task.step==='create'){
   const {stage,subject,address,person,key}=task,{topic}=cfg;
   const campaign=await zoho(cfg,'createCampaign',{
    campaignname:'WM '+stage.hash.slice(0,28),subject,from_email:address,from_name:person,
    list_details:JSON.stringify({[stage.list]:[]}),...(topic?{topicId:topic}:{}),
    content_url:`https://www.welmity.com/api/campaign-content?k=${key}`
   },AbortSignal.timeout(6500)).then(r=>providerKey(r.campaignKey)).catch(()=>null);
   await run(async c=>{
    if(campaign)await event(c,id,'zoho_stage',{...stage,campaign});
    else{
     await c.query(`update welmity_admin.om_item set state='blocked',revision=revision+1,updated=now() where id=$1 and state='queued'`,[id]);
     await event(c,id,'campaign_creation_check_required');
    }
   });
   if(!campaign)return;
   continue;
  }
  // No replay on timeout or provider review. The reservation already committed.
  const result=await zoho(cfg,'sendcampaign',{campaignkey:task.campaign},AbortSignal.timeout(6000))
   .then(r=>/^(inprogress|sent|sending|queued)$/i.test(r.campaign_status)?'accepted':'unknown').catch(()=>'unknown');
  await run(async c=>{
   await c.query(`update welmity_admin.om_attempt a set result=$2 from welmity_admin.om_job j where j.item=$1 and a.job=j.id and a.result='reserved'`,[id,result]);
   await c.query(`update welmity_admin.om_job set state=$2,note=$3,updated=now() where item=$1 and state='sending'`,[id,result,result==='unknown'?'Reconcile in Zoho Campaigns':null]);
   await c.query(`update welmity_admin.om_item set state='finished',revision=revision+1,updated=now() where id=$1`,[id]);
   await event(c,id,result);
  });
  return;
 }
}

// Rotate across campaigns, including ambiguous submissions. Never infer an
// individual delivery from a summary count or a sent-contact record.
async function reports(cfg:CampaignConfig){
 const row=await run(async c=>{
  const r=(await c.query(`select h.item,h.evidence::jsonb->>'campaign' as key from welmity_admin.om_event h
   join welmity_admin.om_item i on i.id=h.item left join lateral (select max(stamp) last_poll from welmity_admin.om_event where item=h.item and kind='zoho_poll') p on true
   where h.kind='zoho_handoff' and i.state='finished' and i.channel='campaign' and case when h.kind='zoho_handoff' then h.evidence::jsonb->>'account' end=$1
   and (last_poll is null or last_poll<now()-case when h.stamp>now()-interval '7 days' then interval '15 minutes' else interval '1 day' end)
   order by last_poll nulls first,h.stamp limit 1`,[cfg.account])).rows[0];
  if(r)await event(c,r.item,'zoho_poll');
  return r;
 });
 if(!row)return;
 const campaignkey=providerKey(row.key),signal=AbortSignal.timeout(5500);
 const data=await zoho(cfg,'campaignreports',{campaignkey},signal),summary=data['campaign-reports']?.[0];
 if(!summary)return;
 const metrics:Record<string,number>={};
 for(const k of ['emails_sent','delivered','unsent','opens','unique_clicks','hardbounce','softbounce','unsub','spams','complaints']){
  const n=Number(summary[k+'_count']);if(Number.isSafeInteger(n)&&n>=0)metrics[k]=n;
 }
 await run(async c=>{await event(c,row.item,'zoho_report',metrics)});
 const actions=[['optoutcontacts','unsubscribe'],['spamcontacts','complaint'],['senthardbounce','bounce'],['sentsoftbounce','softbounce']] as const;
 for(const [action,kind] of actions){
  for(let from=1;from<=5000;){
   const page=await zoho(cfg,'getcampaignrecipientsdata',{campaignkey,action,fromindex:String(from),range:'200'},signal).catch(()=>null);
   const list=page?.list_of_details;
   if(!Array.isArray(list)||!list.length||Number(page.requestdetails?.fromindex??from)!==from||page.requestdetails?.action&&page.requestdetails.action!==action)break;
   const emails=list.map(x=>String(x.contactemailaddress??x.contact_email).trim().toLowerCase());
   await run(async c=>{
    const jobs=await c.query(`select j.id from welmity_admin.om_job j where item=$1 and reference=$2 and email=any($3::text[]) and not exists(select 1 from welmity_admin.om_event e where e.item=j.item and e.job=j.id and e.kind=$4)`,[row.item,campaignkey,emails,kind]);
    for(const j of jobs.rows)await recordEvent(c,'campaign',j.id,kind,campaignkey);
   });
   if(list.length<Number(page.requestdetails?.range??200))break;
   from+=list.length;
  }
 }
}