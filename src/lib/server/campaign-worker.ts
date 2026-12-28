import {randomBytes} from 'node:crypto';
import type {PoolClient} from 'pg';
import {transaction} from '../admin/db';
import {renderLetter,senderName,type Letter} from '../admin/outbound';
import {profile,reportMetrics} from './zoho-campaigns';
import {permitsCommunication,communicationDependencies,type CommunicationAction} from '../admin/communication-access';
import {digest,status,type Transport} from './outbound-provider';
import {type CampaignConfig,CampaignError,campaignState,safeIssue,associateTopic,inspectAudience,providerKey,zoho} from './zoho-campaigns';
import {recordEvent} from './outbound-events';

type Stage={hash:string;list:string;offset:number;campaign?:string;receipt?:string;subject?:string};
function title(subject:string,hash:string){
 const label=subject.replace(/\$\[.*?\]\$/g,'').replace(new RegExp('[^\\p{L}\\p{M}\\p{N} ]','gu'),' ').replace(/\s+/g,' ').trim().slice(0,55);
 return `WELMITY ${label||'Newsletter'} ${hash.slice(0,10)}`;
}
const details=(cfg:CampaignConfig,campaignkey:string)=>zoho(cfg,'getcampaigndetails',{campaignkey,campaigntype:'normal'},AbortSignal.timeout(5500));
async function visible(c:PoolClient,id:string,state:string,note:string){
 const last=(await c.query(`select evidence from welmity_admin.om_event where item=$1 and kind='zoho_status' order by stamp desc limit 1`,[id])).rows[0];
 if(last?.evidence!==JSON.stringify({state,note}))await event(c,id,'zoho_status',{state,note});
}
type Usage=(c:PoolClient,channel:'campaign')=>Promise<{today:number;total:number;spent:string}>;
async function run<T>(work:(c:PoolClient)=>Promise<T>){
 return transaction(async c=>{await c.query("set local welmity.om_service='dispatch'");return work(c)});
}
async function event(c:PoolClient,id:string,kind:string,value?:unknown){
 await c.query('insert into welmity_admin.om_event(item,kind,evidence) values($1,$2,$3)',[id,kind,JSON.stringify(value)]);
}
// Only a list that still matches the exact approved snapshot can cross the
// provider handoff. Preparation can resume across five-minute ticks.
async function prepare(c:PoolClient,cfg:CampaignConfig,p:Transport,usage:Usage,target?:string,claim?:string,field?:{job:string;hash:string}){
 const ctl=(await c.query(`select * from welmity_admin.om_control where channel='campaign' for update`)).rows[0];
 if(!status(ctl,p,true).active)return;
 const item=(await c.query(`select * from welmity_admin.om_item where channel='campaign' and state='queued' and kind='message' and due<=now()
  and ($1::uuid is null or id=$1) and exists(select 1 from welmity_admin.om_job where item=om_item.id and state='waiting' and due<=now())
  order by (select min(j.due) from welmity_admin.om_job j where j.item=om_item.id and j.state='waiting'),due,id limit 1 for update skip locked`,[target??null])).rows[0];
 if(!item)return;
 const {id,address,authority}=item,v:Letter=item.value;
 const block=async(kind:string,note='Check campaign permissions, consent, audience and expenditure limits.',state='failed')=>{
  await c.query(`update welmity_admin.om_item set state='blocked',revision=revision+1,updated=now() where id=$1`,[id]);
  await event(c,id,kind);
  await visible(c,id,state,note);
 };
 const who=(await c.query('select * from welmity_admin.om_authority($1,$2,$3)',[item.employee,item.sender,address])).rows[0];
 const allowed=(action:string)=>[action,...communicationDependencies(action)].every(k=>permitsCommunication({is_owner:who.root,permissions:who.rights,must_change_password:false},k as CommunicationAction));
 if(!who||!['email-campaign-create.send','email-campaign-create.schedule'].includes(authority)||!allowed(authority)||!allowed('email-campaign-create.view')||!allowed('email-campaign-create.compose')||
  !/^[^@\s]+@welmity\.com$/i.test(address)||v.files.length||(!v.plain&&/<img\b/i.test(v.html))||/\$\[/.test(v.subject+v.html))return block('campaign_policy_block');
 await c.query(`update welmity_admin.om_job j set state='suppressed',updated=now() where item=$1 and state='waiting' and
  (exists(select 1 from welmity_admin.om_stop s where s.email=j.email) or not exists(select 1 from welmity_admin.om_member m where m.audience=$2 and m.email=j.email and m.consent))`,[id,v.list]);
 const jobs=(await c.query<{email:string;name:string;id:string}>(`select id,email,name from welmity_admin.om_job where item=$1 and state='waiting' order by email`,[id])).rows;
 const emails=jobs.map(r=>r.email);
 if(!emails.length){await c.query(`update welmity_admin.om_item set state='finished',updated=now(),revision=revision+1 where id=$1`,[id]);return}
 const used=await usage(c,'campaign'),n=emails.length;
 const consentKey=cfg.topic?digest(JSON.stringify([cfg.account,cfg.topic])):'';
 const queue=(await c.query(`select evidence from welmity_admin.om_event where item=$1 and kind='topic_queue'`,[id])).rows[0];
 if((queue?.evidence??'')!==consentKey)return block('campaign_topic_changed','Topic consent was not approved for this queue and connection. No submission.');
 if(consentKey&&!(await c.query(`select from welmity_admin.om_campaign_connection g join welmity_admin.om_event e on e.stamp=g.linked and e.kind='topic_grant' where g.singleton`)).rowCount)
  return block('campaign_topic_scope','Reconnect Campaigns with contact.UPDATE, select the topic and record current topic consent before queueing.');
 const topicConsent=async()=>!consentKey||(await c.query(`select count(*)::int n from welmity_admin.om_member m
  where audience=$1 and email=any($2::text[]) and consent and not exists(select from welmity_admin.om_stop s where s.email=m.email)
  and exists(select from welmity_admin.om_event e where e.item=m.audience and e.email=m.email and e.kind='topic_consent' and e.stamp=m.changed and e.evidence=$3)
  and not exists(select from welmity_admin.om_event w where w.email=m.email and w.kind='withdrawal' and w.stamp>=m.changed)`,[v.list,emails,consentKey])).rows[0].n===n;
 if(!await topicConsent())return block('campaign_consent_changed');
 const review=!!(await c.query(`select 1 from welmity_admin.om_event where item=$1 and kind='zoho_review_required'`,[id])).rowCount;
 const held=review?(await c.query(`select count(*)::int total,count(*) filter(where a.stamp>=date_trunc('day',now(),'UTC'))::int today
  from welmity_admin.om_attempt a join welmity_admin.om_job j on a.job=j.id and a.attempt=j.attempts
  where j.item=$1 and j.state='waiting' and a.result='review_required' and a.cost=$2 and a.stamp>=date_trunc('month',now(),'UTC')`,[id,p.unit])).rows[0]:{total:0,today:0};
 const overLimit=used.today+n-held.today>ctl.daily||used.total+n-held.total>ctl.credits||Number(used.spent)+(n-held.total)*p.unit>ctl.budget;
 if(!review&&overLimit)return block('campaign_limit');
 const hash=digest(JSON.stringify([id,p.binding,emails]));
 const prior:Stage|undefined=(await c.query(`select evidence::jsonb stage from welmity_admin.om_event where item=$1 and kind='zoho_stage' order by stamp desc limit 1`,[id])).rows[0]?.stage;
 if(prior?.campaign&&prior.hash!==hash)return block('campaign_changed','Existing Zoho draft no longer matches the approved audience or connection. No replacement created.','draft');
 const stage:Stage=prior?.hash===hash?prior:{hash,list:'',offset:0};
 const defer=async(state:string,note:string)=>{
  await visible(c,id,state,note);
  await c.query(`update welmity_admin.om_job set due=now()+interval '30 seconds',updated=now() where item=$1 and state='waiting'`,[id]);
 };
 const confirmed=new Set<string>(),missing=new Set<string>();
 const filterable=new Set<string>();
 const keys=emails.map(email=>digest(JSON.stringify(['topic',cfg.topic,email])));
 // Only trust receipts for this connection and consent generation. Live negatives win.
 const topicEvidence=async()=>{
  const rows=await c.query(`select m.email,r.evidence result,
    exists(select from welmity_admin.om_event o where o.item=m.audience and o.email=m.email and o.kind='topic_verified'
     and o.actor is not null and o.evidence=$4 and o.stamp>=m.changed and o.stamp>r.stamp and o.stamp>now()-interval '24 hours') observed,
    r.stamp>=m.changed and r.evidence=$4 valid,r.item=$5 current_request,
    exists(select from welmity_admin.om_event o where o.item=m.audience and o.email=m.email and o.kind='topic_verified'
     and o.actor is not null and o.evidence=$4 and o.stamp>=m.changed and o.stamp>r.stamp) prior_observation,
    r.stamp>=m.changed and exists(select from welmity_admin.om_event q where q.item=r.item and q.kind='topic_queue' and q.evidence=$4)
     and exists(select from welmity_admin.om_event e join welmity_admin.om_job j on j.id=e.job and j.item=e.item
      where e.item=r.item and e.kind='zoho_topic_response' and j.email=m.email and e.stamp=r.stamp
       and (case when e.kind='zoho_topic_response' then e.evidence::jsonb end) @>
        jsonb_build_object('http',200,'code','0','status','success','outcome',r.evidence)) successful,
    exists(select from welmity_admin.om_event e where e.item=$5 and e.kind='topic_absent' and e.email=m.email) absent
    from unnest($1::text[],$2::text[]) as k(addr,receipt)
    join welmity_admin.om_member m on m.email=k.addr and m.audience=$3
    join welmity_admin.om_event r on r.id=k.receipt and r.kind='topic_result'`,[emails,keys.map(k=>k+':result'),v.list,consentKey,id]);
  const results=new Map<string,string>();
  for(const r of rows.rows){
   results.set(r.email,r.result);
   if(['suppressed','mismatch','error'].includes(r.result)){confirmed.delete(r.email);continue}
   if(r.result==='pending'){
    // Never clear a pending result via an attestation or a cached receipt.
    if(r.current_request)confirmed.delete(r.email);
    continue;
   }
   if(missing.has(r.email)||r.absent&&!confirmed.has(r.email))continue;
   if(r.valid||r.observed)confirmed.add(r.email);
   // Eligibility is decided by Zoho's topicId intersection, never by list membership.
   else if(!confirmed.has(r.email)&&(r.prior_observation||r.successful&&['existing','unverified'].includes(r.result)))filterable.add(r.email);
  }
  return results;
 };
 const audience=async(remote?:any)=>{
  const phase=stage.campaign?'zoho_draft_check':'zoho_list_check';
  let note='';
  try{
   const result=await inspectAudience(cfg,stage.list,emails,remote,confirmed,missing);
   await event(c,id,'zoho_audience',{phase,...result});
   if(result.ready)return true;
   if(result.unexpected||result.ineligible||result.unsub||result.bounce||result.spam||!result.topicValid||result.topicMatch===false||Number(result.active)>n){
    await block('campaign_list_mismatch','Zoho membership, suppression or topic eligibility differs. Check subscriptions. No contacts were resubscribed.');return false;
   }
   note=`Zoho: ${result.matched}/${n} active addresses matched. ${remote?`Draft list: ${result.listMatch?'matched':'unconfirmed'}; list count: ${result.listCount??'unconfirmed'}.`:''}`;
  }catch(e){note=safeIssue(e)}
  const tries=(await c.query(`select count(*)::int n from welmity_admin.om_event where item=$1 and kind=$2 and stamp>coalesce((select max(stamp) from welmity_admin.om_event where item=$1 and kind in ('resume','zoho_stage')),'-infinity')`,[id,phase])).rows[0].n;
  await event(c,id,phase);
  if(tries>=5)await block('campaign_sync_timeout',note+' Check Zoho list processing and topic eligibility before resuming.');
  else await defer('syncing',`${remote?'Draft audience':'List membership'} check ${tries+1}/6. ${note}`);
  return false;
 };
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
   }catch(e){await event(c,id,'zoho_stage',stage);return block('campaign_import_check_required',safeIssue(e))}
  await event(c,id,'zoho_stage',stage);
  await visible(c,id,'syncing',`Private list: ${stage.offset}/${n} contacts submitted for import. ${stage.offset===n?'Checking active membership.':'Continuing import.'}`);
  return {step:'continue' as const,id};
 }
 if(!stage.campaign){
  // A committed content reservation means create may already have reached Zoho.
  const intent=(await c.query(`select stamp<now()-interval '1 minute' stale from welmity_admin.om_event where item=$1 and kind='campaign_content' limit 1`,[id])).rows[0];
  if(intent)return intent.stale?block('campaign_creation_check_required','Creation unconfirmed. Reconcile in Zoho; no second campaign will be created.','unknown'):undefined;
  // A claim follows a successful list check in this invocation. Recheck the
  // snapshot, permissions and consent here and the full audience after writes.
  if(!claim&&!await audience())return;
  if(consentKey){
   // Stable across lists and campaigns. An interrupted request must not cause a second opt-in.
   const results=claim?new Map<string,string>():await topicEvidence();
   const records=await c.query(`select id,evidence from welmity_admin.om_event where id=any($1::text[])`,[keys.flatMap(k=>[k,k+':result'])]);
   const saved=new Map<string,string>(records.rows.map(r=>[r.id,r.evidence]));
   const pending:number[]=[],owned:number[]=[],excluded:number[]=[];
   for(const [i,key] of keys.entries()){
    if(confirmed.has(emails[i])){
     if(!saved.has(key))await c.query(`insert into welmity_admin.om_event(id,item,kind,evidence) values($1,$2,'topic_observed',$3)`,[key,id,consentKey]);
     continue;
    }
    if(claim&&saved.get(key)!==claim)continue;
    if(!saved.has(key)){pending.push(i);continue}
    if(claim&&saved.get(key)===claim&&!saved.has(key+':result')){owned.push(i);continue}
    excluded.push(i);
   }
   if(owned.length){
    const signal=AbortSignal.timeout(6500);
    if(!await topicConsent())return block('campaign_consent_changed');
    for(const i of owned){
     const reply=await associateTopic(cfg,stage.list,emails[i],signal,jobs[i].name).catch(()=>({http:null,code:'unavailable',status:'no response',outcome:'unknown'}));
     await c.query(`insert into welmity_admin.om_event(item,job,kind,evidence) select item,id,'zoho_topic_response',$3 from welmity_admin.om_job where item=$1 and email=$2`,[id,emails[i],JSON.stringify(reply)]);
     const outcome=reply.outcome;
     const complete=outcome==='associated'||outcome==='member';
     await c.query(`insert into welmity_admin.om_event(id,item,kind,evidence) values($1,$2,'topic_result',$3)`,[keys[i]+':result',id,complete?consentKey:outcome]);
     if(complete)continue;
      const hint=outcome==='pending'?'Await recipient confirmation.':outcome==='existing'?'Existing subscription reported. Check the selected topic, not only the list.':
       outcome==='suppressed'?'Contact opted out or suppressed. Do not resubscribe.':reply.code==='INVALID_SCOPE'||[401,403].includes(reply.http)?'Check Campaigns contact.UPDATE authorization.':
       reply.code==='2501'?'Check the Zoho list key.':['2004','2005'].includes(reply.code)?'Check the recipient address.':'Check the contact’s topic association in Zoho.';
      const note=`Zoho listsubscribe: HTTP ${reply.http??'unavailable'}, code ${reply.code}, ${reply.status}. ${hint} No automatic re-subscription.`;
      await c.query(`update welmity_admin.om_job set note=$3,updated=now() where item=$1 and email=$2 and state='waiting'`,[id,emails[i],note]);
      await visible(c,id,'syncing',note);
      if(reply.http==null||[401,403,429].includes(reply.http)||reply.http>=500||['INVALID_SCOPE','401','403','429','500','901','902','914','1007','2001','2002','2501','2701','2704'].includes(reply.code))return block('campaign_topic_error',note,'blocked');
    }
    return {step:'continue' as const,id};
   }
   if(claim)return block('campaign_topic_changed','Audience changed before topic association. No submission.');
   if(pending.length){
    const token=randomBytes(24).toString('hex');
    await c.query(`insert into welmity_admin.om_event(id,item,kind,evidence) values($1,$2,'topic_request',$3)`,[keys[pending[0]],id,token]);
    await visible(c,id,'syncing',`Topic association: ${confirmed.size}/${n} verified, ${excluded.length} unresolved. Requesting the next association.`);
    return {step:'topic' as const,id,token};
   }
   // Finish all one-time requests first. Never draft against the original mixed list.
   if(excluded.length){
    const retry=excluded.filter(i=>filterable.has(emails[i])||['existing','unverified','pending'].includes(results.get(emails[i])||''));
    if(retry.length){
     const checks=(await c.query(`select count(*)::int n from welmity_admin.om_event where item=$1 and kind='topic_recheck'`,[id])).rows[0].n;
     if(missing.size)await c.query(`insert into welmity_admin.om_event(item,kind,email) select $1,'topic_absent',addr from unnest($2::text[]) a(addr)`,[id,[...missing]]);
     if(checks<2){
      await event(c,id,'topic_recheck',{check:checks+1,contacts:retry.length});
      return defer('syncing',`Topic verification pending for ${retry.length}. Read-only recheck ${checks+1}/2 at the next eligible worker run. No repeated subscription.`);
     }
    }
    const unresolved=excluded.filter(i=>!filterable.has(emails[i]));
    if(unresolved.length){
    const omitted=unresolved.map(i=>emails[i]);
    const notes=omitted.map(addr=>{
     const result=results.get(addr);
     return result==='pending'?'Await Zoho confirmation.':result==='suppressed'?'Zoho suppression.':result==='error'?'Zoho request failed.':
      missing.has(addr)?'Selected topic absent in Zoho.':'Verify topic membership in Audience. No repeat request.';
    });
    const changed=await c.query(`update welmity_admin.om_job j set state=x.outcome,
     note=case when x.outcome='cancelled' then 'Topic unresolved · ' else 'Topic excluded · ' end||x.reason||coalesce(' '||j.note,''),updated=now() from unnest($2::text[],$3::text[],$4::text[]) x(addr,reason,outcome)
     where j.item=$1 and j.email=x.addr and j.state='waiting' and j.attempts=0 and j.reference is null`,[id,omitted,notes,omitted.map(addr=>results.get(addr)==='error'?'failed':results.get(addr)==='suppressed'?'suppressed':'cancelled')]);
    if(changed.rowCount!==omitted.length)throw Error('Topic snapshot changed');
    await event(c,id,'topic_excluded',{excluded:omitted.length,eligible:n-omitted.length});
    if(omitted.length===n){
     await c.query(`update welmity_admin.om_item set state='finished',revision=revision+1,updated=now() where id=$1`,[id]);
     await visible(c,id,'blocked','No verified topic recipients. Nothing submitted. See individual exclusions.');return;
    }
    await visible(c,id,'syncing',`${omitted.length} excluded. Preparing a separate list for ${n-omitted.length} remaining contacts.`);
    return {step:'continue' as const,id};
    }
   }
   // Update fields only on active, eligible private-list members. Never replay a topic claim.
   if(/{{name}}/.test(v.subject+v.html)){
    const named=jobs.filter(j=>confirmed.has(j.email)||filterable.has(j.email)).filter(j=>Object.keys(profile(j.name)).length);
    const receipts=(await c.query(`select job,kind from welmity_admin.om_event where item=$1 and kind in ('profile_claim','profile_done','zoho_topic_response')`,[id])).rows;
    const done=new Set(receipts.filter(r=>r.kind!=='profile_claim').map(r=>r.job));
    const next=named.find(j=>!done.has(j.id));
    if(next){
     if(field?.hash===hash&&field.job===next.id&&receipts.some(r=>r.job===next.id)){
      if(!await topicConsent())return block('campaign_consent_changed');
      const reply=await zoho(cfg,'json/listsubscribe',{listkey:stage.list,contactinfo:JSON.stringify({'Contact Email':next.email,...profile(next.name)})},AbortSignal.timeout(6000)).catch(()=>null);
      if(!reply||reply.status!=='success'||!['0','200'].includes(reply.code)||!['existing','unverified'].includes(reply.outcome))
       return block('profile_uncertain',`Name sync not confirmed (${reply?.code||'no response'}). Review contact status in Zoho. No repeat request.`,'blocked');
      await c.query(`insert into welmity_admin.om_event(item,job,kind) values($1,$2,'profile_done')`,[id,next.id]);
      return {step:'continue' as const,id};
     }
     if(receipts.some(r=>r.job===next.id))return block('profile_uncertain','Contact field update unconfirmed. Check Zoho; no replay.','blocked');
     await c.query(`insert into welmity_admin.om_event(item,job,kind) values($1,$2,'profile_claim')`,[id,next.id]);
     return {step:'profile' as const,id,job:next.id,hash};
    }
   }
   if(excluded.length){
    await c.query(`insert into welmity_admin.om_event(item,job,kind,evidence) select item,id,'topic_filter',$3 from welmity_admin.om_job
     where item=$1 and email=any($2::text[]) and state='waiting'`,[id,[...filterable],hash]);
    await c.query(`update welmity_admin.om_job set note='Zoho will filter by selected topic. Membership not independently verified.',updated=now() where item=$1 and email=any($2::text[]) and state='waiting'`,[id,[...filterable]]);
   }
  }
  const person=senderName(v,address,who.person);
  const rendered=renderLetter(v,person,address,{name:'$[FNAME|Customer|Guest]$',email:'$[EMAIL]$'},'WM_OPT_OUT');
  const body=rendered.html.replace(/href="WM_OPT_OUT">Unsubscribe from marketing emails<\/a>/,()=>'href="$[LI:UNSUBSCRIBE]$">Unsubscribe</a>');
  const html=/<html\b/i.test(body)?body:`<!doctype html><html><head><meta charset="utf-8"></head><body>${body}</body></html>`;
  if(!html.includes('$[LI:UNSUBSCRIBE]$')||html.length>300000)return block('campaign_content_invalid');
  const key=randomBytes(32).toString('hex');
  await c.query(`insert into welmity_admin.om_event(id,item,kind,evidence) values($1,$2,'campaign_content',$3)`,[digest('html:'+key),id,html]);
  await visible(c,id,'syncing',`Creating the Zoho draft for ${n} contacts. ${filterable.size} require Zoho topic filtering.`);
  return {step:'create' as const,id,stage,key,subject:rendered.subject,address,person,label:v.campaignName||rendered.subject};
 }
 let remote;
 try{remote=await details(cfg,stage.campaign)}catch(e){
  const misses=(await c.query(`select count(*)::int n from welmity_admin.om_event where item=$1 and kind='zoho_detail_error' and stamp>coalesce((select max(stamp) from welmity_admin.om_event where item=$1 and kind in ('resume','zoho_detail_ok')),'-infinity')`,[id])).rows[0].n+1;
  await event(c,id,'zoho_detail_error');
  const note=`Draft status check ${misses}/6. ${safeIssue(e)}`;
  if(misses>=6)return block('campaign_details_timeout',note+' Check the connection and reconcile the existing draft before resuming.','unknown');
  return defer('unknown',note);
 }
 await event(c,id,'zoho_detail_ok');
 const state=campaignState(remote),info=remote['campaign-details']?.[0];
 if(review&&(state==='sent'||state==='submitted')){
  await c.query(`update welmity_admin.om_job set state='accepted',note=null,updated=now() where item=$1 and reference=$2 and state='waiting'`,[id,stage.campaign]);
  await c.query(`update welmity_admin.om_item set state='finished',revision=revision+1,updated=now() where id=$1`,[id]);
  await visible(c,id,state,'Zoho processed the existing submission. No replay.');
  return;
 }
 if(state==='pending_approval'||(review&&state==='draft'))return defer('pending_approval',`${review?'Zoho 6611: content not reviewed. ':''}Check approval in Zoho. Do not submit manually.`);
 if(state!=='draft'&&state!=='approved')return block('campaign_status_check','Zoho does not confirm a sendable draft. No new submission.',state);
 if(overLimit)return block('campaign_limit');
 if(!stage.receipt||!stage.subject)return block('campaign_legacy','Existing draft lacks content verification. No automatic submission.','draft');
 const receipt=(await c.query(`select exists(select from welmity_admin.om_event where id=$2 and item=$1 and kind='campaign_content_requested') fetched,stamp<now()-interval '15 minutes' expired from welmity_admin.om_event where item=$1 and kind='campaign_content' limit 1`,[id,stage.receipt])).rows[0];
 if(!receipt?.fetched)return receipt?.expired?block('campaign_content_missing','Zoho did not fetch the protected HTML before expiry.','draft'):defer('draft','Waiting for Zoho to fetch the HTML.');
 if(String(info?.email_from).trim().toLowerCase()!==address.toLowerCase()||info?.email_subject!==stage.subject)
  return block('campaign_sender_mismatch','Check the Zoho sender and subject against the approved draft.','draft');
 if(!await audience(remote))return;
 if(consentKey){
  await topicEvidence();
  const filtered=filterable.size>0&&(await c.query(`select distinct j.email from welmity_admin.om_event e join welmity_admin.om_job j on j.id=e.job and j.item=e.item
   where e.item=$1 and e.kind='topic_filter' and e.evidence=$2 and j.email=any($3::text[]) and j.state='waiting'`,[id,hash,[...filterable]])).rowCount===filterable.size;
  if(!emails.every(email=>confirmed.has(email)||filtered&&filterable.has(email)))
   return block('campaign_topic_unconfirmed','Contact topic association is not confirmed. No submission.');
  if(!await topicConsent())return block('campaign_consent_changed');
 }
 // Recheck after provider I/O. A changed audience must never use this list.
 if((await c.query(`select 1 from welmity_admin.om_job j where item=$1 and state='waiting' and
   (exists(select 1 from welmity_admin.om_stop where email=j.email) or not exists(select 1 from welmity_admin.om_member where audience=$2 and email=j.email and consent)) limit 1`,[id,v.list])).rowCount)return block('campaign_consent_changed');
 if(review){
  const reused=await c.query(`update welmity_admin.om_attempt a set result='reserved',stamp=now() from welmity_admin.om_job j
   where j.item=$1 and j.state='waiting' and j.reference=$2 and a.job=j.id and a.attempt=j.attempts and a.result='review_required' and a.cost=$3`,[id,stage.campaign,p.unit]);
  if(reused.rowCount!==n)throw Error('Campaign reservation changed');
  await c.query(`update welmity_admin.om_job set state='sending',note=null,updated=now() where item=$1 and state='waiting'`,[id]);
  await event(c,id,'zoho_review_approved');
 }else{
  await c.query(`insert into welmity_admin.om_attempt(job,attempt,channel,units,cost) select id,attempts+1,'campaign',1,$2 from welmity_admin.om_job where item=$1 and state='waiting'`,[id,p.unit]);
  await c.query(`update welmity_admin.om_job set state='sending',attempts=attempts+1,reference=$2,updated=now() where item=$1 and state='waiting'`,[id,stage.campaign]);
  await event(c,id,'zoho_handoff',{campaign:stage.campaign,account:cfg.account});
 }
 await visible(c,id,'sending','Submitting to Zoho.');
 return {step:'send' as const,id,campaign:stage.campaign,review:!!review};
}

