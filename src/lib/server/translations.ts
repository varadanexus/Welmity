import 'server-only';
import {localeOf,localizedPath,type Locale} from '../locales';
import {revision} from './revision.mjs';
import {releasedLocales} from './search-config.mjs';
import type {PublicEntity} from './search-entities';

export type Edition={
 locale:Exclude<Locale,'en'>; name:string; summary:string; sections:readonly (readonly [string,string])[];
 published:true; verified:true; translationReviewed:true; reviewedRevision:string;
};
// Module-owned public content, not a machine-translation fallback. Use the canonical English path as group ID.
export const editions:ReadonlyMap<string,readonly Edition[]>=new Map();
export function editionRevision(base:PublicEntity,item:Edition){
 return revision(localizedPath(base.path,item.locale),[base.name,base.summary,base.revision,item.name,item.summary,item.sections], 'edition-1');
}
export function variants(base:PublicEntity):PublicEntity[]{
 const rows=base.editions??editions.get(base.path)??[];
 return rows.flatMap((item):PublicEntity[]=>{
  const lang=localeOf(item.locale);
   if(lang==='en'||!releasedLocales.includes(lang)||rows.filter(r=>r.locale===lang).length!==1||item.published!==true||item.verified!==true||item.translationReviewed!==true||
    typeof item.name!=='string'||typeof item.summary!=='string'||!Array.isArray(item.sections)||
    !item.name.trim()||!item.summary.trim()||!item.sections.length||!item.sections.every(([a,b])=>a.trim()&&b.trim()))return [];
  const current=editionRevision(base,item);
  if(!current||current!==item.reviewedRevision)return [];
  return [{kind:base.kind,path:localizedPath(base.path,lang),locale:lang,translationGroup:base.path,translationReviewed:true,
   audience:'public',published:true,verified:true,name:item.name,summary:item.summary,sections:item.sections,revision:current,
   related:base.related}];
 });
}