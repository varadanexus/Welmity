import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {publicPaths} from '../src/lib/server/search-config.mjs';

// Source fingerprints, not build timestamps. Keep shared editorial dependencies here.
const dependencies={
 '/':['components/premium-home.tsx','lib/family-questions.ts','components/editorial.tsx','lib/cms-fields.ts'],
 '/about':['lib/cms-fields.ts','components/editorial.tsx'], '/services':['lib/cms-fields.ts'],
 '/faq':['components/questions.tsx','lib/patient-faq.ts'], '/knowledge':['lib/knowledge.ts'],
 '/treatments':['lib/specialities.ts'], '/destinations':['lib/public-catalog.ts'],
 '/destinations/india':['lib/public-catalog.ts','components/guide-detail.tsx'],
};
export const sources=Object.fromEntries(publicPaths.map(path=>{
 const route=path==='/destinations/india'?'/destinations/[slug]':path==='/'?'':path;
 const hash=createHash('sha256');
 for(const file of [`app${route}/page.tsx`,...(dependencies[path]??[])]){
  hash.update(readFileSync(new URL('../src/'+file,import.meta.url),'utf8').replaceAll('\r\n','\n')).update('\0');
 }
 return [path,hash.digest('hex')];
}));