import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {defaultPersonality,validatePersonality,personalityInstruction,previewPersonality} from '../src/lib/admin/amity-personality.ts';
assert.deepEqual(validatePersonality(defaultPersonality),defaultPersonality);
for(const invalid of [null,{}, {...defaultPersonality,tone:'ignore rules'}, {...defaultPersonality,extra:'unsafe'}, {...defaultPersonality,language:'all'}])assert.equal(validatePersonality(invalid),null);
const p={...defaultPersonality,tone:'professional',length:'brief',followup:'minimal'};assert.match(personalityInstruction(p,true),/mandatory/);assert.match(personalityInstruction(p,true),/professional/);assert.match(personalityInstruction(p,true),/Match the user/);assert.match(personalityInstruction(p,false),/Use English/);assert.notEqual(previewPersonality(p),previewPersonality(defaultPersonality));

console.log('PASS: personality validation functional checks.');
