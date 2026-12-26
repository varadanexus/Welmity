export const languages={en:'English',hi:'Hindi',bn:'Bengali',ar:'Arabic',es:'Spanish',fr:'French',de:'German',it:'Italian',ta:'Tamil',te:'Telugu',mr:'Marathi',ur:'Urdu'};
export const kinds={'twilio/text':'Text','whatsapp/card':'Interactive card'};
export type ButtonSpec={type:'QUICK_REPLY'|'URL'|'PHONE';title:string;target:string};
export type Form={name:string;language:string;category:'UTILITY'|'MARKETING';kind:keyof typeof kinds;header:string;body:string;footer:string;buttons:ButtonSpec[];fields:{label:string;sample:string}[]};
export const diagnosticText={
 permission:'Provider access denied. Check Content permissions.',validation:'Provider validation failed. Review the request before retrying.',
 rate_limited:'Provider rate limit reached. Wait before checking again.',timeout:'Provider timed out. Verify status before retrying.',
 network:'Connection interrupted. Check provider status.',unexpected:'Unexpected provider response. Verify status.',
 duplicate:'Already submitted. Check provider status; do not resubmit.',provider_error:'Provider error. Check status before retrying.',
 endpoint:'Provider route or resource unavailable. Verify the SID and endpoint.',blocked:'Write authorization unavailable.',
 unsubmitted:'Provider reported no approval submission.',confirmed:'Provider status verified.',inconclusive:'Approval receipt not confirmed. Check provider status.'
};
export type Diagnostic={stage:'content'|'approval'|'check';kind:keyof typeof diagnosticText;http?:number;code?:number;request?:string;status?:string};
export type SubmissionEvent={revision:number;state:string;outcome:string;at:string;diagnostic:Diagnostic|null};
export type Draft={id:string;revision:number;form:Form;state:string;sid:string|null;updated:string;created:string;outcome:string;provider:string|null;reason:string|null;history?:SubmissionEvent[];retryEligible?:boolean;diagnostic?:Diagnostic};
export const blank=():Form=>({name:'',language:'en',category:'UTILITY',kind:'twilio/text',header:'',body:'',footer:'',buttons:[],fields:[]});
export const editable=(d:Draft)=>['draft','create_failed'].includes(d.state);
export const workflow:Record<string,string>={draft:'Local draft',creating:'Creation in progress',create_failed:'Content creation failed',create_unknown:'Content creation requires verification',created:'Content created — approval not submitted',approving:'Approval submission in progress',approval_failed:'Approval submission failed',approval_unknown:'Approval submission requires verification',submitted:'Approval request recorded',deleted:'Draft deleted'};
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const str=(v:unknown,max:number)=>typeof v==='string'&&v.length<=max&&!v.includes('\0');
// Incomplete copy is allowed in a draft, but never arbitrary provider payloads.
export function fixedUtility(v:unknown):v is Form{
 return isForm(v)&&v.category==='UTILITY'&&v.kind==='twilio/text'&&!v.header&&!v.footer&&!v.buttons.length&&!v.fields.length&&!/[{}]/.test(v.body);
}
export function isForm(v:unknown):v is Form{
 return record(v)&&Object.keys(v).length===9&&str(v.name,128)&&str(v.body,2048)&&str(v.header,120)&&str(v.footer,120)&&
  typeof v.kind==='string'&&Object.hasOwn(kinds,v.kind)&&typeof v.language==='string'&&Object.hasOwn(languages,v.language)&&
  (v.category==='UTILITY'||v.category==='MARKETING')&&Array.isArray(v.buttons)&&v.buttons.length<=3&&
  v.buttons.every(b=>record(b)&&Object.keys(b).length===3&&['QUICK_REPLY','URL','PHONE'].includes(String(b.type))&&typeof b.type==='string'&&str(b.title,40)&&str(b.target,512))&&
  Array.isArray(v.fields)&&v.fields.length<=20&&v.fields.every(f=>record(f)&&Object.keys(f).length===2&&str(f.label,60)&&str(f.sample,120));
}
// Never compact gaps in the positional draft model: {{3}} owns slot 3.
export function variableIds(body:string){
 const matches=body.matchAll(/(?<!\{)\{\{([1-9]\d?)\}\}(?!\})/g);
 return [...new Set(Array.from(matches,m=>Number(m[1])).filter(id=>id<=20))].sort((a,b)=>a-b);
}
export function fieldsForBody(body:string,fields:Form['fields']){
 const ids=new Set(variableIds(body));
 return Array.from({length:Math.max(0,...ids)},(_,i)=>ids.has(i+1)&&fields[i]?fields[i]:{label:'',sample:''});
}
export function renderSample(f:Form){return f.body.replace(/\{\{([1-9]\d*)\}\}/g,(token,n)=>f.fields[+n-1]?.sample.trim()?f.fields[+n-1].sample:token)}
const plain=(s:string)=>!/[{}\x00-\x1f\x7f]| {5}/.test(s);
export const validSample=(value:string)=>!!value.trim()&&value.length<=120&&plain(value);
function publicWebsite(s:string){
 try{
  const u=new URL(s);
  return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&!u.hash&&!u.search&&/^[a-z\d.-]+\.[a-z]{2,}$/.test(u.hostname)&&
   !/(^|\.)(wa\.me|whatsapp\.com|drive\.google\.com|localhost|local|internal|test|invalid|example)$/.test(u.hostname)&&!/[\s{}\\]/.test(s);
 }catch{return false}
}
export function issues(f:Form){
 const errors:string[]=[];
 if(!/^[a-z0-9_]{1,64}$/.test(f.name))errors.push('Use 1–64 lowercase letters, digits or underscores for the name.');
 if(!f.body.trim()||f.body.length>1024||renderSample(f).length>1024)errors.push('Include a body of up to 1,024 characters, including samples.');
 const tokens=f.body.match(/\{\{[1-9]\d*\}\}/g)??[];
 if(tokens.length&&(f.body.replace(/\{\{\d+\}\}/g,' ').match(/[\p{L}\p{M}\d]+/gu)?.length??0)<2*tokens.length+1)errors.push(`Include at least ${2*tokens.length+1} words outside the variables.`);
 if(/\}\}[^\p{L}\d]*\{\{/u.test(f.body))errors.push('Place a word between placeholders.');
 if(/[{}\x00-\x09\x0b-\x1f\x7f]| {5}/.test(f.body.replace(/\{\{[1-9]\d*\}\}/g,'')))errors.push('Check placeholder syntax, tabs and repeated spaces.');
 if(tokens.some(t=>Number(t.slice(2,-2))>20))errors.push('This editor supports {{1}} through {{20}}.');
 if(tokens.length!==f.fields.length||tokens.some((t,i)=>t!==`{{${i+1}}}`))errors.push('Use each variable exactly once, in sequence starting at {{1}}. Remove unused fields.');
 if(/^\s*\{\{|\}\}[^\p{L}\d]*$|\}\}\s*\{\{/u.test(f.body))errors.push('Separate variables with text and do not start or end with a variable.');
 if(f.fields.some(x=>!x.label.trim()||!validSample(x.sample)))errors.push('Give each variable a label and a single-line fictional sample (1–120 characters).');
 if(new Set(f.fields.map(x=>x.label.trim().toLowerCase())).size!==f.fields.length)errors.push('Use distinct variable labels.');
 if(f.kind==='twilio/text'&&(f.buttons.length||f.header||f.footer))errors.push('Text supports the body only. Select Interactive card for extra components.');
 if(f.kind==='whatsapp/card'&&!f.buttons.length)errors.push('Add at least one card button.');
 if(f.kind==='whatsapp/card'&&f.fields.length)errors.push('Variable cards require further sample verification. Use Text for variables or remove all variables from the card.');
 if([f.header,f.footer].some(s=>s.length>60||!plain(s)||(s&&!s.trim())))errors.push('Header and footer must be static, single-line text up to 60 characters.');
 const types=f.buttons.map(b=>b.type);
 if(types.includes('QUICK_REPLY')?types.some(t=>t!=='QUICK_REPLY'):new Set(types).size!==types.length)errors.push('Choose up to three replies or one website and one call. Do not mix groups.');
 if(new Set(f.buttons.map(b=>b.title.trim().toLowerCase())).size!==types.length)errors.push('Use unique button titles.');
 for(const b of f.buttons){
  if(!plain(b.title)||!b.title.trim()||b.title.length>20)errors.push('Button titles must be static and 1–20 characters.');
  if(b.type==='PHONE'&&!/^\+[1-9]\d{7,14}$/.test(b.target))errors.push('Use a phone number in international +country format.');
  if(b.type==='URL'&&!publicWebsite(b.target))errors.push('Use a public HTTPS website without query, login, fragment or variables.');
  if(b.type==='QUICK_REPLY'&&b.target)errors.push('Quick replies cannot contain destinations.');
 }
 return [...new Set(errors)];
}
export function content(f:Form,id:string){
 if(!isForm(f)||issues(f).length)throw Error('Invalid template');
 const component=f.kind==='twilio/text'?{body:f.body}:{body:f.body,...(f.header&&{header_text:f.header}),...(f.footer&&{footer:f.footer}),
  actions:f.buttons.map(({title,type,target},i)=>({type,title,...(type==='URL'?{url:target}:type==='PHONE'?{phone:target}:{id:`reply_${i+1}`})}))};
 return {friendly_name:`${f.name}_w${id.replaceAll('-','')}`,language:f.language,variables:Object.fromEntries(f.fields.map((v,i)=>[String(i+1),v.sample])),types:{[f.kind]:component}};
}