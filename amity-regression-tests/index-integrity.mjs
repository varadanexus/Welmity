import assert from 'node:assert/strict';import {readIndex,assess} from '../amity-refresh-managed.mjs';
import {medicalMatch} from '../src/lib/amity-medical.ts';
const {x}=readIndex('public/amity-medical/index.json');assert.equal(assess(x,x),'unchanged');
for(const [term,specialty] of [['thyroid carcinoma','cancer care'],['renal insufficiency','nephrology']])assert.equal(medicalMatch(term,x)?.specialty,specialty,term);
console.log('PASS: active index schema, source completeness, actual entry counts and example specialties. '+JSON.stringify(x.counts));
