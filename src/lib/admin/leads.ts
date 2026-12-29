import {allowedPage} from './page-policy';
import {employeeProjection} from './employee-projection';
import {manualLead} from './manual-lead';
import {leadFields} from './lead-fields';
import {validMobile} from '../patient-number';
import type {PoolClient} from 'pg';
import {transitions,type LiveStage,uuid} from '../amity-live';

type Owner={id:string;qa_account?:boolean;is_owner:boolean;must_change_password:boolean;permissions?:string[]};
type Reject=(status:number,message:string)=>never;
const base=`from welmity_admin.amity_live_enquiries e
 left join welmity_admin.users u on u.id=e.assigned_to
 left join welmity_admin.patient_coordination_cases c on c.enquiry=e.reference`;
 import {business,classified} from './lead-classification';
import {leadGroups,type Group} from '../lead-groups';
const projection=(operational:boolean)=>{const op=operational?"(case when e.expires_at>now() then e.operational_details end)":"'{}'::jsonb";return `select e.reference,coalesce(e.public_reference,e.reference::text) as code,
 coalesce(nullif(${op}->>'full_name',''),e.name) name,
 coalesce(nullif(${op}->>'country',''),e.country) country,
 e.created_at,e.updated_at,e.priority,e.status,e.assigned_to,u.display_name coordinator,
 e.archived_at,e.proposal_at,e.revision,c.id case_id,c.stage case_stage,c.coordinator case_owner,c.next_action,c.due_at case_due,c.closed_at case_closed,
 coalesce(e.follow_at,e.followup_on::timestamp at time zone 'Asia/Kolkata') due,
 ${classified(op)} business,
 coalesce(${op}->>'whatsapp',to_jsonb(e)#>>'{manual_details,whatsapp}') whatsapp,
 coalesce(${op}->>'enquiry_category',to_jsonb(e)#>>'{manual_details,service}',e.website_details->>'category','Callback') category,e.website_details->>'page' page,
 case when e.source='manual' then to_jsonb(e)#>>'{manual_details,source}' when e.source='chat' then 'AMITY AI' when e.website_details is null then 'Contact' else 'Website' end channel,
 coalesce(${op}->>'preferred_contact_method',e.method) method,
 coalesce(${op}->>'preferred_language',e.language) language,
 case when e.expires_at>now() then coalesce(e.interface_language,e.website_details#>>'{preferences,Interface language,0}') end interface_language,
 nullif(coalesce(${op}->>'mobile',to_jsonb(e)#>>'{manual_details,mobile}',nullif((case when e.expires_at>now() then e.website_details end)->>'phone',''),case when e.method<>'email' then e.contact end),'') phone,
 nullif(coalesce(${op}->>'email',to_jsonb(e)#>>'{manual_details,email}',nullif((case when e.expires_at>now() then e.website_details end)->>'email',''),case when e.method='email' then e.contact end),'') email,
 coalesce(${op}->>'organization_name',to_jsonb(e)#>>'{manual_details,organization}',(case when e.expires_at>now() then e.website_details end)#>>'{preferences,Organisation name,0}') organization,
 coalesce(${op}->>'city',to_jsonb(e)#>>'{manual_details,city}',(case when e.expires_at>now() then e.website_details end)#>>'{preferences,City,0}') city,
 coalesce(${op}->>'designation',to_jsonb(e)#>>'{manual_details,designation}',(case when e.expires_at>now() then e.website_details end)#>>'{preferences,Designation,0}') designation,
 case when e.expires_at>now() then e.expires_at end contact_until,case when c.id is null then e.expires_at else c.remove_at end expires_at
 ,c.policy_version,c.review_at,c.remove_at,c.consent_at
 ${base} where (c.id is null and e.expires_at>now()) or (c.id is not null and (c.remove_at is null or c.remove_at>now()))`;}
