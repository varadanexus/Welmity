import {summaryReport} from './whatsapp-summary';
import type {PoolClient} from 'pg';
import {preferences} from './whatsapp-campaign-preferences';
import {reviewRequest} from './whatsapp-campaign-review';
import {lifecycle} from './whatsapp-campaign-lifecycle';
import {campaignReport} from './whatsapp-campaign-report';
import {blank,instant,wallTime,zones,type Draft,type Source,type Option} from '../admin/whatsapp-campaign';
import {choices} from './whatsapp-template-access';
import {fail} from './whatsapp-directory-access';
import {audience,check,keys,snapshot,source,uuid} from './whatsapp-campaign-audience';

const schema='welmity_admin.whatsapp_';
const text=(s:string,n:number)=>typeof s==='string'&&s.length<=n&&!/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(s);
const nameOK=(v:string)=>text(v,100)&&v.trim().length>0;
const stale=()=>fail(409,'This record changed. Reopen it before editing.');
async function templates(c:PoolClient,id:string|null=null):Promise<Option[]>{
 const rows=await choices(c,id,true);
 return rows.filter(({item})=>['utility','marketing'].includes(item.category)).map(({item:t,snapshot:s})=>({
  id:t.id,revision:t.revision,name:t.name,category:t.category.toUpperCase(),language:t.language,body:t.body,kind:t.kind,status:s.status,
  variables:s.variables?.length??0,reason:t.reason,individual:t.category==='utility'&&t.enabled&&!t.reason
 }));
}
export async function readCampaignDraft(c:PoolClient,group:boolean,id:string):Promise<Draft>{
 const r=(await c.query(`select * from ${schema}${group?'audience_groups':'campaigns'} where id=$1`,[id])).rows[0];
 if(!r)fail(404,'Record unavailable.');
 const base={...blank,id,name:r.name,description:r.description,revision:r.revision};
 if(group)return {...base,manual:(await c.query(`select recipient_id from ${schema}audience_group_members where group_id=$1`,[id])).rows.map(m=>m.recipient_id)};
 const members=(await c.query(`select * from ${schema}campaign_recipients where campaign_id=$1`,[id])).rows;
 const sources=(await c.query(`select group_id id,group_revision revision from ${schema}campaign_sources where campaign_id=$1`,[id])).rows;
 return {...base,category:r.category,reference:r.reference,tags:r.tags,step:r.step,zone:r.zone,local:r.intended_at?wallTime(+r.intended_at,r.zone):'',
  template:r.template_id?{id:r.template_id,revision:r.template_revision}:null,sources,
  manual:members.filter(m=>m.manual).map(m=>m.recipient_id),excluded:members.filter(m=>m.excluded).map(m=>m.recipient_id)};
}
async function directory(c:PoolClient,group:boolean,b:Record<string,any>){
 keys(b,['op','group','page','query','category','status','start','end','sort']);
 const {query,category,status,start,end,sort,page}=b;
 const date=(v:string)=>v===''||(/^\d{4}-\d\d-\d\d$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().startsWith(v));
 check(text(query,100)&&['','UTILITY','MARKETING'].includes(category)&&date(start)&&date(end)&&(!end||!start||end>=start)&&
  (group?['All groups','Current','Archived']:['All Campaigns','Drafts','Scheduled','Active','Paused','Completed','Failed','Cancelled']).includes(status),'Check filters and date range.');
 const order=sort==='Name'?'lower(x.name)':sort==='Oldest'?'x.updated_at':sort==='Recent'?'x.updated_at desc':fail(400,'Invalid sort.');
 const table=schema+(group?'audience_groups':'campaigns');
 const from=group?`${table} x`:`${table} x left join welmity_admin.wa_campaign_runs run on run.campaign_id=x.id`;
 const bucket=`case when run.state is null then 'Drafts' when run.state='scheduled' then 'Scheduled' when run.state='cancelled' then 'Cancelled' when run.state='paused' then 'Paused' when run.state='failed' then 'Failed' when run.state in ('queued','running') then 'Active' else 'Completed' end`;
 const where=`where strpos(lower(x.name||' '||x.description${group?'':"||' '||x.reference||' '||x.tags"}),lower($1))>0
  and ($2='' or (x.updated_at at time zone 'UTC')::date>=nullif($2,'')::date) and ($3='' or (x.updated_at at time zone 'UTC')::date<=nullif($3,'')::date)
  and ${group?"($4='All groups' or x.archived=($4='Archived'))":`($4='All Campaigns' or $4=${bucket}) and ($5='' or x.category=$5)`}`;
 const args=[query,start,end,status,...group?[]:[category]];
 const stats=(await c.query(`select (select count(*)::int from ${table}) total,count(*)::int matches from ${from} ${where}`,args)).rows[0];
 if(!group){
  stats.counts=Object.fromEntries((await c.query(`select ${bucket} label,count(*)::int n from ${from} group by 1`)).rows.map(r=>[r.label,r.n]));
  stats.usage=(await c.query(`select coalesce(sum(d.template_estimate),0) units from welmity_admin.whatsapp_live_dispatch d join welmity_admin.wa_campaign_jobs j on j.id=d.campaign_job_id`)).rows[0].units;
 }
 const projection=group?`x.archived,(select count(*)::int from ${schema}audience_group_members where group_id=x.id) count`:
  `run.state,run.review_id,x.category,x.zone,x.intended_at,x.reference,x.created_at,
 (select coalesce(sum(d.template_estimate),0) from welmity_admin.wa_campaign_jobs j join welmity_admin.whatsapp_live_dispatch d on d.campaign_job_id=j.id where j.campaign_id=x.id) units,
 (select count(*)::int from ${schema}campaign_recipients where campaign_id=x.id and manual and not excluded) direct,
 (select count(*)::int from ${schema}campaign_recipients where campaign_id=x.id and not excluded) count,
 (select count(*)::int from ${schema}campaign_sources where campaign_id=x.id) groups,
 (select snapshot->>'whatsappName' from ${schema}live_template_versions where template_id=x.template_id and revision=x.template_revision) template`;
 const items=(await c.query(`select x.id,x.name,x.description,x.revision,x.updated_at,${projection} from ${from} ${where} order by ${order},x.id limit 15 offset $${args.length+1}`,[...args,page*15])).rows;
 return {...stats,items};
}

