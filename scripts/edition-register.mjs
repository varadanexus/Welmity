// Editorial inventory only, Node 24. No live CMS, accounts, approvals or database.
import {registerHooks} from 'node:module';
import {writeFileSync} from 'node:fs';
import {publicPaths} from '../src/lib/server/search-config.mjs';
const root=new URL('../src/',import.meta.url).href;
const hooks=registerHooks({resolve(spec,ctx,next){
 if(ctx.parentURL?.startsWith(root)){
  if(spec==='server-only')return {url:'data:text/javascript,export{}',shortCircuit:true};
  if(spec.startsWith('.')&&!/\.[a-z]+$/i.test(spec))spec+='.ts';
  if(spec.endsWith('.json'))return {...next(spec,ctx),importAttributes:{type:'json'}};
 }
 return next(spec,ctx);
}});
const {translationSource,draftFor}=await import('../src/lib/server/translation-source.ts');
const {missingFields}=await import('../src/lib/translation.ts');
hooks.deregister();
const sources=publicPaths.map(path=>translationSource({path,revision:'bundled-inventory',kind:'page'},{}));
const backlog=new Map();
const report=['# M02.11D — bundled default drafts only','Fields repeated on different pages count separately. Filled means not flagged by missingFields, not reviewed. No live CMS, saved revisions or runtime checks.','', '|Locale|Mandatory|Filled|Missing|No missing fields / 15|Largest copy bytes|','|---|---:|---:|---:|---:|---:|'];
for(const lang of ['ar','fr','bn','ru','es','pt','sw','hi','ur']){
 let total=0,missing=0,full=0,bytes=0;
 for(const source of sources){
  const copy=draftFor(source,lang),absent=missingFields(source.original,copy);
  total+=Object.keys(source.original).length;missing+=absent.length;if(!absent.length)full++;
  bytes=Math.max(bytes,Buffer.byteLength(JSON.stringify(copy)));
  for(const key of absent){const text=source.original[key];let item=backlog.get(text);
   if(!item){item={text,pages:new Set(),languages:new Set()};backlog.set(text,item)}
   item.pages.add(source.path);item.languages.add(lang);
  }
 }
 report.push(`|${lang}|${total}|${total-missing}|${missing}|${full}|${bytes}|`);
}
const queue=[...backlog.values()].sort((a,b)=>b.pages.size-a.pages.size).map(({text,pages,languages})=>[text,[...pages],[...languages]]);
report.push('',`${queue.length} distinct outstanding English values. Continue at the first row of edition-missing.json for each language.`, 'Pending: runtime and projection checks, language and clinical review, Owner acceptance. All publication holds remain.');
writeFileSync(new URL('../docs/edition-missing.json',import.meta.url),'[\n'+queue.map(x=>JSON.stringify(x)).join(',\n')+'\n]\n');
writeFileSync(new URL('../docs/edition-register.md',import.meta.url),report.join('\n')+'\n');
console.log(report.join('\n'));