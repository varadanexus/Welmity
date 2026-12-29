import 'server-only';
import inventory from './edition-inventory.json';
import {copyKey} from '../edition-key';
import {familyQuestions} from '../family-questions';
import {faq} from '../patient-faq';
import {indiaQuestions,fields} from '../india';
import {articles} from '../knowledge';
import {cities} from '../india-cities';
import {specialities,eligibility,emergency} from '../specialities';
import {specialties,destinations} from '../public-catalog';
import {actions,relations} from '../website-request';
import {partners,directory} from '../contacts';
import {services,rooms,transport,language} from '../enquiry-context';
import type {Words} from '../translation';
import {draftRows} from './page-drafts';
import {topics,urgentReply,clinicalReply} from '../concierge-guide';

const sections:Record<string,string>={
 '/':'premium-home editorial patient-contact india-story patient-experience builder preferences converter',
 '/about':'about editorial preferences','/our-approach':'our-approach editorial patient-experience preferences',
 '/why-india':'why-india builder india-story india-quotes converter',
 '/contact':'contact directory-form','/partners':'partners directory-form editorial',
 '/faq':'faq questions','/how-it-works':'how-it-works reading patient-experience',
 '/services':'services public-page preferences','/second-opinion':'second-opinion editorial preferences planning-tools',
 '/travel-support':'travel-support editorial builder converter patient-experience',
 '/treatments':'patient-experience public-page','/knowledge':'reading-index patient-sheet public-page',
 '/destinations':'','/destinations/india':'patient-experience public-page preferences'
};
const shared=['Ask AMITY AI','Close AMITY AI','Minimise AMITY AI','Conversation','Send question','Ask AMITY about your healthcare journey…','Your medical travel concierge','AMITY AI is typing…','General care planning question','Quick actions','Explore treatments','Find a hospital','Estimate treatment costs','Get a second opinion','Plan my travel','Speak to our team','Why India','Explore healthcare in India','Compare treatment costs','Understand accreditation','Plan my journey','Select','Preferred contact method','Telephone','No preference','Preferred contact time','Time zone','Phone and email required.','Official email address','Cancel','Prefer to email us?','Search…','Select or search','Clear selection','No matching options',...Object.values(relations)];
const india=['Planning a specialist visit','Provider and cost verification','Check licensing, facility credentials and relevant specialist experience independently.','Obtain a personalized written estimate, including inclusions, exclusions and possible additional expenses.','Confirm language assistance, payment arrangements and cancellation terms.','Choosing a base','For visits in Hyderabad, Mumbai, Chennai, Delhi NCR, Bengaluru or Kochi, confirm the exact branch. Check arrival transport, accessible rooms, companion space and flexible dates.','Travel arrangements','Verify current entry and medical visa requirements with official authorities before booking. Discuss fitness to travel, insurance coverage, accommodation and companion support with appropriate professionals.','Government of India visa information','Check requirements for each traveller with your Indian mission. Visa approval is not guaranteed.','Continuity of care','Agree how records, discharge instructions and follow-up will be shared with your local treating team. This guide does not establish any active Welmity partnership or operating location.'];
const sourceGroups:Record<string,string[]>=inventory;
const welcome='Hello, I’m AMITY AI. I can help you explore WELMITY services and plan your visit. Replies may be in English. Do not share medical records.';
export function pageFields(path:string):Words{
 const fixed=Object.hasOwn(sections,path);
 const section=sections[path]??(path.startsWith('/knowledge/')?'patient-sheet converter preferences':path.startsWith('/treatments/')||path.startsWith('/specialities/')?'patient-experience preferences':'');
 const entries=[...shared,...sourceGroups.choice,...section.split(' ').filter(Boolean).flatMap(k=>sourceGroups[k]),actions.callback];
 const requests:Record<string,string[]>={
  '/':[actions.plan],'/about':[actions.about],'/our-approach':[actions.about],'/contact':[actions.contact],'/partners':[actions.partner],
  '/why-india':[actions.india,'Assistance required','Medical speciality','Preferred destination'],
  '/services':[actions.services],'/faq':[actions.faq,'All questions','Explore guidance'],
  '/how-it-works':[actions.journey],'/second-opinion':[actions.opinion],'/travel-support':[actions.travel,actions.stay],'/destinations/india':[actions.plan]
 };
 entries.push(...(requests[path]??[]),urgentReply,clinicalReply,...Object.values(topics).flatMap(x=>[x.label,x.link,x.answer]),
 'Clear chat','AMITY offers navigation, not medical advice. For emergencies, contact local emergency services.',
 'If you’d prefer help planning your next step, you can explore our assistance options. It’s entirely up to you.',
 'Do you want to change the city, specialty or provider type? Please specify which one.',
 'Select a listed country or choose Other.','Use one contact method. Remove either the number or the email address.',
 'Enter a mobile number or email address.','Check the country calling code and national number.',
 'Check the email address, including the domain.','Check your full name.','Select a three-letter currency.',
 'Enter details for your preferred contact method.','Check your callback details or contact our team directly. Nothing was sent.');
 entries.push('Topic navigation only. Free conversation is unsupported. Some replies are in English. Do not share medical reports.',
 'AMITY information','Messaging is unavailable. Use the links below.','Checking current directory…','Directory unavailable. Please try again later.',
 'Published examples, not personal recommendations.','Listings are not clinical recommendations or confirmation of availability. Results reflect the latest catalog check.',
 'General guidance','Copy','Copied','Select the address to copy','Check the request context.',
 'Please do not contact me.','No contact will be requested.','Thank you. Choose a topic to continue.');
 if(path.startsWith('/knowledge/'))entries.push(actions.records,actions.guidance,actions.prepare,actions.recovery,'Government of India visa information','Assistance required','Consultation preference','Online consultation','In-person consultation','Second opinion','Preferred date','Interpreter required','Yes','No','Unsure');
 if(!fixed&&section.includes('preferences'))entries.push(actions.speciality,actions.consult,actions.cost,actions.opinion,actions.guide,actions.plan);
 if(!fixed)entries.push('Report a correction without personal medical details');
 if(/builder|converter|preferences/.test(section))entries.push('Preferred currency','Display currency','Quote currency','Rate unavailable. Original amount retained.','Last available','Indicative exchange rate updated');
 if(/builder/.test(sections[path]??''))entries.push('Departure','India','Currency','Travellers','Assistance','Plan','Expected duration in nights',emergency,...cities.map(x=>x[2]));
 if(path==='/travel-support')entries.push('Choose a travel service in the planner.','Check your accommodation selection.','Check interpreter assistance.','Check transportation assistance.','Check your travel dates.','Choose both stay dates, with check-out after check-in.','Check the patient and companion counts in the planner.','Check the number of rooms and guests.');
 if(path==='/travel-support'||path==='/second-opinion')entries.push('Enter a positive whole number.');
 if(path==='/')entries.push(...familyQuestions.flatMap(([q,a])=>[q,a]));
 if(path==='/faq')for(const group of faq)entries.push(group.name,...group.rows.flatMap(r=>[r.q,r.a]));
 if(path==='/contact'||path==='/partners')entries.push(...Object.values(path==='/partners'?partners:directory));
 if(path==='/travel-support')entries.push(...services,...rooms,...transport,...language);
 if(path==='/why-india')entries.push(...indiaQuestions.flatMap(([q,a,label])=>[q,a,label]),...fields.map(([label])=>label));
 if(path==='/destinations/india')entries.push(...india,...destinations.filter(x=>x.slug==='india').map(x=>x.note));
 if(path==='/knowledge')entries.push('Medically reviewed guides','Compare two hospital estimates','Prepare for a specialist review','Second opinion checklist','Print a discharge checklist',...articles.flatMap(a=>[a.title,a.summary,a.category]));
 if(path==='/treatments')entries.push('Medically reviewed guides','Medical','Surgical','Wellness','Read guide',...specialties.flatMap(g=>[g.name,g.description]));
 if(/patient-experience|preferences|why-india/.test(section))entries.push(eligibility,...specialities.flatMap(s=>[s.name,s.department,s.areas]));
 const result:Words={'amity.welcome':welcome};
 for(const text of entries){
  if(!text?.trim())continue;
  const value=text.trim().replace(/\s+/gu,' '),key=copyKey(value);
  if(result[key]&&result[key]!==value)throw Error('Conflicting edition source keys');
  result[key]=value;
 }
 return result;
}
export function pageDraft(lang:string,original:Words,defaults:Words){
 const memory=new Map<string,string>();
 for(const [key,english] of Object.entries(original))if(defaults[key]&&defaults[key]!==english&&!key.startsWith('copy.'))memory.set(english,defaults[key]);
 const rows=draftRows(lang);
 for(const [key,value] of Object.entries(original)){
  if(!key.startsWith('copy.')&&key!=='amity.welcome')continue;
  const plain=value.replace(/ [→↗]$/u,'');
  const draft=rows.get(plain)??memory.get(plain);
  if(draft)defaults[key]=draft+value.slice(plain.length);
 }
}