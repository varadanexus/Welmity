import type {PoolClient} from 'pg';
import {createHmac,randomUUID} from 'node:crypto';
import {budgetSql} from '../admin/whatsapp-live-budget-query';
import {validBudget} from '../admin/whatsapp-live-budget-model';
import {personalize,validValue} from '../admin/whatsapp-template-messaging';
import {readRelease} from './whatsapp-live-controls';
import {check,keys,source,uuid} from './whatsapp-campaign-audience';
import {campaignTemplate} from './whatsapp-campaign-preferences';
import {contactInfo,directoryCandidates,fail,verifiedNumber} from './whatsapp-directory-access';
import {openContactField,sealContactField} from './whatsapp-customer-profile-crypto';

const token=(value:unknown)=>createHmac('sha256',process.env.WELMITY_WHATSAPP_INBOX_KEY!).update('campaign-review/v1/'+JSON.stringify(value)).digest('hex');
type Mapping={from:string;value:string;fallback:string};
const blank:Mapping={from:'manual',value:'',fallback:''};
const context=(id:string,t:string,v:number,r:string|null,k:string)=>`mapping/${id}/${t}/${v}/${r??'default'}/${k}`;
const scan=directoryCandidates+`select a.recipient_id,a.occurrences,r.id is null unavailable,r.reference,r.category,r.archived,r.consent_state,r.phone_ciphertext,r.phone_digest,r.phone_suffix,r.key_fingerprint,r.revision,
 r.details_ciphertext,r.directory_key,p.profile_ciphertext,p.key_fingerprint profile_key,v.status,
 e.revision as consent_revision,e.evidence_ciphertext,e.obtained_on,pr.preferences,
 exists(select from welmity_admin.whatsapp_live_dispatch d where d.recipient_id=r.id and outcome in ('reserved','uncertain') and request_id is distinct from $3::uuid) pending,
 (select count(*)::int from welmity_admin.whatsapp_live_dispatch d where d.recipient_id=r.id and dispatch_day=(now() at time zone 'Asia/Kolkata')::date and request_id is distinct from $3::uuid) daily,
 (select jsonb_agg(jsonb_build_array(name,regexp_replace(trim(phone),'[() .-]','','g'))) from candidates where source||':'||reference=r.directory_key) links
 from welmity_admin.whatsapp_campaign_recipients a left join welmity_admin.whatsapp_live_recipients r on r.id=a.recipient_id
 left join welmity_admin.whatsapp_live_customer_profiles p on p.recipient_id=r.id left join welmity_admin.whatsapp_live_conversations v on v.recipient_id=r.id
 left join lateral (select * from welmity_admin.whatsapp_live_recipient_consent_events where recipient_id=r.id order by revision desc limit 1) e on e.state='granted'
 left join lateral (select jsonb_object_agg(purpose,to_jsonb(x)) preferences from (select distinct on(purpose) purpose,state,id,evidence_ciphertext from welmity_admin.wa_preference_events where destination=r.phone_digest order by purpose,recorded_at desc,id desc) x) pr on true
 where a.campaign_id=$1 and not a.excluded and ($2::uuid is null or a.recipient_id=$2) order by a.recipient_id`;

