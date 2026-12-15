// Editorial preview catalog. No partner affiliations or confirmed service availability.
export type CareIcon = 'heart'|'shield'|'bone'|'digest'|'brain'|'eye'|'spark'|'people';
export const specialties: {slug:string;name:string;category:string;icon:CareIcon;description:string;questions:string}[] = [
  {slug:'cardiac-care',name:'Cardiac care',category:'Medical',icon:'heart',description:'Heart health, cardiac evaluations and surgical treatment pathways.',questions:'Ask about the treating team, required investigations and recovery monitoring.'},
  {slug:'cancer-care',name:'Cancer care',category:'Medical',icon:'shield',description:'Oncology assessments, treatment planning and multidisciplinary opinions.',questions:'Ask whether pathology review, staging and multidisciplinary discussion are required.'},
  {slug:'orthopaedics',name:'Orthopaedics',category:'Surgical',icon:'bone',description:'Joint, bone and musculoskeletal treatment and rehabilitation.',questions:'Ask about non-surgical alternatives, implant options where relevant, and rehabilitation.'},
  {slug:'gastroenterology',name:'Gastroenterology',category:'Medical',icon:'digest',description:'Digestive health, liver care and specialist endoscopic pathways.',questions:'Ask which prior reports are needed and whether additional investigations are expected.'},
  {slug:'neurosciences',name:'Neurosciences',category:'Surgical',icon:'brain',description:'Neurology and neurosurgery assessment and treatment pathways.',questions:'Ask about specialist review, imaging requirements and follow-up arrangements.'},
  {slug:'eye-care',name:'Eye care',category:'Surgical',icon:'eye',description:'Ophthalmology assessments and specialist eye care options.',questions:'Ask about diagnostic testing, procedure eligibility and follow-up.'},
  {slug:'dermatology-aesthetics',name:'Dermatology & aesthetics',category:'Wellness',icon:'spark',description:'Skin health and elective aesthetic consultation pathways.',questions:'Ask about practitioner qualifications, risks, expected recovery and alternatives.'},
  {slug:'rehabilitation',name:'Rehabilitation',category:'Wellness',icon:'people',description:'Recovery planning, mobility and continued care after treatment.',questions:'Ask about individual rehabilitation goals, support needs and continuity of care.'},
  {slug:'urology',name:'Urology',category:'Surgical',icon:'shield',description:'Urinary tract and specialist urological assessment pathways.',questions:'Ask about required evaluations, treatment alternatives and follow-up.'},
  {slug:'nephrology',name:'Nephrology',category:'Medical',icon:'heart',description:'Kidney health and specialist medical review pathways.',questions:'Ask about previous investigations, continuity of treatment and travel suitability.'},
  {slug:'dental-care',name:'Dental care',category:'Wellness',icon:'spark',description:'Oral health and specialist dental consultation pathways.',questions:'Ask about examination requirements, proposed procedures, recovery and aftercare.'},
  {slug:'fertility-care',name:'Fertility care',category:'Medical',icon:'people',description:'Reproductive healthcare assessments and specialist consultation pathways.',questions:'Ask about eligibility, legal requirements, consent, evaluation and follow-up.'},
];
export const destinations = [
 {slug:'india',name:'India',region:'South Asia',code:'IN',color:'india',focus:'Explore specialist and hospital-based care pathways.',note:'Compare provider credentials, proposed treatment plans, estimated costs and follow-up arrangements.'},
];
