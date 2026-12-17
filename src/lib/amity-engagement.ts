export type Engagement={welcome:'standard'|'concise'|'supportive';invitation:'standard'|'minimal'|'off';button:'contact'|'assistance';directory:'warm'|'concise'};
export const defaultEngagement:Engagement={welcome:'standard',invitation:'standard',button:'contact',directory:'warm'};
export function validateEngagement(v:unknown):Engagement|null{
 if(!v||typeof v!=='object'||Array.isArray(v))return null;
 const x=v as Record<string,unknown>;
 if(Object.keys(x).length!==4||Object.keys(x).some(k=>!Object.hasOwn(defaultEngagement,k)))return null;
 if(!['standard','concise','supportive'].includes(String(x.welcome))||!['standard','minimal','off'].includes(String(x.invitation))||!['contact','assistance'].includes(String(x.button))||!['warm','concise'].includes(String(x.directory))||Object.values(x).some(v=>typeof v!=='string'))return null;
 return x as Engagement;
}
export const welcomeText=(p:Engagement)=>({standard:'Hello! I’m AMITY AI, your healthcare concierge by WELMITY. I can help you explore treatment information, hospital profiles and practical care-planning resources. How can I help you today?',concise:'Hello! I’m AMITY AI by WELMITY. How can I help you explore healthcare options today?',supportive:'Welcome to WELMITY. I’m AMITY AI, here to help you navigate healthcare options at your own pace. What would you like to explore?'})[p.welcome];
export const contactLabel=(p:Engagement)=>p.button==='contact'?'Contact WELMITY':'Explore contact & assistance';
export const directoryMessage=(p:Engagement)=>p.directory==='warm'?'We’re here to help you explore the next steps. Contact WELMITY for further assistance with finding suitable healthcare options.':'We can help you explore suitable healthcare options. Contact WELMITY if you’d like assistance.';
// AMITY_CALLBACK_UI_V1
export const callbackLabel=(label:string)=>label==='Explore contact & assistance'?'Request assistance':'Request a Callback';
export const localDirectoryMessage=(p:Engagement)=>p.directory==='warm'?'We’re here to help you explore the next steps. Request a callback if you’d like personalised assistance finding suitable healthcare options.':'We can help you explore suitable healthcare options. Request a callback if you’d like assistance.';
export const invitationGap=(p:Engagement)=>p.invitation==='minimal'?6:4;