export async function dispatchCampaign(cfg:CampaignConfig,p:Transport,usage:Usage,target?:string){
 // Reconcile suppressions first, without consuming the entire preparation window.
 if(!target)await reports(cfg).catch(()=>undefined);
 const start=Date.now();
 for(let i=0;i<6&&Date.now()-start<12000;i++){
  let task=await run(c=>prepare(c,cfg,p,usage,target));
  if(task?.step==='profile'){
   const field=task;
   task=await run(c=>prepare(c,cfg,p,usage,field.id,undefined,field));

  }
  if(task&&task.step==='topic'){
   const {id,token}=task;
   task=await run(c=>prepare(c,cfg,p,usage,id,token));

  }
  if(!task||task.step==='profile'||task.step==='topic')return;
  const {id}=task;
  target=id;
  if(task.step==='continue')continue;
  if(task.step==='create'){
   const {stage,subject,address,person,key}=task,{topic}=cfg;
   let issue='';
   const campaign=await zoho(cfg,'createCampaign',{
     campaignname:title(task.label,stage.hash),subject,from_email:address,from_name:person,
    list_details:JSON.stringify({[stage.list]:[]}),...(topic?{topicId:topic}:{}),
    content_url:`https://www.welmity.com/api/campaign-content?k=${key}`
   },AbortSignal.timeout(10000)).then(r=>providerKey(r.campaignKey??r.campaignkey)).catch(e=>{issue=safeIssue(e);return null});
   await run(async c=>{
    if(campaign){
     await event(c,id,'zoho_stage',{...stage,campaign,subject,receipt:digest('fetch:'+key)});
     await visible(c,id,'draft','Zoho draft created. Checking audience and content readiness.');
    }
    else{
     await c.query(`update welmity_admin.om_item set state='blocked',revision=revision+1,updated=now() where id=$1 and state='queued'`,[id]);
     await event(c,id,'campaign_creation_check_required');
     await visible(c,id,'unknown',issue);
    }
   });
   if(!campaign)return;
   continue;
  }
  // Only a definite 6611 refusal may continue after an explicit approval.
  let state:string='unknown',note='',review=false;
  try{
   const reply=await zoho(cfg,'sendcampaign',{campaignkey:task.campaign},AbortSignal.timeout(9000));
   state=campaignState(reply);
   if(state==='unknown')note='Zoho returned success without a recognized send state. Checking status; no resend.';
  }catch(e){
   note=safeIssue(e);
   if(e instanceof CampaignError){
    if(e.code==='6611'){state='pending_approval';review=!task.review}
    else if(['401','403','1004','2206','6301','6601','6603','6604','6606','6607','6608'].includes(e.code))state='failed';
   }
  }
  const result=['submitted','sent'].includes(state)?'accepted':state==='failed'?'failed':'unknown';
  await run(async c=>{
   await c.query(`select id from welmity_admin.om_item where id=$1 for update`,[id]);
   await c.query(`update welmity_admin.om_attempt a set result=$2 from welmity_admin.om_job j where j.item=$1 and a.job=j.id and a.result='reserved'`,[id,review?'review_required':result]);
   await visible(c,id,state,note);
   if(review){
    await event(c,id,'zoho_review_required');
    await c.query(`update welmity_admin.om_job set state='waiting',due=now()+interval '30 seconds',note=$2,updated=now() where item=$1 and state='sending'`,[id,note]);
    return;
   }
   await c.query(`update welmity_admin.om_job set state=$2,note=$3,updated=now() where item=$1 and state='sending'`,[id,result,note||null]);
   await c.query(`update welmity_admin.om_item set state='finished',revision=revision+1,updated=now() where id=$1`,[id]);
   await event(c,id,result);
  });
  return;
 }
}

