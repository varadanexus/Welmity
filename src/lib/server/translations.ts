import 'server-only';
import {localeOf,localizedPath,type Locale} from '../locales';
import {readPublic} from '../catalog-server';
import {readPublishedCms} from '../cms-server';
import {cache} from 'react';
import {translationSource,fingerprint,validWords,draftFor} from './translation-source';
import {releasedLocales} from './search-config.mjs';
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
export const languageRows=cache(async(lang:string)=>{
 const result=new Map<string,Live>();
 if(process.env.WELMITY_USE_REMOTE_CMS!=='true')return result;
 let total:number|undefined;
 for(let n=0;n<100;n++){
  const range:{total?:number}={};
  const query=`select=lang,path,source,clinical,digest,copy&lang=eq.${lang}&order=path.asc&limit=150&offset=${result.size}`;
  const batch=await readPublic<Live>('welmity_translations',query,range)??await readPublic<Live>('welmity_translations',query,range);
  if(!batch||range.total===undefined||total!==undefined&&total!==range.total)throw Error('Incomplete language: '+lang);
  total=range.total;
  for(const row of batch){if(row.lang!==lang||result.has(row.path))throw Error('Ambiguous translation');result.set(row.path,row)}
  if(result.size===total)return result;
  if(!batch.length)break;
 }
 throw Error('Truncated language');
});
export async function variants(base:PublicEntity,batch?:Live[],snapshot?:Words):Promise<PublicEntity[]>{
 const rows=batch??await live(base.path);if(!rows.length)return [];
 const cms=snapshot??await readPublishedCms();if(!cms)throw Error('Translation source unavailable');
 const s=translationSource(base,cms);if(!s||s.gaps.length)return [];
 return rows.flatMap((item):PublicEntity[]=>{
  const lang=localeOf(item.lang);
  if(!releasedLocales.includes(lang))return [];
  const copy=item.copy?.['@format']==='delta-1'?{...draftFor(s,lang),...Object.fromEntries(Object.entries(item.copy).filter(([key])=>key!=='@format'))}:item.copy;
  if(lang==='en'||item.path!==base.path||item.source!==s.source||item.clinical!==s.clinical||!validWords(s,copy,true)||fingerprint(s,lang,copy)!==item.digest)return [];
  return [{kind:base.kind,path:localizedPath(base.path,lang),locale:lang,translationGroup:base.path,translationPublished:true,
   audience:'public',published:true,verified:true,name:copy.title,summary:copy.summary,translation:copy,clinical:base.clinical,revision:item.digest,
   related:base.related}];
 });
}