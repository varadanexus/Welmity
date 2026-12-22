import type {PoolClient} from 'pg';
import {transitions,type LiveStage,uuid} from '../amity-live';

type Owner={id:string;is_owner:boolean;must_change_password:boolean};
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
const eligible=`select u.id,u.display_name from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.active and not u.must_change_password and r.is_owner`;
export function csvCell(v:unknown){
 const s=String(v??'').replace(/[\r\n\t]/g,' ');
 return '"'+(/^\s*[=+@-]/.test(s)?"'":'')+s.replaceAll('"','""')+'"';
}
export async function leadRequest(db:PoolClient,a:Owner,b:Record<string,unknown>,fail:Reject){
 if(!a.is_owner||a.must_change_password)fail(403,'Owner access required.');
 await db.query(`select set_config('welmity.lead_owner',$1,true)`,[a.id]);
 const audit=(action:string,target:string)=>db.query(`insert into welmity_admin.audit(actor_id,module,action,target) values($1,'leads',$2,$3)`,[a.id,action,target]);
 if(b.op==='policy'||b.op==='publish-policy'){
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
  if(f.search)where.push(`strpos(lower(concat_ws(' ',code,name,phone,email,country,category)),lower(${bind(f.search.trim())}::text))>0`);
  for(const k of ['country','category','channel','page','priority','status','assigned_to'])if(f[k])where.push(`lower(${k}::text)=lower(${bind(f[k])}::text)`);
  if(f.from)where.push(`created_at>=(${bind(f.from)}::date::timestamp at time zone 'UTC')`);
  if(f.to)where.push(`created_at<((${bind(f.to)}::date+1)::timestamp at time zone 'UTC')`);
  const exporting=b.op==='export';
  const sql=`with items as (${projection}), filtered as (select * from items where ${where.join(' and ')}),
   slice as (select ${exporting?'code,priority,status,created_at':'*'} from filtered order by ${orders[f.sort as keyof typeof orders]},reference limit ${exporting?501:25} offset ${exporting?0:Number(b.offset)})
   select (select count(*)::int from filtered) total,coalesce((select json_agg(slice) from slice),'[]') rows,
   json_build_object('Total',count(*),'New',count(*) filter(where ${views.new}),'Unassigned',count(*) filter(where ${views.unassigned}),
   'Contacted',count(*) filter(where ${active} and status='contacted'),'Follow-ups due',count(*) filter(where ${due}),
   'Qualified',count(*) filter(where ${views.qualified}),'Proposals sent',count(proposal_at),'Converted',count(case_id),
   'My leads',count(*) filter(where assigned_to=$1::uuid and ${active})) metrics from items`;
  const result=(await db.query(sql,args)).rows[0];
  if(!exporting)return {...result,owners:(await db.query(eligible)).rows};
  if(result.total>500)fail(400,'Narrow the filters to 500 leads or fewer.');
  await audit('lead_export',String(result.total));
  const columns=['code','priority','status','created_at'];
  return {csv:[columns.join(','),...result.rows.map((r:Record<string,string>)=>columns.map(k=>csvCell(r[k])).join(','))].join('\r\n')};
 }
 const id=b.id;
 if(!uuid(id))fail(400,'Invalid reference.');
 if(b.op==='detail'){
  const lead=(await db.query(`select i.*,e.language,e.method,e.relationship,e.consent_version,e.website_details,case when i.case_id is null then e.expires_at else i.remove_at end expires_at from (${projection}) i join welmity_admin.amity_live_enquiries e on e.reference=i.reference where i.reference=$1 for share of e`,[id])).rows[0];
  if(!lead)fail(404,'Lead unavailable.');
  const activity=(await db.query(`select h.action,h.detail,h.created_at,u.display_name from welmity_admin.lead_activity h join welmity_admin.users u on u.id=h.actor_id where h.enquiry=$1 order by h.created_at desc limit 100`,[id])).rows;
  await audit('lead_view',id);
  return {lead,activity};
 }
 const row=(await db.query(`select e.*,c.policy_version,c.review_at,c.closed_at,c.id case_id ${base} where e.reference=$1 and ((c.id is null and e.expires_at>now()) or (c.id is not null and (c.remove_at is null or c.remove_at>now()))) for update of e`,[id])).rows[0];
 if(!row||row.revision!==b.revision||Boolean(row.archived_at)!==(b.op==='restore'))fail(409,'Record changed or unavailable. Refresh first.');
 if(b.op==='convert'||b.op==='adopt'){
  await db.query('select pg_advisory_xact_lock(784392699)');
  const v=(await db.query(`select max(version) v from welmity_admin.case_policy where effective<=(now() at time zone 'UTC')::date`)).rows[0].v;
  if(!v||v!==b.version||b.consent!==true)fail(409,'Confirm separate coordination consent under the current approved policy.');
 }
 if(b.op==='review'||b.op==='adopt'){
  if(!row.case_id||row.closed_at||b.confirm!==true||Boolean(row.policy_version)!==(b.op==='review'))fail(409,'Case cannot be reviewed.');
  await db.query(`update welmity_admin.patient_coordination_cases set ${b.op==='review'?'review_at=now()':'policy_version=$2'},updated_at=now() where enquiry=$1`,b.op==='review'?[id]:[id,b.version]);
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
   if(value&&(!uuid(value)||!(await db.query(eligible+' and u.id=$1 for share of u,r',[value])).rowCount))fail(400,'Coordinator unavailable.');
   patch='assigned_to=$2';args.push(value||null);detail=value||'Unassigned';break;
  case 'priority':
   if(!['normal','high','urgent'].includes(value))fail(400,'Invalid priority.');
   patch='priority=$2';args.push(value);break;
  case 'status':
   if(value===row.status||!transitions[row.status as LiveStage].includes(value as LiveStage))fail(409,'Invalid transition.');
   patch=`status=$2${value==='closed'?',follow_at=null,followup_on=null':''}`;args.push(value);break;
  case 'schedule':
   if(!Number.isFinite(Date.parse(value))||new Date(value).toISOString()!==value||Date.parse(value)<=Date.now()||Date.parse(value)>=+row.expires_at)fail(400,'Choose a future time before expiry.');
   patch=`follow_at=$2::timestamptz,followup_on=($2::timestamptz at time zone 'Asia/Kolkata')::date`;args.push(value);break;
  case 'complete':
   if(!row.followup_on)fail(409,'No scheduled follow-up.');
   patch='follow_at=null,followup_on=null';detail='Follow-up completed';break;
  case 'note':
   if(!detail||/[\u0000-\u0008\u000b-\u001f]/.test(detail))fail(400,'Invalid note.');
   patch='priority=priority';break;
  case 'proposal':
   if(row.status!=='qualified'||row.proposal_at)fail(409,'Proposal unavailable.');
   patch='proposal_at=now()';detail='Proposal recorded as sent';break;
  case 'convert':{
   const service=row.website_details?.service;
   if(value!=='verified-patient'||row.status!=='qualified'||!['speciality','guide','consult','hospital','compare','cost','opinion','records','plan','services','recovery','india','packages','guidance','travel','stay','journey','prepare','about'].includes(service))fail(409,'Only confirmed qualified patient requests can convert.');
   detail=(await db.query(`insert into welmity_admin.patient_coordination_cases(enquiry,created_by,coordinator,next_action,due_at,policy_version)
    select reference,$2,coalesce((select id from (${eligible}) owners where id=e.assigned_to),$2),'Review patient request',coalesce(follow_at,followup_on::timestamp at time zone 'Asia/Kolkata'),$3
    from welmity_admin.amity_live_enquiries e where reference=$1 returning id`,[id,a.id,b.version])).rows[0].id;
   patch="status='closed',follow_at=null,followup_on=null";break;
  }
  case 'case':{
   const current=(await db.query('select stage from welmity_admin.patient_coordination_cases where enquiry=$1 and closed_at is null for update',[id])).rows[0];
   const allowed:Record<string,string[]>={planning:['planning','coordination','cancelled'],coordination:['coordination','follow_up','completed','cancelled'],follow_up:['follow_up','coordination','completed','cancelled']};
   if(!current||!allowed[current.stage]?.includes(value))fail(409,'Invalid case transition.');
   if(!uuid(b.coordinator)||!(await db.query(eligible+' and u.id=$1 for share of u,r',[b.coordinator])).rowCount)fail(400,'Coordinator unavailable.');
   const closed=['completed','cancelled'].includes(value);
   const next=typeof b.next==='string'?b.next.trim():'';
   if(!closed&&(!next||next.length>300||/[\u0000-\u001f]/.test(next)))fail(400,'Enter a short operational next action.');
   const when=closed?null:b.due;
   if(when!==null&&(typeof when!=='string'||!Number.isFinite(Date.parse(when))||new Date(when).toISOString()!==when||Date.parse(when)<=Date.now()))fail(400,'Choose a future date.');
   if(value==='follow_up'&&!when)fail(400,'Schedule the follow-up.');
   await db.query(`update welmity_admin.patient_coordination_cases set stage=$2,coordinator=$3,next_action=$4,due_at=$5,updated_at=now(),closed_at=case when $6 then now() end where enquiry=$1`,[id,value,b.coordinator,closed?null:next,when,closed]);
   detail=[current.stage+' → '+value,b.coordinator,closed?'':next,when].filter(Boolean).join(' · ');patch='priority=priority';break;
  }
  case 'call':
   if(!['Reached','No answer','Call back requested','Wrong number','Declined'].includes(value))fail(400,'Invalid call result.');
   patch='priority=priority';break;
  case 'handoff':
   if(!['email','whatsapp','contact-directory','call-management'].includes(value))fail(400,'Invalid channel.');
   patch='priority=priority';detail='Opened '+value+'; no delivery implied';break;
  case 'archive':
   if((await db.query('select 1 from welmity_admin.patient_coordination_cases where enquiry=$1 and closed_at is null',[id])).rowCount)fail(409,'Close the active case before archiving.');
   patch='archived_at=now()';detail='Archived';break;
  case 'restore':patch='archived_at=null';detail='Restored';break;
  default:return fail(400,'Invalid lead operation.');
 }
 if(row.status==='closed'&&!['archive','restore','note','case','call','handoff'].includes(String(b.op)))fail(409,'Closed lead.');
 await db.query(`update welmity_admin.amity_live_enquiries set ${patch},updated_at=now(),revision=revision+1 where reference=$1`,args);
 await db.query('insert into welmity_admin.lead_activity(enquiry,actor_id,action,detail) values($1,$2,$3,$4)',[id,a.id,b.op,detail]);
 await audit('lead_'+b.op,id);
 return {ok:true};
}