const orders={recent:'created_at desc',oldest:'created_at',activity:'updated_at desc',priority:`case priority when 'urgent' then 1 when 'high' then 2 else 3 end`,status:'status',followup:'due nulls last'};
const active=`archived_at is null and status<>'closed'`;
const due=`${active} and due<=now()`;
const views={all:'true',incoming:`${active} and (status='new' or assigned_to is null)`,inactive:`archived_at is not null or status='closed'`,new:`archived_at is null and status='new'`,unassigned:`${active} and assigned_to is null`,mine:`${active} and assigned_to=$1`,followups:`${active} and due is not null`,qualified:`archived_at is null and status='qualified'`,converted:'case_id is not null',closed:`archived_at is null and status='closed' and case_id is null`,archived:'archived_at is not null'};
const dateOK=(s:string)=>/^20\d\d-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
const candidate=`select u.id,u.display_name from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where welmity_admin.lead_scope_matches(u.qa_account) and u.active and not u.must_change_password`;
const can=(a:Owner,p:string)=>a.is_owner||a.permissions?.includes(p)===true;
const canViewAll=(a:Owner)=>can(a,'leads.view_all');
const canViewAssigned=(a:Owner)=>canViewAll(a)||can(a,'leads.view_assigned');
const requireLead=(a:Owner,p:string,fail:Reject)=>{if(a.must_change_password||!can(a,p))fail(403,'Leads permission required.');};
export function csvCell(v:unknown){
 const s=String(v??'').replace(/[\r\n\t]/g,' ');
 return '"'+(/^\s*[=+@-]/.test(s)?"'":'')+s.replaceAll('"','""')+'"';
}
export async function leadRequest(db:PoolClient,a:Owner,b:Record<string,unknown>,fail:Reject){
 try{
  const delegated=!a.is_owner&&!a.qa_account;
  if(delegated&&typeof b.op!=='string')fail(400,'Invalid operation.');
  const result=await executeLeadRequest(db,a,b,fail);
  if(delegated){
   function redact(value:unknown){
    if(!value||typeof value!=='object'||value instanceof Date)return;
    const row=value as Record<string,unknown>;
    const retained=!!row.contact_until&&new Date(String(row.contact_until)).getTime()>Date.now();
    if(row.reference&&(!can(a,'leads.contact')||!retained)){
     if(!can(a,'leads.phone')||!retained){delete row.phone;delete row.whatsapp}
     if(!can(a,'leads.email')||!retained)delete row.email;
     for(const key of ['original_contact','manual_details','website_details','operational_details','address','fields'])delete row[key];
     row.fields=[];row.editable=false;
    }
    Object.values(row).forEach(redact);
   }
   redact(result);
  }
  return result;
 }catch(error){
  const sql=error as {code?:string;where?:string;constraint?:string};
  if(sql.code==='23505'&&b.op==='create')fail(409,'Already submitted. Check All Leads.');
  if(sql.code==='42501'&&/row-level security/.test(String(error)))fail(403,'Operation not permitted.');
  if(sql.code==='P0002'&&sql.where?.includes('case_dates()'))fail(409,'Case retention terms unavailable. Refresh or contact the owner.');
  if(sql.code==='23505'&&sql.constraint==='patient_coordination_cases_enquiry_key')fail(409,'This lead has already been converted.');
  throw error;
 }
}
async function executeLeadRequest(db:PoolClient,a:Owner,b:Record<string,unknown>,fail:Reject,prepared?:boolean):Promise<Record<string,unknown>>{
 if(a.must_change_password)fail(403,'Leads access denied.');
 const effective=!a.qa_account&&(await db.query("select to_regprocedure('welmity_admin.assignment_reader_v1(uuid,boolean)') is not null ready")).rows[0]?.ready;
 const eligible=candidate+(effective?' and welmity_admin.assignment_reader_v1(u.id,false)':` and (r.is_owner or r.permissions && array['leads.view_assigned','leads.view_all']::text[])`);
 const eligibleCoordinator=effective?candidate+' and welmity_admin.assignment_reader_v1(u.id,true)':eligible+` and (r.is_owner or r.permissions && array['cases.view_all','cases.view_assigned']::text[]) and (not u.qa_account or (not r.is_owner and u.qa_status='active'))`;
 if(b.op==='case-queue'||b.op==='case-review'||b.op==='case-reassign'||b.op==='case-transition'){
  const all=can(a,'cases.view_all');
  const qa=a.qa_account===true,partition=qa?'qa_record':'not qa_record';
  if(!allowedPage({...a,permissions:a.permissions??[]},'patients/patient-cases')||qa&&!canViewAssigned(a)||(!all&&!can(a,'cases.view_assigned')))fail(403,'Case access denied.');
  const scope=`${qa?'c.qa_record':'not c.qa_record'} and ($1::boolean or c.coordinator=$2) and (c.remove_at is null or c.remove_at>now())`;
  if(b.op!=='case-queue'){
   if(!can(a,'cases.update'))requireLead(a,b.op==='case-review'?'cases.review':b.op==='case-reassign'?'cases.assign':['completed','cancelled'].includes(String(b.stage))?'cases.close':'cases.stage',fail);
   if(b.op==='case-reassign'&&(qa&&!all||!can(a,'cases.assign')))fail(403,'Case assignment denied.');
   if(!uuid(b.id)||b.confirm!==true||typeof b.version!=='string'||!/^\d{1,10}$/.test(b.version))fail(400,'Confirm a current case.');
  }
  await db.query(`select set_config('welmity.lead_owner',$1,true)`,[a.id]);
  if(b.op==='case-reassign'||b.op==='case-transition'){
   const current=(await db.query(`select c.stage,c.coordinator,c.review_at<=now() overdue from welmity_admin.patient_coordination_cases c
    where ${scope} and c.id=$3 and c.xmin::text=$4 and c.closed_at is null and c.policy_version is not null for update`,[all,a.id,b.id,b.version])).rows[0];
   if(!current)fail(409,'Case changed or unavailable. Refresh first.');
   if(b.op==='case-reassign'){
    if(!uuid(b.coordinator)||current.coordinator===b.coordinator||typeof b.reason!=='string'||!b.reason.trim()||b.reason.length>500||/[\u0000-\u001f]/.test(b.reason))return fail(400,'Select a different coordinator and give a reason.');
    if(!(await db.query(eligibleCoordinator+(qa?' and u.qa_account':" and not u.qa_account")+' and u.id=$1 for share of u,r',[b.coordinator])).rowCount)fail(400,'Coordinator unavailable.');
    if(!qa&&!all){
     // After transfer this case must immediately disappear from the actor's RLS scope.
     await db.query('select welmity_admin.transfer_case_v1($1,$2,$3,$4)',[b.id,b.version,b.coordinator,b.reason.trim()]);
    }else{
    const changed=await db.query(`update welmity_admin.patient_coordination_cases set coordinator=$2,updated_at=now() where id=$1 and ${partition} and closed_at is null`,[b.id,b.coordinator]);
    if(changed.rowCount!==1)fail(409,'Case unavailable.');
    await db.query(`insert into welmity_admin.case_assignment_history(case_id,previous_coordinator,new_coordinator,reason,actor_id) values($1,$2,$3,$4,$5)`,[b.id,current.coordinator,b.coordinator,b.reason.trim(),a.id]);
    }
   }else{
    const stages:Record<string,string[]>={planning:['coordination','cancelled'],coordination:['follow_up','completed','cancelled'],follow_up:['coordination','completed','cancelled']};
    if(typeof b.stage!=='string'||!stages[current.stage]?.includes(b.stage))return fail(409,'Invalid case transition.');
    const closed=['completed','cancelled'].includes(b.stage);
    if(!closed&&current.overdue)fail(409,'Review continued need first.');
    const next=closed?null:typeof b.next==='string'?b.next.trim():'';
    const due=closed?null:b.due??null;
    if(!closed&&(!next||next.length>300||/[\u0000-\u001f]/.test(next)))fail(400,'Enter a short next action.');
    if((b.stage==='follow_up'&&!due)||(due!==null&&(typeof due!=='string'||!Number.isFinite(Date.parse(due))||Date.parse(due)<=Date.now()||new Date(due).toISOString()!==due)))fail(400,'Choose a future date.');
    const changed=await db.query(`update welmity_admin.patient_coordination_cases set stage=$2,next_action=$3,due_at=$4,closed_at=case when $5 then now() end,updated_at=now() where id=$1 and ${partition} and closed_at is null`,[b.id,b.stage,next,due,closed]);
    if(changed.rowCount!==1)fail(409,'Case unavailable.');
   }
   await db.query(`insert into welmity_admin.audit(actor_id,module,action,target) values($1,'patient-cases',$2,$3)`,[a.id,(qa?'qa_case_':'case_')+(b.op==='case-reassign'?'reassigned':b.stage),b.id]);
   return {ok:true};
  }
  if(b.op==='case-review'){
   const reviewed=await db.query(`update welmity_admin.patient_coordination_cases c set review_at=now(),updated_at=now()
    where ${scope} and c.id=$3 and c.xmin::text=$4 and c.closed_at is null and c.policy_version is not null`,[all,a.id,b.id,b.version]);
   if(reviewed.rowCount!==1)fail(409,'Case changed or unavailable. Refresh first.');
   await db.query(`insert into welmity_admin.audit(actor_id,module,action,target) values($1,'patient-cases','${qa?'qa_case_review':'case_review'}',$2)`,[a.id,b.id]);
   return {ok:true};
  }
  const result=await db.query(`select c.id,c.coordinator,c.stage,c.next_action,c.due_at,c.review_at,c.closed_at,c.xmin::text as version,
   c.policy_version is not null and c.closed_at is null as reviewable
   from welmity_admin.patient_coordination_cases c where ${scope}
   order by c.closed_at nulls first,c.due_at nulls last,c.id limit 101`,[all,a.id]);
  await db.query(`insert into welmity_admin.audit(actor_id,module,action,target) values($1,'patient-cases','${qa?'qa_case_queue':'case_queue'}',$2)`,[a.id,String(Math.min(100,result.rows.length))]);
  const queue={rows:result.rows.slice(0,100),more:result.rows.length>100};
  const projectionPolicy=qa?null:await employeeProjection(db);
  if(!qa&&projectionPolicy?.restricted){
   for(const row of queue.rows)delete row.coordinator;
   const owners=can(a,'cases.assign')?(await db.query(eligibleCoordinator+" and not u.qa_account and welmity_admin.employee_visible(u.id) order by u.display_name")).rows:undefined;
   if(!can(a,'cases.history_assignments'))return {...queue,owners};
   const history=(await db.query(`select h.case_id,null::text reason,h.created_at,null::text previous_name,null::text new_name
    from welmity_admin.case_assignment_history h join welmity_admin.patient_coordination_cases c on c.id=h.case_id
    where ${scope} and h.case_id=any($3::uuid[]) order by h.created_at desc limit 500`,[all,a.id,queue.rows.map(row=>row.id)])).rows;
   return {...queue,history,owners};
  }
  if(!qa&&can(a,'cases.history_assignments')){
   const history=(await db.query(`select h.case_id,h.reason,h.created_at,prev.display_name previous_name,recipient.display_name new_name
    from welmity_admin.case_assignment_history h join welmity_admin.patient_coordination_cases c on c.id=h.case_id
    left join welmity_admin.users prev on prev.id=h.previous_coordinator and not prev.qa_account
    join welmity_admin.users recipient on recipient.id=h.new_coordinator and not recipient.qa_account
    where ${scope} and h.case_id=any($3::uuid[]) order by h.created_at desc limit 500`,[all,a.id,queue.rows.map(row=>row.id)])).rows;
   return {...queue,history,owners:can(a,'cases.assign')?(await db.query(eligibleCoordinator+" and not u.qa_account order by u.display_name")).rows:undefined};
  }
  if(qa&&!all||!can(a,'cases.assign'))return queue;
  if(!qa)return {...queue,owners:(await db.query(eligibleCoordinator+" and not u.qa_account order by u.display_name")).rows};
  const owners=(await db.query(eligibleCoordinator+' and u.qa_account order by u.display_name')).rows;
  const history=(await db.query(`select h.case_id,h.reason,h.created_at,prev.display_name previous_name,recipient.display_name new_name
   from welmity_admin.case_assignment_history h join welmity_admin.patient_coordination_cases c on c.id=h.case_id
   left join welmity_admin.users prev on prev.id=h.previous_coordinator and prev.qa_account
   join welmity_admin.users recipient on recipient.id=h.new_coordinator and recipient.qa_account
   where c.qa_record and h.case_id=any($1::uuid[]) and (c.remove_at is null or c.remove_at>now()) order by h.created_at desc limit 500`,[queue.rows.map(row=>row.id)])).rows;
  return {...queue,owners,history};
 }
  if(!canViewAssigned(a))fail(403,'Lead access denied.');
  if(a.qa_account&&!['list','detail','save-changes','overview','assignments','reports','export','assign','bulk-assign','status','priority','schedule','complete','note','proposal','convert','case','review','archive','restore','edit'].includes(String(b.op)))fail(403,'Unavailable for QA accounts.');
 if(prepared===undefined)await db.query(`select set_config('welmity.lead_owner',$1,true)`,[a.id]);
  const operational=prepared??(await db.query(`select 1 from information_schema.columns where table_schema='welmity_admin' and table_name='amity_live_enquiries' and column_name='operational_details'`)).rowCount===1;
  const ep=!a.is_owner&&!a.qa_account&&['activity','export','list','assignments','reports','overview','detail'].includes(String(b.op))?await employeeProjection(db):null;
  const delegated=!a.is_owner&&!a.qa_account,contact=!delegated||can(a,'leads.contact'),scoped=ep?.restricted===true;
  const employeeName=scoped?((ep.name??0)>=2?'u.display_name':ep.name===1?"'••••'::text":'null::text'):'u.display_name';
  const sourceRows=scoped?`select * from (${projection(operational).replace('u.display_name coordinator',employeeName+' coordinator')}) emp_scope where (assigned_to is null or welmity_admin.employee_visible(assigned_to)) and (case_owner is null or welmity_admin.employee_visible(case_owner))`:projection(operational);
  const casePage=allowedPage({...a,permissions:a.permissions??[]},'patients/patient-cases');
  const caseAccess=casePage&&(can(a,'cases.view_all')||can(a,'cases.view_assigned'));
  const page=typeof b.workspacePage==='string'?b.workspacePage:'';
  let predicate='true';
  if(delegated){
   const fixed:Record<string,string>={overview:'leads-overview',reports:'leads-reports',activity:'leads-activity',assignments:'leads-assignments',create:'leads-all'};
   const group=page.slice(6);
   if(!allowedPage({...a,permissions:a.permissions??[]},'leads/'+page))fail(403,'Lead page unavailable.');
   if(Object.hasOwn(fixed,String(b.op))){if(page!==fixed[String(b.op)])fail(403,'Wrong lead page.');}
   else if(page==='leads-mine')predicate="assigned_to::text=current_setting('welmity.lead_owner')";
   else if(page==='leads-followups')predicate=views.followups;
   else if(page==='leads-closed')predicate=views.inactive;
   else if(page==='leads-pipeline')predicate=active;
   else if(page==='leads-assignments'&&(can(a,'leads.assign')||can(a,'leads.reassign')))predicate='assigned_to is not null';
   else if(page==='leads-overview'&&b.op==='detail')predicate='true';
   else if(!canViewAll(a))fail(403,'Full lead access required.');
   else if(page==='leads-new')predicate=views.incoming;
   else if(page.startsWith('leads-')&&Object.hasOwn(leadGroups,group))predicate=`business='${group}'`;
   else if(page!=='leads-all')fail(403,'Lead page unavailable.');
  }
  const items=delegated?`select * from (${sourceRows}) retained where (${predicate}) and (case_id is null or (${caseAccess&&can(a,'cases.view_all')?'true':caseAccess?"case_owner::text=current_setting('welmity.lead_owner')":'false'}))`:sourceRows;
  if(delegated&&prepared===undefined&&!['overview','reports','activity','assignments','create','list','export'].includes(String(b.op))){
   const ids=b.op==='bulk-assign'?b.ids:[b.id];
   if(!Array.isArray(ids)||!ids.length||ids.length>100||!ids.every(uuid))return fail(400,'Invalid record selection.');
   if(b.op!=='detail')await db.query('select reference from welmity_admin.amity_live_enquiries where reference=any($1::uuid[]) order by reference for update',[ids]);
   if((await db.query(`select reference from (${items}) i where reference=any($1::uuid[]) and ($2::boolean or assigned_to=$3)`,[ids,canViewAll(a),a.id])).rowCount!==ids.length)fail(403,'Record outside current page or scope.');
  }
  const eligibleReaders=eligible.replace('u.display_name',employeeName+' as display_name')+(scoped?' and welmity_admin.employee_visible(u.id)':'');
  const creator=a.is_owner?'create_manual_lead':'ems_create_lead';
  const manualReady=async():Promise<boolean>=>!a.qa_account&&(a.is_owner||can(a,'leads.create')&&page==='leads-all')&&(await db.query(`select to_regprocedure('welmity_admin.${creator}(uuid,uuid,jsonb)') is not null ready`)).rows[0].ready;
  if(b.op==='create'){
   if(!b.leadScope)fail(403,'Session required.');
   if(!await manualReady())fail(403,'Creation unavailable.');
   if(!uuid(b.token))fail(400,'Missing creation token.');
   const p=manualLead(b.fields,fail);
   if(p.assigned)requireLead(a,'leads.assign',fail);
   if(p.note)requireLead(a,'leads.notes',fail);
   if(p.due)requireLead(a,'leads.followups',fail);
   if(p.assigned&&!(await db.query(eligible+' and u.id=$1 for share of u,r',[p.assigned])).rowCount)fail(409,'Coordinator unavailable.');
   await db.query('select pg_advisory_xact_lock(784392703)');
   if((await db.query(`select 1 from (${items}) i where lower(email)=nullif($1,'') or phone=any($2::text[]) or whatsapp=any($2::text[]) limit 1`,[p.email,[p.mobile,p.whatsapp].filter(Boolean)])).rowCount)fail(409,'Possible duplicate. Review existing contacts before adding a lead.');
   return (await db.query(`select welmity_admin.${creator}($1,$2,$3::jsonb) reference`,[a.id,b.token,JSON.stringify(p)])).rows[0];
  }
 const audit=(action:string,target:string)=>db.query(`insert into welmity_admin.audit(actor_id,module,action,target) values($1,'leads',$2,$3)`,[a.id,action,target]);
  if(b.op==='overview'||b.op==='assignments'||b.op==='reports'||b.op==='activity'){
   if(b.op==='reports'&&!can(a,'leads.reports'))fail(403,'Reports permission required.');
   if(b.op==='assignments'&&!can(a,'leads.assign')&&!can(a,'leads.reassign'))fail(403,'Assignment permission required.');
   if(b.op==='activity'&&!can(a,'leads.audit'))fail(403,'Audit permission required.');
   const scope=canViewAll(a)?'true':'assigned_to=$1';
   const args:unknown[]=canViewAll(a)?[]:[a.id];
   const groups=async()=>(await db.query(`with items as (${items}) select business,count(*)::int count from items where ${scope} group by business`,args)).rows;
   if(b.op==='overview'){
     const metrics=(await db.query(`with items as (${items}) select count(*)::int total,count(*) filter(where status='new')::int new,count(*) filter(where assigned_to is null and archived_at is null and status<>'closed')::int unassigned,count(*) filter(where status='contacted')::int contacted,count(*) filter(where due<=now() and archived_at is null and status<>'closed')::int followups_due,count(*) filter(where due<now() and archived_at is null and status<>'closed')::int overdue,count(*) filter(where status='qualified')::int qualified,count(*) filter(where proposal_at is not null)::int proposals,count(*) filter(where case_id is not null)::int converted,count(*) filter(where archived_at is null and status<>'closed')::int active from items where ${scope}`,args)).rows[0];
     const pipeline=(await db.query(`with items as (${items}) select status,count(*)::int count from items where ${scope} and archived_at is null group by status order by status`,args)).rows;
     const sources=(await db.query(`with items as (${items}) select channel,count(*)::int count from items where ${scope} group by channel order by count desc`,args)).rows;
     const countries=(await db.query(`with items as (${items}) select country,count(*)::int count from items where ${scope} group by country order by count desc limit 20`,args)).rows;
     const recent=(await db.query(`with items as (${items}) select * from items where ${scope} order by created_at desc limit 8`,args)).rows;
    return {groups:await groups(),metrics,pipeline,sources,countries,recent};
   }
   if(b.op==='assignments'){
    const workload=!canViewAll(a)?[]:(await db.query(`with readers as (${eligibleReaders}), items as (${items})
     select u.id,u.display_name,count(e.reference) filter(where e.archived_at is null and e.status<>'closed')::int active,
      count(e.reference) filter(where e.due<=now() and e.archived_at is null and e.status<>'closed')::int overdue
     from readers u left join items e on e.assigned_to=u.id
     group by u.id,u.display_name order by active desc,u.display_name,u.id`,[])).rows;
     const queue=(await db.query(`with items as (${items}) select * from items where ${scope} and assigned_to is not null order by due nulls last,created_at desc limit 100`,args)).rows;
    return {groups:await groups(),workload,queue};
   }
   if(b.op==='reports'){
     const funnel=(await db.query(`with items as (${items}) select status,count(*)::int count from items where ${scope} group by status order by status`,args)).rows;
     const followups=(await db.query(`with items as (${items}) select count(*) filter(where due::date=now()::date)::int today,count(*) filter(where due<now())::int overdue,count(*) filter(where due is not null and due>now())::int upcoming,count(*) filter(where due is null)::int unscheduled from items where ${scope}`,args)).rows[0];
    const employees=!canViewAll(a)?[]:(await db.query(`select ${employeeName} display_name,count(e.reference)::int assigned,count(e.reference) filter(where e.status='qualified')::int qualified,count(e.reference) filter(where e.status='closed')::int closed from welmity_admin.users u left join (${items}) e on e.assigned_to=u.id where welmity_admin.lead_scope_matches(u.qa_account) and u.active ${scoped?'and welmity_admin.employee_visible(u.id)':''} group by u.id,u.display_name order by assigned desc,display_name,u.id`,[])).rows;
     const sources=(await db.query(`with items as (${items}) select channel,count(*)::int count from items where ${scope} group by channel order by count desc`,args)).rows;
     const countries=(await db.query(`with items as (${items}) select country,count(*)::int count from items where ${scope} group by country order by count desc limit 20`,args)).rows;
    return {groups:await groups(),funnel,followups,employees,sources,countries};
   }
    const filters=b.filters as Record<string,string>|undefined;
    const allowed=['search','event','actor','from','to','page'];
    if(!filters||typeof filters!=='object'||Array.isArray(filters)||Object.entries(filters).some(([k,v])=>!allowed.includes(k)||typeof v!=='string'||v.length>254)||filters.from&&!dateOK(String(filters.from))||filters.to&&!dateOK(String(filters.to))||filters.from&&filters.to&&String(filters.from)>String(filters.to)||filters.page!==undefined&&!/^\d{1,6}$/.test(String(filters.page)))fail(400,'Invalid activity filters.');
    const exporting=b.export===true;
    if(exporting)requireLead(a,'leads.export',fail);
    if(filters.actor&&!uuid(filters.actor))fail(400,'Invalid activity actor.');
    const page=Number(filters.page??0),limit=50;
    // Restrict both streams and their facets to the same retained, RLS-visible set.
    const result=(await db.query(`with visible as (
      select reference::text ref,case_id::text case_ref,code,contact_until,case when contact_until is not null then least(contact_until,expires_at) end deadline from (${items}) i where $1::boolean or assigned_to=$2::uuid
    ), events as (
      select h.id,h.action,${scoped||!contact?'null::text':delegated?`case when v.deadline>statement_timestamp() and (h.action not in ('case','convert','review','adopt') or (v.case_ref is not null and ${caseAccess&&can(a,'cases.history_assignments')?'true':'false'})) then h.detail end`:'h.detail'} detail,h.created_at,h.actor_id,'activity' kind,v.ref target,v.code
      from welmity_admin.lead_activity h join visible v on v.ref=h.enquiry::text where v.contact_until is not null or h.action<>'note'
      union all
      select a.id,a.action,null::text,a.created_at,a.actor_id,'audit',a.target,v.code
      from welmity_admin.audit a left join visible v on v.ref=a.target or v.case_ref=a.target
      where a.module='leads' and (v.ref is not null or ($1 and exists(select from welmity_admin.users au where au.id=a.actor_id and welmity_admin.lead_scope_matches(au.qa_account)) and a.action in ('case_policy_published','lead_bulk_assign','lead_export','lead_activity_export')))
    ), named as (
      select e.*,${scoped?employeeName:"coalesce(u.display_name,'System')"} display_name from events e left join welmity_admin.users u on u.id=e.actor_id ${scoped?'where welmity_admin.employee_visible(e.actor_id) and e.code is not null':''}
    ), matched as (
      select * from named where ($3::text='' or strpos(lower(concat_ws(' ',action,replace(action,'_',' '),detail,display_name,target,code)),lower($3))>0)
      and ($4::text='' or action=$4) and ($5::uuid is null or actor_id=$5)
      and ($6::date is null or created_at>=($6::date::timestamp at time zone 'UTC'))
      and ($7::date is null or created_at<(($7::date+1)::timestamp at time zone 'UTC'))
    ), slice as (select * from matched order by created_at desc,kind,id limit $8 offset $9)
    select (select min(deadline) from visible) expires_at,(select count(*)::int from matched) total,
     coalesce((select json_agg(s order by created_at desc,kind,id) from slice s),'[]') rows,
     (select array_agg(distinct action order by action) from named) events,
     (select json_agg(x order by display_name,id) from (select distinct actor_id id,display_name from named where actor_id is not null) x) actors`,
     [canViewAll(a),a.id,String(filters.search??'').trim(),filters.event??'',filters.actor||null,filters.from||null,filters.to||null,exporting?null:limit,exporting?0:page*limit])).rows[0];
    if(!exporting)return {...result,page,limit,canExport:can(a,'leads.export')};

    await audit('lead_activity_export',String(result.total));
    const keys=['id','kind','action','display_name','created_at','code','target'];
    return {csv:[keys.join(','),...result.rows.map((r:Record<string,unknown>)=>keys.map(k=>csvCell(r[k])).join(','))].join('\r\n')};
  }
  if(b.op==='bulk-assign'){if(delegated)requireLead(a,'leads.bulk_assign',fail);
   if(!delegated&&!can(a,'leads.reassign'))requireLead(a,'leads.assign',fail);
   if(!Array.isArray(b.ids)||b.ids.length<1||b.ids.length>100||b.ids.some(v=>!uuid(v)))fail(400,'Choose between 1 and 100 valid leads.');
   if(typeof b.reason!=='string'||b.reason.trim().length<1||b.reason.trim().length>500)fail(400,'A bulk assignment reason is required.');
   if(!(b.assignee===''||uuid(b.assignee)))fail(400,'Invalid assignee.');
   if(b.assignee&&!(await db.query(eligible+' and u.id=$1',[b.assignee])).rowCount)fail(400,'Employee unavailable.');
   await db.query('select pg_advisory_xact_lock(784392699)');
   const ids=b.ids as string[];const rows=(await db.query(`select reference,assigned_to,revision from welmity_admin.amity_live_enquiries where reference=any($1::uuid[]) and archived_at is null and expires_at>now() and status<>'closed' and ($2::boolean or assigned_to=$3) for update`,[ids,canViewAll(a),a.id])).rows;
   if(!delegated&&rows.some(r=>r.assigned_to))requireLead(a,'leads.reassign',fail);
   if(!delegated&&rows.some(r=>!r.assigned_to))requireLead(a,'leads.assign',fail);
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
  const queue=(await db.query(`select id,stage,policy_version,review_at,remove_at from welmity_admin.patient_coordination_cases where remove_at is null or remove_at>now() order by (policy_version is null) desc,coalesce(review_at,remove_at) limit 100`)).rows;
  if(b.op==='policy')return {history,queue};
  if(b.previous!==(history[0]?.version??0)||b.confirm!==true||typeof b.effective!=='string'||!dateOK(b.effective)||b.effective<new Date().toISOString().slice(0,10)||history.length&&b.effective<=history[0].effective)fail(409,'Refresh and choose a later effective date.');
  if(!Number.isSafeInteger(b.review)||!Number.isSafeInteger(b.closed)||Number(b.review)<1||Number(b.review)>365||Number(b.closed)<1||Number(b.closed)>3650)fail(400,'Invalid retention days.');
  const version=history.length+1;
  await db.query('insert into welmity_admin.case_policy(version,effective,review_days,closed_days,actor) values($1,$2,$3,$4,$5)',[version,b.effective,b.review,b.closed,a.id]);
  await audit('case_policy_published',String(version));return {version};
 }
  const id=b.id;
  // All operations use the route's single transaction. Never accept nested batches,
  // client revisions for individual steps, or a different target inside a change.
  if(b.op==='save-changes'){
   if(!uuid(id)||!Number.isSafeInteger(b.revision)||!Array.isArray(b.changes)||!b.changes.length||b.changes.length>7)return fail(400,'Invalid lead changes.');
   const order=['edit','case','priority','note','complete','schedule','assign','status'];
   const changes=new Map<string,Record<string,unknown>>();
   for(const item of b.changes){
    if(!item||typeof item!=='object'||Array.isArray(item)||!order.includes(item.op)||changes.has(item.op)||Object.keys(item).some(k=>!['op','fields','value','reason','next','due','coordinator'].includes(k)))return fail(400,'Invalid change.');
    changes.set(item.op,item);
   }
   if(changes.has('schedule')&&(changes.has('complete')||changes.get('status')?.value==='closed'))return fail(400,'Do not schedule and close or complete together.');
   if(changes.has('assign')&&changes.has('status')&&!canViewAll(a))return fail(409,'Save status before transferring ownership.');
   let revision=Number(b.revision);
   for(const op of order){const change=changes.get(op);if(!change)continue;
    await executeLeadRequest(db,a,{...change,op,id,revision,workspacePage:page},fail,operational);revision++;
   }
   if(changes.has('assign')&&!canViewAll(a)&&changes.get('assign')?.value!==a.id)return {transferred:true};
   if(delegated&&!(await db.query(`select 1 from (${items}) i where reference=$1`,[id])).rowCount)return {transferred:true};
   return executeLeadRequest(db,a,{op:'detail',id,section:'saved',workspacePage:page},fail,operational);
  }
  if(b.op==='edit'){if(!contact)fail(403,'Contact editing unavailable.');
   requireLead(a,'leads.update',fail);
   if(!uuid(id)||!Object.hasOwn(b,'fields')||!b.fields||typeof b.fields!=='object'||Array.isArray(b.fields)||!Object.hasOwn(b,'revision')||!Number.isSafeInteger(b.revision))fail(400,'Invalid lead edit.');
   const fields=b.fields as Record<string,unknown>;
   if(!operational)fail(409,'Editing requires the approved operational edits migration.');
   const current=(await db.query(`select e.*,${business} business ${base} where e.reference=$1 and e.revision=$2 and e.archived_at is null
    and e.expires_at>now() and (c.remove_at is null or c.remove_at>now()) and ($3::boolean or e.assigned_to=$4) for update of e`,[id,b.revision,canViewAll(a),a.id])).rows[0];
   if(!current)fail(409,'Archived, expired or changed lead. Reopen before saving.');
   const specs=leadFields(current),next:Record<string,string>={...current.operational_details};
   const previousGroup:Group=next.business==='review'?'others':(next.business??current.business) as Group;
   for(const [key,raw] of Object.entries(fields)){
    const spec=specs.find(x=>x.key===key);
    if(!spec||typeof raw!=='string'||raw.length>spec.max||/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(raw))return fail(400,'Invalid operational field.');
    const v=raw.trim();
    if((spec.choices&&!Object.hasOwn(spec.choices,v))||(['full_name','country','enquiry_category'].includes(key)&&v.length<2)
     ||(key==='email'&&v&&!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(v))
     ||(['mobile','whatsapp'].includes(key)&&v&&(!/^\+[1-9]\d{6,14}$/.test(v)||!validMobile(v)))
     ||(key==='website'&&v&&!/^https?:\/\/[^\s]+$/i.test(v))
     ||(key==='preferred_contact_time'&&v&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(v))
     ||(key==='timezone'&&v&&v!=='UTC'&&!Intl.supportedValuesOf('timeZone').includes(v))
     ||(v&&/^(Expected .* date|Check-.* date|date)$/.test(spec.label)&&!dateOK(v))
     ||(v&&/^(Number of |Travellers|Expected duration in nights)/.test(spec.label)&&!/^\d{1,3}$/.test(v))
     ||(v&&/budget/i.test(spec.label)&&!/^\d{1,12}(\.\d{1,4})?$/.test(v)))fail(400,'Invalid '+spec.label+'.');
    if(v===spec.value)delete next[key];else next[key]=v;
   }
   const valueOf=(key:string)=>next[key]??specs.find(x=>x.key===key)?.value;
   if(!(valueOf('preferred_contact_method')==='whatsapp'&&valueOf('whatsapp'))&&!valueOf(valueOf('preferred_contact_method')==='email'?'email':'mobile'))fail(400,'Supply a contact for the preferred method.');
   for(const [start,end] of [['Expected arrival date','Expected departure date'],['Check-in date','Check-out date']]){
    const from=valueOf('pref:'+start),to=valueOf('pref:'+end);if(from&&to&&from>to)fail(400,'Check the travel date range.');
   }
   if(Buffer.byteLength(JSON.stringify(next))>24000)fail(400,'Operational details are too long.');
   const changed=await db.query(`update welmity_admin.amity_live_enquiries set operational_details=$2::jsonb,operational_revision=operational_revision+1,updated_at=now(),revision=revision+1 where reference=$1 and revision=$3 and expires_at>clock_timestamp() and operational_details<>$2::jsonb`,[id,JSON.stringify(next),b.revision]);
   if(changed.rowCount!==1)fail(409,'No change saved. Reopen and check the current values.');
   await db.query('insert into welmity_admin.lead_activity(enquiry,actor_id,action,detail) values($1,$2,\'note\',$3)',[id,a.id,fields.business&&fields.business!==previousGroup?'Lead category: '+leadGroups[previousGroup]+' → '+leadGroups[fields.business as Group]:'Lead operational details updated']);
   if(fields.business&&fields.business!==previousGroup)await audit('lead_category_changed',id);
   await audit('lead_updated',id);return {ok:true};
  }
  if(b.op==='list'||b.op==='export'){
  const f=b.filters as Record<string,string>;
  if(!f||typeof f!=='object'||Array.isArray(f)||Object.entries(f).some(([k,v])=>!['view','sort','search','business','country','category','channel','page','priority','status','from','to','assigned_to'].includes(k)||typeof v!=='string'||v.length>254)||!Object.hasOwn(views,f.view)||!Object.hasOwn(orders,f.sort)||f.from&&!dateOK(f.from)||f.to&&!dateOK(f.to)||f.from&&f.to&&f.from>f.to||!Number.isSafeInteger(b.offset)||Number(b.offset)<0||Number(b.offset)>100000)fail(400,'Invalid filters.');
  const args:unknown[]=[a.id];
  function bind(value:string){return '$'+args.push(value);}
   const where=[`(${views[f.view as keyof typeof views]})`];
   if(!canViewAll(a))where.push('assigned_to=$1');
  if(f.search)where.push(`strpos(lower(concat_ws(' ',code,name,organization,city,designation,${contact||can(a,'leads.phone')?'case when contact_until>now() then phone end,case when contact_until>now() then whatsapp end,':''}${contact||can(a,'leads.email')?'case when contact_until>now() then email end,':''}country,category)),lower(${bind(f.search.trim())}::text))>0`);
  for(const k of ['business','country','category','channel','page','priority','status','assigned_to'])if(f[k])where.push(`lower(${k}::text)=lower(${bind(f[k])}::text)`);
  if(f.from)where.push(`created_at>=(${bind(f.from)}::date::timestamp at time zone 'UTC')`);
  if(f.to)where.push(`created_at<((${bind(f.to)}::date+1)::timestamp at time zone 'UTC')`);
  const exporting=b.op==='export';
  if(exporting)requireLead(a,'leads.export',fail);
   const sql=`with items as (${items}), filtered as (select * from items where ${where.join(' and ')}),
   slice as (select ${exporting?'code,business,priority,status,created_at':'*'} from filtered order by ${orders[f.sort as keyof typeof orders]},reference limit ${exporting?501:25} offset ${exporting?0:Number(b.offset)})
   select (select count(*)::int from filtered) total,coalesce((select json_agg(slice) from slice),'[]') rows,
   json_build_object('Total',count(*),'New',count(*) filter(where ${views.new}),'Unassigned',count(*) filter(where ${views.unassigned}),
   'Contacted',count(*) filter(where ${active} and status='contacted'),'Follow-ups due',count(*) filter(where ${due}),
   'Qualified',count(*) filter(where ${views.qualified}),'Proposals sent',count(proposal_at),'Converted',count(case_id),
   'My leads',count(*) filter(where assigned_to=$1::uuid and ${active})) metrics from filtered`;
  const result=(await db.query(sql,args)).rows[0];
  if(!exporting){
   const terms=can(a,'leads.convert')?(await db.query(`select version,review_days,closed_days from welmity_admin.case_policy where effective<=(now() at time zone 'UTC')::date order by version desc limit 1`)).rows[0]:undefined;
   return {...result,manualReady:await manualReady(),terms,owners:can(a,'leads.bulk_assign')||can(a,'leads.assign')||can(a,'leads.reassign')?(await db.query(eligibleReaders)).rows:!scoped&&caseAccess&&can(a,'cases.assign')?(await db.query(eligibleCoordinator)).rows:[]};
  }
  if(result.total>500)fail(400,'Narrow the filters to 500 leads or fewer.');
  await audit('lead_export',String(result.total));
  const columns=['code','business','priority','status','created_at'];
  return {csv:[columns.join(','),...result.rows.map((r:Record<string,string>)=>columns.map(k=>csvCell(k==='business'?leadGroups[r[k] as Group]:r[k])).join(','))].join('\r\n')};
 }
 if(!uuid(id))fail(400,'Invalid reference.');
 if(b.op==='detail'){
    const summary=b.section==='overview',history=!b.section||b.section==='history',workflow=!b.section||b.section==='workflow';
    const scopeArgs=[id,canViewAll(a),a.id];
    const visible=`i.reference=$1 and ($2::boolean or i.assigned_to=$3 ${delegated?'':'or i.case_owner=$3'})`;
    const lead=summary?(await db.query(`select i.*,e.expires_at>now() editable,e.source='manual' and (to_jsonb(e)#>>'{manual_details,permission}') is distinct from 'granted' blocked from (${items}) i join welmity_admin.amity_live_enquiries e on e.reference=i.reference where ${visible}`,scopeArgs)).rows[0]:(await db.query(`select i.*,e.relationship,${business.replaceAll('c.id','i.case_id')} original_business,case when e.expires_at>now() then to_jsonb(e)->'manual_details' end manual_details,e.consent_version,case when e.expires_at>now() then e.website_details end website_details,e.name original_name,e.country original_country,e.language original_language,e.method original_method,e.contact original_contact,case when e.expires_at>now() then to_jsonb(e)->'operational_details' end operational_details,e.expires_at>now() editable from (${items}) i join welmity_admin.amity_live_enquiries e on e.reference=i.reference where ${visible}`,scopeArgs)).rows[0];
  if(!lead)fail(404,'Lead unavailable.');
   const assignedScope=canViewAll(a)||lead.assigned_to===a.id;
    const auditVisible=history&&(!delegated||lead.contact_until&&contact&&can(a,'leads.audit'));
    const assignments=auditVisible?(await db.query(`select h.previous_assignee,h.new_assignee,${scoped?'null::text':'h.reason'} reason,h.created_at,${employeeName} display_name,${employeeName.replace('u.','old.')} previous_name,${employeeName.replace('u.','new.')} new_name from welmity_admin.lead_assignment_history h join welmity_admin.users u on u.id=h.actor_id left join welmity_admin.users old on old.id=h.previous_assignee left join welmity_admin.users new on new.id=h.new_assignee where h.enquiry=$1 ${scoped?'and welmity_admin.employee_visible(u.id) and (h.previous_assignee is null or welmity_admin.employee_visible(h.previous_assignee)) and (h.new_assignee is null or welmity_admin.employee_visible(h.new_assignee))':''} order by h.created_at desc limit 100`,[id])).rows:[];
    const caseAssignments=auditVisible&&(!delegated||caseAccess&&can(a,'cases.history_assignments'))?(await db.query(`select h.previous_coordinator previous_assignee,h.new_coordinator new_assignee,${scoped?'null::text':'h.reason'} reason,h.created_at,${employeeName} display_name,${employeeName.replace('u.','old.')} previous_name,${employeeName.replace('u.','new.')} new_name from welmity_admin.case_assignment_history h join welmity_admin.patient_coordination_cases c on c.id=h.case_id join welmity_admin.users u on u.id=h.actor_id left join welmity_admin.users old on old.id=h.previous_coordinator left join welmity_admin.users new on new.id=h.new_coordinator where c.enquiry=$1 ${scoped?'and welmity_admin.employee_visible(u.id) and (h.previous_coordinator is null or welmity_admin.employee_visible(h.previous_coordinator)) and (h.new_coordinator is null or welmity_admin.employee_visible(h.new_coordinator))':''} order by h.created_at desc limit 100`,[id])).rows:[];
    const activity=auditVisible?(await db.query(`select h.action,${scoped?'null::text':delegated?`case when $2::boolean and (h.action not in ('case','convert','review','adopt') or ${lead.case_id&&caseAccess&&can(a,'cases.history_assignments')?'true':'false'}) then h.detail end`:'h.detail'} detail,h.created_at,${employeeName} display_name from welmity_admin.lead_activity h join welmity_admin.users u on u.id=h.actor_id where h.enquiry=$1 ${scoped?'and welmity_admin.employee_visible(h.actor_id)':''} and ($2::boolean or h.action<>'note') order by h.created_at desc limit 100`,[id,lead.editable])).rows:[];
   // A locking SELECT would also require UPDATE visibility. Recheck the scoped
   // row after loading history so a concurrent transfer cannot return stale detail.
    if(!(await db.query(`select 1 from (${items}) i where ${visible} and i.revision=$4 and i.case_owner is not distinct from $5::uuid`,[...scopeArgs,lead.revision,lead.case_owner])).rowCount)fail(404,'Lead unavailable.');
   await audit('lead_view',id);
    if(delegated&&(!contact||!lead.contact_until)){for(const k of ['original_contact','manual_details','website_details','operational_details'])delete lead[k];lead.editable=false}if(lead.operational_details?.business==='review')lead.operational_details.business='others';
    const fields=summary||delegated&&(!contact||!lead.contact_until)?[]:leadFields({...lead,business:lead.original_business,name:lead.original_name,country:lead.original_country,method:lead.original_method,language:lead.original_language,contact:lead.original_contact});
    const mayAssign=can(a,lead.assigned_to?'leads.reassign':'leads.assign');
    const owners=workflow&&(mayAssign||!scoped&&caseAccess&&can(a,'cases.assign'))?(await db.query(mayAssign?eligibleReaders:eligibleCoordinator)).rows:[];
    const terms=workflow&&can(a,'leads.convert')?(await db.query(`select version,review_days,closed_days from welmity_admin.case_policy where effective<=(now() at time zone 'UTC')::date order by version desc limit 1`)).rows[0]:undefined;
    return {owners,terms,lead:{...lead,fields,handoff:a.is_owner&&lead.editable&&!lead.blocked&&(!lead.manual_details||lead.manual_details.permission==='granted'),editable:assignedScope&&operational&&lead.editable&&!lead.archived_at&&can(a,'leads.update')},activity,assignments,caseAssignments};
 }
  if(b.op==='convert'||b.op==='adopt'){
   requireLead(a,'leads.convert',fail);
   await db.query('select pg_advisory_xact_lock(784392699)');
  }
  const row=(await db.query(`select e.*,c.policy_version,c.review_at,c.closed_at,c.id case_id,c.coordinator case_owner ${base} where e.reference=$1 and ($2::boolean or e.assigned_to=$3 ${delegated?'':'or c.coordinator=$3'}) and ((c.id is null and e.expires_at>now()) or (c.id is not null and (c.remove_at is null or c.remove_at>now()))) for update of e`,[id,canViewAll(a),a.id])).rows[0];
 if(delegated&&row&&((row.case_id||b.op==='convert')&&(!caseAccess||row.case_id&&!can(a,'cases.view_all')&&row.case_owner!==a.id)))fail(403,'Case scope required.');if(!row||row.revision!==b.revision||Boolean(row.archived_at)!==(b.op==='restore'))fail(409,'Record changed or unavailable. Refresh first.');
 if(b.op==='convert'||b.op==='adopt'){
  const v=(await db.query(`select max(version) v from welmity_admin.case_policy where effective<=(now() at time zone 'UTC')::date`)).rows[0].v;
  if(!v||v!==b.version||b.consent!==true)fail(409,'Confirm separate coordination consent under the current approved policy.');
 }
 if(b.op==='review'||b.op==='adopt'){
  if(!can(a,'cases.update'))requireLead(a,'cases.review',fail);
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
  case 'assign':requireLead(a,row.assigned_to?'leads.reassign':'leads.assign',fail);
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
   patch='follow_at=null,followup_on=null';if(/[\x00-\x1f]/.test(detail))fail(400,'Invalid outcome.');detail=detail||'Follow-up completed';break;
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
    if(!allowedPage({...a,permissions:a.permissions??[]},'patients/patient-cases')||!can(a,'cases.view_all')&&!(coordinator===a.id&&can(a,'cases.view_assigned')))fail(403,'Case scope required for conversion.');
    if(coordinator!==a.id){
     requireLead(a,'cases.assign',fail);
     if(delegated&&(!can(a,'cases.view_all')||(await employeeProjection(db,true))?.restricted))fail(403,'Case assignment denied.');
    }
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
   if(!can(a,'cases.update'))requireLead(a,['completed','cancelled'].includes(value)?'cases.close':'cases.stage',fail);
   if(!allowedPage({...a,permissions:a.permissions??[]},'patients/patient-cases'))fail(403,'Case access denied.');
   const current=(await db.query(`select id,stage,coordinator,review_at<=now() overdue from welmity_admin.patient_coordination_cases where enquiry=$1 and closed_at is null
    and (remove_at is null or remove_at>clock_timestamp()) and qa_record=$2 and ($3::boolean or ($4::boolean and coordinator=$5)) for update`,
    [id,a.qa_account===true,can(a,'cases.view_all'),can(a,'cases.view_assigned'),a.id])).rows[0];
   if(!current||current.id!==row.case_id)fail(409,'Case changed or unavailable.');
   if(current.coordinator!==b.coordinator){
    requireLead(a,'cases.assign',fail);
    if(delegated&&(!can(a,'cases.view_all')||(await employeeProjection(db,true))?.restricted))fail(403,'Case assignment denied.');
   }
   const allowed:Record<string,string[]>={planning:['planning','coordination','cancelled'],coordination:['coordination','follow_up','completed','cancelled'],follow_up:['follow_up','coordination','completed','cancelled']};
   if(!current||!allowed[current.stage]?.includes(value))fail(409,'Invalid case transition.');
   if(!uuid(b.coordinator)||!(await db.query(eligibleCoordinator+' and u.id=$1 for share of u,r',[b.coordinator])).rowCount)fail(400,'Coordinator unavailable.');
   const closed=['completed','cancelled'].includes(value);
   if(!closed&&current.overdue)fail(409,'Review continued need first.');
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
   if(row.source==='manual'&&row.manual_details?.permission!=='granted')fail(409,'Contact permission unavailable.');
   if(!contact||!can(a,'leads.call')||+row.expires_at<=Date.now())fail(403,'Call unavailable.');
   if(!['Reached','No answer','Call back requested','Wrong number','Declined'].includes(value))fail(400,'Invalid call result.');
   patch='priority=priority';break;
  case 'handoff':
   if(!a.is_owner||+row.expires_at<=Date.now())fail(403,'Handoff unavailable.');
   if(row.source==='manual'&&row.manual_details?.permission!=='granted')fail(409,'Contact permission unavailable.');
   if(!['email','whatsapp','contact-directory','call-management'].includes(value))fail(400,'Invalid channel.');
   patch='priority=priority';detail='Opened '+value+'; no delivery implied';break;
  case 'archive':requireLead(a,delegated?'leads.archive':'leads.update',fail);
   if((await db.query('select 1 from welmity_admin.patient_coordination_cases where enquiry=$1 and closed_at is null',[id])).rowCount)fail(409,'Close the active case before archiving.');
   patch='archived_at=now()';detail='Archived';break;
  case 'restore':requireLead(a,delegated?'leads.restore':'leads.update',fail);patch='archived_at=null';detail='Restored';break;
  default:return fail(400,'Invalid lead operation.');
 }
 if(row.status==='closed'&&!['archive','restore','note','case','call','handoff'].includes(String(b.op)))fail(409,'Closed lead.');
  const changed=await db.query(`update welmity_admin.amity_live_enquiries set ${patch},updated_at=now(),revision=revision+1 where reference=$1`,args);
  if(changed.rowCount!==1)fail(409,'Lead changed or unavailable.');
 await db.query('insert into welmity_admin.lead_activity(enquiry,actor_id,action,detail) values($1,$2,$3,$4)',[id,a.id,b.op,detail]);
 await audit('lead_'+b.op,id);
 return {ok:true};
}