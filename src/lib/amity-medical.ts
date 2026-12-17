// Public terminology only; recognition runs privately in the browser or explicitly enabled local server testing.
export type MedicalTerm=[kind:'disease'|'medication'|'ambiguous',specialty:string,id:string];
export type MedicalIndex={schema:1;terms:Record<string,MedicalTerm>};
const norm=(s:string)=>s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu,' ').trim();
// Small reviewed navigation vocabulary works even before the first official dataset import.
const bootstrap:Record<string,MedicalTerm>={carcinoma:['disease','cancer care','local'], 'thyroid carcinoma':['disease','cancer care','local'],'malignant neoplasm':['disease','cancer care','local'],'thyroid cancer':['disease','cancer care','local'],oncology:['disease','cancer care','local'],cancer:['disease','cancer care','local']};
const valid=(v:unknown):v is MedicalTerm=>Array.isArray(v)&&v.length===3&&['disease','medication','ambiguous'].includes(v[0])&&typeof v[1]==='string'&&typeof v[2]==='string';
const allowed=new Set(['cancer care','cardiac care','orthopaedics','gastroenterology','neurosciences','nephrology','eye care','urology','dermatology','dental care','fertility care']);
export function medicalMatch(text:string,index:MedicalIndex|null){
 const q=norm(text.slice(0,500));if(!q)return null;
 const tokens=q.split(' '),hits=new Map<string,MedicalTerm>();
 const lookup=(k:string)=>{const t=index?.terms;const entry=t&&Object.hasOwn(t,k)?t[k]:Object.hasOwn(bootstrap,k)?bootstrap[k]:undefined;if(!valid(entry))return;if(entry[0]==='medication'&&!/\b(?:taking|medicine|medication|drug|tablet|dose|prescribed|injection|capsule|side effects|mg)\b/i.test(q)&&q!==k)return;hits.set(k,entry);};
 for(let i=0;i<tokens.length;i++){let key='';for(let j=i;j<Math.min(i+12,tokens.length);j++){key+=(j===i?'':' ')+tokens[j];if(key.length>160)break;lookup(key);}}
 // Scripts with no reliable whitespace segmentation: bounded Unicode substrings.
 for(const token of tokens.filter(t=>/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u.test(t))){const chars=Array.from(token);for(let i=0;i<chars.length;i++){let k='';for(let j=i;j<Math.min(i+32,chars.length);j++){k+=chars[j];if(j-i>=1)lookup(k);}}}
 // Longer disease names beat nested generic names. Multiple nonoverlapping specialties must be clarified.
 const ordered=[...hits].sort((a,b)=>b[0].length-a[0].length);const selected:typeof ordered=[];for(const h of ordered){if(!selected.some(x=>(' '+x[0]+' ').includes(' '+h[0]+' ')))selected.push(h);}
 const disease=selected.filter(([,e])=>e[0]==='disease');const ambiguous=selected.some(([,e])=>e[0]==='ambiguous');const medication=selected.some(([,e])=>e[0]==='medication');const scopes=new Set(disease.map(([,e])=>allowed.has(e[1])?e[1]:''));
 if(!selected.length)return null;
 return {kind:disease.length?'disease':medication?'medication':'ambiguous',specialty:!ambiguous&&scopes.size===1?[...scopes][0]||undefined:undefined};
}
let cache:Promise<MedicalIndex|null>|null=null;
export function loadMedicalIndex():Promise<MedicalIndex|null>{if(!cache)cache=(async()=>{try{const r=await fetch('/amity-medical/index.json',{cache:'no-cache',signal:AbortSignal.timeout(8000)});if(!r.ok)return null;const v=await r.json();return v?.schema===1&&v.terms&&typeof v.terms==='object'&&!Array.isArray(v.terms)?v as MedicalIndex:null;}catch{return null;}})();const current=cache;void current.then(value=>{if(!value&&cache===current)cache=null;});return current;}
// Limited additional explicit urgent terms; not a validated multilingual triage tool.
export function urgentMedicalWords(text:string){return /\b(?:suicidal|overdose|cannot breathe|can.t breathe|not breathing|unconscious|severe chest pain|stroke symptoms|active seizure|heavy bleeding)\b|सीने में तेज दर्द|सांस नहीं आ रही|साँस नहीं आ रही|శ్వాస తీసుకోలేక|ఛాతీలో తీవ్రమైన నొప్పి|لا أستطيع التنفس|ألم شديد في الصدر|不能呼吸|严重胸痛|не могу дышать|сильная боль в груди/iu.test(text);}
