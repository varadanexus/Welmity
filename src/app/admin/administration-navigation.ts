import {organizationPages} from '../../lib/admin/organization-pages';
import {allowedPage} from '../../lib/admin/page-policy';
import {canRead, departmentHref, moduleHref, securityItems, type CommandActor, type NavItem} from './command-navigation';

// Navigation only. Never use these entries to authorize an API operation.
export function administrationItems(a:CommandActor):NavItem[] {
  if(a.must_change_password)return [];
  const security=securityItems.filter(i=>(!i.securityCheck||a.securityPages?.includes(i.href.slice(7)))&&(!i.ownerOnly||a.is_owner)&&allowedPage(a,i.href.slice(7))).map(i=>({...i,group:'Security & Governance',icon:i.id==='security-overview'?'security':i.id==='security-activity'?'audit':i.id==='mfa'?'MFA & Authentication':i.label,detail:(i.ownerOnly?'Owner policy':'Personal security')+(i.probe?' · eligibility required':'')}));
  if(a.qa_account || !(canRead(a,'users') || canRead(a,'roles') || organizationPages.some(p=>canRead(a,p.id)))) return a.qa_account?[]:security;
  const base=departmentHref('administration');
  const items:NavItem[]=[];
  let group='General';
  function add(id:string,label:string,icon:string,href:string,detail?:string){items.push({id,label,icon,href,group,detail});}
  function planned(id:string,label:string,icon:string){items.push({id,label,icon,href:'',group,detail:'Planned',planned:true});}
  function domain(id:string,label:string,icon:string,page:string,detail?:string){if(canRead(a,page))add(id,label,icon,moduleHref(page),detail);}
  add('overview','Overview','overview',base);
  const firstOrg=organizationPages.find(page=>canRead(a,page.id));
  if(firstOrg)add('org','Organization Structure','affiliations',moduleHref(firstOrg.id));
  domain('users','User Management','users','users');
  domain('roles','Roles & Permissions','roles','roles');
  const masters=['hospitals','doctors','treatments','treatment-pricing'].filter(p=>canRead(a,p));
  if(masters.length)add('masters','Master Data','packages',base+'#administration-masters','Domain registers');
  group='Operations';
  planned('approvals','Approval Centre','credentials');
  domain('workflow','Workflow Management','leads-pipeline','leads-pipeline','Leads pipeline');
  domain('tasks','Task Management','schedules','leads-followups','Lead follow-ups');
  planned('notification-centre','Notification Centre','alerts');
  planned('sop','SOP Management','documents');
  group='Security & Governance';
  items.push(...security);
  planned('access-management','Access Management','authenticator');
  domain('data-governance','Data Governance','governance','leads-retention','Case retention');
  domain('audit','Audit Centre','audit','audit');
  group='System Management';
  domain('portal-admin','Portal Administration','portals','portal-accounts','Test accounts only');
  if(a.is_owner)add('integrations','Integrations','affiliations',base+'#administration-integrations','Configuration summary');
  domain('configuration','System Configuration','settings','settings','Settings register');
  domain('infrastructure','Infrastructure','devices','documents-settings','Drive storage');
  domain('budgets','Usage & Budgets','finance','whatsapp-operations','WhatsApp controls');
  domain('health','System Health','analytics','amity-performance','AMITY performance');
  if((a.is_owner||a.permissions.includes('leads.export'))&&canRead(a,'leads-all'))domain('transfer','Import & Export','wa-download','leads-all','Lead export · import planned');
  else if(a.is_owner||a.permissions.includes('leads.export'))domain('transfer','Import & Export','wa-download','leads-activity','Activity export · import planned');
  return items;
}