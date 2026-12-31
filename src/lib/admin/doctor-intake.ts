export type Profile=Record<string,string>;
export const sections:[string,Profile][]=[
 ['Personal & Professional Information',{title:'Professional title',name:'Full name',designation:'Designation',city:'City',state:'State / province',country:'Country'}],
 ['Qualifications & Education',{qualifications:'Qualifications',institution:'Awarding institution',year:'Graduation year',education:'Additional degrees · institution · year'}],
 ['Medical Registrations & Licences',{council:'Medical council',jurisdiction:'Registration jurisdiction',registration:'Registration number',valid_from:'Valid from',expires_on:'Valid until',licences:'Additional licences',source:'Evidence provenance / issuing source'}],
 ['Specialties & Subspecialties',{primary:'Primary specialty',additional:'Additional specialties (comma separated)',subspecialties:'Subspecialties',interests:'Clinical interests'}],
 ['Clinical Expertise & Experience',{clinical_expertise:'Clinical expertise',experience_years:'Years of experience',fellowships:'Fellowships',memberships:'Memberships',certifications:'Certifications',description:'Professional biography'}],
 ['Hospital Affiliations',{}],['Consultation & Availability',{mode:'Preferred consultation mode',availability:'Availability notes (not scheduled)',timezone:'Time zone'}],
 ['International Patient Services',{languages:'Languages spoken',international:'International patient experience',services:'International services'}],
 ['Professional Contacts',{email:'Professional email',phone:'Professional telephone',website:'Professional website'}],
 ['Profile Photo & Documents',{}],['Relationship Managers',{}],['Verification',{verification:'Source checks and outstanding evidence (not approval)'}],['Final Review & Submission',{}]
];
export const fields=Object.assign({} as Profile,...sections.map(s=>s[1])) as Profile;
export const substages=['Personal','Education','Registration','Specialties','Experience','Affiliations','Consultation','International','Contacts','Evidence','Managers','Verification','Review'];
export const needs=[['name','city','country'],['qualifications','institution'],['council','jurisdiction','registration','source'],['primary'],['clinical_expertise','description','experience_years'],[],['mode','availability'],['languages'],['email'],[],[],['verification'],[]];
export const missing=(p:Profile)=>needs.flat().filter(k=>!p[k]?.trim());
export function issue(p:Profile){
 if(!p.name?.trim()||p.name.length>150)return 'Full name required (maximum 150 characters)';
 if(Object.entries(p).some(([k,v])=>!Object.hasOwn(fields,k)||typeof v!=='string'||v.length>3000||v.includes('\0')))return 'Invalid or oversized field';
 if(p.email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email))return 'Invalid email';
 if(p.website&&!/^https?:\/\/[^\s]+$/i.test(p.website))return 'Use a complete website URL';
 if(p.experience_years&&(!/^\d{1,3}$/.test(p.experience_years)||Number(p.experience_years)>100))return 'Experience must be 0–100 years';
 if(p.year&&!/^\d{4}$/.test(p.year))return 'Use a four digit graduation year';
 if(!validDates(p))return 'Check registration dates';
 return '';
}
export function validDates(p:Profile){return [p.valid_from,p.expires_on].every(x=>!x||/^\d{4}-\d\d-\d\d$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().startsWith(x))&&!(p.valid_from&&p.expires_on&&p.valid_from>p.expires_on)}
export const fileOps=['file-view','file-upload','file-replace','file-download','file-highly-restricted','file-manage'];
export const doctorOps=['history','assign','import','export','submit','bulk','affiliation-proposal',...fileOps];
export const columns:Profile={reference:'Doctor ID',name:'Doctor',city:'City',country:'Country',primary:'Specialty',registration:'Registration',verification:'Verification',affiliation:'Affiliation',partnership:'Partnership',portal:'Portal',publication:'Publication',managers:'Managers',version:'Revision',updated:'Last update'};