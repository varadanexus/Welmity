import {normal,specialities} from '../specialities';

type Declaration={primary?:string;additional?:string};
const key=(s:string)=>normal(s.replace(/\band\b/gi,'&'));
const catalogue=new Map(specialities.flatMap(s=>[s.name,s.slug].map(label=>[key(label),s] as const)));
// Explicit equivalent labels only. Catalogue search terms include procedures, not specialties.
const medicine=catalogue.get(key('General & Internal Medicine'));
if(medicine)for(const label of ['General Medicine','Internal Medicine'])catalogue.set(key(label),medicine);
export const matchSpecialty=(s:string)=>catalogue.get(key(s));
function additionalValues(text:string){
 const parts=text.split(/[,;\n]/).map(s=>s.trim()).filter(Boolean),values:string[]=[];
 for(let i=0;i<parts.length;i++){
  // A catalogue name can contain a comma (Fertility, IVF & Reproductive Medicine).
  const pair=parts[i+1]&&matchSpecialty(parts[i]+', '+parts[i+1]);
  if(pair&&pair.name.includes(',')){values.push(pair.name);i++}else values.push(parts[i]);
 }
 return values;
}
export function reconcile(p:Declaration){
 const raw=p.primary?.trim()||'',main=matchSpecialty(raw),primary=main?.name||raw;
 const ids=new Set<string>(main?[main.slug]:[]),additional:string[]=[],unknown:string[]=[];
 for(const value of additionalValues(p.additional||'')){
  const item=matchSpecialty(value);
  if(!item){unknown.push(value);additional.push(value);continue}
  if(!ids.has(item.slug)){ids.add(item.slug);additional.push(item.name)}
 }
 return {primary,additional,unknown,main,ids:[...ids],display:{primary,additional:additional.join(', ')},
  wire:{primary:main?.slug||primary,additional:additional.map(v=>matchSpecialty(v)?.slug||v).join(', ')}};
}
export function savedSpecialties(p:Declaration,slugs:string[]=[]){
 const primary=p.primary??slugs[0]??'';
 const additional=[p.additional,...slugs.slice(p.primary==null?1:0).filter(s=>!p.additional?.split(',').some(v=>v.trim()===s))].filter(Boolean).join(', ');
 return reconcile({primary,additional}).display;
}
export function specialtyIssue(p:Declaration,prior:Declaration={},required=false,strict=false){
 const next=reconcile(p),old=reconcile(prior);
 if(required&&!next.primary)return 'Primary specialty: choose one catalogue entry.';
 if(next.primary&&!next.main&&(strict||next.primary!==old.primary))return `Primary specialty: match “${next.primary}” to a catalogue entry.`;
 const unresolved=next.unknown.find(v=>strict||!old.unknown.includes(v));
 if(unresolved)return `Additional specialties: match or remove “${unresolved}” before continuing.`;
 if(next.ids.length>50)return 'Additional specialties: select at most 50 specialties including the primary.';
 return '';
}