export async function assess(c:PoolClient,id:string,revision:number,recipient:string|null=null,request:string|null=null){
 const campaign=(await c.query('select * from welmity_admin.whatsapp_campaigns where id=$1 and revision=$2',[id,revision])).rows[0];
 if(!campaign?.template_id)fail(409,'Save the current campaign and template first.');
 const entry=await campaignTemplate(c,campaign.template_id),{item}=entry;
 check(item.revision===campaign.template_revision&&item.category.toUpperCase()===campaign.category,'Template changed. Review a new draft revision.');
 const {control,features,callbackStatus}=await readRelease(c);
 const delegated=(await c.query(`select welmity_admin.whatsapp_live_owner() is not true delegated`)).rows[0].delegated;
 const price=delegated?(await c.query('select welmity_admin.wc_totals($1) totals',[request])).rows[0].totals:(await c.query(budgetSql)).rows[0];
 const budget={...price,ok:true,used:price.used===null?null:Number(price.used)};
 const priced=validBudget(budget)&&budget.revision>0;
 const activity=delegated?price:(await c.query(`select count(*) filter(where dispatch_day=(now() at time zone 'Asia/Kolkata')::date)::int daily,
  count(*) filter(where outcome in ('reserved','uncertain') and message_type='template')::int held_t,
  count(*) filter(where outcome in ('reserved','uncertain') and message_type='freeform')::int held_f
  from welmity_admin.whatsapp_live_dispatch where dispatch_day>=$1::date and dispatch_day<($1::date+interval '1 month') and request_id is distinct from $2::uuid`,[price.month,request])).rows[0];
 const mappings:Record<string,Mapping>={},overrides=new Map<string,Record<string,string>>();
 const saved=await c.query(`select * from welmity_admin.wa_campaign_values where campaign_id=$1 and template_id=$2 and revision=$3 and (recipient_id is null or $4::uuid is null or recipient_id=$4) and updated_at>now()-interval '365 days' order by recipient_id,variable`,[id,item.id,item.revision,recipient]);
 for(const row of saved.rows){
  const r=row.recipient_id,k=String(row.variable),value=openContactField(context(id,item.id,item.revision,r,k),row.ciphertext);
  if(!r)mappings[k]=JSON.parse(value);
  else overrides.set(r,{...overrides.get(r),[k]:value});
 }
 const seen=new Set<string>(),rows:{id:string;name:string;suffix:string;phone:string;manual:Record<string,string>;values:Record<string,string>;payload:ReturnType<typeof personalize>;reasons:string[];identityToken:string}[]=[];
 let selected=0,eligible=0;
 for(const row of (await c.query(scan,[id,recipient,request])).rows){
  const rid:string=row.recipient_id,reasons:string[]=[],pref=row.preferences??{},marketing=campaign.category==='MARKETING';
  selected+=row.occurrences;
  if(row.unavailable){
   seen.add(rid);rows.push({id:rid,name:'Unavailable',suffix:'',phone:'',manual:{},values:{},payload:null,reasons:['Inactive'],identityToken:token([rid,'unavailable'])});continue;
  }
  if(row.archived||row.status==='archived')reasons.push('Inactive');
  if(row.pending)reasons.push('Pending reconciliation');
  if(control.recipient_limit_enabled&&row.daily>=control.recipient_daily_limit)reasons.push('Daily recipient limit');
  if(pref.all_block?.state==='blocked'||marketing&&pref.marketing_block?.state==='blocked')reasons.push('Suppressed');
  const state=marketing?pref.marketing?.state??'not_recorded':row.consent_state;
  if(state!=='granted')reasons.push('Consent: '+state);
  else try{
   const evidence=marketing?JSON.parse(openContactField('preference/'+pref.marketing.id,pref.marketing.evidence_ciphertext)).reference:
    row.obtained_on&&openContactField('consent/'+rid+'/'+row.consent_revision,row.evidence_ciphertext);
   if(!evidence)reasons.push('Consent: unverifiable');
  }catch{reasons.push('Consent: unverifiable')}
  if(!item.enabled)reasons.push('Campaign permission off');
  if(item.reason)reasons.push(item.reason);
  let phone='',name='',first='',country='',organization='';
  try{
   phone=verifiedNumber(row);
   const profile=await contactInfo(c,{...row,directory_key:null});
   const link=row.links?.find((pair:string[])=>pair[1]===phone);
   if(row.directory_key&&!link)reasons.push('Inactive directory link');
   name=link?.[0]||profile.displayName;first=profile.firstName;country=profile.country;organization=profile.organization;
  }catch{reasons.push('Invalid destination or profile')}
  const identity=phone||rid;
  if(seen.has(identity))reasons.push('Duplicate');seen.add(identity);
  const fields:Record<string,string>={name,first,country,organization,category:row.category,manual:''};
  const values:Record<string,string>={},manual=overrides.get(rid)??{};
  for(const f of item.fields){
   const m=mappings[f.key]??blank;
   const value=manual[f.key]??((m.from==='fixed'?m.value:fields[m.from])||m.fallback);
   values[f.key]=value;
   if(!validValue(f.type,value))reasons.push(`${value?'Invalid':'Missing'}: ${f.label}`);
  }
  const payload=personalize(item.body,item.fields,values);
  if(!payload&&!reasons.some(v=>/^(Missing|Invalid):/.test(v)))reasons.push('Rendered message invalid');
  if(!reasons.length)eligible++;
  const identityToken=token([rid,row.phone_digest,row.revision,row.consent_revision,pref,item.version,values]);
  rows.push({id:rid,name:name||row.reference,suffix:phone?row.phone_suffix:'',phone,manual,values,payload,reasons,identityToken});
 }
 const reserved=priced?activity.held_t*price.template+activity.held_f*price.freeform:null;
 const used=priced?budget.used!-(request?price.template:0):null;
 const available=used!==null?price.cap-used:null,cost=priced?eligible*price.template:null;
 const status=!priced?'Unable to assess':available!<cost!?'Above budget':control.daily_limit_enabled&&activity.daily+eligible>control.daily_limit?'Daily limit restricted':'Within current estimated budget';
 const count=(prefix:string)=>rows.filter(r=>r.reasons.some(v=>v.startsWith(prefix))).length;
 const summary={selected,unique:seen.size,eligible,excluded:rows.length-eligible,missing:count('Missing:'),consent:count('Consent:'),suppressed:count('Suppressed'),
  currency:'INR',source:'Monthly planning rates',month:price.month,priceRevision:price.revision,unit:price.template,cap:price.cap,used,reserved,available,cost,after:priced?available!-cost!:null,status,
  daily:activity.daily,limit:control.daily_limit_enabled?control.daily_limit:null,global:features.template.effective&&callbackStatus&&control.budget_enabled};
 const evidence={summary,owner:campaign.owner_id,id,revision,template:item.id,templateRevision:item.revision,authorization:item.version,category:campaign.category,zone:campaign.zone,intended:campaign.intended_at,control:control.revision};
 const ticket=token([evidence,mappings,rows.map(r=>[r.identityToken,r.reasons])]);
 return {campaign,entry,rows,summary,evidence,ticket,mappings};
}

