import {assignedInboxAccess,staffCommunicationPage} from '../../lib/admin/communication-access';
import {canReadReport} from '../../lib/admin/report-access';
import {allowedPage,summaryPages} from '../../lib/admin/page-policy';
import {orgAllows} from '../../lib/admin/org-grants';
import {organizationPages} from '../../lib/admin/organization-pages';
import {modules} from '../../lib/admin/modules';
import {documentPages,documentPage,canAccessDocuments} from '../../lib/admin/document-pages';
import {emailPages,emailPage,canAccessEmailPage} from '../../lib/admin/email-workspace';
import {directoryPages,directoryPage,canAccessDirectory,canBrowseBusinessLabels} from '../../lib/admin/contact-directory';
import {communicationWorkspaces,isCommunicationWorkspace} from '../../lib/admin/communications-foundation';
import {whatsappPages,whatsappPage,canAccessWhatsAppPage} from '../../lib/admin/whatsapp-pages';
export type CommandActor={ownerCard?:import('./owner-profile').OwnerCard;removalPages?:string[];securityPages?:string[];managedSession?:boolean;id?:string;email?:string;display_name:string;role_name:string;is_owner:boolean;permissions:string[];must_change_password:boolean;document_read?:boolean;whatsapp_staff_read?:boolean;qa_account?:boolean};
export type Department={id:string;title:string;category:string;icon:string;description:string;pages:readonly string[]};
export const doctorPortalGroup='06 — Portal & Communications';
export const doctorPortalPages:Record<string,string>={
 'doctor-connect':'Doctor Connect','doctor-users':'Portal User Management','doctor-requests':'Applications & Requests','doctor-communications':'Communications'
};
export const partnerPages:Record<string,string>={
 'partner-connect':'Partner Connect','partner-users':'Portal User Management','partner-requests':'Applications & Requests','partner-communications':'Communications'
};
const hospitalSections:[string,string[]][]=[
 ['01 · Acquisition & Onboarding',['hospital-outreach','hospitals']],
 ['02 · Verification & Compliance',['hospital-credentials']],
 ['03 · Partnerships & Commercial',['hospital-partnerships','hospital-commercial']],
 ['04 · Agreements & Documents',['hospital-agreements','hospital-documents']],
 ['05 · Portal & Communications',Object.keys(partnerPages)],
 ['06 · Publication & Intelligence',[]]
];
export const departments:readonly Department[]=[
 {id:'hospitals',title:'Hospital Management',category:'Healthcare network',icon:'HM',description:'Executive overview, registration, branches, clinical infrastructure, licences and commercial records.',pages:hospitalSections.flatMap(([,pages])=>pages)},
 {id:'doctors',title:'Doctor Management',category:'Healthcare network',icon:'DM',description:'Specialists, credentials, affiliations, schedules and terms.',pages:['doctors','doctor-credentials','doctor-expertise','doctor-affiliations','doctor-schedules','doctor-commercial',...Object.keys(doctorPortalPages)]},
 {id:'treatments',title:'Treatment Management',category:'Healthcare network',icon:'TM',description:'Treatment catalogue and published care pathways.',pages:['treatments']},
  {id:'leads',title:'Leads',category:'Patient & business operations',icon:'leads',description:'Review enquiries, assign responsibility and manage follow-ups.',pages:['leads-overview','leads-all','leads-patients','leads-hospitals','leads-referrals','leads-concierge','leads-others','leads-new','leads-mine','leads-followups','leads-pipeline','leads-closed','leads-assignments','leads-reports','leads-retention','leads-activity','leads-settings']},
 {id:'patients',title:'Patient Operations',category:'Patient & business operations',icon:'PO',description:'Patient coordination and separate test registers.',pages:['enquiries','cases','patient-cases']},
 {id:'referrals',title:'Referral Management',category:'Patient & business operations',icon:'RM',description:'Synthetic referral register and status tracking.',pages:['referrals']},
 {id:'pricing',title:'Pricing & Packages',category:'Patient & business operations',icon:'PP',description:'Treatment estimates, hospital costing and service packages.',pages:['treatment-pricing','packages']},
 {id:'amity-ai',title:'AMITY AI Command Centre',category:'Digital experience',icon:'AI',description:'Owner-only AI provider controls, live knowledge coverage and usage.',pages:['amity-control','amity-personality','amity-sandbox','amity-knowledge','amity-languages','amity-engagement','amity-analytics','amity-conversion','amity-enterprise','amity-performance','amity-safety']},
 {id:'search',title:'Search & SEO',category:'Digital experience',icon:'analytics',description:'Public discovery, editorial opportunities and technical health.',pages:['search-overview',...modules.filter(m=>m[0].startsWith('search-')&&m[0]!=='search-overview').map(m=>m[0])]},
 {id:'website',title:'Website Management',category:'Digital experience',icon:'WM',description:'Public website content, clinical editorial, media and SEO.',pages:['cms','clinical-editorial','translations','media','seo']},
 {id:'portals',title:'Portal Management',category:'Digital experience',icon:'PM',description:'Owner-managed synthetic portal accounts.',pages:['portal-accounts']},
 ...communicationWorkspaces.map(w=>({id:w.id,title:w.title,category:'Communications',icon:w.icon,description:w.description,pages:w.id==='email'?emailPages.map(p=>p.id):w.id==='contact-directory'?directoryPages.map(p=>p.id):w.id==='whatsapp'?whatsappPages.map(p=>p.id):[]})),
 {id:'whatsapp-assigned',title:'Assigned WhatsApp Inbox',category:'Communications',icon:'whatsapp',description:'Read-only access to your assigned, consented conversations.',pages:['whatsapp-assigned-read']},
 {id:'administration',title:'Administration',category:'Administration & governance',icon:'AD',description:'Administrator accounts, roles and permission management.',pages:['users','roles',...organizationPages.map(p=>p.id)]},
 {id:'security',title:'Security Centre',category:'Administration & governance',icon:'SC',description:'Account protection, sessions, policies and security alerts.',pages:[]},
 {id:'document-management',title:'Document Management',category:'Administration & governance',icon:'documents',description:'Google Shared Drive connectivity, departmental mapping and storage readiness.',pages:documentPages.map(p=>p.id)},
 {id:'governance',title:'System Governance',category:'Administration & governance',icon:'SG',description:'Audit history and administrative settings register.',pages:['audit','settings']},
];
export type NavItem={id:string;label:string;href:string;icon:string;group:string;probe?:string;securityCheck?:boolean;ownerOnly?:boolean;detail?:string;planned?:boolean};
const canOpenDelegatedDocuments=(actor:CommandActor)=>actor.document_read===true&&!actor.is_owner&&!actor.must_change_password&&!actor.qa_account&&allowedPage(actor,'document-management/documents-registry');
export const canOpenAssignedWhatsApp=(actor:CommandActor)=>actor.whatsapp_staff_read===true&&assignedInboxAccess(actor);
export const leadPageAccess:Record<string,string|undefined>={'leads-overview':'view_assigned','leads-all':'view_all','leads-patients':'view_all','leads-hospitals':'view_all','leads-referrals':'view_all','leads-concierge':'view_all','leads-others':'view_all','leads-new':'view_all','leads-mine':'view_assigned','leads-followups':'view_assigned','leads-pipeline':'view_assigned','leads-closed':'view_assigned','leads-assignments':'assign','leads-reports':'reports','leads-retention':'settings','leads-activity':'audit','leads-settings':'settings'};
export const canRead=(actor:CommandActor,id:string)=>{
 if(Object.hasOwn(partnerPages,id)||Object.hasOwn(doctorPortalPages,id))return actor.is_owner&&!actor.qa_account&&!actor.must_change_password;
 const space=departments.find(d=>d.pages.includes(id));
 if(space&&!allowedPage(actor,space.id+'/'+id))return false;
 if(id==='directory-business'&&canBrowseBusinessLabels(actor))return true;
 if(actor.must_change_password||!departments.some(d=>d.pages.includes(id))&&!modules.some(m=>m[0]===id))return false;
 if(!actor.is_owner&&(emailPage(id)||whatsappPage(id)))return staffCommunicationPage(actor,id);
 if(id.startsWith('leads-')&&!Object.hasOwn(leadPageAccess,id))return false;
 if(canReadReport(actor,id))return true;
 const organization=organizationPages.find(p=>p.id===id);if(organization)return organization.sections.some(t=>orgAllows(actor,t.replace(/^org_/,'')))||(id==='org-profile'&&orgAllows(actor,'overview'));
 if(!actor.is_owner&&!actor.qa_account&&id==='patient-cases')return actor.permissions.some(p=>p==='cases.view_all'||p==='cases.view_assigned');
 if(!actor.is_owner&&!actor.qa_account&&id.startsWith('leads-')&&(id==='leads-retention'||!actor.permissions.some(p=>p==='leads.view_all'||p==='leads.view_assigned')))return false;
 if(actor.qa_account===true){
  if(actor.must_change_password||actor.is_owner)return false;
  if(id==='patient-cases')return actor.permissions.some(p=>p==='cases.view_all'||p==='cases.view_assigned');
  if(!Object.hasOwn(leadPageAccess,id))return false;
  const grant=leadPageAccess[id];
  return actor.permissions.includes(`leads.${grant}`)||(grant==='view_assigned'&&actor.permissions.includes('leads.view_all'));
 }
 if(id==='leads-assignments'&&actor.permissions.includes('leads.reassign'))return true;
  return id.startsWith('leads-')?(!actor.must_change_password&&(actor.is_owner||actor.permissions.includes(`leads.${leadPageAccess[id]??'view_assigned'}`)||leadPageAccess[id]==='view_assigned'&&actor.permissions.includes('leads.view_all'))): (id==='leads'||id==='patient-cases')?actor.is_owner&&!actor.must_change_password:id==='whatsapp-assigned-read'?canOpenAssignedWhatsApp(actor):whatsappPage(id)?canAccessWhatsAppPage(actor,id):documentPage(id)?(canAccessDocuments(actor)||id==='documents-registry'&&canOpenDelegatedDocuments(actor)):emailPage(id)?canAccessEmailPage(actor,id):directoryPage(id)?canAccessDirectory(actor,directoryPage(id)!.scope):(!['portal-accounts','amity-control','amity-personality','amity-sandbox','amity-knowledge','amity-languages','amity-engagement','amity-analytics','amity-conversion','amity-enterprise','amity-performance','amity-safety'].includes(id)||actor.is_owner)&&(actor.is_owner||actor.permissions.includes(id+'.read'));
};
export const departmentFor=(id:string)=>departments.find(d=>d.pages.includes(id));
export function departmentHref(id:string){return id==='whatsapp-assigned'?'/admin/whatsapp-assigned':id==='security'?'/admin/security':'/admin/workspaces/'+id;}
export function moduleHref(id:string){if(id==='amity-leads')return '/admin/workspaces/leads?page=leads-all';if(id==='whatsapp-assigned-read')return '/admin/whatsapp-assigned';const d=departmentFor(id);return d?departmentHref(d.id)+'?page='+encodeURIComponent(id):'/admin';}
export function canOpenDepartment(actor:CommandActor,d:Department){
 if(!actor.is_owner&&!actor.qa_account&&(d.id==='call-management'||d.id==='follow-up-centre')){
  return d.id==='call-management'?actor.permissions.includes('leads.call')&&actor.permissions.includes('leads.contact')&&(canRead(actor,'leads-all')||canRead(actor,'leads-mine')):actor.permissions.includes('leads.followups')&&canRead(actor,'leads-followups');
 }
 if(actor.qa_account===true)return (d.id==='leads'||d.id==='patients')&&d.pages.some(p=>canRead(actor,p));
 if(!actor.must_change_password&&((d.id==='email'&&allowedPage(actor,summaryPages.email)&&actor.permissions.includes('workspace_summary.mail_counts'))||(d.id==='amity-ai'&&allowedPage(actor,summaryPages['amity-ai'])&&actor.permissions.some(k=>k==='workspace_summary.ai_config'||k==='amity_enterprise.pause'))))return true;
 if((d.id==='whatsapp'||d.id==='email')&&!actor.is_owner)return d.pages.some(p=>canRead(actor,p));
 return d.id==='whatsapp-assigned'?canOpenAssignedWhatsApp(actor):d.id==='document-management'?canAccessDocuments(actor)||canOpenDelegatedDocuments(actor):d.id==='contact-directory'?(canAccessDirectory(actor,'overview')||canBrowseBusinessLabels(actor)):isCommunicationWorkspace(d.id)?actor.is_owner&&!actor.must_change_password:d.id==='security'||d.pages.some(p=>canRead(actor,p));
}
export function visibleDepartments(actor:CommandActor){return departments.filter(d=>canOpenDepartment(actor,d)&&(d.id!=='whatsapp-assigned'||!canRead(actor,'whatsapp-inbox')));}
export function departmentItems(actor:CommandActor,id:string):NavItem[]{if(id==='whatsapp-assigned')return canOpenAssignedWhatsApp(actor)?[{id:'whatsapp-assigned-read',label:'Assigned conversations',href:'/admin/whatsapp-assigned',icon:'whatsapp',group:'WhatsApp'}]:[];if(id==='whatsapp')return whatsappPages.filter(p=>canRead(actor,p.id)).map(p=>({id:p.id,label:p.label,href:moduleHref(p.id),icon:p.icon,group:p.group,ownerOnly:!canRead(actor,p.id)}));if(id==='document-management')return documentPages.filter(p=>canRead(actor,p.id)).map(p=>({id:p.id,label:p.title,href:moduleHref(p.id),icon:p.icon,group:'Document storage',ownerOnly:p.id!=='documents-registry'}));if(id==='email')return emailPages.filter(p=>canRead(actor,p.id)).map(p=>({id:p.id,label:p.title,href:moduleHref(p.id),icon:p.icon,group:p.group,ownerOnly:!canRead(actor,p.id)}));if(id==='contact-directory')return directoryPages.filter(p=>canRead(actor,p.id)).map(p=>({id:p.id,label:p.title,href:moduleHref(p.id),icon:p.icon,group:'Directory records',ownerOnly:['enquiry','hospital','doctor','staff'].includes(p.scope)}));const d=departments.find(d=>d.id===id);if(!d)return [];const leadGroups:Record<string,string>={ 'leads-overview':'Home','leads-all':'Lead Management','leads-patients':'Lead Management','leads-hospitals':'Lead Management','leads-referrals':'Lead Management','leads-concierge':'Lead Management','leads-others':'Lead Management','leads-new':'Lead Management','leads-mine':'Lead Management','leads-followups':'Lead Management','leads-pipeline':'Lead Management','leads-closed':'Lead Management','leads-assignments':'Team Management','leads-reports':'Team Management','leads-retention':'Administration','leads-activity':'Administration','leads-settings':'Administration'};return d.pages.filter(p=>canRead(actor,p)).flatMap<NavItem>(p=>{const org=organizationPages.find(x=>x.id===p);if(org)return [{id:p,label:org.label,href:moduleHref(p),icon:'departments',group:'Organization Structure',ownerOnly:false}];if(id==='search')return [{id:p,label:modules.find(m=>m[0]===p)![1],href:moduleHref(p),icon:'analytics',group:['search-performance','search-backlinks','search-competitors','search-overview','search-pages','search-keywords','search-content'].includes(p)?'Strategy':['search-settings','search-redirects'].includes(p)?'Governance':'Discovery'}];if(Object.hasOwn(doctorPortalPages,p))return [{id:p,label:doctorPortalPages[p],href:moduleHref(p),icon:p==='doctor-users'?'users':p==='doctor-communications'?'email':p==='doctor-requests'?'documents':'doctors',group:doctorPortalGroup,ownerOnly:true}];if(Object.hasOwn(partnerPages,p))return [{id:p,label:partnerPages[p],href:moduleHref(p),icon:p==='partner-users'?'users':p==='partner-communications'?'email':p==='partner-requests'?'documents':'hospitals',group:hospitalSections[4][0],ownerOnly:true}];if(id==='hospitals')return [{id:p,label:modules.find(m=>m[0]===p)![1],href:moduleHref(p),icon:p,group:hospitalSections.find(([,pages])=>pages.includes(p))![0]}];const item=emailPage(p);return [{id:p,label:p==='translations'?'Translations':p==='clinical-editorial'?'Clinical Editorial':item?.title??p,href:moduleHref(p),icon:p==='clinical-editorial'?'cms':item?.icon??'◇',group:item?.group??leadGroups[p]??d.title,ownerOnly:false}];});}
export function workspaceItems(actor:CommandActor,id:string){
 const items=departmentItems(actor,id);
 if(id==='hospitals'&&canRead(actor,'hospitals'))items.push({id:'hospital-reports',label:'Reports & Analytics',href:moduleHref('hospitals')+'&view=reports',icon:'analytics',group:hospitalSections[5][0]});
 return items;
}
export const securityItems:readonly NavItem[]=[
 {id:'security-overview',label:'Security Overview',href:'/admin/security',icon:'security',group:'Overview'},
 {id:'security-activity',label:'Security Activity',href:'/admin/security/activity',icon:'audit',group:'Overview'},
 {id:'mfa',label:'MFA settings',href:'/admin/security/mfa',icon:'◇',group:'Authentication',securityCheck:true},
 {id:'authenticator',label:'Authenticator setup',href:'/admin/security/authenticator',icon:'▦',group:'Authentication',securityCheck:true},
 {id:'recovery-codes',label:'Recovery codes',href:'/admin/security/mfa/recovery-codes',icon:'▤',group:'Authentication',securityCheck:true},
 {id:'sessions',label:'Active sessions',href:'/admin/security/sessions',icon:'◷',group:'Session management',securityCheck:true},
 {id:'devices',label:'Recognized devices',href:'/admin/security/devices',icon:'▣',group:'Session management',securityCheck:true},
 {id:'role-policies',label:'Role-based MFA policies',href:'/admin/security/role-policies',icon:'⊞',group:'Owner policies',securityCheck:true,ownerOnly:true},
 {id:'session-policies',label:'Session duration policies',href:'/admin/security/session-policies',icon:'◷',group:'Owner policies',securityCheck:true,ownerOnly:true},
 {id:'alerts',label:'Security notifications',href:'/admin/security/alerts',icon:'✉',group:'Notifications',securityCheck:true},
 {id:'alert-policy',label:'Notification policy simulator',href:'/admin/security/alert-policy',icon:'▤',group:'Notifications',securityCheck:true},
 {id:'auto-alerts',label:'Automatic security alerts',href:'/admin/security/auto-alerts',icon:'↗',group:'Notifications',securityCheck:true},
];
export const accountItems:readonly NavItem[]=[
 {id:'account',label:'Account information',href:'/admin/account',icon:'◈',group:'My account'},
 {id:'password',label:'Change password',href:'/admin?password=1',icon:'◇',group:'My account'},
 {id:'email-verification',label:'Email verification',href:'/admin/email-verification',icon:'✉',group:'Verification',probe:'/api/welmity-admin-email'},
 {id:'mobile-verification',label:'Mobile verification',href:'/admin/mobile-verification',icon:'▣',group:'Verification',probe:'/api/welmity-admin-mobile'},
 {id:'security',label:'Personal security',href:'/admin/security',icon:'◇',group:'My account'},
];
