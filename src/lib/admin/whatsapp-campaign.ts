export type Source={id:string;revision:number};
export type Audience={manual:string[];excluded:string[];sources:Source[];refresh:boolean};
export type Draft=Audience & {id:string;revision:number;name:string;description:string;category:string;reference:string;tags:string;template:Source|null;zone:string;local:string;step:number};
export const blank:Draft={id:'',revision:0,name:'',description:'',category:'UTILITY',reference:'',tags:'',template:null,zone:'Asia/Kolkata',local:'',step:0,manual:[],excluded:[],sources:[],refresh:false};
export type Contact={id:string;name:string;category:string;suffix:string;reason:string;consent:string};
export type Summary={selected:number;unique:number;duplicates:number;excluded:number;reasons:Record<string,number>;ids:string[]};
export type Entry=Source & {name:string;description:string;category?:string;archived?:boolean;updated_at:string;count:number;template?:string;intended_at?:string;zone?:string;groups?:number;state?:string;review_id?:string;reference?:string;created_at?:string;units?:string;direct?:number};
export const templateTitle=(name?:string)=>name?.replace(/^welmity_/i,'').replace(/[_-]+/g,' ').replace(/\b[a-z]/g,c=>c.toUpperCase())||'Not selected';
export type Option=Source & {name:string;category:string;language:string;body:string;kind:string;status:string;variables:number;reason:string;individual:boolean};
export const filters={query:'',country:'',prefix:'',tag:'',consent:'',active:'',verified:'',type:'',scope:''};
export const steps=['Campaign details','Audience','Template','Personalization','Schedule','Review'];
export const zones=[...new Set(['Asia/Kolkata','UTC',...Intl.supportedValuesOf('timeZone')])];
export function wallTime(ms:number,zone:string){
 const parts=new Intl.DateTimeFormat('sv-SE',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(ms);
 const get=(name:string)=>parts.find(p=>p.type===name)?.value;
 return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}`;
}
// Round-trip both sides of a timezone transition. Reject nonexistent and repeated wall times.
export function instant(local:string,zone:string){
 if(!zones.includes(zone)||!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(local))return null;
 const base=Date.parse(local+'Z');if(!Number.isFinite(base))return null;
 const hits=new Set<number>();
 for(const t of [base-86400000,base,base+86400000]){
  const candidate=base+t-Date.parse(wallTime(t,zone)+'Z');
  if(wallTime(candidate,zone)===local)hits.add(candidate);
 }
 return hits.size===1?new Date([...hits][0]).toISOString():null;
}