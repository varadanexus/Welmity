import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';

import {
 validateCustomerProfile,
 sealCustomerProfile,
 openCustomerProfile
} from '../src/lib/server/whatsapp-customer-profile-crypto.ts';

process.env.WELMITY_WHATSAPP_RECIPIENT_KEY=
 randomBytes(32).toString('base64url');

const id=randomUUID();

const profile={
 displayName:'Synthetic QA Customer',
 country:'India',
 language:'English',
 organization:'QA Organization'
};

let passed=0;

function test(name,fn){
 fn();
 passed++;
 console.log('PASS: '+name);
}

const sealed=sealCustomerProfile(id,profile);

test('Profile validation',()=>{
 assert.deepEqual(validateCustomerProfile(profile),profile);
});

test('Encryption and decryption',()=>{
 assert.deepEqual(
  openCustomerProfile(id,sealed.ciphertext,sealed.keyFingerprint),
  profile
 );
});

test('No plaintext in ciphertext',()=>{
 assert(!sealed.ciphertext.includes(profile.displayName));
});

test('Random encryption nonce',()=>{
 assert.notEqual(
  sealCustomerProfile(id,profile).ciphertext,
  sealed.ciphertext
 );
});

test('Recipient identity binding',()=>{
 assert.throws(()=>openCustomerProfile(
  randomUUID(),sealed.ciphertext,sealed.keyFingerprint
 ));
});

test('Tampered authentication tag rejected',()=>{
 const value=sealed.ciphertext;
 const last=value.endsWith('0')?'1':'0';

 assert.throws(()=>openCustomerProfile(
  id,value.slice(0,-1)+last,sealed.keyFingerprint
 ));
});

test('Incorrect fingerprint rejected',()=>{
 assert.throws(()=>openCustomerProfile(
  id,sealed.ciphertext,'0'.repeat(64)
 ));
});

test('Unexpected medical fields rejected',()=>{
 assert.equal(validateCustomerProfile({
  ...profile,diagnosis:'Synthetic'
 }),null);
});

test('Oversized fields rejected',()=>{
 assert.equal(validateCustomerProfile({
  ...profile,displayName:'x'.repeat(151)
 }),null);
});

test('Unicode profile supported',()=>{
 const value={...profile,displayName:'患者テスト'};
 const encrypted=sealCustomerProfile(id,value);

 assert.deepEqual(openCustomerProfile(
  id,encrypted.ciphertext,encrypted.keyFingerprint
 ),value);
});

test('Wrong encryption key rejected',()=>{
 process.env.WELMITY_WHATSAPP_RECIPIENT_KEY=
  randomBytes(32).toString('base64url');

 assert.throws(()=>openCustomerProfile(
  id,sealed.ciphertext,sealed.keyFingerprint
 ));
});

delete process.env.WELMITY_WHATSAPP_RECIPIENT_KEY;

test('Missing encryption key rejected',()=>{
 assert.throws(()=>sealCustomerProfile(id,profile));
});

console.log(`\nPASS: ${passed}/12 customer profile encryption tests`);
console.log('No production credentials, database writes or provider calls.');
