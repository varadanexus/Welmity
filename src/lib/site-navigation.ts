export const groupKeys:Record<string,string>={'Find care':'nav.care','Patient services':'nav.services','Resources':'nav.resources','About':'nav.about'};
export const groups=[
 {
  label:'Find care', heading:'What would you like to understand?',
  description:'Start with a specialty, or bring the questions you already have.',
  links:[
   ['Why India','/why-india','Discover healthcare in India'],
   ['Specialities','/treatments','Explore all care areas'],
   ['Treatment guides','/treatments#guides','Prepare for a consultation'],
   ['Second opinion','/second-opinion','Request a specialist review'],
   ['Compare hospital estimates','/knowledge/understand-written-estimates','Check what each proposal covers'],
   ['Check provider credentials','/knowledge/verify-provider-credentials','Know what to verify before you decide'],
  ]
 },
 {
  label:'Patient services', heading:'Plan your visit to India.',
  description:'Work out the steps, costs and travel arrangements for you and anyone coming with you.',
  links:[
   ['Explore patient services','/services','See how Welmity can help'],
   ['How it works','/how-it-works','From your first questions to follow-up'],
   ['Cost planner','/cost-planner','Get a personalised estimate'],
   ['Healthcare packages','/packages','Separate hospital and travel expenses'],
   ['Travel and recovery','/travel-support','Plan your stay and return home'],
    ['Journey planner','/plan','Plan your care in India'],
  ]
 },
 {
  label:'Resources', heading:'Prepare for your next conversation.',
  description:'Take a list of practical questions to your hospital or specialist.',
  links:[
   ['Knowledge centre','/knowledge','Browse all patient guides'],
    ['Preparing for consultations','/knowledge/prepare-for-specialist-review','Decide what to ask at your appointment'],
   ['Questions before travel','/knowledge/questions-before-medical-travel','Check arrangements before booking'],
   ['Follow-up at home','/knowledge/continuity-of-care','Plan the handover to your local doctor'],
   ['Frequently asked questions','/faq','Find answers about planning and support'],
  ]
 },
 {
  label:'About', heading:'Get to know Welmity.',
  description:'Learn how we help international patients and families prepare for care in India.',
  links:[
   ['About Us','/about','Our purpose and values'],
   ...(process.env.NODE_ENV==='development'?[["Chairman's Message",'/about#chairman','From the Chairman’s Desk']]:[]),
   ['Mission & Vision','/about#mission-vision','What guides our work'],
   ['Our Values','/about#values','What you can expect'],
   ['Our Approach','/our-approach','How we support informed choices'],
   ['Partner with us','/partners','For hospitals and referral organisations'],
   ['Privacy notice','/privacy','How information is handled'],
  ]
 },
];
