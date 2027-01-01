import {modes,weekdays} from './admin/clinical-fields';
export {modes,weekdays};
export type WindowChange={action:string;target:string;days:string[];start:string;end:string;zone:string;mode:string;duration:string;from:string;until:string;exceptions:string;notes:string};
export const blank=(zone=''):WindowChange=>({action:'Add',target:'',days:[],start:'',end:'',zone,mode:'',duration:'',from:'',until:'',exceptions:'',notes:''});
export const dateOK=(s:string)=>/^20\d{2}-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
const time=(s:string)=>/^([01]\d|2[0-3]):[0-5]\d$/.test(s)?+s.slice(0,2)*60 + +s.slice(3):-1;
export const actions=['Add','Replace','Discontinue'];
export function validShape(rows:unknown):rows is WindowChange[]{
 const keys=Object.keys(blank());
 return Array.isArray(rows)&&rows.length>0&&rows.length<=8&&rows.every(w=>w&&Object.keys(w).length===keys.length&&keys.every(k=>k==='days'?Array.isArray(w.days)&&w.days.length<=7&&w.days.every((d:string)=>weekdays.includes(d)):typeof w[k]==='string'&&w[k].length<=(k==='notes'?500:k==='exceptions'?240:80))&&actions.includes(w.action));
}
type Row=Record<string,any>;
export function describe(w:WindowChange,windows:Row[]=[]){
 const prior=windows.find(x=>x.key===w.target);
 return [w.action,prior?`${prior.day} ${prior.start_time}–${prior.end_time} ${prior.zone} (${prior.starts_on} – ${prior.expires_on})`:'',w.action==='Discontinue'?`from ${w.from}`:`${w.days.join(', ')} ${w.start}–${w.end} ${w.zone} · ${w.mode} · ${w.duration} min · ${w.from} – ${w.until}`,w.exceptions&&`Exclude: ${w.exceptions}`,w.notes].filter(Boolean).join(' · ');
}
export function windowProblem(rows:WindowChange[],card:Row){
 if(!validShape(rows))return 'Provide one to eight consultation changes.';
 if(!card?.windows||card.more_hours)return 'Refresh the authorized schedule before continuing.';
 const existing:Row[]=card.windows,targets=new Set<string>(),slots=new Map<number,{from:number;end:number}[]>();
 const day=86400000,iso=(n:number)=>new Date(n).toISOString().slice(0,10);
 for(const [i,w] of rows.entries()){
  const prior=existing.find(x=>x.key===w.target),title=`Window ${i+1}: `;
  if(w.action!=='Add'&&(!prior||targets.has(w.target))||w.action==='Add'&&w.target)return title+'select a distinct existing window.';
  if(prior)targets.add(w.target);
  if(!dateOK(w.from)||w.from<card.starts_on||card.expires_on&&w.from>card.expires_on||prior&&(w.from<prior.starts_on||w.from>prior.expires_on))return title+'check the effective date against the affiliation and selected window.';
  if(w.action==='Discontinue')continue;
  if(!w.days.length||new Set(w.days).size!==w.days.length||!modes.includes(w.mode))return title+'choose weekdays and mode.';
  if(time(w.start)<0||!/^\d{1,3}$/.test(w.duration)||+w.duration<5||+w.duration>240||time(w.end)-time(w.start)<+w.duration)return title+'use ordered times and a duration of 5–240 minutes that fits.';
  if(!dateOK(w.until)||w.until<w.from||Date.parse(w.until)-Date.parse(w.from)>366*day||card.expires_on&&w.until>card.expires_on)return title+'check end date and affiliation (maximum 366 days apart).';
  if(!w.zone||existing.some(x=>x.zone!==w.zone)||rows.some(x=>x.action!=='Discontinue'&&x.zone!==w.zone))return title+'use the existing schedule time zone for overlap checks. Mixed zones require EMS review.';
  try{new Intl.DateTimeFormat('en',{timeZone:w.zone})}catch{return title+'enter a valid IANA time zone.'}
  const exclusions=w.exceptions?w.exceptions.split(',').map(x=>x.trim()):[];
  if(exclusions.some(s=>!dateOK(s)||s<w.from||s>w.until))return title+'use comma-separated YYYY-MM-DD exceptions inside the window.';
  let count=0;
  for(let n=Date.parse(w.from);n<=Date.parse(w.until);n+=day){
   const date=iso(n),weekday=weekdays[(new Date(n).getUTCDay()+6)%7];
   if(!w.days.includes(weekday)||exclusions.includes(date))continue;
   const from=n+time(w.start)*60000,end=n+time(w.end)*60000;
   const today=slots.get(n)||[];
   if(today.some(x=>x.from<end&&from<x.end))return title+`overlaps another proposal on ${date}.`;
   for(const x of existing){
    if(x.day!==weekday||date<x.starts_on||date>x.expires_on||rows.some(y=>y.target===x.key&&date>=y.from))continue;
    const exception=x.periods?.find((e:Row)=>e.from<=date&&e.until>=date);
    if(exception&&exception.type!=='Replacement window')continue;
    if(time(exception?.start||x.start_time)<time(w.end)&&time(w.start)<time(exception?.end||x.end_time))return title+`overlaps current hours on ${date}. Choose Replace or change times.`;
   }
   today.push({from,end});slots.set(n,today);count++;
  }
  if(!count)return title+'no consultation day remains in this range.';
 }
}