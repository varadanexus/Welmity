import assert from 'node:assert/strict';import fs from 'node:fs';
import {detectScripts,scriptCoverage,localGreeting,greetings} from '../src/lib/amity-language.ts';
assert.deepEqual(detectScripts('thyroid 甲状腺癌'),['Latin','Han']);assert.deepEqual(detectScripts('నమస్కారం'),['Telugu']);assert.deepEqual(detectScripts('مرحبا'),['Arabic']);assert.deepEqual(detectScripts('123'),['Other / unclassified']);
for(const [,word,reply] of greetings){assert.equal(localGreeting(word),reply);assert.equal(localGreeting(word+'!'),reply);assert.equal(localGreeting(word+' severe chest pain'),null);}
assert.equal(localGreeting('bonjour cancer'),null);assert.equal(localGreeting('unknown'),null);
const rows=scriptCoverage({'甲状腺癌':['disease','cancer care','Q1'],'thyroid 甲状腺癌':['ambiguous','','Q1'],'metformin':['medication','','Rx1'],bad:null});assert.equal(rows.find(x=>x.script==='Han').total,2);assert.equal(rows.find(x=>x.script==='Latin').medication,1);assert.equal(rows.find(x=>x.script==='Han').ambiguous,1);

console.log('PASS: language and script coverage functional checks.');
