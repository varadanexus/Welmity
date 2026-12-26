import {communicationDependencies,communicationGrants} from './communication-access';
import {documentGrants,documentExplicit} from './document-operation-access';
import {operationDescriptions} from './delegated-operations';
import {reportGrants} from './report-access';
import {orgGrants,overviewReads} from './org-grants';
import {departments,canRead} from '../../app/admin/command-navigation';
import {explicitPages,personalPages,pageGrant,summaryPages} from './page-policy';
import {permissions as legacy} from './modules';
import type {Catalog} from './authorization-engine';
import {deferredGrant} from './initial-release';

// This is the writable vocabulary. A route, sidebar item or inventory label is never a grant.
const protectedIds = new Set(['users.write','roles.write','portal-accounts.read','portal-accounts.write']);
export const selfAccess = 'account.view_own_access';
export const registeredIds = [...new Set([...legacy,'workspace_summary.mail_counts','workspace_summary.ai_config','campaign_ops.view','campaign_ops.pause','campaign_ops.cancel','campaign_ops.reports','staff_sessions.revoke','staff_profile.rename','campaign_ops.draft_metadata',...documentGrants,...reportGrants,...orgGrants,selfAccess,explicitPages,...personalPages.map(pageGrant),...departments.flatMap(d=>d.pages.filter(id=>canRead({display_name:'',role_name:'',is_owner:false,document_read:true,whatsapp_staff_read:true,permissions:[...legacy,...reportGrants,...orgGrants],must_change_password:false},id)&&id!=='amity-leads'&&id!=='amity-live-enquiries').map(id=>pageGrant(d.id+'/'+id)))])];
export const exceptionIds = ['media.read','seo.read'];
registeredIds.push(...communicationGrants.filter(k=>!registeredIds.includes(k)));
registeredIds.push(...Object.values(summaryPages).map(pageGrant));
registeredIds.push(...Object.keys(operationDescriptions).filter(id=>!registeredIds.includes(id)));
export const assignableIds = registeredIds.filter(id=>!protectedIds.has(id)&&!deferredGrant(id));
export const authorizationCatalog:Catalog={registered:id=>registeredIds.includes(id),protected:id=>protectedIds.has(id),requires:id=>prerequisites(id)};
export function prerequisites(id:string){
 if(id==='leads.create')return ['leads.view_all','leads.contact'];
 if(id==='amity-knowledge.lookup')return ['amity-knowledge.read'];
 if(id==='leads.call')return ['leads.contact'];
 if(id==='leads.archive')return ['leads.update'];
 if(id==='leads.bulk_assign'||id==='leads.reassign')return ['leads.assign'];
 const communication=communicationDependencies(id);if(communication.length)return communication;
 if(id.startsWith('staff_duty.'))return ['users.read',...(['staff_duty.create_role','staff_duty.duplicate','staff_duty.impact','staff_duty.edit_role','staff_duty.archive','staff_duty.restore'].includes(id)?['roles.read']:[])];
 if(id.startsWith('staff_admin.'))return ['users.read',...(id==='staff_admin.role_edit'?['roles.read']:[])];
 if(id==='staff_sessions.revoke'||id==='staff_profile.rename')return ['users.read'];
 if(id.startsWith('campaign_ops.')&&id!=='campaign_ops.view')return ['campaign_ops.view'];
 if(id.startsWith('document_ops.')&&id!==documentExplicit)return [documentExplicit];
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