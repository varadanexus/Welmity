import type {PoolClient} from 'pg';
import {campaignTopics,providerKey,safeIssue,zoho,type CampaignConfig,reportMetrics} from './zoho-campaigns';
import {digest} from './outbound-provider';

type Input=Record<string,unknown>;
type Check=(ok:unknown,message?:string)=>asserts ok;
const query=(v:unknown)=>typeof v==='string'?v.trim().slice(0,254):'';
const filters=(b:Input):Input=>b.filters&&typeof b.filters==='object'?b.filters as Input:{};
const selection=(r:Record<string,any>)=>({audience:r.audience,email:r.email,version:digest(JSON.stringify([r.name,r.tag,r.changed,r.subscription,r.topic_consent]))});
export async function manageContacts(c:PoolClient,scope:unknown[],b:Input,key:string,cfg:CampaignConfig|undefined,can:(s:string)=>boolean,owner:boolean,check:Check,text:(v:unknown,max?:number)=>string,email:(v:unknown)=>string,id:(v:unknown)=>string){
 const action=query(b.method),actor=scope[0];
 const all=await contactRows(c,scope,b,0,key,false,5001);
 check(all.length<=5000,'Narrow the filters to at most 5,000 records.');
 if(action==='select')return {selection:all.map(selection)};
 check(Array.isArray(b.selection)&&b.selection.length>0&&b.selection.length<=5000&&b.confirm===true,'Select contacts and confirm.');
 const requested=new Map(b.selection.map(x=>[id(x.audience)+email(x.email),text(x.version,64)]));
 const chosen=all.filter(x=>requested.get(x.audience+x.email)===selection(x).version);
 check(chosen.length===requested.size,'Selection changed. Refresh and select again.');
 const consent=action==='grant'||action==='withdraw',grant=action==='grant';
 check(consent?can('consent'):can('import')&&(['edit','add','tag','untag'].includes(action)||action==='remove'&&can('lists')&&can('consent')||action==='export'&&owner));
 const log=()=>c.query(`insert into welmity_admin.audit(actor_id,module,action,target) values($1,'email',$2,$3)`,[actor,'om_contacts_'+action,String(chosen.length)]);
 if(action==='export'){
  await log();return {records:chosen.map(x=>[x.name,x.email,x.title,x.tag,x.subscription,x.added||'']),notice:`${chosen.length} exported · 0 skipped · 0 failed`};
 }
 const target=action==='add'?id(b.target):null;
 if(target)check((await c.query(`select 1 from welmity_admin.om_item where employee=$1 and sender=$2 and channel=$3 and kind='list' and id=$4`,[...scope,target])).rowCount);
 const proof=consent?text(b.evidence,170):'';
 if(consent)check(proof.length>=5,'Provide dated evidence.');
 const source=grant?text(b.source,60):'';
 if(grant){
  check(b.explicit===true&&source&&cfg&&key&&key===b.consentKey&&cfg.topic===b.topic,'Confirm explicit consent for everyone and check the topic.');
  check((await campaignTopics(cfg)).topics.some(t=>t.id===cfg.topic),'Current topic unavailable.');
 }
 if(action==='edit')check(chosen.length===1);
 const tags=(s:string)=>s.split(',').map(x=>x.trim()).filter(Boolean);
 const change=['tag','untag'].includes(action)?tags(text(b.tags,60)):[];
 if(['tag','untag'].includes(action))check(change.length);
 let failed=0;
 const values=chosen.flatMap(x=>{
  const tag=action==='edit'?text(b.tags,60):action==='tag'?[...new Set([...tags(x.tag),...change])].join(', '):action==='untag'?tags(x.tag).filter(t=>!change.includes(t)).join(', '):x.tag;
  if(tag.length>60){failed++;return []}
  return [{audience:x.audience,email:x.email,name:action==='edit'?text(b.name):x.name,tag}];
 });
 const proofText=grant?`${source}: ${proof}`:proof;
 const sql=action==='add'?`insert into welmity_admin.om_member(audience,email,name,tag)
  select distinct on (email) $2::text::uuid,email,name,tag from selected order by email,audience
  on conflict(audience,email) do update set name=excluded.name,tag=excluded.tag,consent=false,evidence='',changed=now()
  where om_member.evidence='[removed from audience]'`:
 `update welmity_admin.om_member m set ${consent||action==='remove'?`consent=${grant},changed=now(),evidence=${action==='remove'?"'[removed from audience]'":'$2::text'}`:'name=s.name,tag=s.tag'}
  from selected s where s.audience=m.audience and s.email=m.email ${grant?`and not exists(select from welmity_admin.om_stop where email=m.email)
   and not exists(select from welmity_admin.om_event where email=m.email and kind='withdrawal')
   and not exists(select from welmity_admin.om_event where item=m.audience and email=m.email and kind='topic_consent' and stamp=m.changed and evidence=$5)`:
   consent||action==='remove'?'':'and (m.tag,m.name) is distinct from (s.tag,s.name)'}`;
 const result=await c.query(`with selected as (select * from jsonb_to_recordset($1::jsonb) as t(audience uuid,email text,name text,tag text)),
  applied as (${sql} returning ${action==='add'?'audience,email':'m.audience,m.email'}),
  evidence as (insert into welmity_admin.om_event(item,email,actor,kind,evidence) select audience,email,$3,$4,$6 from applied)
  ${grant?`, topics as (insert into welmity_admin.om_event(item,email,actor,kind,evidence) select audience,email,$3,'topic_consent',$5 from applied)`:''}
  select count(*)::int n,$2::text proof,$5::text binding from applied`,[JSON.stringify(values),target||proofText,actor,grant?'opt-in':consent?'withdrawal':action==='add'?'contact_added':'contact_'+action,key,proofText]);
 await log();const n=result.rows[0].n;
 return {notice:`${n} successful · ${chosen.length-n-failed} skipped · ${failed} failed${failed?' (tag length exceeds 60)':''}.`};
}
export async function refreshReport(c:PoolClient,key:string,cfg:CampaignConfig){
 const h=(await c.query(`select evidence::jsonb->>'campaign' ref from welmity_admin.om_event where item=$1 and kind='zoho_handoff'
  and case when kind='zoho_handoff' then evidence::jsonb->>'account' end=$2
  and not exists(select from welmity_admin.om_event where item=$1 and kind='manual_poll' and stamp>now()-interval '30 seconds') order by stamp desc limit 1`,[key,cfg.account])).rows[0];
 if(!h)return {notice:'Showing the latest snapshot. Refresh requires a matching submission and 30 seconds between requests.'};
 await c.query(`insert into welmity_admin.om_event(item,kind) values($1,'manual_poll')`,[key]);
 let report;
 try{report=await zoho(cfg,'campaignreports',{campaignkey:providerKey(h.ref)},AbortSignal.timeout(6000))}catch(e){return {notice:safeIssue(e)}}
 const metrics=reportMetrics(report?.['campaign-reports']?.[0],report?.['campaign-details']?.[0]);
 if(!Object.keys(metrics).length)return {notice:'Zoho has not returned report totals yet.'};
 await c.query(`insert into welmity_admin.om_event(item,kind,evidence) values($1,'zoho_report',$2)`,[key,JSON.stringify(metrics)]);
 return {notice:'Zoho report refreshed. Individual events synchronize separately.'};
}

