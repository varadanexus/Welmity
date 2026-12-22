import {registerHooks,createRequire} from 'node:module';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {existsSync,statSync} from 'node:fs';
import path from 'node:path';
export function installSourceResolver(srcDir){
 const source=path.resolve(srcDir);
 const inside=p=>{const r=path.relative(source,p);return !r.startsWith('..')&&!path.isAbsolute(r)};
 return registerHooks({resolve(specifier,context,nextResolve){
   if(context.parentURL?.startsWith('file:')&&inside(fileURLToPath(context.parentURL))){
     if(specifier==='next/server') return nextResolve(pathToFileURL(createRequire(path.join(source,'..','package.json')).resolve('next/server')).href,context);
     if(specifier.startsWith('.')||specifier.startsWith('@/')){
       const target=specifier.startsWith('@/')?path.join(source,specifier.slice(2)):path.resolve(path.dirname(fileURLToPath(context.parentURL)),specifier);
       if(inside(target)&&!existsSync(target))for(const f of [target+'.ts',target+'.tsx',target+'.mjs',target+'/index.ts',target+'/index.tsx'])if(inside(f)&&existsSync(f)&&statSync(f).isFile())return nextResolve(pathToFileURL(f).href,context);
     }
   }
   return nextResolve(specifier,context);
 }});
}