export async function reviewRequest(c:PoolClient,owner:string,b:Record<string,any>){
 source(b.target);check(b.group===false);
 const {id,revision}=b.target;
 const change=b.op!=='assess';
 if(change){
  check(b.confirm===true);
  const held=await c.query('select id from welmity_admin.whatsapp_campaigns where id=$1 and revision=$2 for update',[id,revision]);
  if(!held.rowCount)fail(409,'Refresh the saved campaign.');
 }
 const {campaign,entry,rows,summary,evidence,ticket,mappings}=await assess(c,id,revision);
 const {item}=entry;
 const common=['op','group','target'];
 if(b.op==='map'){
  keys(b,[...common,'confirm','changes']);
  check(Array.isArray(b.changes)&&b.changes.length>0&&b.changes.length<=5000);
  const members=new Set(rows.map(r=>r.id));
  const updates=b.changes.map((x:Record<string,any>)=>{
   keys(x,['recipient','key','from','value','fallback']);
   const {recipient,key,from,value,fallback}=x;
   check(item.fields.some(f=>f.key===key)&&[value,fallback].every(v=>typeof v==='string'&&v.length<=256));
   check(recipient===null?['name','first','country','organization','category','manual','fixed'].includes(from):uuid(recipient)&&members.has(recipient)&&from==='manual'&&!fallback);
   const raw=recipient?value:JSON.stringify({from,value:from==='fixed'?value:'',fallback:from==='fixed'?'':fallback});
   return {recipient,k:Number(key),cipher:raw?sealContactField(context(id,item.id,item.revision,recipient,key),raw):null};
  });
  const args=[id,item.id,item.revision,JSON.stringify(updates)];
  await c.query(`delete from welmity_admin.wa_campaign_values v using jsonb_to_recordset($4) as x(recipient uuid,k int)
   where campaign_id=$1 and template_id=$2 and revision=$3 and v.recipient_id is not distinct from x.recipient and variable=x.k`,args);
  await c.query(`insert into welmity_admin.wa_campaign_values(owner_id,campaign_id,template_id,revision,recipient_id,variable,ciphertext)
   select $5,$1,$2,$3,recipient,k,cipher from jsonb_to_recordset($4) as x(recipient uuid,k int,cipher text) where cipher is not null`,[...args,owner]);
  await c.query('update welmity_admin.whatsapp_campaigns set revision=revision+1 where id=$1',[id]);
  await c.query(`insert into welmity_admin.whatsapp_campaign_events(owner_id,target,entity,operation,revision,members) values($1,$2,'campaign','update',$3,$4)`,[owner,id,revision+1,rows.length]);
  return {revision:revision+1};
 }
 if(b.op==='confirmReview'){
  keys(b,[...common,'confirm','ticket']);
  if(ticket!==b.ticket)fail(409,'Review changed. Recalculate first.');
  check(summary.eligible&&summary.unit&&item.enabled&&!item.reason,'Resolve eligibility and pricing first.');
  check(!campaign.intended_at||+campaign.intended_at>Date.now(),'Schedule is in the past.');
  const review=randomUUID();
  const config=Object.entries(mappings).map(([k,m])=>sealContactField(`review/${review}/${k}`,JSON.stringify({k,m})));
  await c.query(`insert into welmity_admin.wa_campaign_reviews(id,owner_id,campaign_id,revision,template_id,template_revision,grant_version,evidence,ticket)
   values($1,$2,$3,$4,$5,$6,$7,$8,$9)`,[review,owner,id,revision,item.id,item.revision,item.version,JSON.stringify({...evidence,config}),ticket]);
  const records=rows.map(r=>({rid:r.id,why:r.reasons,identity:r.identityToken,payload:r.reasons.length?null:sealContactField(`review/${review}/${r.id}`,JSON.stringify(r.payload))}));
  await c.query(`insert into welmity_admin.wa_campaign_review_rows(owner_id,review_id,recipient_id,reasons,payload,identity_token)
   select $1,$2,rid,why,payload,identity from jsonb_to_recordset($3) as x(rid uuid,why text[],payload text,identity text)`,[owner,review,JSON.stringify(records)]);
  return {review};
 }
 keys(b,[...common,'query','reason','page']);
 check(typeof b.query==='string'&&b.query.length<=100&&typeof b.reason==='string'&&Number.isSafeInteger(b.page)&&b.page>=0&&b.page<=250);
 const matches=rows.filter(r=>(!b.reason||(b.reason==='Eligible'?!r.reasons.length:b.reason==='Excluded'?!!r.reasons.length:r.reasons.includes(b.reason)))&&`${r.name} ${r.suffix}`.toLowerCase().includes(b.query.toLowerCase()));
 const reviewed=(await c.query(`select id from welmity_admin.wa_campaign_reviews where campaign_id=$1 and revision=$2 and ticket=$3 and recorded_at>clock_timestamp()-interval '15 minutes' order by recorded_at desc limit 1`,[id,revision,ticket])).rows[0]?.id;
 return {summary,mappings,item,ticket,reviewed,reasons:[...new Set(rows.flatMap(r=>r.reasons))],count:matches.length,
  rows:matches.slice(20*b.page,20*b.page+20).map(({id,name,suffix,manual,values,payload,reasons})=>({id,name,suffix,manual,values,rendered:payload?.rendered,reasons}))};
}