export async function campaignRequest(c:PoolClient,owner:string,b:Record<string,any>,staff=false){
 const read=readCampaignDraft;
 check(b&&typeof b==='object'&&!Array.isArray(b));
 const {op,group,page=0}=b;
  if(op==='reauthorize')fail(403,'Campaign reauthorization is not in this release.');
 check(typeof group==='boolean'&&Number.isSafeInteger(page)&&page>=0&&page<=100000);
 if(op==='list')return directory(c,group,{...b,page});
 if(op==='summary')return summaryReport(c,owner,b);
 if(op==='contactDirectory'){
  keys(b,['op','group','category','filters','page']);
  check(['UTILITY','MARKETING'].includes(b.category)&&b.filters?.scope==='');
  const {items,count,matching}=await audience(c,[],b.category,b.filters,page,false,'directory');
  return {items,count,matching};
 }
 if(op==='report'||op==='export')return campaignReport(c,owner,b);
 if(['controls','saveControls','releaseStop','emergency','launch','pause','resume','cancel'].includes(op))return lifecycle(c,owner,b);
 if(['map','assess','confirmReview'].includes(op))return reviewRequest(c,owner,b);
 if(['preferences','preferenceChange','campaignPermission','campaignGrant'].includes(op))return preferences(c,owner,b);
 if(op==='templates'){
  keys(b,['op','group','page','query','language','category','kind','status']);
  check([b.query,b.language,b.category,b.kind,b.status].every(v=>text(v,100))&&['','UTILITY','MARKETING'].includes(b.category));
  const options=await templates(c),matches=options.filter(t=>`${t.name} ${t.body}`.toLowerCase().includes(b.query.toLowerCase())&&
   (!b.category||b.category===t.category)&&(!b.kind||b.kind===t.kind)&&(!b.language||b.language===t.language)&&(!b.status||b.status===t.status));
  return {items:matches.slice(page*12,page*12+12),count:matches.length,languages:[...new Set(options.map(t=>t.language))],kinds:[...new Set(options.map(t=>t.kind))]};
 }
 if(op==='option'){keys(b,['op','group','id']);check(uuid(b.id));return {item:(await templates(c,b.id))[0]??null}}
 const table=schema+(group?'audience_groups':'campaigns');
 const entity=group?'group':'campaign';
 const event=async(id:string,revision:number,operation:string,members:number)=>{
  await c.query(`insert into ${schema}campaign_events(owner_id,target,entity,operation,revision,members) values($1,$2,$3,$4,$5,$6)`,[owner,id,entity,operation,revision,members]);
 };
 if(op==='read'){keys(b,['op','group','id']);check(uuid(b.id));return {draft:await read(c,group,b.id)}}
 if(op==='sources'){
  keys(b,['op','group','ids']);check(Array.isArray(b.ids)&&b.ids.length<=50&&b.ids.every(uuid));
  return {items:(await c.query(`select id,name,revision,archived from ${schema}audience_groups where id=any($1::uuid[])`,[b.ids])).rows};
 }
 let d:Draft=b.draft;
 if(['archive','restore','delete','rename','duplicate'].includes(op)){
  keys(b,['op','group','target',...op==='rename'?['name']:op==='delete'?['confirm']:[]]);source(b.target);
  check(group?['archive','restore','duplicate'].includes(op):['rename','delete','duplicate'].includes(op));
  const {id,revision}=b.target as Source;
  const row=(await c.query(`select * from ${table} where id=$1 and revision=$2 for update`,[id,revision])).rows[0];
  if(!row)stale();
  d=await read(c,group,id);
  if(op!=='duplicate'){
   const size=group?d.manual.length:(await c.query(`select count(*)::int n from ${schema}campaign_recipients where campaign_id=$1 and not excluded`,[id])).rows[0].n;
   if(op==='delete'){
    check(b.confirm===true);await c.query(`delete from ${table} where id=$1 and status='draft'`,[id]);
   }else if(op==='rename'){
    check(nameOK(b.name),'Enter a campaign name.');await c.query(`update ${table} set name=$2,revision=revision+1 where id=$1`,[id,b.name.trim()]);
   }else{
    check(row.archived===(op==='restore'));await c.query(`update ${table} set archived=$2,revision=revision+1 where id=$1`,[id,op==='archive']);
   }
   await event(id,revision+Number(op!=='delete'),op,size);return {ok:true};
  }
  d.name=d.name.slice(0,93)+' (copy)';d.step=0;
  if(d.local&&+row.intended_at<=Date.now())d.local='';
 }else{
  check(op==='save'||op==='audience','Draft operations only.');
  keys(b,op==='save'?['op','group','draft']:['op','group','draft','filters','page','all','expected','totals']);
  keys(d,Object.keys(blank));check((d.id===''&&d.revision===0)||(uuid(d.id)&&Number.isSafeInteger(d.revision)&&d.revision>0));
  if(d.id){
   const row=(await c.query(`select * from ${table} where id=$1 and revision=$2${op==='save'?' for update':''}`,[d.id,d.revision])).rows[0];
   if(!row||row.archived&&op==='save')stale();
  }
 }
 check(['UTILITY','MARKETING'].includes(d.category),'Unsupported category.');
 const members=await snapshot(c,d,group);
 if(op==='audience'){
  check(typeof b.all==='boolean'&&(b.totals===undefined||b.totals===true&&!b.all&&b.filters?.scope==='selected'));
  const result=await audience(c,members,d.category,b.filters,page,b.all,b.totals?'totals':'page');
  if(b.all&&result.count!==b.expected)fail(409,'Matching count changed. Review again.');
  // Group membership is independent of manual overrides and destination deduplication.
  return {...result,sourceIds:members.filter(m=>m.occurrences>Number(m.manual)).map(m=>m.id)};
 }
 check(nameOK(d.name)&&text(d.description,400)&&text(d.reference,64)&&text(d.tags,160),'Check the name and internal fields.');
 check(Number.isInteger(d.step)&&d.step>=0&&d.step<=5&&zones.includes(d.zone)&&text(d.local,16),'Invalid step or timezone.');
 const intended=d.local?instant(d.local,d.zone):null;
 if(d.local)check(intended&&Date.parse(intended)>Date.now(),'Choose a valid, unambiguous future date and time.');
 if(group)check(!d.local&&d.template===null);
 if(d.template!==null){
  source(d.template);const item=(await templates(c,d.template.id))[0];
  if(!item||item.revision!==d.template.revision||item.category!==d.category||item.reason)fail(409,'Template changed or unavailable. Clear it or select an approved revision.');
 }
 const create=!d.id||op==='duplicate';
 const cols=['name','description'],values:unknown[]=[d.name.trim(),d.description.trim()];
 if(!group){cols.push('category','reference','tags','template_id','template_revision','zone','intended_at','step');values.push(d.category,d.reference,d.tags,d.template?.id??null,d.template?.revision??null,d.zone,intended,d.step)}
 if(staff&&create){cols.push('id');values.push((await c.query('select welmity_admin.wc_seed() id')).rows[0].id)}
 const params=cols.map((_,i)=>'$'+(i+1));
 const result=create?await c.query(`insert into ${table}(${cols},owner_id) values(${params},$${cols.length+1}) returning id,revision`,[...values,owner]):
  await c.query(`update ${table} set ${cols.map((k,i)=>k+'='+params[i])},revision=revision+1 where id=$${cols.length+1} and revision=$${cols.length+2} returning id,revision`,[...values,d.id,d.revision]);
 if(!result.rowCount)stale();const {id,revision}=result.rows[0];
 if(group){
  await c.query(`delete from ${schema}audience_group_members where group_id=$1`,[id]);
  await c.query(`insert into ${schema}audience_group_members select $1,$2,unnest($3::uuid[])`,[owner,id,d.manual]);
 }else{
  await c.query(`delete from ${schema}campaign_sources where campaign_id=$1`,[id]);
  await c.query(`delete from ${schema}campaign_recipients where campaign_id=$1`,[id]);
  await c.query(`insert into ${schema}campaign_sources select $1,$2,id,revision from jsonb_to_recordset($3) as s(id uuid,revision integer)`,[owner,id,JSON.stringify(d.sources)]);
  await c.query(`insert into ${schema}campaign_recipients select $1,$2,id,manual,occurrences,excluded from jsonb_to_recordset($3) as m(id uuid,manual boolean,occurrences int,excluded boolean)`,[owner,id,JSON.stringify(members)]);
 }
 await event(id,revision,op==='duplicate'?op:create?'create':d.refresh?'refresh':'update',members.filter(m=>!m.excluded).length);
 return {draft:await read(c,group,id)};
}