import type { Metadata } from 'next';
import {publicCopy,type Presentation} from './search-overrides';
import {cache} from 'react';
import {origin,publicPaths,releasedLocales} from './search-config.mjs';
import {publicEntity,siblings,validEntity,type PublicEntity} from './search-entities';
import {localizedPath} from '../locales';

export const indexingActive = process.env.WELMITY_SEARCH_BUILD === 'active';
export const excluded = {robots:{index:false, follow:false, noarchive:true}} satisfies Metadata;

export type SearchRecord = {
  published: boolean;
  index: boolean;
  sitemap: boolean;
  canonicalPath?: string;
  lastModified?: Date;
};

// Overrides may narrow eligibility but cannot publish a record.
const overrides = new Map<string, Partial<SearchRecord>>();
// Route admission still requires a current public edition, informational or reviewed.
const releasePaths=new Set<string>(publicPaths);
for(const lang of releasedLocales)for(const path of publicPaths)releasePaths.add(localizedPath(path,lang));
const clinicalPath=/^\/(?:specialities|treatments|knowledge)\/[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const releasedForSearch=(path:string)=>releasePaths.has(path)||clinicalPath.test(path)||
 releasedLocales.some(lang=>path.startsWith('/'+lang+'/')&&clinicalPath.test(path.slice(lang.length+1)));
const clean=(text:string)=>text.replace(/\s+/g,' ').trim();
function eligible(e:PublicEntity) {
  if(!releasedForSearch(e.path)||!e.locale||e.locale!=='en'&&!releasedLocales.includes(e.locale))return false;
  const rule=overrides.get(e.path);
  const base=e.translationGroup&&overrides.get(e.translationGroup);
  if(base&&(base.index===false||base.published===false||base.canonicalPath&&base.canonicalPath!==e.translationGroup))return false;
  return validEntity(e) && rule?.published!==false && rule?.index!==false;
}
export async function resolveSearch(entity:PublicEntity,copy?:Map<string,Presentation>) {
  if(!eligible(entity))return null;
  const rule=overrides.get(entity.path);
  const target=rule?.canonicalPath??entity.path;
  const primary=target===entity.path;
  if(!primary){
    const owner=await publicEntity(target);
    if(!owner || !eligible(owner) || (overrides.get(target)?.canonicalPath??target)!==target)return null;
  }
  const date=entity.modified??rule?.lastModified;
  const lastModified=date instanceof Date && date.getTime()<=Date.now()?date:undefined;
  const saved=publicPaths.includes(entity.path)&&!entity.clinical&&!entity.translation?(copy??await publicCopy().catch(()=>new Map<string,Presentation>())).get(entity.path):undefined;
  const manual=saved&&entity.revision&&saved.source===entity.revision?saved:undefined;
  const label=clean(manual?.title||entity.title||entity.name)||clean(entity.name);
  const title=/\bwelmity\b/i.test(label)?label:`${label} | WELMITY`;
  const summary=clean(manual?.description||entity.summary);
  const description=summary.length>180?summary.slice(0,177).replace(/\s+\S*$/,'')+'…':summary;
  return {manual:!!manual,socialTitle:manual?.social_title||title,socialDescription:manual?.social_description||description,entity,title,description,primary,url:origin+target,sitemap:primary&&rule?.sitemap!==false,lastModified};
}
export const searchPage=cache(async(path:string)=>{
  const e=await publicEntity(path);
  return e?resolveSearch(e):null;
});

export async function sitemapInventory(records:PublicEntity[],copy?:Map<string,Presentation>){
 const seen=new Set<string>();
 const entries:{url:string;alternates?:{languages:Record<string,string>};lastModified?:Date}[]=[];
 const families=new Map<string,Record<string,string>|null>();
 const included:PublicEntity[]=[];
 const saved=copy??await publicCopy().catch(()=>new Map<string,Presentation>());
 for(const entity of records){
  const page=await resolveSearch(entity,saved);
  if(!page?.primary||!page.sitemap||seen.has(page.url))continue;
  seen.add(page.url);
  included.push(entity);
  entries.push({url:page.url,...(page.lastModified?{lastModified:page.lastModified}:{})});
  if(!entity.translationGroup)continue;
  const key=entity.kind+':'+entity.translationGroup,locale=entity.locale||'en';
  const family=families.get(key);
  if(family===null||family?.[locale])families.set(key,null);
  else families.set(key,{...family,[locale]:page.url});
 }
 included.forEach((entity,index)=>{
  const family=families.get(entity.kind+':'+entity.translationGroup);
  if(family?.en&&Object.keys(family).length>1)entries[index].alternates={languages:{...family,'x-default':family.en}};
 });
 return entries;
}

export async function alternates(e:PublicEntity,group?:PublicEntity[]):Promise<Record<string,string>|undefined>{
  if(!e.translationGroup||!releasedLocales.length)return undefined;
  const languages:Record<string,string>={};
  for(const sibling of group??await siblings(e.translationGroup)){
    if(sibling.translationGroup!==e.translationGroup || sibling.kind!==e.kind)continue;
    const page=await resolveSearch(sibling);
    if(!page?.primary)continue;
    const locale=sibling.locale||'en';
    if(languages[locale])return undefined;
    languages[locale]=page.url;
  }
  if(!languages.en||!languages[e.locale||'en']||Object.keys(languages).length<2)return;
  return {...languages,'x-default':languages.en};
}

export async function relatedPages(path:string){
  const page=await searchPage(path);
  if(!page?.primary)return [];
  const paths=[...new Set(page.entity.related)].filter(p=>p!==path);
  const targets=await Promise.all(paths.map(async p=>await searchPage(localizedPath(p,page.entity.locale||'en'))));
  return targets.flatMap(t=>t?.primary?[{href:t.entity.path,label:t.entity.name}]:[]).slice(0,3);
}

export async function searchMetadata(path: string): Promise<Metadata> {
  const page = await searchPage(path);
  if (!page) return excluded;
  const {title,description,url,entity}=page;
  const image={url:origin+'/share-image',width:1200,height:630,alt:'WELMITY'};
  return {
    title,description,
    alternates:{canonical:url,languages:page.primary?await alternates(entity):undefined},
    openGraph:{type:entity.kind==='article'?'article':'website',siteName:'WELMITY',title:page.socialTitle,description:page.socialDescription,url,images:[image]},
    twitter:{card:'summary_large_image',title:page.socialTitle,description:page.socialDescription,images:[image]},
    robots:indexingActive ? {index:true, follow:true} : excluded.robots,
  };
}