import type {Section} from '@/components/portal/shell';
import {sections} from '@/lib/institution';
export type Row=Record<string,any>;
export function statusLabel(value:unknown){
 const text=String(value??'').trim();
 switch(text.toLowerCase()){
  case '':case 'unknown':case 'unavailable':return 'Not yet confirmed';
  case 'submitted':return 'Sent for review';
  case 'unreleased':return 'Not published';
  case 'correction':return 'Changes requested';
  default:return text.replaceAll('_',' ').replace(/^./,c=>c.toUpperCase());
 }
}
// Entries map to the service page, not to independent copies of portal data.
const registry:[string,string,[string,string,string?,string?][]][]=[
 ['Overview','grid',[
  ['dashboard','Executive Dashboard'],['actions','Action Centre','dashboard'],['notifications','Notifications','dashboard']]],
 ['Hospital Management','hospital',[
  ['profile','Hospital Profile'],['legal','Legal Entities & Ownership','groups'],['groups','Groups & Branches'],['clinical','Departments & Specialties'],['capacity','Infrastructure & Facilities'],['international','International Patient Services'],['representatives','Contacts & Representatives','profile'],['credentials','Accreditations & Licences'],['files','Photos & Documents'],['preview','Public Profile Preview']]],
 ['Doctor Management','doctor',[
  ['doctors','Doctor Register'],['invite','Invite Doctors','doctors'],['affiliations','Doctor Affiliations','doctors'],['schedules','Consultation Schedules','doctors']]],
 ['Patient Services','heart',[
  ['referrals','Patient Referrals','','Patient operations'],['opinions','Medical Opinions','','Patient operations'],['quotes','Treatment Quotations','','Pricing & patient operations'],['appointments','Appointments','','Patient operations'],['admissions','Admissions','','Patient operations'],['discharge','Discharge Management','','Patient operations'],['follow','Follow-up & Continuity of Care','','Continuity of care']]],
 ['Partnership & Commercial','file',[
  ['partnership','Partnership Overview','dashboard'],['contracts','Agreements & MoUs'],['terms','Commercial Terms','contracts'],['packages','Treatment Packages','','Packages & pricing'],['pricing','Pricing & Tariffs','','Packages & pricing']]],
 ['Finance & Settlements','bank',[
  ['invoices','Invoices','','Finance'],['payments','Payment Records','','Finance'],['settlements','Financial Settlements','','Finance'],['statements','Statements & Reconciliation','','Finance']]],
 ['Communications','chat',[
  ['messages','Secure Messaging','','Portal messaging'],['manager','Relationship Manager','contact'],['contact','Requests & Support'],['history','Communication History','contact']]],
 ['Reports & Analytics','chart',[
  ['analytics','Referral Analytics','','Referral reporting'],['conversion','Patient Conversion','','Patient operations'],['reports','Operational Performance'],['financial','Financial Reports','','Finance']]],
 ['Administration & Security','shield',[
  ['me','My Profile','account'],['users','Hospital Users'],['rights','Roles & Permissions','account'],['account','Account & Security'],['sessions','Login & Session History','account']]]
];
export function navigation(g:Row):Section[]{
 return registry.map(([name,icon,items],i)=>({name,icon,number:String(i+1).padStart(2,'0'),items:items.map(([id,title,source,planned])=>{
   const page=source||id;
  const right=g.site&&Object.hasOwn(sections,id)?'profile':['doctors','contracts','users','reports'].includes(page)?page:'';
  const practice=g.test===true&&g.practiceDoctors===true&&page==='doctors';
  const restricted=g.test&&!practice&&i!==1&&!['dashboard','actions','notifications','profile','contact','history','me','account','rights','sessions'].includes(id);
  const branch=!g.site&&!['dashboard','groups','account','users'].includes(page);
  const needsDocuments=id==='terms'||(id==='files'&&g.test!==true);
  const reason=planned?`Coming soon · ${planned}`:
   restricted?'Restricted · Practice only':
   branch?'Select a hospital branch to continue':
   !practice&&((right&&!g.rights.includes(right))||(id==='invite'&&!g.rights.includes('invite')))?'Restricted · Permission required':
   needsDocuments&&!g.rights.includes('files')?'Restricted · Document permission required':undefined;
  return {id,title,page,reason};
  })}));
}
export const nameOf=(g:Row)=>[g.name||g.organization_name,g.branch_name].filter(Boolean).join(' · ');
export const canEdit=(p:string,g?:Row)=>p==='registration'?!g:!!g?.site&&(p==='doctors'&&g.test?g.practiceDoctors===true:p==='contact'||g.rights.includes(({profile:'propose',users:'manage',doctors:'invite',files:'upload'} as Record<string,string>)[p]));