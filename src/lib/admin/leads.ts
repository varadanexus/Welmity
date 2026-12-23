import type {PoolClient} from 'pg';
import {transitions,type LiveStage,uuid} from '../amity-live';

type Owner={id:string;qa_account?:boolean;is_owner:boolean;must_change_password:boolean;permissions?:string[]};
type Reject=(status:number,message:string)=>never;
const base=`from welmity_admin.amity_live_enquiries e
 left join welmity_admin.users u on u.id=e.assigned_to
 left join welmity_admin.patient_coordination_cases c on c.enquiry=e.reference`;
const projection=`select e.reference,coalesce(e.public_reference,e.reference::text) as code,
 e.name,e.country,e.created_at,e.updated_at,e.priority,e.status,e.assigned_to,u.display_name coordinator,
 e.archived_at,e.proposal_at,e.revision,c.id case_id,c.stage case_stage,c.coordinator case_owner,c.next_action,c.due_at case_due,c.closed_at case_closed,
 coalesce(e.follow_at,e.followup_on::timestamp at time zone 'Asia/Kolkata') due,
 coalesce(e.website_details->>'category','Callback') category,e.website_details->>'page' page,
 case when e.source='chat' then 'AMITY AI' when e.website_details is null then 'Contact' else 'Website' end channel,
 coalesce(nullif(e.website_details->>'phone',''),case when e.method<>'email' then e.contact end) phone,
 coalesce(nullif(e.website_details->>'email',''),case when e.method='email' then e.contact end) email
 ,c.policy_version,c.review_at,c.remove_at,c.consent_at
 ${base} where (c.id is null and e.expires_at>now()) or (c.id is not null and (c.remove_at is null or c.remove_at>now()))`;
