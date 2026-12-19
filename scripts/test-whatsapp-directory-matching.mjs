import assert from 'node:assert/strict';

import {
 normalizeDirectoryPhone,
 directoryPhoneMatches
} from '../src/lib/admin/whatsapp-directory-matching.ts';

const cases=[
 ['International format',()=>assert.equal(
  normalizeDirectoryPhone('+12025550123'),'+12025550123'
 )],

 ['Formatted international number',()=>assert.equal(
  normalizeDirectoryPhone('+1 (202) 555-0123'),'+12025550123'
 )],

 ['Exact international match',()=>assert.equal(
  directoryPhoneMatches('+1 202 555 0123','+12025550123'),true
 )],

 ['Different numbers rejected',()=>assert.equal(
  directoryPhoneMatches('+12025550123','+12025550124'),false
 )],

 ['Local number rejected',()=>assert.equal(
  normalizeDirectoryPhone('2025550123'),null
 )],

 ['Suffix-only matching rejected',()=>assert.equal(
  directoryPhoneMatches('0123','+12025550123'),false
 )],

 ['Invalid country prefix rejected',()=>assert.equal(
  normalizeDirectoryPhone('+02025550123'),null
 )],

 ['Alphabetic characters rejected',()=>assert.equal(
  normalizeDirectoryPhone('+1202ABC0123'),null
 )],

 ['Extensions rejected',()=>assert.equal(
  normalizeDirectoryPhone('+12025550123 ext 4'),null
 )],

 ['Empty values never match',()=>assert.equal(
  directoryPhoneMatches('',''),false
 )],

 ['Null values rejected',()=>assert.equal(
  directoryPhoneMatches(null,null),false
 )],

 ['Oversized numbers rejected',()=>assert.equal(
  normalizeDirectoryPhone('+1234567890123456'),null
 )]
];

for(const [name,test] of cases){
 test();
 console.log('PASS: '+name);
}

console.log(`PASS: ${cases.length}/${cases.length} directory matching tests`);
console.log('No database writes or provider calls.');
