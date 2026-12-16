// Pure, permission-independent metrics from a single authorized register snapshot.
// Caller obtains rows from existing server-authorized GET endpoints, never from another department.
export type Row=Record<string,unknown>;
export type Metric={label:string;value:number;detail:string;attention?:boolean};
export type Breakdown={label:string;value:number};
export type Snapshot={module:string;label:string;sampleSize:number;metrics:Metric[];breakdown:Breakdown[];breakdownLabel:string};
const count=(rows:Row[],predicate:(r:Row)=>boolean)=>rows.filter(predicate).length;
const status=(r:Row,...values:string[])=>typeof r.status==='string'&&values.includes(r.status);
const m=(label:string,value:number,detail:string,attention=false):Metric=>({label,value,detail,attention});
const mix=(rows:Row[],key:string)=>{const counts=new Map<string,number>();for(const r of rows){const v=typeof r[key]==='string'&&r[key]?String(r[key]):'Unspecified';counts.set(v,(counts.get(v)??0)+1);}return [...counts].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).map(([label,value])=>({label:label.replaceAll('_',' '),value}));};
const verified=(r:Row)=>r.onboarding==='approved'&&r.verified_at!=null&&r.verified_version!=null&&r.verified_version===r.version;
const open=(r:Row)=>!status(r,'closed','completed','cancelled','declined','converted','archived');
// Date-only comparison follows the Indian operating timezone. API-derived expired/overdue flags retain server semantics.
export function summarizeRegister(module:string,label:string,rows:Row[],today:string):Snapshot{
 const n=rows.length;let metrics:Metric[]=[];let breakdown:Breakdown[]=[];let breakdownLabel='Status distribution';
 const active=rows.filter(r=>!status(r,'archived'));
 const due=(r:Row)=>typeof r.expires_on==='string'&&r.expires_on.slice(0,10)<today;
 const notStarted=(r:Row)=>typeof r.starts_on==='string'&&r.starts_on.slice(0,10)>today;
 const current=(r:Row)=>status(r,'active')&&!due(r)&&!notStarted(r);
 const total=(name:string)=>m(name,n,'Records in register snapshot');
 switch(module){
 case 'hospitals':case 'doctors':{
  const noun=module==='hospitals'?'Hospitals':'Doctors';
  metrics=[total('Registered '+noun.toLowerCase()),m('Current verified profiles',count(rows,verified),'Approved current record versions'),m('Published profiles',count(rows,r=>r.live===true),'Currently visible on public website'),m('Profiles awaiting verification',count(rows,r=>!verified(r)&&r.onboarding!=='suspended'),'Not verified on current version; excludes suspended',true)];
  breakdown=mix(rows,'onboarding');breakdownLabel='Onboarding stages';break;}
 case 'hospital-credentials':case 'doctor-credentials':case 'doctor-affiliations':{
  const noun=module==='doctor-affiliations'?'Affiliations':'Credentials';
  metrics=[total(noun+' recorded'),m('Confirmed '+noun.toLowerCase(),count(rows,r=>status(r,'confirmed')),'Confirmed status, irrespective of expiry'),m('Expiring within 30 days',count(rows,r=>status(r,'confirmed')&&r.expiring===true),'Confirmed records only',true),m('Expired confirmed records',count(rows,r=>status(r,'confirmed')&&r.expired===true),'Requires renewal or review',true)];
  breakdown=mix(rows,'status');break;}
 case 'hospital-commercial':case 'doctor-commercial':{
  metrics=[total('Commercial records'),m('Current active terms',count(rows,current),'Active and within effective dates'),m('Draft terms',count(rows,r=>status(r,'draft')),'Awaiting commercial finalization',true),m('Active terms past expiry',count(rows,r=>status(r,'active')&&(r.expired===true||due(r))),'Marked active but expired',true)];breakdown=mix(rows,'status');break;}
 case 'doctor-schedules':metrics=[total('Schedule records'),m('Active schedules',count(rows,r=>status(r,'active')),'Configured recurring schedules, not appointments'),m('Online schedules',count(rows,r=>status(r,'active')&&r.mode==='Online'),'Active online consultation schedules'),m('Draft schedules',count(rows,r=>status(r,'draft')),'Not active yet',true)];breakdown=mix(rows,'status');break;
 case 'treatments':metrics=[total('Treatment guides'),m('Published guides',count(rows,r=>r.published===true),'Visible public care guides'),m('Unpublished guides',count(rows,r=>r.published===false),'Not publicly visible',true),m('Treatment categories',new Set(rows.map(r=>r.category).filter(x=>typeof x==='string'&&x)).size,'Distinct recorded categories')];breakdown=mix(rows,'category');breakdownLabel='Treatment categories';break;
 case 'enquiries':case 'cases':case 'referrals':{
  const noun=module==='enquiries'?'enquiries':module==='cases'?'cases':'referrals';
  const completed=module==='enquiries'?'converted':module==='cases'?'completed':'accepted';
  const title=module==='enquiries'?'Converted enquiries':module==='cases'?'Completed cases':'Accepted referrals';
  metrics=[m('Total test '+noun,active.length,'Excluding archived synthetic records'),m('Open test '+noun,count(active,open),'Non-terminal workflow stages'),m(title,count(active,r=>status(r,completed)),'Current recorded stage'),m('Overdue follow-ups',count(active,r=>open(r)&&r.overdue===true),'Open records past follow-up date',true),m('Priority open records',count(active,r=>open(r)&&r.priority==='priority'),'Open records marked priority',true)];breakdown=mix(active,'status');break;}
 case 'treatment-pricing':case 'packages':{
  const noun=module==='packages'?'packages':'pricing records';metrics=[m('Non-archived '+noun,active.length,'Internal records only'),m('Current active '+noun,count(active,current),'Active and within validity dates'),m('Draft '+noun,count(active,r=>status(r,'draft')),'Not active',true),m('Active records past validity',count(active,r=>status(r,'active')&&(r.expired===true||due(r))),'Needs pricing review',true)];breakdown=mix(active,'status');break;}
 case 'cms':{
  const changed=(r:Row)=>typeof r.version==='number'&&r.version>0&&(r.published==null||JSON.stringify(r.draft)!==JSON.stringify(r.published));
  const pending=count(rows,changed),published=count(rows,r=>r.published!=null);metrics=[total('Editable content slots'),m('Published overrides',published,'Explicitly published CMS values; defaults may also be live'),m('Unpublished changes',pending,'Saved drafts not matching published overrides',true)];breakdown=[{label:'Saved changes pending publication',value:pending},{label:'No saved pending change',value:n-pending}];breakdownLabel='Editorial workflow';break;}
 case 'media':case 'seo':case 'settings':{
  const noun=module==='media'?'media entries':module==='seo'?'SEO proposals':'settings proposals';metrics=[m('Non-archived '+noun,active.length,'Register only'),m('Active '+noun,count(active,r=>status(r,'active')),'Register status, not deployment'),m('Draft '+noun,count(active,r=>status(r,'draft')),'Awaiting review',true)];breakdown=mix(rows,'status');break;}
 case 'portal-accounts':metrics=[total('Synthetic portal accounts'),m('Enabled test accounts',count(rows,r=>r.active===true),'Account enabled flag'),m('Disabled test accounts',count(rows,r=>r.active===false),'Account disabled flag')];breakdown=mix(rows,'kind');breakdownLabel='Test portal types';break;
 case 'users':metrics=[total('Administrator accounts'),m('Enabled accounts',count(rows,r=>r.active===true),'Enabled account flag'),m('Disabled accounts',count(rows,r=>r.active===false),'Disabled account flag'),m('Enabled accounts pending password change',count(rows,r=>r.active===true&&r.must_change_password===true),'Temporary-password action required',true),m('Enabled accounts with unverified email',count(rows,r=>r.active===true&&r.email_verified===false),'Email verification not completed',true)];breakdown=mix(rows,'role_name');breakdownLabel='Assigned roles';break;
 case 'roles':metrics=[total('Configured roles'),m('Protected owner roles',count(rows,r=>r.is_owner===true),'Owner roles'),m('Non-owner roles without permissions',count(rows,r=>r.is_owner===false&&Array.isArray(r.permissions)&&!r.permissions.length),'Review only if access is intended',true)];breakdown=[{label:'Owner roles',value:count(rows,r=>r.is_owner===true)},{label:'Non-owner roles',value:count(rows,r=>r.is_owner===false)}];breakdownLabel='Role types';break;
 case 'audit':metrics=[total('Recent audit entries'),m('Modules represented',new Set(rows.map(r=>r.module).filter(x=>typeof x==='string'&&x)).size,'Distinct modules in latest audit entries'),m('Action types recorded',new Set(rows.map(r=>r.action).filter(x=>typeof x==='string'&&x)).size,'Distinct event types in snapshot')];breakdown=mix(rows,'module');breakdownLabel='Audit activity by module';break;
 default:throw Error('Unknown KPI register');
 }
 return {module,label,sampleSize:n,metrics,breakdown,breakdownLabel};
}

export function securitySnapshot(rows:Row[]):Metric[]{
 const actions=rows.map(r=>typeof r.action==='string'?r.action:'');
 return [m('Recent security events',actions.length,'Latest 100 own-account events'),m('Successful sign-ins',actions.filter(a=>a==='login'||a.startsWith('login_otp_success_')||a.startsWith('mfa_login_success_')||a.startsWith('mfa_contact_login_')||a.startsWith('mfa_recovery_code_used_')).length,'Recorded successful authentication events'),m('Unrecognized browser sign-ins',actions.filter(a=>a==='device_unrecognized_login').length,'Recorded browser recognition events, not necessarily compromise'),m('Failed or exhausted checks',actions.filter(a=>a.endsWith('_invalid')||a.endsWith('_exhausted')).length,'Invalid checks and attempt limits; events, not unique sign-ins',true)];
}
