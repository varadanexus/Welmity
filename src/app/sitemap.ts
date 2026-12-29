import type {MetadataRoute} from 'next';
import {headers} from 'next/headers';
import {publicEntities} from '../lib/server/search-entities';
import {origin} from '../lib/server/search-config.mjs';
import {indexingActive,sitemapInventory} from '../lib/server/search-policy';

export const dynamic = 'force-dynamic';

export default async function sitemap():Promise<MetadataRoute.Sitemap> {
  if (!indexingActive || (await headers()).get('host') !== new URL(origin).host) return [];
  return sitemapInventory(await publicEntities());
}
