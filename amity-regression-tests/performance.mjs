import assert from 'node:assert/strict';import fs from 'node:fs';import {sample,summarize,performanceChannelAllowed} from '../src/lib/amity-performance.ts';
assert.deepEqual(sample('groq','accepted',123.6),{metric:'groq',outcome:'accepted',ms:124});assert.equal(sample('router','cache',-1).ms,0);assert.equal(sample('router','limit',NaN).ms,0);assert.equal(sample('router','unavailable',300000).ms,120000);
const row=(source,metric,outcome,count,total_ms,max_ms)=>({day:'2026-12-17',source,metric,outcome,count,total_ms,max_ms});
const rows=[row('sandbox','cloudflare','accepted',2,900,600),row('sandbox','cloudflare','rejected',1,300,300),row('sandbox','groq','http_error',1,150,150),row('preview','cloudflare','accepted',10,2000,300),row('sandbox','router','cache',1,10,10)];
const cf=summarize(rows,'sandbox','cloudflare');assert.equal(cf.count,3);assert.equal(cf.mean,400);assert.equal(cf.max,600);assert.equal(cf.acceptedRate,100*2/3);assert.equal(summarize(rows,'sandbox','router').acceptedRate,null);assert.equal(summarize([],'preview','groq').mean,null);assert.equal(summarize([],'preview','groq').acceptedRate,null);assert.equal(summarize(rows,'preview','cloudflare').count,10);

const prod=[...rows,row('production','cloudflare','accepted',3,1200,500),row('production','router','model',3,1800,800)];
assert.equal(summarize(prod,'production','cloudflare').count,3);assert.equal(summarize(prod,'sandbox','cloudflare').count,3);assert.equal(summarize(prod,'preview','cloudflare').count,10);
for(const environment of ['production','development','test',undefined])for(const managed of ['true','false',undefined])for(const source of ['production','sandbox','preview'])for(const master of [true,false])for(const enabled of [true,false])assert.equal(performanceChannelAllowed(environment,managed,source,master,enabled),managed==='true'&&(source==='production'?environment==='production'&&master&&enabled:environment==='development'));
const route=fs.readFileSync('src/app/api/welmity-concierge/route.ts','utf8'),admin=fs.readFileSync('src/app/api/welmity-admin/route.ts','utf8'),db=fs.readFileSync('src/lib/admin/amity-performance-db.ts','utf8');
assert(route.includes("if(managed&&production&&samples.some(s=>s.metric==='cloudflare'||s.metric==='groq'))await recordPerformance('production',samples)"));
assert(admin.includes("if(b.action==='amity-performance-control-save')return out(await transaction(async c=>{const a=await actor(c,r);if(!a.is_owner||a.must_change_password)fail(403"));
assert(db.includes('public_performance_revision=$2'));assert(db.includes('where d.count<1000'));assert(db.includes('pg_advisory_xact_lock(784392621)'));
console.log('PASS: performance aggregate math, channel isolation, default-off production gate, owner control and bounded counters.');
