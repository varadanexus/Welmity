import {accountItems,departments,departmentHref,departmentItems,securityItems} from './command-navigation';
import {administrationItems} from './administration-navigation';
import {orgKeys} from '../../lib/admin/org-grants';
import {sections,title} from './org-model';
import routes from './access-route-inventory.json';
import {registeredIds,selfAccess} from '../../lib/admin/access-registry';
import {modules} from '../../lib/admin/modules';
import {operationContracts} from '../../lib/admin/operation-contract';
import {leadPageAccess} from './command-navigation';

export type Resource={workspace:string;group:string;label:string;route:string;keys:string[];status:string;operations?:string[]};
// Enumerate presentation metadata only. Never pass the catalog actor to a request or authorization function.
const catalogActor={display_name:'',role_name:'',is_owner:true,permissions:[],must_change_password:false,whatsapp_staff_read:true};
const planned=['Travel & Concierge','Referral Partner Management','Continuity of Care','Finance & Accounting','Legal & Compliance','Human Resources','Customer Support & Quality','Marketing & Business Development','Business Intelligence','Automation & Integration','Patient Portal Administration','Hospital Portal Administration','Referral Partner Portal Administration','Production readiness'];
export const resources:Resource[]=[];
for(const d of departments){
 const items=d.id==='administration'?administrationItems(catalogActor):departmentItems(catalogActor,d.id);
 resources.push({workspace:d.title,group:'Workspace',label:'Overview',route:departmentHref(d.id),keys:[],status:'Navigation · domain policy'});
 for(const p of d.pages){if(d.id==='administration'&&sections.some(s=>s.id===p))continue;if(!items.some(i=>i.id===p))items.push({id:p,label:modules.find(m=>m[0]===p)?.[1]??p,href:departmentHref(d.id)+'?page='+p,icon:'',group:'Workspace records'})}
 for(const i of items){const keys=registeredIds.filter(k=>k.split('.')[0]===i.id&&!(i.id==='cases'&&k.startsWith('cases.view_'))&&!(i.id==='cases'&&['cases.assign','cases.update'].includes(k)));
 if(Object.hasOwn(leadPageAccess,i.id)){keys.push('leads.'+leadPageAccess[i.id]);if(leadPageAccess[i.id]==='view_assigned')keys.push('leads.view_all');}
 resources.push({workspace:d.title,group:i.group,label:i.label,route:i.href,keys,status:i.planned?'Planned':keys.length?'Shared role grants':i.ownerOnly?'Owner / protected':'Domain policy · no independent grant'});}
}
for(const s of sections)for(const view of s.views)resources.push({workspace:'Administration',group:'Organization · '+s.name,label:title(view),route:departmentHref('administration')+'?page='+s.id+(view===s.views[0]?'':'&view='+view),keys:orgKeys(view),status:'Session-bound organization permissions'});
for(const i of [...accountItems,...securityItems])resources.push({workspace:'Personal account & security',group:i.group,label:i.label,route:i.href,keys:[],status:i.ownerOnly?'Owner / protected':'Session policy'});
resources.push({workspace:'Personal account & security',group:'My account',label:'My effective access',route:'/admin/account',keys:[selfAccess],status:'Own record only',operations:['POST /api/welmity-admin · own-access']});
for(const [prefix,label,workspace,page] of [['leads','Operational lead permissions','Leads','leads-overview'],['cases','Operational case permissions','Patient Operations','patient-cases'],['retention','Retention publication','Leads','leads-retention']])resources.push({workspace,group:'Operational policies',label,route:'/admin/workspaces/'+(prefix==='cases'?'patients':'leads')+'?page='+page,keys:registeredIds.filter(k=>k.startsWith(prefix+'.')&&!['cases.read','cases.write'].includes(k)),status:'Shared role grants'});
resources.push({workspace:'Page access',group:'Compatibility',label:'Use an explicit page allowlist (unchecked: legacy domain access)',route:'',keys:['pages.explicit'],status:'Restricts this role; does not grant API access'});
for(const id of registeredIds.filter(k=>k.startsWith('page:'))){const path=id.slice(5,-5);resources.push({workspace:'Page access',group:path.split('/')[0],label:path,route:'',keys:[id],status:'Requires explicit mode and existing domain authority'})}
resources.push({workspace:'WhatsApp',group:'Campaign operations',label:'Resource-scoped campaign runs',route:'/admin/account',keys:registeredIds.filter(k=>k.startsWith('campaign_ops.')),status:'Session-checked operation · campaign migration required'});
resources.push({workspace:'Administration',group:'Staff security',label:'Subordinate staff sessions and profile names',route:'',keys:['staff_sessions.revoke','staff_profile.rename'],status:'Fresh sign-in and strict target ceiling'});
resources.push({workspace:'Communications and configuration',group:'Read-only summaries',label:'Email preparation counts and AI routing status',route:'/admin/account',keys:['workspace_summary.mail_counts','workspace_summary.ai_config'],status:'Independent authenticated projections'});
for(const key of registeredIds.filter(k=>k.startsWith('document_ops.')))resources.push({workspace:'Document Management',group:'Delegated Drive and mailbox operations',label:key.slice(13).replaceAll('-',' '),route:'',keys:[key],status:'Additional restriction · folder and mailbox policy required'});
for(const key of new Set(operationContracts.map(c=>c.permission))){
 const matches=operationContracts.filter(c=>c.permission===key);
 resources.push({workspace:matches[0].workspace,group:'Operations',label:key.split('.')[1].replaceAll('_',' '),route:'/api/welmity-admin',keys:[key],status:'Current session and domain policy required',operations:matches.map(c=>[c.action,c.operation].filter(Boolean).join(' / '))});
}
for(const id of registeredIds.filter(k=>!resources.some(r=>r.keys.includes(k))))resources.push({workspace:'Existing role grants',group:'Compatibility',label:id,route:'',keys:[id],status:'Existing module policy'});
for(const r of routes)resources.push({workspace:r.kind==='api'?'API resources':r.url.startsWith('/admin')?'Staff routes':r.url.startsWith('/portals')?'Portal routes':'Website & other routes',group:r.kind==='api'?'HTTP handlers':'App Router',label:r.url,route:r.url,keys:[],status:'Inventory only · not a staff grant',operations:[...r.methods,...r.operations]});
for(const label of planned)resources.push({workspace:'EMS roadmap',group:'Future functionality',label,route:'',keys:[],status:'Planned'});