export async function campaignRows(c:PoolClient,scope:unknown[],b:Input,offset:number,check:Check){
 const f=filters(b),dates=[query(f.from),query(f.to)];
 check(dates.every(x=>!x||/^\d{4}-\d\d-\d\d$/.test(x)&&Number.isFinite(Date.parse(x))),'Choose valid dates.');
 return (await c.query(`with base as (
 select i.id,i.address,i.state,i.revision,i.updated,i.due,i.authority,i.value->>'subject' title,i.value->>'campaignName' campaign_name,i.value->>'fromName' display_name,
  a.value->>'subject' audience,j.*,ev.*,p.detail provider_status,p.stamp status_time,r.metrics,r.stamp synced
 from welmity_admin.om_item i left join welmity_admin.om_item a on a.id::text=i.value->>'list' and a.employee=i.employee and a.sender=i.sender and a.kind='list'
 cross join lateral (select count(*)::int total,count(*) filter(where attempts>0)::int submitted_count,count(*) filter(where state='waiting')::int pending,
  count(*) filter(where state in ('failed','rejected'))::int failed,count(*) filter(where state in ('suppressed','cancelled'))::int skipped,
  min(due) filter(where state='waiting') next_due from welmity_admin.om_job where item=i.id) j
 cross join lateral (select min(stamp) created,min(stamp) filter(where kind='zoho_handoff') handed,
  min(stamp) filter(where kind='accepted') submitted,max(stamp) filter(where kind='delivered') delivered_at,
  max(stamp) filter(where kind='sent') sent_at from welmity_admin.om_event where item=i.id) ev
 left join lateral (select evidence::jsonb detail,stamp from welmity_admin.om_event where item=i.id and kind='zoho_status' order by stamp desc limit 1) p on true
 left join lateral (select evidence::jsonb metrics,stamp from welmity_admin.om_event where item=i.id and kind='zoho_report' order by stamp desc limit 1) r on true
 where i.employee=$1 and i.sender=$2 and i.channel=$3 and i.kind='message'
 and strpos(lower(concat_ws(' ',i.value->>'subject',i.value->>'campaignName',i.address,a.value->>'subject')),lower($4))>0),
 ranked as (select *,coalesce(handed,due,created,updated) activity,case
 when state in ('draft','paused','cancelled','blocked') then state
 when (metrics->>'delivered')::int>0 then case when (metrics->>'delivered')::int=submitted_count then 'delivered' else 'partial' end
 when (metrics->>'emails_sent')::int>0 or sent_at is not null then 'sent'
 when state='queued' and due>now() then 'scheduled'
 when provider_status->>'state' is not null then provider_status->>'state'
 when state='queued' then 'syncing' when failed>0 then 'failed' else state end status from base)
 select *,count(*) over() matches from ranked where ($5='' or status=$5)
 and (nullif($6,'') is null or (activity at time zone 'Asia/Kolkata')::date>=nullif($6,'')::date)
 and (nullif($7,'') is null or (activity at time zone 'Asia/Kolkata')::date<=nullif($7,'')::date)
 order by updated desc,id limit 51 offset $8`,[...scope,query(f.search),query(f.status),...dates,offset])).rows;
}

