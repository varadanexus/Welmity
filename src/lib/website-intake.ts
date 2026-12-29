import {specialties} from './public-catalog';
import {liveCountries,liveLanguages,uuid} from './amity-live';
import {enquiryPath} from './locales';
import {categories,relations,type Service,type WebsiteRequest} from './website-request';
import {departments,directory,mailbox,partners} from './contacts';

import {specialities,choices} from './specialities';

const pages:Record<Service,string[]>={
 callback:['/'],india:['/why-india'],travel:['/travel-support'],stay:['/travel-support'],
 partner:['/partners'],contact:['/contact'],journey:['/how-it-works'],about:['/about','/our-approach'],
 services:['/services'],faq:['/faq'],hospital:['/hospitals'],compare:['/compare'],
 consult:['/doctors','/knowledge/prepare-for-specialist-review'],records:['/knowledge/prepare-for-specialist-review'],
 prepare:['/knowledge/questions-before-medical-travel'],recovery:['/knowledge/continuity-of-care'],
 cost:['/cost-planner','/knowledge/understand-written-estimates'],opinion:['/second-opinion','/knowledge/second-opinion-checklist'],
  guidance:['/compare','/knowledge/verify-provider-credentials'],plan:['/plan','/','/destinations/india'],packages:['/packages'],guide:[],speciality:[]
};
const fields=new Set('requestId source page service category department name country phone email language relationship consent consentVersion preferences'.split(' '));
const common='Preferred contact method|Contact time|Time zone';
const medical='Medical speciality|Preferred destination|Preferred timeframe|Consultation format|Subspeciality|What assistance do you need?';
const journey='Assistance|Currency|Preferred currency|Travelling from country|Departure city|Destination city in India|Arrival airport (optional)|Journey type|Travel dates|Expected arrival date|Expected departure date|Number of patients|Number of accompanying persons|Preferred hospital|Duration|Travellers';
const extras:Record<Service,string>={
 callback:'',contact:'department|message',partner:'department|message|Organisation name|Country|City|Official website|Services offered|Accreditation or registration (if applicable)|Designation',
 faq:'topic|question',consult:medical+'|speciality|date|Interpreter required|consultation',recovery:'speciality|date|Interpreter required|consultation',
 records:medical+'|Records assistance',hospital:medical+'|Preferred hospital',speciality:medical,services:medical,about:medical,guide:medical+'|guide',
 opinion:medical+'|Purpose of second opinion',guidance:medical,journey:'',prepare:'assistance',
 india:'Medical speciality|Preferred destination|Assistance required|Assistance|Preferred currency|Currency',
 cost:medical+'|Treatment or procedure|Preferred city in India|Preferred hospital (optional)|Preferred currency|Room preference|Number of accompanying persons|Expected travel month|Assistance',
 compare:medical+'|Treatment or procedure|Preferred city in India|Preferred hospitals (optional)|Accreditation preference|Other practical requirements|Estimated budget (optional)|Expected treatment date|Comparison type|Preferred currency|Room preference',
 packages:journey+'|Plan|Medical speciality|Treatment or procedure|Preferred city|Accommodation category|Expected duration in nights|Room preferences|Estimated budget',
 plan:journey+'|Medical speciality|Treatment or procedure|Preferred city|Enquiring for|Preferred consultation method|Expected treatment timeframe|Accommodation preferences|Visa guidance|Airport assistance|Interpreter requirements|Local transportation|Estimated treatment budget|Accommodation budget|Insurance availability|Additional assistance required|Suitable contact time|speciality|assistance',
 travel:journey+'|Budget per night|Hotel category|Number of rooms|Proximity to hospital|Kitchen preference|Accessibility requirements|Check-in date|Check-out date|Number of guests|Dietary preferences|Flexible arrival or departure|Additional stay preferences|Required language|Expected duration|Appointment assistance preference|Airport assistance|Hospital transfers|Local travel preference|Additional practical requirements',stay:''
};
extras.stay=extras.travel;
export function servicePreferences(service:Service){return (common+'|'+extras[service]).split('|').filter(Boolean)}
const text=(x:unknown,max=120):x is string=>typeof x==='string'&&x.length<=max&&!/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(x);
import {validMobile} from './patient-number';
import {contextKeys,contextError} from './enquiry-context';
export {validMobile};
export function validateWebsite(input:Record<string,unknown>):WebsiteRequest|null{
 if(Object.keys(input).length!==fields.size||Object.keys(input).some(k=>!fields.has(k)))return null;
 const r=input as WebsiteRequest;
 if(!uuid(r.requestId)||r.source!=='Website'||r.consent!==true||r.consentVersion!=='website-service-v1'||!text(r.service)||!Object.hasOwn(pages,r.service)||!text(r.page)||!text(r.relationship)||!Object.hasOwn(relations,r.relationship))return null;
 const {service,preferences:p}=r,page=enquiryPath(r.page);
 if(page!==r.page&&(!r.page.startsWith('/')||p?.['Interface language']?.[0]!==r.page.split('/')[1]||r.page!=='/'+r.page.split('/')[1]+(page==='/'?'':page)))return null;
 if(service==='plan'&&(page==='/'||page==='/destinations/india')&&(!p?.speciality?.[0]||!p?.assistance?.[0]))return null;
 if(!text(r.name,100)||!/^\p{L}[\p{L}\p{M} .’'-]+$/u.test(r.name.trim())||!text(r.country,80)||!liveCountries.includes(r.country))return null;
 if(!text(r.language)||!(service==='partner'&&r.language==='')&&!liveLanguages.some(name=>name===r.language))return null;
 if(!text(r.email,254)||!text(r.phone,16)||(!r.email&&!r.phone)||service!=='callback'&&(!r.phone||!r.email))return null;
 if(r.phone&&!validMobile(r.phone)||r.email&&(!/^[\w.!#$%&'*+/=?^`{|}~-]+@[a-z\d-]+(?:\.[a-z\d-]+)+$/i.test(r.email)||r.email.includes('..')))return null;
 if(!p||typeof p!=='object'||Array.isArray(p))return null;
 const keys=new Set(servicePreferences(service));
 for(const key of contextKeys)keys.add(key);
 for(const [k,values] of Object.entries(p)){
  if(!keys.has(k)||!Array.isArray(values)||!values.length||values.length>(k==='Assistance'?24:1))return null;
  for(const v of values){
   if(!text(v,['message','question'].includes(k)?600:180)||!v.trim())return null;
   if(/^(Number of |Travellers|Expected duration in nights)/.test(k)&&!/^\d{1,3}$/.test(v))return null;
   if(/budget/i.test(k)&&!/^\d{1,12}(\.\d{1,4})?$/.test(v))return null;
   if(/^(Currency|Preferred currency)$/.test(k)&&!/^[A-Z]{3}$/.test(v))return null;
   if(/^(?:Expected .* date|Check-.* date|date)$/.test(k)&&(!/^20\d\d-\d\d-\d\d$/.test(v)||!Number.isFinite(Date.parse(v))||new Date(v).toISOString().slice(0,10)!==v))return null;
   if(k==='Contact time'&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(v)||k==='Time zone'&&v!=='UTC'&&!Intl.supportedValuesOf('timeZone').includes(v))return null;
  }
 }
 if(contextError(service,p))return null;
 const first=(k:string)=>p[k]?.[0]||'';
 for(const [start,end] of [['Expected arrival date','Expected departure date'],['Check-in date','Check-out date']])if(first(start)&&first(end)&&first(start)>first(end))return null;
 const area=first('Medical speciality')||first('speciality');
 if(area&&!choices.includes(area))return null;
 const specific=specialities.find(s=>page==='/specialities/'+s.slug);
 const guide=specialties.some(item=>page==='/treatments/'+item.slug);
 if(specific){if(specific.urgent||specific.name!==area||!['speciality','consult','cost','opinion'].includes(service))return null;}
 else if(guide){if(!['guide','plan'].includes(service)||service==='guide'&&first('guide')!==page.slice(12))return null;}
 else if(!pages[service].includes(page))return null;
 if(['consult','records','hospital','guide','services','about','speciality','cost','opinion','compare','recovery'].includes(service)&&!area)return null;
 if(service==='records'&&!['Organise records','Translation assistance','Prepare for specialist review'].includes(first('Records assistance')))return null;
 if(service==='faq'&&(!first('question')||!first('topic')))return null;
 const department=first('department');
 if(['contact','partner'].includes(service)&&(!Object.hasOwn(service==='partner'?partners:directory,department)||!first('message')))return null;
 if(service==='partner'&&(!first('Country')||!first('City')||!first('Services offered')||department!=='doctors'&&(!first('Organisation name')||!first('Designation'))))return null;
 const method=first('Preferred contact method');
 if(method==='Email'&&!r.email||['Telephone','WhatsApp'].includes(method)&&!r.phone)return null;
 if(method&&!['Email','Telephone','WhatsApp','No preference'].includes(method))return null;
 const target=service==='partner'||service==='contact'?mailbox(department):departments[service];
 if(r.category!==categories[service]||r.department!==(service==='contact'?'enquiries':target))return null;
 return {...r,category:categories[service],department:target,name:r.name.trim().normalize('NFC'),email:r.email.toLowerCase()};
}