import assert from 'node:assert/strict';import fs from 'node:fs';import {sample,summarize} from '../src/lib/amity-performance.ts';
assert.deepEqual(sample('groq','accepted',123.6),{metric:'groq',outcome:'accepted',ms:124});assert.equal(sample('router','cache',-1).ms,0);assert.equal(sample('router','limit',NaN).ms,0);assert.equal(sample('router','unavailable',300000).ms,120000);
const row=(source,metric,outcome,count,total_ms,max_ms)=>({day:'2026-12-17',source,metric,outcome,count,total_ms,max_ms});
const rows=[row('sandbox','cloudflare','accepted',2,900,600),row('sandbox','cloudflare','rejected',1,300,300),row('sandbox','groq','http_error',1,150,150),row('preview','cloudflare','accepted',10,2000,300),row('sandbox','router','cache',1,10,10)];
const cf=summarize(rows,'sandbox','cloudflare');assert.equal(cf.count,3);assert.equal(cf.mean,400);assert.equal(cf.max,600);assert.equal(cf.acceptedRate,100*2/3);assert.equal(summarize(rows,'sandbox','router').acceptedRate,null);assert.equal(summarize([],'preview','groq').mean,null);assert.equal(summarize([],'preview','groq').acceptedRate,null);assert.equal(summarize(rows,'preview','cloudflare').count,10);

console.log('PASS: performance aggregate math functional checks.');
