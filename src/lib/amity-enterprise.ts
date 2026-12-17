export const categories=['general','appointments','travel','cost','directory','second-opinion','contact','other'] as const;
export const languages=['English','Hindi','Telugu','Arabic','French','Other'] as const;
export const findings=['pass','knowledge-gap','incorrect','unclear','unsafe','language-issue'] as const;
export const gates=['owner-access','privacy-retention','clinical-safety','provider-terms','directory-data','handover','rollback','browser-tests'] as const;
export type Category=typeof categories[number];export type Language=typeof languages[number];export type Finding=typeof findings[number];export type Gate=typeof gates[number];
export type Rule={question:string;answer:string;category:Category;approved:boolean};
export type Source={name:string;url:string;license:string;reviewed:boolean;refresh:'manual'|'existing-schedule'};
export type Review={category:Category;language:Language;finding:Finding;rating:1|2|3|4|5;useful:boolean};
export type Enterprise={paused:boolean;routing:'fixed'|'adaptive';rules:Rule[];sources:Source[];reviews:Review[];checks:Gate[]};
export const initial=():Enterprise=>({paused:false,routing:'fixed',rules:[],sources:[],reviews:[],checks:[]});
const obj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const exact=(v:Record<string,unknown>,keys:string[])=>Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const choice=<T extends string>(v:unknown,a:readonly T[]):v is T=>typeof v==='string'&&(a as readonly string[]).includes(v);
const txt=(v:unknown,max:number):v is string=>typeof v==='string'&&v.trim()===v&&v.length>0&&v.length<=max&&!/[\u0000-\u001f\u007f<>]/.test(v);
function sourceUrl(v:unknown):boolean{if(!txt(v,200))return false;try{const u=new URL(v);return u.protocol==='https:'&&!u.username&&!u.password&&!u.search&&!u.hash&&u.hostname.includes('.')}catch{return false}}
export function validateEnterprise(v:unknown):Enterprise|null{
 if(!obj(v)||!exact(v,['paused','routing','rules','sources','reviews','checks'])||typeof v.paused!=='boolean'||!choice(v.routing,['fixed','adaptive'])||!Array.isArray(v.rules)||v.rules.length>8||!Array.isArray(v.sources)||v.sources.length>8||!Array.isArray(v.reviews)||v.reviews.length>30||!Array.isArray(v.checks)||v.checks.length>gates.length)return null;
 if(!v.rules.every(r=>obj(r)&&exact(r,['question','answer','category','approved'])&&txt(r.question,100)&&txt(r.answer,300)&&choice(r.category,categories)&&typeof r.approved==='boolean'))return null;
 if(new Set(v.rules.map(r=>r.question.toLowerCase())).size!==v.rules.length)return null;
 if(!v.sources.every(s=>obj(s)&&exact(s,['name','url','license','reviewed','refresh'])&&txt(s.name,70)&&sourceUrl(s.url)&&txt(s.license,70)&&typeof s.reviewed==='boolean'&&choice(s.refresh,['manual','existing-schedule'])))return null;
 if(!v.reviews.every(r=>obj(r)&&exact(r,['category','language','finding','rating','useful'])&&choice(r.category,categories)&&choice(r.language,languages)&&choice(r.finding,findings)&&[1,2,3,4,5].includes(r.rating as number)&&typeof r.useful==='boolean'))return null;
 if(!v.checks.every(g=>choice(g,gates))||new Set(v.checks).size!==v.checks.length||new TextEncoder().encode(JSON.stringify(v)).length>14000)return null;
 return v as unknown as Enterprise;
}
export function previewRule(config:Enterprise,question:string){return config.rules.find(r=>r.approved&&r.question.toLowerCase()===question.trim().toLowerCase())?.answer??null;}
export type Provider='cloudflare'|'groq';export type ProviderStats={provider:Provider;attempts:number;accepted:number;totalMs:number};
// Never add a provider or bypass managed reservation. Fixed policy order wins on sparse evidence.
export function preferredOrder<T extends Provider>(providers:readonly T[],stats:readonly ProviderStats[],adaptive:boolean):T[]{
 const p=[...providers];if(!adaptive||p.length!==2)return p;
 const a=stats.find(s=>s.provider===p[0]),b=stats.find(s=>s.provider===p[1]);if(!a||!b||a.attempts<10||b.attempts<10)return p;
 const ar=a.accepted/a.attempts,br=b.accepted/b.attempts;
 if(br-ar>=0.15||(Math.abs(br-ar)<0.05&&br>=0.8&&b.totalMs/b.attempts+500<a.totalMs/a.attempts))return [p[1],p[0]];return p;
}
