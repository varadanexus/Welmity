import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
export const version='6.5.438';
export function prepare(root=path.dirname(fileURLToPath(import.meta.url))){
 const source=path.join(root,'node_modules','pdfjs-dist'),target=path.join(root,'public','welmity-pdf',version);
 const actual=JSON.parse(fs.readFileSync(path.join(source,'package.json'),'utf8')).version;
 if(actual!==version)throw Error('Expected pdfjs-dist '+version+'; received '+actual);
 const worker=path.join(source,'build','pdf.worker.min.mjs');
 if(!fs.statSync(worker).isFile())throw Error('Local PDF worker missing');
 fs.mkdirSync(target,{recursive:true});
 fs.copyFileSync(worker,path.join(target,'pdf.worker.min.mjs'));
 for(const name of ['cmaps','standard_fonts','wasm','iccs']){
  const dir=path.join(source,name);
  if(fs.existsSync(dir))fs.cpSync(dir,path.join(target,name),{recursive:true,force:true});
 }
 console.log('PASS: matching local PDF worker and bundled resources prepared.');
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))try{prepare()}catch(e){console.error('BLOCKED: '+e.message);process.exitCode=1}
