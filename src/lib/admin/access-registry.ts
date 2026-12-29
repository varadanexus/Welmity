import {communicationActions,communicationKeys,communicationPage,communicationDependencies,communicationGrants} from './communication-access';
import {documentGrants,documentExplicit,documentDependencies} from './document-operation-access';
import {operationDescriptions} from './delegated-operations';
import {reportGrants} from './report-access';
import {orgGrants,overviewReads} from './org-grants';
import {organizationPages} from './organization-pages';
import {departments,canRead,leadPageAccess} from '../../app/admin/command-navigation';
import {explicitPages,personalPages,pageGrant,summaryPages} from './page-policy';
import {permissions as legacy} from './modules';
import type {Catalog} from './authorization-engine';
import {deferredGrant} from './initial-release';
import {registerKeys,registerDependencies} from './ems-access';

// This is the writable vocabulary. A route, sidebar item or inventory label is never a grant.
const protectedIds = new Set(['users.write','roles.write','portal-accounts.read','portal-accounts.write']);
export const selfAccess = 'account.view_own_access';
export const registeredIds = [...new Set([...legacy,'workspace_summary.mail_counts','workspace_summary.ai_config','campaign_ops.view','campaign_ops.pause','campaign_ops.cancel','campaign_ops.reports','staff_sessions.revoke','staff_profile.rename','campaign_ops.draft_metadata',...documentGrants,...reportGrants,...orgGrants,selfAccess,explicitPages,...personalPages.map(pageGrant),...departments.flatMap(d=>d.pages.filter(id=>canRead({display_name:'',role_name:'',is_owner:false,document_read:true,whatsapp_staff_read:true,permissions:[...legacy,...reportGrants,...orgGrants],must_change_password:false},id)&&id!=='amity-leads'&&id!=='amity-live-enquiries').map(id=>pageGrant(d.id+'/'+id)))])];
export const exceptionIds = ['media.read','seo.read'];
registeredIds.push(...communicationGrants.filter(k=>!registeredIds.includes(k)));
registeredIds.push(...Object.values(summaryPages).map(pageGrant));
registeredIds.push(...Object.keys(operationDescriptions).filter(id=>!registeredIds.includes(id)));
registeredIds.push(...registerKeys.filter(id=>!registeredIds.includes(id)));
export const explicitCampaignActions=['launch','schedule','resume','release','configure'].map(op=>'whatsapp-campaigns.'+op);
export const assignableIds = registeredIds.filter(id=>!protectedIds.has(id)&&!deferredGrant(id));
export function ordinaryBusinessKey(k:string){
 if(k.startsWith('search-')||k.startsWith('page:search/'))return false;
 if(k.startsWith('translations.')||k==='page:website/translations.open')return false;
 if(k.startsWith('clinical-editorial.')||k==='page:website/clinical-editorial.open')return false;
 return assignableIds.includes(k)&&!/^(users\.|roles\.|amity_enterprise\.|page:administration\/(users|roles)\.|page:security)/.test(k)&&
  !['cases.update','email-accounts.assign','email-accounts.assign_shared','email-accounts.assignments','whatsapp-operations.resume','whatsapp-operations.increase_budget',
    'whatsapp-campaigns.launch','whatsapp-campaigns.schedule','whatsapp-campaigns.resume','whatsapp-campaigns.release','whatsapp-campaigns.configure'].includes(k);
}
// Navigation prerequisites are applied to reviewed edits only, never to a live session.
const actionPages=new Map<string,string>();
const pageReads=new Map<string,string>();
for(const p of organizationPages){
 const page=pageGrant('administration/'+p.id);
 for(const section of p.sections){
  const module=section==='chart'?'org_chart':section;
  for(const k of orgGrants)if(k.startsWith(module+'.'))actionPages.set(k,page);
 }
}
actionPages.set('org_overview.read',pageGrant('administration/org-profile'));
for(const d of departments)for(const id of d.pages){
 const page=pageGrant(d.id+'/'+id);
 if(!assignableIds.includes(page))continue;
 const read=id==='patient-cases'?'cases.view_assigned':id==='whatsapp-inbox'?'whatsapp-inbox.assigned':
  id.startsWith('leads-')?`leads.${leadPageAccess[id]}`:assignableIds.includes(id+'.view')?id+'.view':id+'.read';
 if(assignableIds.includes(read))pageReads.set(page,read);
 if(!id.startsWith('leads-'))for(const k of assignableIds)if(k.startsWith(id+'.'))actionPages.set(k,page);
}
for(const k of communicationKeys)actionPages.set(k,pageGrant(communicationPage(communicationActions[k][0])));
for(const k of ['view_all','view_assigned','assign','update','stage','close','review','history_assignments'])actionPages.set('cases.'+k,pageGrant('patients/patient-cases'));
for(const [action,page] of Object.entries({view_assigned:'mine',view_all:'all',followups:'followups',reports:'reports',audit:'activity',assign:'assignments',settings:'settings',create:'all'}))actionPages.set('leads.'+action,pageGrant('leads/leads-'+page));
actionPages.set('directory_projection.business_labels',pageGrant('contact-directory/directory-business'));
actionPages.set('leads.reassign',pageGrant('leads/leads-assignments'));
for(const k of documentGrants)if(k!==documentExplicit)actionPages.set(k,pageGrant('document-management/documents-registry'));
actionPages.set('workspace_summary.mail_counts',pageGrant(summaryPages.email));
actionPages.set('workspace_summary.ai_config',pageGrant(summaryPages['amity-ai']));
actionPages.set(selfAccess,pageGrant('account'));
export function pageDefault(id:string,grants:ReadonlySet<string>){
 if(id==='page:leads/leads-all.open'&&!grants.has('leads.view_all'))return 'leads.view_all';
 if([...grants].some(k=>actionPages.get(k)===id))return;
 const read=pageReads.get(id);
 if(read?.endsWith('.view_assigned')&&grants.has(read.replace('.view_assigned','.view_all')))return;
 return read;
}
export function roleDependencies(id:string,grants:ReadonlySet<string>){
 const needed=[...prerequisites(id)];
 const page=actionPages.get(id);
 const sharedScope=(id==='leads.view_all'||id==='leads.view_assigned')&&[...grants].some(k=>pageReads.get(k)===id||id==='leads.view_all'&&pageReads.get(k)==='leads.view_assigned');
 if(grants.has(explicitPages)&&id==='leads.call'&&!(grants.has('leads.view_all')&&grants.has(pageGrant('leads/leads-all'))))needed.push(pageGrant('leads/leads-mine'));
 if(grants.has(explicitPages)&&page&&!sharedScope&&assignableIds.includes(page))needed.push(page);
 if(id.startsWith('whatsapp-inbox.')&&!['whatsapp-inbox.all','whatsapp-inbox.assigned'].includes(id)&&!grants.has('whatsapp-inbox.all'))needed.push('whatsapp-inbox.assigned');
 if(id.startsWith('leads.')&&!['leads.view_all','leads.view_assigned','leads.create'].includes(id)&&!grants.has('leads.view_all'))needed.push('leads.view_assigned');
 if(['cases.assign','cases.update','cases.stage','cases.close','cases.review','cases.history_assignments'].includes(id)&&!grants.has('cases.view_all'))needed.push('cases.view_assigned');
 return [...new Set(needed)];
}
export const authorizationCatalog:Catalog={registered:id=>registeredIds.includes(id),protected:id=>protectedIds.has(id),requires:id=>prerequisites(id)};
export function prerequisites(id:string){
 if(id.startsWith('search-')&&!id.endsWith('.read'))return [id.split('.')[0]+'.read',...(['search-pages.bulk','search-keywords.import','search-backlinks.bulk','search-backlinks.import'].includes(id)?[id.split('.')[0]+'.write']:[])];
 if(id.startsWith('translations.')&&id!=='translations.read')return ['translations.read',...(id==='translations.approve'?['translations.review']:[])];
 if(id.startsWith('clinical-editorial.')&&id!=='clinical-editorial.read')return ['clinical-editorial.read',...(id==='clinical-editorial.approve'?['clinical-editorial.review']:[])];
 const register=registerDependencies(id);if(register)return register;
 if(id==='amity-knowledge.lookup')return ['amity-knowledge.read'];
 if(id==='leads.create')return [];
 if(id==='leads.call')return ['leads.contact'];
 const communication=communicationDependencies(id);if(communication.length)return communication;
 if(id.startsWith('staff_duty.'))return ['users.read',...(['staff_duty.create_role','staff_duty.duplicate','staff_duty.impact','staff_duty.edit_role','staff_duty.archive','staff_duty.restore'].includes(id)?['roles.read']:[])];
 if(id.startsWith('staff_admin.'))return ['users.read',...(id==='staff_admin.role_edit'?['roles.read']:[])];
 if(id==='staff_sessions.revoke'||id==='staff_profile.rename')return ['users.read'];
 if(id.startsWith('campaign_ops.')&&id!=='campaign_ops.view')return ['campaign_ops.view'];
 if(id.startsWith('document_ops.')&&id!==documentExplicit)return documentDependencies(id);
 if(id==='org_overview.read')return overviewReads;
 if(id.startsWith('org_')&&!id.endsWith('.read'))return [id.split('.')[0]+'.read'];
 const [resource,action]=id.split('.');
 if(['users','roles','amity-engagement','amity-personality','directory-business'].includes(resource)&&action!=='read')return [resource+'.read',...(resource==='directory-business'&&action==='erase'?['directory-business.write']:[])];
 return (action==='write'?['read']:['verify','publish'].includes(action)?['read','write']:[])
  .map(a=>`${resource}.${a}`).filter(p=>registeredIds.includes(p));
}
export function ownAccessAllowed(actor:{is_owner:boolean;qa_account?:boolean;must_change_password:boolean;permissions:string[]}){
 return !actor.qa_account&&!actor.must_change_password&&(actor.is_owner||actor.permissions.includes(selfAccess));
}