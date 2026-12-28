import type { Metadata } from 'next';
import {cache} from 'react';
import {origin,publicPaths} from './search-config.mjs';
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
// M02 first wave. Expand only in a separately reviewed release, never on evidence alone.
const releasePaths=new Set<string>(publicPaths);
const clean=(text:string)=>text.replace(/\s+/g,' ').trim();
function eligible(e:PublicEntity) {
  if(!releasePaths.has(e.path))return false;
  const rule=overrides.get(e.path);
  const base=e.translationGroup&&overrides.get(e.translationGroup);
  if(base&&(base.index===false||base.published===false||base.canonicalPath&&base.canonicalPath!==e.translationGroup))return false;
  return validEntity(e) && rule?.published!==false && rule?.index!==false;
}
export async function resolveSearch(entity:PublicEntity) {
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
  const label=clean(entity.title||entity.name)||clean(entity.name);
  const title=/\bwelmity\b/i.test(label)?label:`${label} | WELMITY`;
  const summary=clean(entity.summary);
  const description=summary.length>180?summary.slice(0,177).replace(/\s+\S*$/,'')+'…':summary;
  return {entity,title,description,primary,url:origin+target,sitemap:primary&&rule?.sitemap!==false,lastModified};
}
export const searchPage=cache(async(path:string)=>{
  const e=await publicEntity(path);
  return e?resolveSearch(e):null;
});

export async function alternates(e:PublicEntity,group?:PublicEntity[]):Promise<Record<string,string>|undefined>{
  if(!e.translationGroup)return undefined;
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
  const targets=await Promise.all(paths.map(async p=>await searchPage(localizedPath(p,page.entity.locale||'en'))??searchPage(p)));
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
    openGraph:{type:entity.kind==='article'?'article':'website',siteName:'WELMITY',title,description,url,images:[image]},
    twitter:{card:'summary_large_image',title,description,images:[image]},
    robots:indexingActive ? {index:true, follow:true} : excluded.robots,
  };
}