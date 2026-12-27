import type {PoolClient} from 'pg';
import {cmsFields} from '../cms-fields';
import {modules} from './modules';
import {scopedRegister,emsOptions} from './ems-access';
import {emsPolicy} from './ems-access-db';
import {employeeProjection} from './employee-projection';
import {communicationMetrics} from './communication-metrics-db';
import {kpiAuthorized,type KpiActor} from './kpi-authorization';

type Actor=KpiActor&{id:string};
type Policy=Awaited<ReturnType<typeof emsPolicy>>;
type Definition={label:string;detail:string;attention:boolean;sql:string};
const labels=new Map<string,string>(modules.map(([id,name])=>[id,name] as const));
const tables:Record<string,string>={
 hospitals:'hospital_master',doctors:'doctor_master','hospital-credentials':'hospital_credentials',
 'hospital-commercial':'hospital_commercial','doctor-credentials':'doctor_credentials',
 'doctor-commercial':'doctor_commercial','doctor-schedules':'doctor_schedules',
 'doctor-affiliations':'doctor_affiliations',enquiries:'ops_enquiries',cases:'ops_cases',
 referrals:'ops_referrals',packages:'service_packages','treatment-pricing':'treatment_pricing',
 media:'records',seo:'records',settings:'records',users:'users',roles:'roles',audit:'audit',
 'patient-cases':'patient_coordination_cases','portal-accounts':'portal_test_accounts'
};
const parents:Record<string,string[]>={
 'hospital-credentials':['hospital'],'hospital-commercial':['hospital'],
 'doctor-credentials':['doctor'],'doctor-affiliations':['doctor','hospital'],
 'doctor-commercial':['doctor'],'doctor-schedules':['doctor'],
 'treatment-pricing':['hospital','treatment'],packages:['treatment']
};