export async function contactRows(c:PoolClient,scope:unknown[],b:Input,offset:number,consentKey:string,suppression:boolean,limit=51):Promise<Record<string,any>[]>{
 const f=filters(b);
 const list=(await c.query(`with contacts as (select m.*,i.value->>'subject' title,s.reason,
  exists(select from welmity_admin.om_event where email=m.email and kind='withdrawal' and stamp>=m.changed) withdrawn,
  exists(select from welmity_admin.om_event where item=m.audience and email=m.email and kind='topic_consent' and stamp=m.changed and evidence=$4) topic_consent,
  (select max(stamp) from welmity_admin.om_event where item=m.audience and email=m.email and kind='topic_verified' and evidence=$4 and stamp>=m.changed and stamp>now()-interval '24 hours') observed,
  (select min(stamp) from welmity_admin.om_event where item=m.audience and email=m.email and kind='contact_added') added
 from welmity_admin.om_member m join welmity_admin.om_item i on i.id=m.audience left join welmity_admin.om_stop s on s.email=m.email
 where i.employee=$1 and i.sender=$2 and i.channel=$3 and i.kind='list' and m.evidence<>'[removed from audience]'
 and strpos(lower(m.name||' '||m.email),lower($5))>0 and ($6='' or i.id::text=$6)
 and ($7='' or $7=any(regexp_split_to_array(m.tag,', *'))) and ($8='' or exists(select from welmity_admin.om_item seg where seg.id::text=$8 and seg.employee=$1 and seg.sender=$2 and seg.channel=$3 and seg.kind='segment' and seg.value->>'tag'=any(regexp_split_to_array(m.tag,', *'))))),
 classified as (select *,case when reason is not null then 'suppressed' when withdrawn then 'withdrawn' when consent and ($4='' or topic_consent) then 'consented' else 'unconfirmed' end subscription from contacts)
 select *,count(*) over() matches from classified where ($9='' or subscription=$9) and ($10='' or consent::text=$10)
 and (not $11::boolean or reason is not null or withdrawn or not consent) order by changed desc,email,audience limit $12 offset $13`,[...scope,consentKey,query(f.search),query(f.list),query(f.tag),query(f.segment),query(f.subscription),query(f.consent),suppression,limit,offset])).rows;
 return list.map(r=>({...r,...selection(r)}));
}