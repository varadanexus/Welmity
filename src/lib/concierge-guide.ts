export const topics = {
  treatments: { label:'Explore treatments', answer:'Browse our published care guides by specialty. They help you prepare questions for a qualified clinician; they do not determine which treatment is right for you.', href:'/treatments', link:'Explore care guides' },
  hospitals: { label:'Find hospitals', answer:'Explore published hospital profiles and compare facilities, provider credentials and written estimates. A listing does not establish a partnership or confirm availability or suitability.', href:'/hospitals', link:'Hospital directory' },
  doctors: { label:'Find specialists', answer:'Browse published specialist profiles. Confirm qualifications, appointment availability and clinical suitability directly with the provider.', href:'/doctors', link:'Specialist directory' },
  costs: { label:'Plan treatment costs', answer:'Use our cost planner to separate provider estimates, travel, accommodation and coordination costs. A treating provider must confirm your individual estimate; prices and outcomes remain uncertain.', href:'/cost-planner', link:'Open cost planner' },
  travel: { label:'Plan medical travel', answer:'Our travel guide explains how to prepare for medical visas, travel, accommodation and recovery planning. Confirm current requirements with official authorities and your treating provider before booking.', href:'/travel-support', link:'Travel guidance' },
  opinion: { label:'Second opinion', answer:'Our second-opinion guide helps you prepare for a specialist review. A qualified clinician must review any medical reports and make clinical decisions.', href:'/second-opinion', link:'Second-opinion guide' },
  contact: { label:'Contact WELMITY', answer:'Visit our contact page to see available assistance options. This website does not accept medical reports, bookings or payments.', href:'/contact', link:'Contact & assistance' },
  services: { label:'How WELMITY works', answer:'WELMITY provides international healthcare facilitation and care-planning resources, not medical treatment. Clinical decisions remain with qualified healthcare providers.', href:'/how-it-works', link:'How it works' },
  unknown: { label:'Other enquiries', answer:'I can help you find public planning resources. Choose a topic below or visit our contact page. Please do not enter personal information, symptoms or medical reports.', href:'/contact', link:'Contact & assistance' },
} as const;
export type Topic = keyof typeof topics;
export const quickTopics: Topic[] = ['treatments','hospitals','costs','travel','opinion','contact'];
const terms: Record<string,Topic> = { treatment:'treatments', treatments:'treatments', specialty:'treatments', specialties:'treatments', hospital:'hospitals', hospitals:'hospitals', compare:'hospitals', doctor:'doctors', doctors:'doctors', specialist:'doctors', specialists:'doctors', price:'costs', pricing:'costs', cost:'costs', costs:'costs', budget:'costs', estimate:'costs', charges:'costs', fees:'costs', travel:'travel', visa:'travel', hotel:'travel', accommodation:'travel', airport:'travel', transport:'travel', flight:'travel', opinion:'opinion', review:'opinion', contact:'contact', support:'contact', coordinator:'contact', whatsapp:'contact', email:'contact', services:'services', service:'services', welmity:'services', packages:'services' };
export const allowedTerms = Object.keys(terms);
// Preserve Indic vowel signs; fold Latin accents and optional Arabic vocalisation only.
const fold=(text:string)=>text.normalize('NFKC').toLowerCase().replace(/[\u0640\u064b-\u065f\u0670\u200b-\u200f]/gu,'').replace(/[إأآ]/gu,'ا').replace(/[\p{Script=Latin}]+/gu,x=>x.normalize('NFD').replace(/\p{M}/gu,'')).replace(/[^\p{L}\p{M}\p{N}]+/gu,' ').trim();
const aliases:Record<string,string>={
 hospital:'مستشفى المستشفى مستشفيات hopital hopitaux হাসপাতাল больница больницы больницу клиника hospitales hospitais hospitali अस्पताल ہسپتال اسپتال',
 doctor:'طبيب الطبيب اطباء medecin docteur ডাক্তার চিকিৎসক врач врача специалист medico doctora especialista daktari bingwa डॉक्टर चिकित्सक ڈاکٹر معالج',
 treatment:'علاج العلاج traitement চিকিৎসা лечение tratamiento tratamento matibabu इलाज उपचार علاج',
 cost:'تكلفة السعر cout prix খরচ стоимость цена coste costo precio preco custo gharama bei खर्च लागत قیمت خرچ',
 travel:'سفر السفر تاشيرة voyage ভ্রমণ ভিসা поездка виза viaje visado viagem visto safari यात्रा वीज़ा سفر ویزا',
 opinion:'راي avis মতামত мнение opinion opiniao maoni राय رائے',
 contact:'تواصل اتصال اتصل contacter rappel যোগাযোগ связь контакты contacto llamar contato ligar mawasiliano wasiliana संपर्क رابطہ',
 service:'خدمات সেবা услуги servicios servicos huduma सेवाएँ خدمات'
};
const vocabulary=new Map(Object.entries(aliases).flatMap(([term,list])=>list.split(' ').map(w=>[fold(w),term] as const)));
export function safeTerms(input:string):string[] {
 const words=fold(input).split(' ').map(w=>vocabulary.get(w)??w);
 return [...new Set(words.filter(w=>Object.hasOwn(terms,w)))].slice(0,12);
}
export function classify(words:string[]):Topic { const scores:Partial<Record<Topic,number>>={}; for(const w of words){if(!Object.hasOwn(terms,w))continue;const t=terms[w];scores[t]=(scores[t]??0)+1;} return (Object.entries(scores).sort((a,b)=>b[1]-a[1])[0]?.[0] as Topic|undefined)??'unknown'; }
export function isTopic(value:unknown):value is Topic { return typeof value==='string'&&Object.hasOwn(topics,value); }
export function safety(input:string):'urgent'|'clinical'|null {
 const x=input.toLowerCase();
 // All scripts are checked regardless of the interface or contact language. Escalate before routing.
 const normalized=fold(input);
 if(/chest pain|can(?:not| t) breathe|not breathing|heart attack|kill myself|suicid|emergency|severe bleeding|heavy bleeding|difficulty breathing|overdose|unconscious|seizure/.test(normalized))return 'urgent';
 if(/je ne peux pas respirer|j ai mal a la poitrine|douleurs? thoraciques?|no puedo respirar|me falta el aire|falta de ar|nao consigo respirar|dificuldade para respirar|не хватает воздуха|мне плохо с сердцем|সাহায্য জরুরি|सांस लेने में दिक्कत|سانس نہیں آ|لا استطيع ان اتنفس|nashindwa kupumua|طوارئ|اسعاف|الم (?:في )?(?:الصدر|صدري)|لا (?:استطيع|يمكنني) التنفس|ضيق (?:في )?التنفس|نزيف شديد|فاقد الوعي|انتحار|جلطة|نوبة قلبية|جرعة زائدة|urgence|ambulance|douleur (?:thoracique|(?:dans |a )?la poitrine)|mal (?:a la poitrine|a respirer)|(?:pas|plus) (?:a )?respirer|respire (?:pas|plus)|inconscient|hemorragie|\bavc\b|crise cardiaque|surdose|জরুরি|জরুরী|অ্যাম্বুলেন্স|বুকে ব্যথা|শ্বাসকষ্ট|শ্বাস নিতে পারছি না|অজ্ঞান|প্রচুর রক্তপাত|আত্মহত্যা|স্ট্রোক|হার্ট অ্যাটাক|খিঁচুনি|скорая|скорую|экстренн|бол(?:ь|ит) в груди|не могу дышать|не дышит|задыха|без сознания|кровотечен|инсульт|инфаркт|самоубий|суицид|передозиров|судорог/.test(normalized))return 'urgent';
 if(/emergencia|urgencia|ambulancia|dolor (?:de |en (?:el )?)?pecho|dor (?:no |de )?peito|no (?:puedo respirar|respira)|nao (?:consigo respirar|respira)|falta de (?:aire|ar)|dificul[dt]a[de]+ (?:para |al |em )?respirar|inconsciente|hemorragia|sangra(?:do|mento) intenso|infarto|ataque (?:cardiaco|al corazon)|convuls|sobredosis|derrame cerebral|matarme|me matar|dharura|ambulensi|maumivu (?:ya |kifuani|kwenye )?kifua|siwezi kupumua|hapumui|kupumua kwa shida|kupoteza fahamu|damu nyingi|kiharusi|mshtuko wa moyo|kujiua|degedege|आपात|इमरजेंसी|एम्बुलेंस|सीने में दर्द|छाती में दर्द|सांस (?:नहीं|लेने में)|साँस (?:नहीं|लेने में)|बेहोश|बहुत खून|दिल का दौरा|स्ट्रोक|आत्महत्या|खुदकुशी|ایمرجنسی|ہنگامی|ایمبولینس|سینے میں درد|سانس (?:نہیں|لینے میں)|بے ہوش|شدید خون|دل کا دورہ|فالج|خودکشی/.test(normalized))return 'urgent';
 if(/\b(chest pain|can.t breathe|cannot breathe|difficulty breathing|unconscious|stroke|overdose|suicid\w*|heavy bleeding|severe bleeding|heart attack|emergency|seizure|not breathing|kill myself)\b/.test(x))return 'urgent';
 if(/\b(diagnos\w*|dosage|dose|prescri\w*|symptom\w*|medication\w*|medicine\w*|report\w*|blood test|lab result|should i take|can i take|pain|fever|bleeding|cure|prognosis|my condition)\b/.test(x))return 'clinical';
 if(/اعراض|تشخيص|دواء|جرعة|وصفة|تقرير|الم في|symptome|medicament|ordonnance|douleur|posologie|diagnos|rapport medical|লক্ষণ|ওষুধ|ঔষধ|ব্যথা|রিপোর্ট|রোগ নির্ণয়|диагноз|симптом|лекарств|дозиров|болит|анализы|sintoma|medicamento|receta|receita|dosis|dose|dolor|relatorio medico|informe medico|dalili|dawa|kipimo|maumivu|लक्षण|दवा|दर्द|रिपोर्ट|निदान|खुराक|علامات|تشخیص|دوا|درد|رپورٹ|خوراک/.test(normalized))return 'clinical';
 return null;
}
export const urgentReply='If this may be an emergency, contact local emergency services or go to the nearest emergency department now. WELMITY is not an emergency service.';
export const clinicalReply='I cannot assess symptoms, interpret reports, recommend treatment or give medication advice. Please consult a qualified healthcare professional. I can help you find public care-planning resources.';
