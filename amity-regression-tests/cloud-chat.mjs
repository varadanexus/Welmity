import assert from 'node:assert/strict';
import fs from 'node:fs';
import {parseSocial,socialHistory,socialOutput,createRouter} from '../src/lib/amity-cloud-chat.ts';
const dialog=[{role:'visitor',text:'How are you doing?'},{role:'guide',text:'Ready to help! How are you?'},{role:'visitor',text:'good thank you for asking'}];
assert.deepEqual(parseSocial({kind:'social',messages:socialHistory(dialog)}),[{role:'user',content:'How are you doing?'},{role:'assistant',content:'Ready to help! How are you?'},{role:'user',content:'good thank you for asking'}]);
assert.equal(parseSocial({kind:'social',messages:[{role:'user',content:'my name is Alice'}]}),null);
assert.equal(parseSocial({kind:'social',messages:[{role:'user',content:'I have chest pain'}]}),null);
assert.equal(socialOutput('Take a dose of medicine.'),null);
assert.deepEqual(socialHistory([{role:'visitor',text:'hello'},{role:'guide',topic:'hospitals',text:'Directory'},{role:'visitor',text:'thank you'}]),[{role:'user',content:'thank you'}]);
let now=Date.parse('2026-12-16T10:00Z'),calls=[];const run=createRouter(()=>now);
const generator=async p=>{calls.push(p);return p==='cloudflare'?{text:null,cooldownMs:120000}:{text:'A warm response.'};};
assert.equal((await run('approved-services','a',['cloudflare','groq'],generator)).source,'model');assert.deepEqual(calls,['cloudflare','groq']);
assert.equal((await run('approved-services','b',['cloudflare','groq'],generator)).source,'cache');assert.equal(calls.length,2);
assert.equal((await run(null,'b',['cloudflare','groq'],generator)).source,'model');assert.equal(calls.at(-1),'groq');assert.equal(calls.length,3);
const fair=createRouter(()=>now);const gen=async()=>({text:'A friendly response.'});
for(let i=0;i<12;i++){now+=60000;assert.equal((await fair(null,'a',['cloudflare'],gen)).source,'model');}
assert.equal((await fair(null,'a',['cloudflare'],gen)).source,'limit');assert.equal((await fair(null,'b',['cloudflare'],gen)).source,'model');
now+=86400000;assert.equal((await fair(null,'a',['cloudflare'],gen)).source,'model');

console.log('PASS: provider routing and local budgets functional checks.');
