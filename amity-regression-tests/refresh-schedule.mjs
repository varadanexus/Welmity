import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {run,readIndex} from '../amity-refresh-managed.mjs';
const root=fs.mkdtempSync(path.join(os.tmpdir(),'amity-managed-test-'));const file=path.join(root,'public/amity-medical/index.json');
try{fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(path.join(root,'package.json'),'{"name":"welmity"}');for(const f of ['refresh-amity-medical.mjs','amity-medical-index.mjs','amity-medical-refresh-safety.mjs','amity-wiki-labels.mjs'])fs.writeFileSync(path.join(root,f),'// fixture');
const terms=Object.fromEntries(Array.from({length:5000},(_,i)=>['term'+i,['disease','cancer care','DOID:'+i]]));const x={schema:1,generatedAt:'old',terms,counts:{disease:5000},sources:{doid:{concepts:12468,sha256:'a'.repeat(64)},mondo:{concepts:31828,sha256:'b'.repeat(64)},wikidata:{entities:100,limit:1000,status:'completed bounded import'},rxnorm:{status:'imported'}}};fs.writeFileSync(file,JSON.stringify(x));const original=readIndex(file).hash;
const runner=mutate=>(_exe,_args,opts)=>{assert.equal(opts.env.CLOUDFLARE_AI_TOKEN,undefined);const f=path.join(opts.cwd,'public/amity-medical/index.json');const v=JSON.parse(fs.readFileSync(f,'utf8'));mutate(v);fs.writeFileSync(f,JSON.stringify(v));return {status:0}};
assert.equal(run(root,{runner:runner(v=>v.generatedAt='new')}),'unchanged');assert.equal(readIndex(file).hash,original);
assert.throws(()=>run(root,{runner:runner(v=>v.sources.wikidata.status='partial')}),/incomplete/);assert.equal(readIndex(file).hash,original);
assert.throws(()=>run(root,{runner:()=>({status:1})}),/failed/);assert.equal(readIndex(file).hash,original);
assert.equal(run(root,{runner:runner(v=>{v.terms.extra=['disease','','DOID:99999'];v.counts.disease++})}),'updated');assert.equal(readIndex(file).x.counts.disease,5001);
assert.equal(run(root,{mode:'rollback'}),'rollback');assert.equal(readIndex(file).hash,original);
fs.mkdirSync(path.join(root,'.amity-maintenance/refresh.lock'));assert.throws(()=>run(root,{runner:runner(()=>{})}),/lock exists/);
assert.equal(JSON.parse(fs.readFileSync(path.join(root,'.amity-medical-history.json'),'utf8')).length,5);
console.log('PASS: isolated staging, credential exclusion, unchanged detection, partial-source rejection, failed-import preservation, validated publication, rollback, lock and history. No network or DB calls.');
}finally{fs.rmSync(root,{recursive:true,force:true});}
