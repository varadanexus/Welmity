import type {PoolClient} from 'pg';
import {employeeProjection} from './employee-projection';
import {leadScopeForMetric,type KpiActor} from './kpi-authorization';
import {allowedPage} from './page-policy';

type Actor=KpiActor&{id:string};
type Channel='communications-foundation'|'call-management'|'follow-up-centre'|'new';

// Callback preferences belong to live leads. Synthetic EMS enquiry IDs do
// not describe this population. Keep the combined legacy feed Owner-only.
export async function communicationMetrics(c:PoolClient,a:Actor,channel:Channel){
 const combined=channel==='communications-foundation';
 const calls=channel==='call-management',follow=channel==='follow-up-centre';
 if(combined&&!a.is_owner)return null;
 const scope=leadScopeForMetric(a,calls?'calls':follow?'followups':'new');
 if(!scope)return null;
 const ep=a.is_owner?null:await employeeProjection(c);
 await c.query("select set_config('welmity.lead_owner',$1,true)",[a.id]);
 const conditions=['not e.qa_record','e.expires_at>now()','e.archived_at is null'];
 const params:string[]=[];
 if(!a.is_owner){
  const cases=allowedPage(a,'patients/patient-cases');
  const allCases=cases&&a.permissions.includes('cases.view_all');
  const ownCases=cases&&a.permissions.includes('cases.view_assigned');
  const permitted=allCases?'true':ownCases?"p.coordinator::text=current_setting('welmity.lead_owner')":'false';
  conditions.push(`(p.id is null or (not p.qa_record and (p.remove_at is null or p.remove_at>now()) and ${permitted}))`);
  if(ep?.restricted)conditions.push('(e.assigned_to is null or welmity_admin.employee_visible(e.assigned_to))',
    '(p.coordinator is null or welmity_admin.employee_visible(p.coordinator))');
  if(scope==='assigned'){params.push(a.id);conditions.push('e.assigned_to=$1');}
 }
 if(calls)conditions.push("e.status<>'closed'","e.method='phone'");
 if(follow)conditions.push("e.status<>'closed'",'(e.follow_at is not null or e.followup_on is not null)');
 if(channel==='new')conditions.push("e.status='new'");
 const cols=['count(*)::int as total'];
 const add=(key:string,filter:string)=>cols.push(`count(*) filter(where ${filter})::int as "${key}"`);
 const open="e.status<>'closed'";
 if(combined||follow){
  add('open',open);
  const due="coalesce((e.follow_at at time zone 'Asia/Kolkata')::date,e.followup_on)";
  for(const [key,op] of [['overdue','<'],['dueToday','='],['upcoming','>']])
   add(key,`${open} and ${due} ${op} (now() at time zone 'Asia/Kolkata')::date`);
 }
 if(combined||calls){
  add('phoneOpen',open+" and e.method='phone'");
  add('phoneNew',"e.status='new' and e.method='phone'");
 }
 if(combined){
  add('emailOpen',open+" and e.method='email'");
  add('whatsappOpen',open+" and e.method='whatsapp'");
 }
 const join=a.is_owner?'':'left join welmity_admin.patient_coordination_cases p on p.enquiry=e.reference';
 const {rows}=await c.query<Record<string,number>>(`select ${cols.join(', ')}
  from welmity_admin.amity_live_enquiries e ${join} where ${conditions.join(' and ')}`,params);
 return {counts:rows[0]};
}
