import {mkdirSync,readFileSync,writeFileSync,renameSync,existsSync} from 'node:fs';
import {dirname,relative,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {publicPaths} from '../src/lib/server/search-config.mjs';

// Next's server-only marker is a bundler boundary, not a standalone Node package.
// Keep the originals protected. Adapt only this closed server graph, never a global alias.
const lib=fileURLToPath(new URL('../src/lib/',import.meta.url));
const out=fileURLToPath(new URL('../netlify/search-runtime/generated/',import.meta.url));
const files=new Set(['cms-server','catalog-server',...[
 'indexnow','indexnow-config','search-entities','search-policy','search-overrides','clinical-public',
 'knowledge-copy','guide-copy','guide-words','clinical-source','editorial','translations','translation-source','language-packs','edition-fields',
 'shell-words','page-fields','page-drafts','cms-drafts'
].map(name=>'server/'+name)]);
const pathTo=(dir,target)=>'./'+relative(dir,target).split(sep).join('/');

export function prepareSearchRuntime({sources,templates,search}){
 const build=search==='active'&&process.env.BRANCH==='main'?process.env.DEPLOY_ID:'';
 if(search==='active'&&process.env.WELMITY_INDEXNOW==='enabled'&&!build)throw Error('Expected main production release');
 if(build&&(!/^[a-f0-9]{24}$/.test(build)||!publicPaths.every(p=>/^[a-f0-9]{64}$/.test(sources[p]))||
   !['managed','knowledge','specialities','treatments'].every(k=>/^[a-f0-9]{64}$/.test(templates[k]))))throw Error('Invalid search release inputs');
 // Only these non-secret inputs from the same Next config evaluation may be embedded.
 const constants={WELMITY_OUTBOUND_BUILD:build||'',WELMITY_SEARCH_BUILD:search,
  WELMITY_SEARCH_SOURCES:JSON.stringify(sources),WELMITY_CLINICAL_TEMPLATES:JSON.stringify(templates)};
 for(const name of files){
  const source=resolve(lib,name+'.ts'),dest=resolve(out,name+'.ts'),dir=dirname(dest);
  const reads=pathTo(dir,resolve(lib,'server/publication-reads'));
  let text=readFileSync(source,'utf8').replaceAll('\r\n','\n');
  text=text.replace(/(\bfrom\s*['"])(\.{1,2}\/[^'"\n]+)(['"])/g,(_,prefix,spec,end)=>{
   const target=resolve(dirname(source),spec);
   if(!target.startsWith(lib))throw Error('Unexpected search import');
   return prefix+(files.has(relative(lib,target).split(sep).join('/'))?spec:pathTo(dir,target))+end;
  });
  const timeout=['cms-server','catalog-server'].includes(name)?',sourceTimeout':'';
  text=text.replace(/^import 'server-only';$/m,`import '${reads}';`)
   .replace("import {cache} from 'react';",`import {publicationCache as cache${timeout}} from '${reads}';`)
   .replaceAll('AbortSignal.timeout(5000)','sourceTimeout()');
  for(const [key,value] of Object.entries(constants))text=text.replaceAll('process.env.'+key,()=>`String(${JSON.stringify(value)})`);
  if(text.includes("'server-only'")||text.includes("from 'react'")||(['cms-server','catalog-server'].includes(name)&&!text.includes('signal:sourceTimeout()')))throw Error('Review search runtime adapter: '+name);
  if(existsSync(dest)&&readFileSync(dest,'utf8')===text)continue;
  mkdirSync(dir,{recursive:true});
  const temp=dest+'.'+process.pid+'.tmp';
  writeFileSync(temp,text);renameSync(temp,dest);
 }
}