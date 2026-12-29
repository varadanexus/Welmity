import {cache} from 'react';
import {readPublic} from '../catalog-server';
import {publicPaths,privateRoots,retiredPublicPaths} from './search-config.mjs';
export type Presentation={path:string;source:string;title:string;description:string;social_title:string;social_description:string};
export const publicCopy=cache(async()=>{
 const result=new Map<string,Presentation>();
 if(process.env.WELMITY_USE_REMOTE_CMS!=='true')return result;
 const count:{total?:number}={};
 const rows=await readPublic<Presentation>('welmity_search_copy','select=path,source,title,description,social_title,social_description&limit=100',count);
 if(!rows||rows.length!==count.total)throw Error('Search metadata projection unavailable');
 for(const row of rows){
  if(result.has(row.path)||!publicPaths.includes(row.path)||![row.title,row.description,row.social_title,row.social_description].every(x=>typeof x==='string'&&x.length<=300&&!/[<>\u0000-\u001f]/.test(x)))throw Error('Invalid search metadata projection');
  result.set(row.path,row);
 }
 return result;
});
// Only reserved aliases and deliberately retired English slugs. Never match a live namespace.
export function aliasSource(path:string){
 return path.length<=160&&/^\/[a-z0-9]+(?:-[a-z0-9]+)*$/.test(path)&&!privateRoots.includes(path.slice(1))&&!publicPaths.includes(path)&&(path.startsWith('/legacy-')||retiredPublicPaths.includes(path));
}