// Only closed, server-defined expressions enter SQL. All scope IDs are bound.
async function aggregate(c:PoolClient,a:Actor,m:string,policy:Policy,headline=false){
 if(!kpiAuthorized(a,m)||!labels.has(m))return null;
 const scoped=scopedRegister(m);
 if(scoped&&!policy.allows(m))return null;
 const params:unknown[]=[];
 const bind=(value:unknown)=>{params.push(value);return '$'+params.length;};
 const where:string[]=[];
 const defs:Definition[]=[];
 const metric=(label:string,detail:string,condition='true',attention=false)=>
  defs.push({label,detail,attention,sql:`count(*) filter(where ${condition})::int`});
 const total=(label:string)=>metric(label,'All authorized records');
 const distinct=(label:string,col:string)=>defs.push({label,detail:'Distinct recorded values',attention:false,
  sql:`count(distinct nullif(${col},''))::int`});
 const today="(now() at time zone 'Asia/Kolkata')::date";
 let from='welmity_admin.'+tables[m]+' r';
 let group='r.status',breakdownLabel='Status distribution';
 if(m==='cms'){
  const keys=cmsFields.map(f=>f.key).filter(k=>policy.allows(m,'read',k));
  from=`unnest(${bind(keys)}::text[]) r(key)
    left join welmity_admin.cms_drafts d on d.key=r.key
    left join public.welmity_cms_public p on p.key=r.key`;
 }else if(scoped){
  if(m==='treatments')from='public.welmity_care_guides r';
  if(tables[m]==='records')where.push('r.module='+bind(m));
  const ids=policy.ids(m);
  const pk=['hospitals','doctors','treatments'].includes(m)?'slug':'id';
  if(ids!==null)where.push(`r.${pk}::text=any(${bind(ids)}::text[])`);
  // Match emsPolicy.project on linked records. A missing optional
  // relationship does not confer visibility into a restricted parent.
  function linked(field:string,parent:string,optional:boolean){
   const allowed=policy.ids(parent);
   if(allowed!==null)where.push(`(${optional?'r.'+field+' is null or ':''}r.${field}::text=any(${bind(allowed)}::text[]))`);
  }
  for(const name of parents[m]??[])linked(name+'_slug',name+'s',m==='packages');
  if(m==='cases'||m==='referrals')linked('enquiry_id','enquiries',true);
 }
 const expired='r.expires_on<'+today;
 const active="r.status='active'";
 const financial=!emsOptions(m).includes('financial')||policy.allows(m,'financial');
 switch(m){
  case 'hospitals':case 'doctors':{
   const verified="r.onboarding='approved' and r.verified_at is not null and r.verified_version=r.version";
   total('Registered '+m);
   metric('Current verified profiles','Approved current versions',verified);
   metric('Published profiles','Visible on the public website',
    `exists(select from public.welmity_providers p where p.slug=r.slug and p.kind='${m==='doctors'?'doctor':'hospital'}' and p.published)`);
   metric('Profiles awaiting verification','Excludes suspended profiles',`(${verified}) is not true and r.onboarding<>'suspended'`,true);
   group='r.onboarding';breakdownLabel='Onboarding stages';break;
  }
  case 'hospital-credentials':case 'doctor-credentials':case 'doctor-affiliations':{
   const noun=m==='doctor-affiliations'?'Affiliations':'Credentials';
   total(noun+' recorded');
   metric('Confirmed '+noun.toLowerCase(),'Includes expired confirmations',"r.status='confirmed'");
   metric('Expiring within 30 days','Confirmed records',`r.status='confirmed' and r.expires_on between ${today} and ${today}+30`,true);
   metric('Expired confirmed records','Requires renewal or review',"r.status='confirmed' and "+expired,true);break;
  }
  case 'doctor-schedules':
   total('Schedule records');metric('Active schedules','Recurring schedules',active);
   metric('Online schedules','Active online consultations',active+" and r.mode='Online'");
   metric('Draft schedules','Not active yet',"r.status='draft'",true);break;
  case 'treatments':
   total('Treatment guides');metric('Published guides','Public care guides','r.published');
   metric('Unpublished guides','Not publicly visible','not r.published',true);
   distinct('Treatment categories','r.category');group='r.category';breakdownLabel='Treatment categories';break;
  case 'enquiries':case 'cases':case 'referrals':{
   where.push("r.status<>'archived'");
   const open="r.status not in ('closed','completed','cancelled','declined','converted','archived')";
   metric('Total test '+m,'Excludes archived records');
   metric('Open test '+m,'Non-terminal stages',open);
   const stage=m==='cases'?'completed':m==='referrals'?'accepted':'converted';
   metric(stage[0].toUpperCase()+stage.slice(1)+' '+m,'Current stage',`r.status='${stage}'`);
   metric('Overdue follow-ups','Open records past the due date',open+' and r.follow_up_on<'+today,true);
   metric('Priority open records','Open records marked priority',open+" and r.priority='priority'",true);break;
  }
  case 'doctor-commercial':case 'hospital-commercial':case 'packages':case 'treatment-pricing':{
   const commercial=m.endsWith('-commercial');
   if(!commercial)where.push("r.status<>'archived'");
   const noun=commercial?'terms':m==='packages'?'packages':'pricing records';
   metric(commercial?'Commercial records':'Non-archived '+noun,'Authorized register');
   if(financial)metric('Current active '+noun,'Within validity dates',active+` and (r.starts_on is null or r.starts_on<=${today}) and (r.expires_on is null or r.expires_on>=${today})`);
   metric('Draft '+noun,'Awaiting finalization',"r.status='draft'",true);
   if(financial)metric('Active records past validity','Needs review',active+' and '+expired,true);break;
  }
  case 'cms':{
   const pending='d.version>0 and (p.value is null or d.value is distinct from p.value)';
   total('Editable content slots');metric('Published overrides','Explicit CMS values','p.value is not null');
   metric('Unpublished changes','Saved drafts awaiting publication',pending,true);
   group=`case when ${pending} then 'Saved changes pending publication' else 'No saved pending change' end`;
   breakdownLabel='Editorial workflow';break;
  }
  case 'media':case 'seo':case 'settings':
   if(m!=='settings'&&(await c.query("select to_regprocedure('welmity_admin.register_rows(text)') is not null ready")).rows[0].ready){
    from=`(select x->>'id' as id,x->>'status' as status,${bind(m)}::text as module from welmity_admin.register_rows(${bind(m)}::text) x) r`;
   }
   metric('Non-archived '+(m==='media'?'media entries':m==='seo'?'SEO proposals':'settings proposals'),'Register only',"r.status<>'archived'");
   metric('Active','Register status',active);metric('Draft','Awaiting review',"r.status='draft'",true);break;
  case 'patient-cases':{
   await c.query("select set_config('welmity.lead_owner',$1,true)",[a.id]);
   where.push('not r.qa_record','(r.remove_at is null or r.remove_at>now())');
   if(!a.is_owner&&!a.permissions.includes('cases.view_all'))where.push('r.coordinator='+bind(a.id));
   total('Patient cases');metric('Open cases','Within retention','r.closed_at is null');
   group='r.stage';breakdownLabel='Coordination stages';break;
  }
  case 'portal-accounts':
   total('Synthetic portal accounts');metric('Enabled test accounts','Account status','r.active');
   metric('Disabled test accounts','Account status','not r.active');group='r.kind';breakdownLabel='Test portal types';break;
  case 'users':{
   const ep=a.is_owner?null:await employeeProjection(c);
   if(!a.is_owner)where.push('not r.qa_account');
   if(ep?.restricted)where.push('welmity_admin.employee_visible(r.id)');
   if(headline)where.push('r.active');
   total('Administrator accounts');metric('Enabled accounts','Account status','r.active');
   metric('Disabled accounts','Account status','not r.active');
   if(!ep?.restricted){
    metric('Enabled accounts pending password change','Action required','r.active and r.must_change_password',true);
    metric('Enabled accounts with unverified email','Verification pending','r.active and r.email_verified_at is null',true);
   }
   if(!headline&&!ep?.restricted&&kpiAuthorized(a,'roles')){
    from+=' join welmity_admin.roles role_info on role_info.id=r.role_id';
    group='role_info.name';breakdownLabel='Assigned roles';
   }else{group="case when r.active then 'Enabled' else 'Disabled' end";breakdownLabel='Account status';}
   break;
  }
  case 'roles':
   total('Configured roles');metric('Protected owner roles','Ownership','r.is_owner');
   metric('Non-owner roles without permissions','Review access','not r.is_owner and cardinality(r.permissions)=0',true);
   group="case when r.is_owner then 'Owner roles' else 'Non-owner roles' end";breakdownLabel='Role types';break;
  case 'audit':{
   if(!a.is_owner){
    const ep=await employeeProjection(c);
    if(ep?.restricted){
     if((ep.security??0)<2||!kpiAuthorized(a,'users'))return null;
     where.push("r.module='users' and welmity_admin.employee_visible(r.actor_id) and exists(select from welmity_admin.users u where u.id::text=r.target and welmity_admin.employee_visible(u.id))");
    }else{
     // Audit rows lack reliable resource keys for arbitrary domains.
     const visible=['roles','users'].filter(k=>kpiAuthorized(a,k));
     if(!visible.length)return null;
     where.push('r.module=any('+bind(visible)+'::text[])');
    }
   }
   total('Audit entries');distinct('Modules represented','r.module');distinct('Action types recorded','r.action');
   group='r.module';breakdownLabel='Audit activity by module';break;
  }
  default:return null;
 }
 const filter=where.length?' where '+where.join(' and '):'';
 if(headline)return {sampleSize:Number((await c.query('select count(*) n from '+from+filter,params)).rows[0].n),
  metrics:[],breakdown:[],breakdownLabel};
 // One statement per source keeps the total and its breakdown consistent.
 const fields=defs.map((d,i)=>d.sql+' as n'+i).join(', ');
 const sql=`select count(*)::int as total, ${fields},
   (select coalesce(jsonb_agg(jsonb_build_object('label',replace(bucket,'_',' '),'value',n)
     order by n desc,bucket),'[]'::jsonb) from
     (select coalesce(nullif((${group})::text,''),'Unspecified') bucket,count(*)::int n
      from ${from}${filter} group by 1) buckets) breakdown
   from ${from}${filter}`;
 const row=(await c.query(sql,params)).rows[0];
 return {sampleSize:row.total,breakdown:row.breakdown,breakdownLabel,
  metrics:defs.map(({label,detail,attention},i)=>({label,detail,attention,value:row['n'+i]}))};
}

export async function workspaceMetrics(c:PoolClient,a:Actor,m:string){
 if(!kpiAuthorized(a,m))return {registers:[]};
 const policy=await emsPolicy(c,a);
 const result=await aggregate(c,a,m,policy);
 return {registers:result?[{module:m,label:labels.get(m),...result}]:[]};
}

export async function dashboardMetrics(c:PoolClient,a:Actor){
 const policy=await emsPolicy(c,a);
 const stats:{module:string;label:string;value:number}[]=[];
 for(const m of ['hospitals','doctors','treatments','treatment-pricing','packages','enquiries','cases','referrals','users']){
  const result=await aggregate(c,a,m,policy,true);
  if(result)stats.push({module:m,label:labels.get(m)!,value:result.sampleSize});
 }
 const leads=await communicationMetrics(c,a,'new');
 if(leads)stats.push({module:'leads-overview',label:'New leads',value:leads.counts.total});
 return {stats};
}
