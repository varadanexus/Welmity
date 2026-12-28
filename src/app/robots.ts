import type { MetadataRoute } from 'next';
import {origin, privateRoots} from '../lib/server/search-config.mjs';
import {indexingActive} from '../lib/server/search-policy';

export default function robots():MetadataRoute.Robots {
  // Suspended production remains crawlable so crawlers can see noindex.
  const preview = !indexingActive && process.env.WELMITY_SEARCH_BUILD !== 'suspended';
  return {
    rules:preview ? {userAgent:'*',disallow:'/'} : [
      {userAgent:['Googlebot','Google-InspectionTool','Bingbot','Applebot','DuckDuckBot','OAI-SearchBot','PerplexityBot'],
       disallow:privateRoots.flatMap(root=>[`/${root}$`,`/${root}/`,`/${root}?`,`/*/${root}$`,`/*/${root}/`,`/*/${root}?`])},
      {userAgent:['GPTBot','Google-Extended','Applebot-Extended'],disallow:'/'},
      {userAgent:'*',allow:['/indexnow.txt$','/sitemap.xml$'],disallow:'/'},
    ],
    sitemap:`${origin}/sitemap.xml`,
  };
}
