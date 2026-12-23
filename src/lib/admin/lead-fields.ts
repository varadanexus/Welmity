import {leadGroups} from '../lead-groups';
import {directory,partners} from '../contacts';
import {categories,relations,type Service} from '../website-request';
import {servicePreferences} from '../website-intake';

type Field={key:string;label:string;value:string;choices?:Record<string,string>;max:number};
type Source={manual_details?:Record<string,string>;business?:string;name:string;country:string;method:string;contact:string;language:string;relationship:string;website_details?:{service:Service;department:string;category:string;phone:string;email:string;relationship:string;preferences:Record<string,string[]>}|null};
const aliases:Record<string,string>={'Organisation name':'organization_name',Designation:'designation',City:'city','Official website':'website','Preferred destination':'preferred_destination','Preferred timeframe':'preferred_timeframe','Consultation format':'consultation_format','Contact time':'preferred_contact_time','Time zone':'timezone',department:'department',message:'description'};
// Derive allowed corrections only from immutable intake, never from client-supplied category.
export function leadFields(row:Source){
 const m=row.manual_details;
 const w=row.website_details,p=w?.preferences??{},partner=w?.service==='partner',fields:Field[]=[];
 function add(key:string,label:string,value='',max=180,choices?:Record<string,string>){fields.push({key,label,value,max,choices})}
 add('business','Primary category',m?.group??row.business??'others',20,leadGroups);
 add('whatsapp','WhatsApp (+country code)',m?.whatsapp??'',16);
 add('full_name',partner?'Contact person / doctor':'Full name',row.name,100);
 add('country',partner?'Contact country':'Country',row.country,80);
 add('mobile','Mobile (+country code)',m?.mobile??(w?.phone||(row.method!=='email'?row.contact:'')),16);
 add('email','Email',m?.email??(w?.email||(row.method==='email'?row.contact:'')),254);
 add('preferred_language','Preferred language',row.language,50);
 add('preferred_contact_method','Preferred contact method',row.method,16,{phone:'Telephone',whatsapp:'WhatsApp',email:'Email'});
 add('enquiry_category','Operational enquiry category',m?.service??w?.category??'Callback',100);
 if(m){
  add('organization_name','Organization',m.organization);add('designation','Designation',m.designation);add('city','City',m.city);add('address','Address',m.address,300);
  add('preferred_contact_time','Contact time',m.time,5);add('timezone','Time zone',m.timezone);add('description','Enquiry',m.description,600);add('requested_service','Requirements',m.requirements,500);return fields;
 }
 if(!partner)add('relationship','Enquiring for',w?.relationship??row.relationship,16,relations);
 if(w&&Object.hasOwn(categories,w.service)){
  for(const label of servicePreferences(w.service)){
   if(['Preferred contact method','Medical speciality','Subspeciality','speciality','Treatment or procedure','guide','Enquiring for','Purpose of second opinion'].includes(label))continue;
   const key=aliases[label]??'pref:'+label;
   const title=label==='department'?(partner?'Partner category':'Department'):label==='Country'?'Organization country':label==='message'&&partner?'Partnership / referral requirements':label;
   add(key,title,(p[label]??[]).join('; '),['question','message'].includes(label)?600:label==='Assistance'?4342:180,label==='department'?partner?partners:directory:undefined);
  }
 }
 if(!partner)add('city','Contact city');
 add('address','Address', '',300);
 add('requested_service','Requested service / practical requirements','',500);
 return fields;
}