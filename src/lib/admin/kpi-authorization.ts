import {allowedPage} from './page-policy';
import {scopedRegister,emsAreas} from './ems-access';

export type KpiActor={is_owner:boolean;permissions:string[];must_change_password:boolean;qa_account?:boolean};

const special:Record<string,string>={
 users:'administration/users',roles:'administration/roles',audit:'governance/audit',
 'patient-cases':'patients/patient-cases','portal-accounts':'portals/portal-accounts'
};

export function kpiAuthorized(a:KpiActor,m:string){
 if(a.must_change_password||a.qa_account)return false;
 const page=scopedRegister(m)&&m!=='directory-business'?emsAreas[m]+'/'+m:
  Object.hasOwn(special,m)?special[m]:undefined;
 if(!page||!allowedPage(a,page))return false;
 if(a.is_owner)return true;
 if(m==='patient-cases')return a.permissions.some(p=>p==='cases.view_all'||p==='cases.view_assigned');
 return m!=='portal-accounts'&&a.permissions.includes(m+'.read');
}

export function authorizedKpiSources(a:KpiActor,sources:readonly string[]){
 return sources.filter(m=>kpiAuthorized(a,m));
}

// Only a directly readable source page can authorize a live lead metric.
export function leadScopeForMetric(a:KpiActor,kind:'new'|'calls'|'followups'){
 if(a.qa_account||a.must_change_password)return null;
 if(a.is_owner)return 'all';
 const has=(p:string)=>a.permissions.includes('leads.'+p);
 const page=(p:string)=>allowedPage(a,'leads/leads-'+p);
 if(!has('view_all')&&!has('view_assigned'))return null;
 if(kind==='followups')return has('followups')&&page('followups')?(has('view_all')?'all':'assigned'):null;
 if(kind==='calls'&&(!has('call')||!has('contact')))return null;
 if(kind==='new'&&(!page('overview')||!page('new')))return null;
 if(has('view_all')&&page(kind==='calls'?'all':'new'))return 'all';
 return page('mine')?'assigned':null;
}