// Rotate across campaigns, including ambiguous submissions. Never infer an
// individual delivery from a summary count or a sent-contact record.
async function inspectRejection(cfg:CampaignConfig){
 // One observation per rejected handoff, independent of the status poll cadence.
 const rejected=await run(async c=>(await c.query(`select h.item,s.evidence::jsonb stage,
  array(select email from welmity_admin.om_job where item=h.item and reference=h.evidence::jsonb->>'campaign') emails
  from welmity_admin.om_event h join welmity_admin.om_item i on i.id=h.item
  join welmity_admin.om_event s on s.item=h.item and s.kind='zoho_stage'
  where h.kind='zoho_handoff' and i.channel='campaign' and i.state='finished'
  and case when h.kind='zoho_handoff' then h.evidence::jsonb->>'account' end=$1
  and case when s.kind='zoho_stage' then s.evidence::jsonb->>'campaign' end=case when h.kind='zoho_handoff' then h.evidence::jsonb->>'campaign' end
  and exists(select from welmity_admin.om_event where item=h.item and kind='zoho_status' and evidence like '%sendcampaign (6606)%')
  and not exists(select from welmity_admin.om_event where item=h.item and kind='zoho_rejected_audience') limit 1`,[cfg.account])).rows[0]);
 if(rejected){
  try{
   const remote=await details(cfg,providerKey(rejected.stage.campaign));
   const result=await inspectAudience(cfg,providerKey(rejected.stage.list),rejected.emails,remote);
   await run(c=>event(c,rejected.item,'zoho_rejected_audience',{state:campaignState(remote),...result}));
  }catch(e){await run(c=>event(c,rejected.item,'zoho_rejected_audience',{issue:safeIssue(e)}))}
 }
}
async function inspectBlockedTopic(cfg:CampaignConfig){
 if(!cfg.topic)return;
 const row=await run(async c=>(await c.query(`select i.id,s.evidence::jsonb stage,
  array(select email from welmity_admin.om_job where item=i.id and state='waiting' order by email) emails
  from welmity_admin.om_item i join welmity_admin.om_event s on s.item=i.id and s.kind='zoho_stage'
  where i.channel='campaign' and i.state='blocked'
  and exists(select from welmity_admin.om_event where item=i.id and kind='topic_queue' and evidence=$1)
  and exists(select from welmity_admin.om_event where item=i.id and kind='campaign_topic_unconfirmed')
  and not exists(select from welmity_admin.om_event where item=i.id and kind in ('zoho_topic_inspection','zoho_handoff','campaign_content'))
  order by s.stamp desc limit 1`,[digest(JSON.stringify([cfg.account,cfg.topic]))])).rows[0]);
 if(!row)return;
 const result=await inspectAudience(cfg,providerKey(row.stage.list),row.emails).catch(e=>({issue:safeIssue(e)}));
 await run(c=>event(c,row.id,'zoho_topic_inspection',result));
}
async function reports(cfg:CampaignConfig){
 await inspectBlockedTopic(cfg).catch(()=>undefined);
 await inspectRejection(cfg).catch(()=>undefined);
 const row=await run(async c=>{
  const r=(await c.query(`select h.item,h.evidence::jsonb->>'campaign' as key from welmity_admin.om_event h
   join welmity_admin.om_item i on i.id=h.item left join lateral (select max(stamp) last_poll from welmity_admin.om_event where item=h.item and kind='zoho_poll') p on true
   where h.kind='zoho_handoff' and i.state='finished' and i.channel='campaign' and case when h.kind='zoho_handoff' then h.evidence::jsonb->>'account' end=$1
   and h.stamp>now()-interval '90 days' and (last_poll is null or last_poll<now()-case when h.stamp>now()-interval '1 hour' then interval '3 minutes' when h.stamp>now()-interval '7 days' then interval '15 minutes' else interval '1 day' end)
   order by (h.stamp>now()-interval '1 hour' and not exists(select from welmity_admin.om_event where item=h.item and kind='zoho_report')) desc,last_poll nulls first,h.stamp desc limit 1`,[cfg.account])).rows[0];
  if(r)await event(c,r.item,'zoho_poll');
  return r;
 });
 if(!row)return;
 // Finished handoffs are observation-only, including legacy unknown attempts.
 const campaignkey=providerKey(row.key);
 let issue='';
 const remote=await details(cfg,campaignkey).catch(e=>{issue=safeIssue(e);return null});
 const state=campaignState(remote);
 await run(async c=>{
  const last=(await c.query(`select evidence::jsonb as value from welmity_admin.om_event where item=$1 and kind='zoho_status' order by stamp desc limit 1`,[row.item])).rows[0]?.value;
  if(state==='unknown'&&last&&!['sending','unknown'].includes(last.state))return;
  if(last?.state==='sent'&&state!=='sent'||last?.state==='failed'&&state==='draft')return;
  const accepted=state==='sent'||state==='submitted';
  const note=accepted?'':state==='pending_approval'?'Waiting for Zoho review. No automatic replay.':
   (last?.note?.startsWith('Zoho sendcampaign')?last.note:issue||'Check Zoho approval, sender, content and eligible list. No automatic replay.');
  await visible(c,row.item,state,note);
  await c.query(`update welmity_admin.om_job set state=case when $3 then 'accepted' when $5 then 'failed' else state end,note=$4,updated=now()
   where item=$1 and reference=$2 and state='unknown' and ($3 or $5 or note is distinct from $4)`,[row.item,campaignkey,accepted,note||null,state==='failed']);
 });
 if(['draft','approved','pending_approval'].includes(state))return;
 const signal=AbortSignal.timeout(7500);
 const summary=remote?.['campaign-reports']?.[0]??(await zoho(cfg,'campaignreports',{campaignkey},signal))['campaign-reports']?.[0];
 if(!summary)return;
 const metrics=reportMetrics(summary,remote?.['campaign-details']?.[0]);
 if(!Object.keys(metrics).length)return;
 await run(async c=>{
  await event(c,row.item,'zoho_report',metrics);
  if(Number(metrics.emails_sent)>0&&state==='unknown')await visible(c,row.item,'sent','Zoho reports sent messages. See delivery totals.');
 });
 const actions=[['optoutcontacts','unsubscribe'],['spamcontacts','complaint'],['senthardbounce','bounce'],['sentsoftbounce','softbounce'],['unsentcontacts','failed'],['sentcontacts','sent']] as const;
 for(const [action,kind] of actions){
  for(let from=1;from<=5000;){
   const page=await zoho(cfg,'getcampaignrecipientsdata',{campaignkey,action,fromindex:String(from),range:'200'},signal).catch(()=>null);
   const list=page?.list_of_details;
   if(!Array.isArray(list)||!list.length||Number(page.requestdetails?.fromindex??from)!==from||page.requestdetails?.action&&page.requestdetails.action!==action)break;
   const emails=list.map(x=>String(x.contactemailaddress??x.contact_email).trim().toLowerCase());
   await run(async c=>{
    const jobs=await c.query(`select j.id from welmity_admin.om_job j where item=$1 and reference=$2 and email=any($3::text[]) and not exists(select 1 from welmity_admin.om_event e where e.item=j.item and e.job=j.id and e.kind=$4)`,[row.item,campaignkey,emails,kind]);
    if(kind==='sent'){
     const ids=jobs.rows.map(j=>j.id);
     await c.query(`insert into welmity_admin.om_event(item,job,kind) select $1,id,'sent' from welmity_admin.om_job where item=$1 and id=any($2::uuid[])`,[row.item,ids]);
     await c.query(`update welmity_admin.om_job set state='accepted',note=null,updated=now() where id=any($1::uuid[]) and state='unknown'`,[ids]);
    }else for(const j of jobs.rows)await recordEvent(c,'campaign',j.id,kind,campaignkey);
   });
   if(list.length<Number(page.requestdetails?.range??200))break;
   from+=list.length;
  }
 }
}