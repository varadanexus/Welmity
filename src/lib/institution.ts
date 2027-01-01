import {siteFields,numericFields} from './admin/site-fields';
import {specialities} from './specialities';
export const sections:Record<string,string>={profile:'Hospital Profile',legal:'Legal Entities & Ownership',groups:'Groups & Branches',clinical:'Departments & Specialties',capacity:'Infrastructure & Facilities',international:'International Patient Services',representatives:'Contacts & Representatives',credentials:'Accreditations & Licences',files:'Photos & Documents',preview:'Public Profile Preview'};
export const steps=['General information','Legal entity & ownership','Address & contacts','Departments & specialties','Infrastructure','International services','Accreditations & licences','Photos & evidence','Review'];
const address=['address','locality','city','state','postal_code','country','email','phone','website'];
export const branchFields=[['name','branch_name','hospital_type','description'],['legal_name','role','registration_authority','registry_key','representative'],address,['department','specialty','services'],['beds','icu_beds','facilities'],['languages','other_services'],['issuer','reference','expires_on'],['caption']];
export const fields:Record<string,string[]>={
 profile:['name','branch_name','group_name','hospital_type','established','description',...address,'jurisdiction','zone','currency'],groups:branchFields.flat(),
 legal:['name','trading_name','country','jurisdiction','registration_authority','registration_type','registry_key','role','parent','starts','ends','representative'],
 clinical:[...siteFields.clinical,'operating_hours','action'],capacity:[...siteFields.capacity,'private_rooms','shared_rooms','rehabilitation'],international:[...siteFields.international,'email','phone','whatsapp'],
 representatives:['name','designation','department','email','country_code','phone','whatsapp','category','responsibilities','channel','priority','activity'],
 credentials:['kind','category','issuer','reference','issued_on','valid_from','expires_on','renewal'],files:['category','caption','description','action']};
export const choices:Record<string,string[]>={role:['owner','operator'],kind:['Registration','NABH','JCI','Other accreditation','Other credential'],channel:['Email','Telephone','WhatsApp'],priority:['Primary','Additional'],activity:['Active','Inactive'],renewal:['New','Renewal due','Renewal submitted','Renewed'],'files.category':['Logo','Cover','Exterior','Reception','Patient areas','Infrastructure','Department','Brochure','General document','Other media'],'files.action':['Add','Replace','Remove'],'clinical.action':['Maintain','Discontinue']};
const labels:Record<string,string>={icu_beds:'ICU beds',beds:'Total beds',name:'Name',registry_key:'Registration number',role:'Operating relationship',reference:'Certificate or registration number',whatsapp:'WhatsApp',zone:'Time zone',channel:'Preferred channel',priority:'Contact designation',activity:'Contact status',specialty:'Catalogue specialties',treatments:'Published treatment codes',country:'Country (two-letter code)',established:'Established year',starts:'Effective from',ends:'Effective until',as_of:'Recorded on',hospital_id:'WELMITY hospital ID',verified:'Verification',listing:'Publication'};
export const label=(k:string)=>labels[k]||k.replaceAll('_',' ').replace(/^./,s=>s.toUpperCase());
export const dates=['starts','ends','as_of','issued_on','valid_from','expires_on'];
export const numbers:string[]=[...numericFields,'private_rooms','shared_rooms','established'];
export const requiredFields:Record<string,string>={profile:'name city description',legal:'name jurisdiction country role starts',groups:'name branch_name hospital_type legal_name address city country representative',clinical:'department action',representatives:'name designation category responsibilities activity',credentials:'kind issuer reference',files:'category caption action'};
export function validate(section:string,v:Record<string,string>,submit:boolean){
 const required=requiredFields;
 if(submit){
  for(const k of (required[section]||'').split(' ').filter(Boolean))if(!v[k])return `Enter ${label(k)}.`;
  if(!Object.values(v).some(Boolean))return 'Enter at least one change.';
  if(['groups','representatives'].includes(section)&&!v.email&&!v.phone)return 'Enter a professional email or phone.';
 }
 for(const [k,x] of Object.entries(v))if(x){
  const options=choices[section+'.'+k]||choices[k];
  if(options&&!options.includes(x)||numbers.includes(k)&&(!/^\d{1,6}$/.test(x)||+x>100000)||dates.includes(k)&&(!/^\d{4}-\d\d-\d\d$/.test(x)||!Number.isFinite(Date.parse(x))||new Date(x).toISOString().slice(0,10)!==x)||x.length>(k==='description'||k==='facilities'?2000:section==='clinical'?500:600))return `Check ${label(k)}.`;
 }
 if(v.established&&(+v.established<1000||+v.established>new Date().getFullYear())||v.country&&!/^[A-Z]{2}$/.test(v.country)||v.email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email)||v.website&&!/^https:\/\/[^\s@]+$/i.test(v.website))return 'Check year, country code, email and HTTPS website.';
 if(v.beds&&v.icu_beds&&+v.icu_beds>+v.beds||v.ends&&v.starts>v.ends||v.expires_on&&(v.issued_on>v.expires_on||v.valid_from>v.expires_on))return 'Check capacity and date ranges.';
 if(v.specialty&&v.specialty.split(',').some(s=>!specialities.some(t=>t.slug===s.trim())))return 'Choose catalogue specialties.';
}