import type {MetadataRoute} from 'next';
import {headers} from 'next/headers';
import {publicEntities,type PublicEntity} from '../lib/server/search-entities';
import {origin} from '../lib/server/search-config.mjs';
import {indexingActive,resolveSearch,alternates} from '../lib/server/search-policy';

export const dynamic = 'force-dynamic';

export default async function sitemap():Promise<MetadataRoute.Sitemap> {
  if (!indexingActive || (await headers()).get('host') !== new URL(origin).host) return [];
  const entries: MetadataRoute.Sitemap = [];
  const seen = new Set<string>();
  const records=await publicEntities();
  const families=new Map<string,PublicEntity[]>();
  for(const entity of records){
    const key=entity.translationGroup??entity.path;
    const family=families.get(key)??[];
    family.push(entity);families.set(key,family);
  }
  for (const entity of records) {
    const page=await resolveSearch(entity);
    if (!page?.primary || !page.sitemap || seen.has(page.url)) continue;
    seen.add(page.url);
    const family=families.get(entity.translationGroup??entity.path);
    const languages=family&&family.length>1?await alternates(entity,family):undefined;
    entries.push({url:page.url,...(languages?{alternates:{languages}}:{}), ...(page.lastModified ? {lastModified:page.lastModified} : {})});
  }
  return entries;
}
