export const topics = {
  treatments: { label:'Explore treatments', answer:'Browse our published care guides by specialty. They help you prepare questions for a qualified clinician; they do not determine which treatment is right for you.', href:'/treatments', link:'Explore care guides' },
  hospitals: { label:'Find hospitals', answer:'Explore published hospital profiles and compare facilities, provider credentials and written estimates. A listing does not establish a partnership or confirm availability or suitability.', href:'/hospitals', link:'Hospital directory' },
  doctors: { label:'Find specialists', answer:'Browse published specialist profiles. Confirm qualifications, appointment availability and clinical suitability directly with the provider.', href:'/doctors', link:'Specialist directory' },
  costs: { label:'Plan treatment costs', answer:'Use our cost planner to separate provider estimates, travel, accommodation and coordination costs. A treating provider must confirm your individual estimate; prices and outcomes remain uncertain.', href:'/cost-planner', link:'Open cost planner' },
  travel: { label:'Plan medical travel', answer:'Our travel guide explains how to prepare for medical visas, travel, accommodation and recovery planning. Confirm current requirements with official authorities and your treating provider before booking.', href:'/travel-support', link:'Travel guidance' },
  opinion: { label:'Second opinion', answer:'Our second-opinion guide helps you prepare for a specialist review. A qualified clinician must review any medical reports and make clinical decisions.', href:'/second-opinion', link:'Second-opinion guide' },
  contact: { label:'Contact WELMITY', answer:'Visit our contact page to see available assistance options. This website preview does not accept medical reports, bookings or payments.', href:'/contact', link:'Contact & assistance' },
  services: { label:'How WELMITY works', answer:'WELMITY provides international healthcare facilitation and care-planning resources, not medical treatment. Clinical decisions remain with qualified healthcare providers.', href:'/how-it-works', link:'How it works' },
  unknown: { label:'Other enquiries', answer:'I can help you find public planning resources. Choose a topic below or visit our contact page. Please do not enter personal information, symptoms or medical reports.', href:'/contact', link:'Contact & assistance' },
} as const;
export type Topic = keyof typeof topics;
export const quickTopics: Topic[] = ['treatments','hospitals','costs','travel','opinion','contact'];
const terms: Record<string,Topic> = { treatment:'treatments', treatments:'treatments', specialty:'treatments', specialties:'treatments', hospital:'hospitals', hospitals:'hospitals', compare:'hospitals', doctor:'doctors', doctors:'doctors', specialist:'doctors', specialists:'doctors', price:'costs', pricing:'costs', cost:'costs', costs:'costs', budget:'costs', estimate:'costs', charges:'costs', fees:'costs', travel:'travel', visa:'travel', hotel:'travel', accommodation:'travel', airport:'travel', transport:'travel', flight:'travel', opinion:'opinion', review:'opinion', contact:'contact', support:'contact', coordinator:'contact', whatsapp:'contact', email:'contact', services:'services', service:'services', welmity:'services', packages:'services' };
export const allowedTerms = Object.keys(terms);
export function safeTerms(input:string):string[] { return [...new Set((input.toLowerCase().match(/[a-z]+/g)??[]).filter(w=>Object.hasOwn(terms,w)))].slice(0,12); }
export function classify(words:string[]):Topic { const scores:Partial<Record<Topic,number>>={}; for(const w of words){if(!Object.hasOwn(terms,w))continue;const t=terms[w];scores[t]=(scores[t]??0)+1;} return (Object.entries(scores).sort((a,b)=>b[1]-a[1])[0]?.[0] as Topic|undefined)??'unknown'; }
export function isTopic(value:unknown):value is Topic { return typeof value==='string'&&Object.hasOwn(topics,value); }
export function safety(input:string):'urgent'|'clinical'|null {
 const x=input.toLowerCase();
 if(/\b(chest pain|can.t breathe|cannot breathe|difficulty breathing|unconscious|stroke|overdose|suicid\w*|heavy bleeding|severe bleeding|heart attack|emergency|seizure|not breathing|kill myself)\b/.test(x))return 'urgent';
 if(/\b(diagnos\w*|dosage|dose|prescri\w*|symptom\w*|medication\w*|medicine\w*|report\w*|blood test|lab result|should i take|can i take|pain|fever|bleeding|cure|prognosis|my condition)\b/.test(x))return 'clinical';
 return null;
}
export const urgentReply='If this may be an emergency, contact local emergency services or go to the nearest emergency department now. WELMITY is not an emergency service.';
export const clinicalReply='I cannot assess symptoms, interpret reports, recommend treatment or give medication advice. Please consult a qualified healthcare professional. I can help you find public care-planning resources.';
