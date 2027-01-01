import type {Section} from '@/components/portal/shell';

type Module=[id:string,title:string,dependency?:string];
const groups:[string,string,Module[]][]=[
 ['Overview','grid',[
  ['dashboard','Executive Dashboard'],['actions','Action Centre','review and task assignment'],['notifications','Notifications']]],
 ['Professional Profile','doctor',[
  ['profile','Personal & Professional Information'],['qualifications','Qualifications & Experience','credential review'],
  ['specialties','Specialties & Clinical Expertise','specialty review'],['licences','Registrations & Licences','registration verification'],
  ['public','Public Profile','consent and publication review']]],
 ['Hospital Affiliations','hospital',[
  ['affiliations','My Hospital Affiliations'],['requests','Affiliation Requests','bilateral confirmation workflow'],
  ['schedules','Consultation Schedules','affiliation and schedule review']]],
 ['Patient Services','account',[
  ['referrals','Patient Referrals','patient consent and referral access'],['opinions','Medical Opinions','clinical case authorization'],
  ['consultations','Consultations','booking and clinical access'],['follow-up','Follow-up Care','care plans and consent']]],
 ['Partnership & Commercial','file',[
  ['partnership','WELMITY Partnership','partnership review'],['commercial','Commercial Information','commercial permissions'],['agreements','Agreements','agreement custody']]],
 ['Finance & Settlements','lock',[
  ['finance','Financial Overview','finance access'],['statements','Statements','approved ledger'],['settlements','Settlements','settlement controls']]],
 ['Documents & Credentials','file',[
  ['documents','My Documents','private document custody'],['credentials','Credential Management','verification workflow']]],
 ['Communications','info',[
  ['messages','Messages','secure messaging'],['submissions','My Requests','doctor request register']]],
 ['Reports & Analytics','grid',[
  ['activity','Professional Activity','approved activity data'],['reports','Reports','scoped reporting access']]],
 ['Administration & Security','lock',[
  ['account','Account Settings'],['security','Security Centre','account recovery controls'],['preferences','Preferences','preference management']]],
];
export function navigation(pages:string[]):Section[]{
 return groups.map(([name,icon,modules],index)=>({name,icon,number:String(index+1),
  items:modules.map(([id,title,dependency])=>({id,title,page:id,reason:dependency?`Coming soon · Requires ${dependency}.`:pages.includes(id)?undefined:'Requires professional access.'}))}));
}
export type DoctorSession={binding:string;mode:'test'|'applicant'|'professional';expires:string;name:string;designation:string|null;
 reference?:string;pages:string[];page:string;workspace?:string;scopes:{id:string;name:string;status:string}[]};