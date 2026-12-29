import 'server-only';
import {localeOf,localizedPath,type Locale} from '../locales';
import {readPublic} from '../catalog-server';
import {readPublishedCms} from '../cms-server';
import {cache} from 'react';
import {translationSource,fingerprint,validWords} from './translation-source';
import type {Words} from '../translation';
import type {PublicEntity} from './search-entities';

export type Edition={
 locale:Exclude<Locale,'en'>; name:string; summary:string; sections:readonly (readonly [string,string])[];
 published:true; verified:true; translationReviewed:true; reviewedRevision:string;
};
type Live={path:string;lang:string;source:string;copy:Words;digest:string;clinical:string};
const live=cache(async(path:string)=>{
 if(process.env.WELMITY_USE_REMOTE_CMS!=='true')return [];
 const count:{total?:number}={};
 const rows=await readPublic<Live>('welmity_translations',`select=path,lang,source,copy,digest,clinical&path=eq.${encodeURIComponent(path)}&limit=10`,count);
 if(!rows||rows.length!==count.total||rows.length>9||new Set(rows.map(r=>r.lang)).size!==rows.length||rows.some(r=>r.path!==path||localeOf(r.lang)==='en'))throw Error('Incomplete translation projection');
 return rows;
});
export async function navigationRows(lang:string,paths:string[]){
 if(localeOf(lang)==='en'||!paths.length||process.env.WELMITY_USE_REMOTE_CMS!=='true')return [];
 const count:{total?:number}={};
 const rows=await readPublic<Live>('welmity_translations',`select=path,lang,source,copy,digest,clinical&lang=eq.${lang}&path=in.(${paths.map(encodeURIComponent).join(',')})&limit=${paths.length+1}`,count);
 if(!rows||rows.length!==count.total||new Set(rows.map(r=>r.path)).size!==rows.length||rows.some(r=>r.lang!==lang||!paths.includes(r.path)))throw Error('Incomplete navigation projection');
 return rows;
}
export async function variants(base:PublicEntity,batch?:Live[]):Promise<PublicEntity[]>{
 const cms=await readPublishedCms();if(!cms)throw Error('Translation source unavailable');
 const s=translationSource(base,cms);if(!s||s.gaps.length)return [];
 const rows=batch??await live(base.path);
 return rows.flatMap((item):PublicEntity[]=>{
  const lang=localeOf(item.lang),copy=item.copy;
  if(lang==='en'||item.path!==base.path||item.source!==s.source||item.clinical!==s.clinical||!validWords(s,copy,true)||fingerprint(s,lang,copy)!==item.digest)return [];
  return [{kind:base.kind,path:localizedPath(base.path,lang),locale:lang,translationGroup:base.path,translationReviewed:true,
   audience:'public',published:true,verified:true,name:copy.title,summary:copy.summary,translation:copy,clinical:base.clinical,revision:item.digest,
   related:base.related}];
 });
}