const orders={recent:'created_at desc',oldest:'created_at',activity:'updated_at desc',priority:`case priority when 'urgent' then 1 when 'high' then 2 else 3 end`,status:'status',followup:'due nulls last'};
const active=`archived_at is null and status<>'closed'`;
const due=`${active} and due<=now()`;
const views={all:'true',new:`archived_at is null and status='new'`,unassigned:`${active} and assigned_to is null`,mine:`${active} and assigned_to=$1`,followups:due,qualified:`archived_at is null and status='qualified'`,converted:'case_id is not null',closed:`archived_at is null and status='closed' and case_id is null`,archived:'archived_at is not null'};
const dateOK=(s:string)=>/^20\d\d-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
const eligible=`select u.id,u.display_name from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where welmity_admin.lead_scope_matches(u.qa_account) and u.active and not u.must_change_password and (r.is_owner or r.permissions @> array['leads.view_assigned']::text[] or r.permissions @> array['leads.view_all']::text[])`;
const eligibleCoordinator=eligible+` and (not u.qa_account or (not r.is_owner and u.qa_status='active' and r.permissions && array['cases.view_all','cases.view_assigned']::text[]))`;
const can=(a:Owner,p:string)=>a.is_owner||a.permissions?.includes(p)===true;
const canViewAll=(a:Owner)=>can(a,'leads.view_all');
const canViewAssigned=(a:Owner)=>canViewAll(a)||can(a,'leads.view_assigned');
const requireLead=(a:Owner,p:string,fail:Reject)=>{if(a.must_change_password||!can(a,p))fail(403,'Leads permission required.');};
export function csvCell(v:unknown){
 const s=String(v??'').replace(/[\r\n\t]/g,' ');
 return '"'+(/^\s*[=+@-]/.test(s)?"'":'')+s.replaceAll('"','""')+'"';
}
export async function leadRequest(db:PoolClient,a:Owner,b:Record<string,unknown>,fail:Reject){
 try{return await executeLeadRequest(db,a,b,fail)}catch(error){
  const sql=error as {code?:string;where?:string;constraint?:string};
  if(sql.code==='42501'&&/row-level security/.test(String(error)))fail(403,'Operation not permitted.');
  if(sql.code==='P0002'&&sql.where?.includes('case_dates()'))fail(409,'Case retention terms unavailable. Refresh or contact the owner.');
  if(sql.code==='23505'&&sql.constraint==='patient_coordination_cases_enquiry_key')fail(409,'This lead has already been converted.');
  throw error;
 }
}
async function executeLeadRequest(db:PoolClient,a:Owner,b:Record<string,unknown>,fail:Reject){
 if(a.must_change_password||!canViewAssigned(a))fail(403,'Leads access denied.');
 if(b.op==='case-queue'||b.op==='case-review'||b.op==='case-reassign'||b.op==='case-transition'){
  const all=can(a,'cases.view_all');
  if(a.qa_account!==true||a.is_owner||(!all&&!can(a,'cases.view_assigned')))fail(403,'Case access denied.');
  const scope=`c.qa_record and ($1::boolean or c.coordinator=$2) and (c.remove_at is null or c.remove_at>now())`;
  if(b.op!=='case-queue'){
   requireLead(a,'cases.update',fail);
   if(b.op==='case-reassign'&&(!all||!can(a,'cases.assign')))fail(403,'Case assignment denied.');
   if(!uuid(b.id)||b.confirm!==true||typeof b.version!=='string'||!/^\d{1,10}$/.test(b.version))fail(400,'Confirm a current case.');
  }
  await db.query(`select set_config('welmity.lead_owner',$1,true)`,[a.id]);
  if(b.op==='case-reassign'||b.op==='case-transition'){
   const current=(await db.query(`select c.stage,c.coordinator,c.review_at<=now() overdue from welmity_admin.patient_coordination_cases c
    where ${scope} and c.id=$3 and c.xmin::text=$4 and c.closed_at is null and c.policy_version is not null for update`,[all,a.id,b.id,b.version])).rows[0];
   if(!current)fail(409,'Case changed or unavailable. Refresh first.');
   if(b.op==='case-reassign'){
    if(!uuid(b.coordinator)||current.coordinator===b.coordinator||typeof b.reason!=='string'||!b.reason.trim()||b.reason.length>500||/[\u0000-\u001f]/.test(b.reason))return fail(400,'Select a different coordinator and give a reason.');
    if(!(await db.query(eligibleCoordinator+' and u.qa_account and u.id=$1 for share of u,r',[b.coordinator])).rowCount)fail(400,'Coordinator unavailable.');
    const changed=await db.query(`update welmity_admin.patient_coordination_cases set coordinator=$2,updated_at=now() where id=$1 and qa_record and closed_at is null`,[b.id,b.coordinator]);
    if(changed.rowCount!==1)fail(409,'Case unavailable.');
    await db.query(`insert into welmity_admin.case_assignment_history(case_id,previous_coordinator,new_coordinator,reason,actor_id) values($1,$2,$3,$4,$5)`,[b.id,current.coordinator,b.coordinator,b.reason.trim(),a.id]);
   }else{
    const stages:Record<string,string[]>={planning:['coordination','cancelled'],coordination:['follow_up','completed','cancelled'],follow_up:['coordination','completed','cancelled']};
    if(typeof b.stage!=='string'||!stages[current.stage]?.includes(b.stage))return fail(409,'Invalid case transition.');
    const closed=['completed','cancelled'].includes(b.stage);
    if(!closed&&current.overdue)fail(409,'Review continued need first.');
    const next=closed?null:typeof b.next==='string'?b.next.trim():'';
    const due=closed?null:b.due??null;
    if(!closed&&(!next||next.length>300||/[\u0000-\u001f]/.test(next)))fail(400,'Enter a short next action.');
    if((b.stage==='follow_up'&&!due)||(due!==null&&(typeof due!=='string'||!Number.isFinite(Date.parse(due))||Date.parse(due)<=Date.now()||new Date(due).toISOString()!==due)))fail(400,'Choose a future date.');
    const changed=await db.query(`update welmity_admin.patient_coordination_cases set stage=$2,next_action=$3,due_at=$4,closed_at=case when $5 then now() end,updated_at=now() where id=$1 and qa_record and closed_at is null`,[b.id,b.stage,next,due,closed]);
    if(changed.rowCount!==1)fail(409,'Case unavailable.');
   }
   await db.query(`insert into welmity_admin.audit(actor_id,module,action,target) values($1,'patient-cases',$2,$3)`,[a.id,b.op==='case-reassign'?'qa_case_reassigned':'qa_case_'+b.stage,b.id]);
   return {ok:true};
  }
  if(b.op==='case-review'){
   const reviewed=await db.query(`update welmity_admin.patient_coordination_cases c set review_at=now(),updated_at=now()
    where ${scope} and c.id=$3 and c.xmin::text=$4 and c.closed_at is null and c.policy_version is not null`,[all,a.id,b.id,b.version]);
   if(reviewed.rowCount!==1)fail(409,'Case changed or unavailable. Refresh first.');
   await db.query(`insert into welmity_admin.audit(actor_id,module,action,target) values($1,'patient-cases','qa_case_review',$2)`,[a.id,b.id]);
   return {ok:true};
  }
  const result=await db.query(`select c.id,c.coordinator,c.stage,c.next_action,c.due_at,c.review_at,c.closed_at,c.xmin::text as version,
   c.policy_version is not null and c.closed_at is null as reviewable
   from welmity_admin.patient_coordination_cases c where ${scope}
   order by c.closed_at nulls first,c.due_at nulls last,c.id limit 101`,[all,a.id]);
  await db.query(`insert into welmity_admin.audit(actor_id,module,action,target) values($1,'patient-cases','qa_case_queue',$2)`,[a.id,String(Math.min(100,result.rows.length))]);
  const queue={rows:result.rows.slice(0,100),more:result.rows.length>100};
  if(!all||!can(a,'cases.assign'))return queue;
  const owners=(await db.query(eligibleCoordinator+' and u.qa_account order by u.display_name')).rows;
  const history=(await db.query(`select h.case_id,h.reason,h.created_at,prev.display_name previous_name,recipient.display_name new_name
   from welmity_admin.case_assignment_history h join welmity_admin.patient_coordination_cases c on c.id=h.case_id
   left join welmity_admin.users prev on prev.id=h.previous_coordinator and prev.qa_account
   join welmity_admin.users recipient on recipient.id=h.new_coordinator and recipient.qa_account
   where c.qa_record and h.case_id=any($1::uuid[]) and (c.remove_at is null or c.remove_at>now()) order by h.created_at desc limit 500`,[queue.rows.map(row=>row.id)])).rows;
  return {...queue,owners,history};
 }
 if(a.qa_account&&!['list','detail','overview','assignments','reports','export','assign','bulk-assign','status','priority','schedule','complete','note','proposal','convert','case','review','archive','restore'].includes(String(b.op)))fail(403,'Unavailable for QA accounts.');
 await db.query(`select set_config('welmity.lead_owner',$1,true)`,[a.id]);
 const audit=(action:string,target:string)=>db.query(`insert into welmity_admin.audit(actor_id,module,action,target) values($1,'leads',$2,$3)`,[a.id,action,target]);
  if(b.op==='overview'||b.op==='assignments'||b.op==='reports'||b.op==='activity'){
   if(b.op==='reports'&&!can(a,'leads.reports'))fail(403,'Reports permission required.');
   if(b.op==='assignments'&&!can(a,'leads.assign'))fail(403,'Assignment permission required.');
   if(b.op==='activity'&&!can(a,'leads.audit'))fail(403,'Audit permission required.');
   const scope=canViewAll(a)?'true':'assigned_to=$1';
   const args:unknown[]=canViewAll(a)?[]:[a.id];
   if(b.op==='overview'){
    const metrics=(await db.query(`with items as (${projection}) select count(*)::int total,count(*) filter(where status='new')::int new,count(*) filter(where assigned_to is null and archived_at is null and status<>'closed')::int unassigned,count(*) filter(where status='contacted')::int contacted,count(*) filter(where due<=now() and archived_at is null and status<>'closed')::int followups_due,count(*) filter(where due<now() and archived_at is null and status<>'closed')::int overdue,count(*) filter(where status='qualified')::int qualified,count(*) filter(where proposal_at is not null)::int proposals,count(*) filter(where case_id is not null)::int converted,count(*) filter(where archived_at is null and status<>'closed')::int active from items where ${scope}`,args)).rows[0];
    const pipeline=(await db.query(`with items as (${projection}) select status,count(*)::int count from items where ${scope} and archived_at is null group by status order by status`,args)).rows;
    const sources=(await db.query(`with items as (${projection}) select channel,count(*)::int count from items where ${scope} group by channel order by count desc`,args)).rows;
    const countries=(await db.query(`with items as (${projection}) select country,count(*)::int count from items where ${scope} group by country order by count desc limit 20`,args)).rows;
    const recent=(await db.query(`with items as (${projection}) select * from items where ${scope} order by created_at desc limit 8`,args)).rows;
    return {metrics,pipeline,sources,countries,recent};
   }
   if(b.op==='assignments'){
    const workload=(await db.query(`select u.id,u.display_name,count(e.reference) filter(where e.archived_at is null and e.status<>'closed')::int active,count(e.reference) filter(where e.follow_at<=now() and e.archived_at is null and e.status<>'closed')::int overdue from welmity_admin.users u left join welmity_admin.amity_live_enquiries e on e.assigned_to=u.id join welmity_admin.roles r on r.id=u.role_id where welmity_admin.lead_scope_matches(u.qa_account) and u.active and not u.must_change_password and (r.is_owner or r.permissions @> array['leads.view_assigned']::text[] or r.permissions @> array['leads.view_all']::text[]) group by u.id,u.display_name order by active desc,u.display_name`,[])).rows;
    const queue=(await db.query(`with items as (${projection}) select * from items where ${scope} and assigned_to is not null order by due nulls last,created_at desc limit 100`,args)).rows;
    return {workload,queue};
   }
   if(b.op==='reports'){
    const funnel=(await db.query(`with items as (${projection}) select status,count(*)::int count from items where ${scope} group by status order by status`,args)).rows;
    const followups=(await db.query(`with items as (${projection}) select count(*) filter(where due::date=now()::date)::int today,count(*) filter(where due<now())::int overdue,count(*) filter(where due is not null and due>now())::int upcoming,count(*) filter(where due is null)::int unscheduled from items where ${scope}`,args)).rows[0];
    const employees=(await db.query(`select u.display_name,count(e.reference)::int assigned,count(e.reference) filter(where e.status='qualified')::int qualified,count(e.reference) filter(where e.status='closed')::int closed from welmity_admin.users u left join welmity_admin.amity_live_enquiries e on e.assigned_to=u.id where welmity_admin.lead_scope_matches(u.qa_account) and u.active group by u.id,u.display_name order by assigned desc,u.display_name`,[])).rows;
    const sources=(await db.query(`with items as (${projection}) select channel,count(*)::int count from items where ${scope} group by channel order by count desc`,args)).rows;
    const countries=(await db.query(`with items as (${projection}) select country,count(*)::int count from items where ${scope} group by country order by count desc limit 20`,args)).rows;
    return {funnel,followups,employees,sources,countries};
   }
   const filters=b.filters as Record<string,unknown>|undefined;
   const rows=(await db.query(`select h.action,h.detail,h.created_at,h.enquiry,u.display_name from welmity_admin.lead_activity h join welmity_admin.users u on u.id=h.actor_id where ($1='' or h.enquiry::text=$1) order by h.created_at desc limit 200`,[typeof filters?.reference==='string'?filters.reference:''])).rows;
   const auditRows=(await db.query(`select action,target,created_at,actor_id from welmity_admin.audit where module='leads' order by created_at desc limit 200`)).rows;
   return {rows,audit:auditRows};
  }
  if(b.op==='bulk-assign'){
   requireLead(a,'leads.assign',fail);
   if(!Array.isArray(b.ids)||b.ids.length<1||b.ids.length>100||b.ids.some(v=>!uuid(v)))fail(400,'Choose between 1 and 100 valid leads.');
   if(typeof b.reason!=='string'||b.reason.trim().length<1||b.reason.trim().length>500)fail(400,'A bulk assignment reason is required.');
   if(!(b.assignee===''||uuid(b.assignee)))fail(400,'Invalid assignee.');
   if(b.assignee&&!(await db.query(eligible+' and u.id=$1',[b.assignee])).rowCount)fail(400,'Employee unavailable.');
   await db.query('select pg_advisory_xact_lock(784392699)');
   const ids=b.ids as string[];const rows=(await db.query(`select reference,assigned_to,revision from welmity_admin.amity_live_enquiries where reference=any($1::uuid[]) and archived_at is null and status<>'closed' for update`,[ids])).rows;
   if(rows.length!==ids.length)fail(409,'One or more leads changed or are unavailable. Refresh and retry.');
   for(const row of rows){await db.query('insert into welmity_admin.lead_assignment_history(enquiry,previous_assignee,new_assignee,reason,actor_id) values($1,$2,$3,$4,$5)',[row.reference,row.assigned_to,b.assignee||null,b.reason.trim(),a.id]);}
   await db.query('update welmity_admin.amity_live_enquiries set assigned_to=$1,updated_at=now(),revision=revision+1 where reference=any($2::uuid[])',[b.assignee||null,ids]);
   await db.query(`insert into welmity_admin.lead_activity(enquiry,actor_id,action,detail) select reference,$1,'assign',$2 from welmity_admin.amity_live_enquiries where reference=any($3::uuid[])`,[a.id,`Bulk assignment: ${b.assignee||'Unassigned'}`,ids]);
   await audit('lead_bulk_assign',`${ids.length}:${b.assignee||'unassigned'}`);return {ok:true,updated:ids.length};
  }
 if(b.op==='policy'||b.op==='publish-policy'){
  if(!a.is_owner)fail(403,'Retention policy publication is owner-authorised.');
  await db.query('select pg_advisory_xact_lock(784392699)');
  const history=(await db.query(`select version,to_char(effective,'YYYY-MM-DD') effective,review_days,closed_days,recorded_at,actor,effective<=(now() at time zone 'UTC')::date applicable from welmity_admin.case_policy order by version desc`)).rows;
  const queue=(await db.query(`select id,stage,policy_version,review_at,remove_at from welmity_admin.patient_coordination_cases order by (policy_version is null) desc,coalesce(review_at,remove_at) limit 100`)).rows;
  if(b.op==='policy')return {history,queue};
  if(b.previous!==(history[0]?.version??0)||b.confirm!==true||typeof b.effective!=='string'||!dateOK(b.effective)||b.effective<new Date().toISOString().slice(0,10)||history.length&&b.effective<=history[0].effective)fail(409,'Refresh and choose a later effective date.');
  if(!Number.isSafeInteger(b.review)||!Number.isSafeInteger(b.closed)||Number(b.review)<1||Number(b.review)>365||Number(b.closed)<1||Number(b.closed)>3650)fail(400,'Invalid retention days.');
  const version=history.length+1;
  await db.query('insert into welmity_admin.case_policy(version,effective,review_days,closed_days,actor) values($1,$2,$3,$4,$5)',[version,b.effective,b.review,b.closed,a.id]);
  await audit('case_policy_published',String(version));return {version};
 }
 if(b.op==='list'||b.op==='export'){
  const f=b.filters as Record<string,string>;
  if(!f||typeof f!=='object'||Array.isArray(f)||Object.entries(f).some(([k,v])=>!['view','sort','search','country','category','channel','page','priority','status','from','to','assigned_to'].includes(k)||typeof v!=='string'||v.length>254)||!Object.hasOwn(views,f.view)||!Object.hasOwn(orders,f.sort)||f.from&&!dateOK(f.from)||f.to&&!dateOK(f.to)||f.from&&f.to&&f.from>f.to||!Number.isSafeInteger(b.offset)||Number(b.offset)<0||Number(b.offset)>100000)fail(400,'Invalid filters.');
  const args:unknown[]=[a.id];
  function bind(value:string){return '$'+args.push(value);}
   const where=[views[f.view as keyof typeof views]];
   if(!canViewAll(a))where.push('assigned_to=$1');
  if(f.search)where.push(`strpos(lower(concat_ws(' ',code,name,phone,email,country,category)),lower(${bind(f.search.trim())}::text))>0`);
  for(const k of ['country','category','channel','page','priority','status','assigned_to'])if(f[k])where.push(`lower(${k}::text)=lower(${bind(f[k])}::text)`);
  if(f.from)where.push(`created_at>=(${bind(f.from)}::date::timestamp at time zone 'UTC')`);
  if(f.to)where.push(`created_at<((${bind(f.to)}::date+1)::timestamp at time zone 'UTC')`);
  const exporting=b.op==='export';
  if(exporting)requireLead(a,'leads.export',fail);
  const sql=`with items as (${projection}), filtered as (select * from items where ${where.join(' and ')}),
   slice as (select ${exporting?'code,priority,status,created_at':'*'} from filtered order by ${orders[f.sort as keyof typeof orders]},reference limit ${exporting?501:25} offset ${exporting?0:Number(b.offset)})
   select (select count(*)::int from filtered) total,coalesce((select json_agg(slice) from slice),'[]') rows,
   json_build_object('Total',count(*),'New',count(*) filter(where ${views.new}),'Unassigned',count(*) filter(where ${views.unassigned}),
   'Contacted',count(*) filter(where ${active} and status='contacted'),'Follow-ups due',count(*) filter(where ${due}),
   'Qualified',count(*) filter(where ${views.qualified}),'Proposals sent',count(proposal_at),'Converted',count(case_id),
   'My leads',count(*) filter(where assigned_to=$1::uuid and ${active})) metrics from filtered`;
  const result=(await db.query(sql,args)).rows[0];
  if(!exporting){
   const terms=can(a,'leads.convert')?(await db.query(`select version,review_days,closed_days from welmity_admin.case_policy where effective<=(now() at time zone 'UTC')::date order by version desc limit 1`)).rows[0]:undefined;
   return {...result,terms,owners:can(a,'leads.assign')||can(a,'cases.assign')?(await db.query(eligible)).rows:[]};
  }
  if(result.total>500)fail(400,'Narrow the filters to 500 leads or fewer.');
  await audit('lead_export',String(result.total));
  const columns=['code','priority','status','created_at'];
  return {csv:[columns.join(','),...result.rows.map((r:Record<string,string>)=>columns.map(k=>csvCell(r[k])).join(','))].join('\r\n')};
 }
 const id=b.id;
 if(!uuid(id))fail(400,'Invalid reference.');
 if(b.op==='detail'){
    const scopeArgs=[id,canViewAll(a),a.id];
    const visible=`i.reference=$1 and ($2::boolean or i.assigned_to=$3 or i.case_owner=$3)`;
    const lead=(await db.query(`select i.*,e.language,e.method,e.relationship,e.consent_version,e.website_details,case when i.case_id is null then e.expires_at else i.remove_at end expires_at from (${projection}) i join welmity_admin.amity_live_enquiries e on e.reference=i.reference where ${visible}`,scopeArgs)).rows[0];
  if(!lead)fail(404,'Lead unavailable.');
   const activity=(await db.query(`select h.action,h.detail,h.created_at,u.display_name from welmity_admin.lead_activity h join welmity_admin.users u on u.id=h.actor_id where h.enquiry=$1 order by h.created_at desc limit 100`,[id])).rows;
    const assignments=(await db.query(`select h.previous_assignee,h.new_assignee,h.reason,h.created_at,u.display_name,old.display_name previous_name,new.display_name new_name from welmity_admin.lead_assignment_history h join welmity_admin.users u on u.id=h.actor_id left join welmity_admin.users old on old.id=h.previous_assignee left join welmity_admin.users new on new.id=h.new_assignee where h.enquiry=$1 order by h.created_at desc limit 100`,[id])).rows;
    const caseAssignments=(await db.query(`select h.previous_coordinator previous_assignee,h.new_coordinator new_assignee,h.reason,h.created_at,u.display_name,old.display_name previous_name,new.display_name new_name from welmity_admin.case_assignment_history h join welmity_admin.patient_coordination_cases c on c.id=h.case_id join welmity_admin.users u on u.id=h.actor_id left join welmity_admin.users old on old.id=h.previous_coordinator left join welmity_admin.users new on new.id=h.new_coordinator where c.enquiry=$1 order by h.created_at desc limit 100`,[id])).rows;
   // A locking SELECT would also require UPDATE visibility. Recheck the scoped
   // row after loading history so a concurrent transfer cannot return stale detail.
   if(!(await db.query(`select 1 from (${projection}) i where ${visible} and i.revision=$4 and i.case_owner is not distinct from $5::uuid`,[...scopeArgs,lead.revision,lead.case_owner])).rowCount)fail(404,'Lead unavailable.');
   await audit('lead_view',id);
    return {lead,activity,assignments,caseAssignments};
 }
  if(b.op==='convert'||b.op==='adopt'){
   requireLead(a,'leads.convert',fail);
   await db.query('select pg_advisory_xact_lock(784392699)');
  }
  const row=(await db.query(`select e.*,c.policy_version,c.review_at,c.closed_at,c.id case_id,c.coordinator case_owner ${base} where e.reference=$1 and ($2::boolean or e.assigned_to=$3 or c.coordinator=$3) and ((c.id is null and e.expires_at>now()) or (c.id is not null and (c.remove_at is null or c.remove_at>now()))) for update of e`,[id,canViewAll(a),a.id])).rows[0];
 if(!row||row.revision!==b.revision||Boolean(row.archived_at)!==(b.op==='restore'))fail(409,'Record changed or unavailable. Refresh first.');
 if(b.op==='convert'||b.op==='adopt'){
  const v=(await db.query(`select max(version) v from welmity_admin.case_policy where effective<=(now() at time zone 'UTC')::date`)).rows[0].v;
  if(!v||v!==b.version||b.consent!==true)fail(409,'Confirm separate coordination consent under the current approved policy.');
 }
 if(b.op==='review'||b.op==='adopt'){
  requireLead(a,'cases.update',fail);
  if(!row.case_id||row.closed_at||b.confirm!==true||Boolean(row.policy_version)!==(b.op==='review'))fail(409,'Case cannot be reviewed.');
  const reviewed=await db.query(`update welmity_admin.patient_coordination_cases set ${b.op==='review'?'review_at=now()':'policy_version=$2'},updated_at=now() where enquiry=$1 and closed_at is null`,b.op==='review'?[id]:[id,b.version]);
  if(reviewed.rowCount!==1)fail(409,'Case changed or unavailable.');
  await db.query('update welmity_admin.amity_live_enquiries set revision=revision+1,updated_at=now() where reference=$1',[id]);
  await audit('case_'+b.op,row.case_id);return {ok:true};
 }
 if(row.case_id&&!row.policy_version&&b.op==='case')fail(409,'Confirm an active policy first.');
 if(row.review_at&&+row.review_at<=Date.now()&&!(b.op==='case'&&['completed','cancelled'].includes(String(b.value))))fail(409,'Review continued necessity or close the case.');
 const value=b.value;
 if(typeof value!=='string'||value.length>2000)fail(400,'Invalid value.');
 let patch:string,args:unknown[]=[id],detail=value.trim();
 switch(b.op){
  case 'assign':
    requireLead(a,'leads.assign',fail);
    if(typeof b.reason!=='string'||b.reason.trim().length<1||b.reason.trim().length>500)fail(400,'A reassignment reason is required.');
   if(value&&(!uuid(value)||!(await db.query(eligible+' and u.id=$1 for share of u,r',[value])).rowCount))fail(400,'Coordinator unavailable.');
    patch='assigned_to=$2';args.push(value||null);detail=value||'Unassigned';
    await db.query('insert into welmity_admin.lead_assignment_history(enquiry,previous_assignee,new_assignee,reason,actor_id) values($1,$2,$3,$4,$5)',[id,row.assigned_to||null,value||null,b.reason.trim(),a.id]);break;
  case 'priority':
    requireLead(a,'leads.update',fail);
   if(!['normal','high','urgent'].includes(value))fail(400,'Invalid priority.');
   patch='priority=$2';args.push(value);break;
  case 'status':
    requireLead(a,'leads.update',fail);
   if(value===row.status||!transitions[row.status as LiveStage].includes(value as LiveStage))fail(409,'Invalid transition.');
   patch=`status=$2${value==='closed'?',follow_at=null,followup_on=null':''}`;args.push(value);break;
  case 'schedule':
    requireLead(a,'leads.followups',fail);
   if(!Number.isFinite(Date.parse(value))||new Date(value).toISOString()!==value||Date.parse(value)<=Date.now()||Date.parse(value)>=+row.expires_at)fail(400,'Choose a future time before expiry.');
   patch=`follow_at=$2::timestamptz,followup_on=($2::timestamptz at time zone 'Asia/Kolkata')::date`;args.push(value);break;
  case 'complete':
    requireLead(a,'leads.followups',fail);
   if(!row.followup_on)fail(409,'No scheduled follow-up.');
   patch='follow_at=null,followup_on=null';detail='Follow-up completed';break;
  case 'note':
    requireLead(a,'leads.notes',fail);
   if(!detail||/[\u0000-\u0008\u000b-\u001f]/.test(detail))fail(400,'Invalid note.');
   patch='priority=priority';break;
  case 'proposal':
    requireLead(a,'leads.update',fail);
   if(row.status!=='qualified'||row.proposal_at)fail(409,'Proposal unavailable.');
   patch='proposal_at=now()';detail='Proposal recorded as sent';break;
  case 'convert':{
    requireLead(a,'leads.convert',fail);
   const service=row.website_details?.service;
   if(value!=='verified-patient'||row.status!=='qualified'||!['speciality','guide','consult','hospital','compare','cost','opinion','records','plan','services','recovery','india','packages','guidance','travel','stay','journey','prepare','about'].includes(service))fail(409,'Only confirmed qualified patient requests can convert.');
    if(row.case_id)fail(409,'This lead has already been converted.');
    const coordinator=b.coordinator??row.assigned_to??a.id;
    if(coordinator!==a.id)requireLead(a,'cases.assign',fail);
    if(!uuid(coordinator)||!(await db.query(eligibleCoordinator+' and u.id=$1 for share of u,r',[coordinator])).rowCount)fail(400,'Coordinator unavailable.');
    const created=await db.query(`insert into welmity_admin.patient_coordination_cases(enquiry,created_by,coordinator,next_action,due_at,policy_version,qa_record)
     select reference,$2,$4,'Review patient request',coalesce(follow_at,followup_on::timestamp at time zone 'Asia/Kolkata'),$3,e.qa_record
     from welmity_admin.amity_live_enquiries e where reference=$1 returning id`,[id,a.id,b.version,coordinator]);
    if(!created.rows[0])fail(409,'Conversion unavailable. Refresh first.');
    detail=created.rows[0].id;
    await db.query(`insert into welmity_admin.case_assignment_history(case_id,new_coordinator,reason,actor_id) values($1,$2,'Initial conversion',$3)`,[detail,coordinator,a.id]);
   patch="status='closed',follow_at=null,followup_on=null";break;
  }
  case 'case':{
   requireLead(a,'cases.update',fail);
   const current=(await db.query('select id,stage,coordinator from welmity_admin.patient_coordination_cases where enquiry=$1 and closed_at is null for update',[id])).rows[0];
   if(!current||current.id!==row.case_id)fail(409,'Case changed or unavailable.');
   if(current.coordinator!==b.coordinator)requireLead(a,'cases.assign',fail);
   const allowed:Record<string,string[]>={planning:['planning','coordination','cancelled'],coordination:['coordination','follow_up','completed','cancelled'],follow_up:['follow_up','coordination','completed','cancelled']};
   if(!current||!allowed[current.stage]?.includes(value))fail(409,'Invalid case transition.');
   if(!uuid(b.coordinator)||!(await db.query(eligibleCoordinator+' and u.id=$1 for share of u,r',[b.coordinator])).rowCount)fail(400,'Coordinator unavailable.');
   const closed=['completed','cancelled'].includes(value);
   const next=typeof b.next==='string'?b.next.trim():'';
   if(!closed&&(!next||next.length>300||/[\u0000-\u001f]/.test(next)))fail(400,'Enter a short operational next action.');
    const when=closed?null:b.due;
   if(when!==null&&(typeof when!=='string'||!Number.isFinite(Date.parse(when))||new Date(when).toISOString()!==when||Date.parse(when)<=Date.now()))fail(400,'Choose a future date.');
   if(value==='follow_up'&&!when)fail(400,'Schedule the follow-up.');
    const updated=await db.query(`update welmity_admin.patient_coordination_cases set stage=$2,coordinator=$3,next_action=$4,due_at=$5,updated_at=now(),closed_at=case when $6 then now() end where id=$1 and closed_at is null`,[current.id,value,b.coordinator,closed?null:next,when,closed]);
    if(updated.rowCount!==1)fail(409,'Case changed or unavailable.');
    if(current.coordinator!==b.coordinator){
      if(typeof b.reason!=='string'||!b.reason.trim()||b.reason.trim().length>500)fail(400,'A case reassignment reason is required.');
      await db.query('insert into welmity_admin.case_assignment_history(case_id,previous_coordinator,new_coordinator,reason,actor_id) values($1,$2,$3,$4,$5)',[current.id,current.coordinator,b.coordinator,b.reason.trim(),a.id]);
    }
   detail=[current.stage+' → '+value,b.coordinator,closed?'':next,when].filter(Boolean).join(' · ');patch='priority=priority';break;
  }
  case 'call':
   if(!['Reached','No answer','Call back requested','Wrong number','Declined'].includes(value))fail(400,'Invalid call result.');
   patch='priority=priority';break;
  case 'handoff':
   if(!['email','whatsapp','contact-directory','call-management'].includes(value))fail(400,'Invalid channel.');
   patch='priority=priority';detail='Opened '+value+'; no delivery implied';break;
  case 'archive':
    requireLead(a,'leads.update',fail);
   if((await db.query('select 1 from welmity_admin.patient_coordination_cases where enquiry=$1 and closed_at is null',[id])).rowCount)fail(409,'Close the active case before archiving.');
   patch='archived_at=now()';detail='Archived';break;
  case 'restore':patch='archived_at=null';detail='Restored';break;
  default:return fail(400,'Invalid lead operation.');
 }
 if(row.status==='closed'&&!['archive','restore','note','case','call','handoff'].includes(String(b.op)))fail(409,'Closed lead.');
  const changed=await db.query(`update welmity_admin.amity_live_enquiries set ${patch},updated_at=now(),revision=revision+1 where reference=$1`,args);
  if(changed.rowCount!==1)fail(409,'Lead changed or unavailable.');
 await db.query('insert into welmity_admin.lead_activity(enquiry,actor_id,action,detail) values($1,$2,$3,$4)',[id,a.id,b.op,detail]);
 await audit('lead_'+b.op,id);
 return {ok:true};
}