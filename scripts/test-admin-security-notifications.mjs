import assert from 'node:assert/strict';
import {noticeEnabled,buildSecurityNotice} from '../src/lib/admin/security-notice.ts';
const email='person@welmity.com',env={NODE_ENV:'development',WELMITY_ADMIN_ORIGIN:'http://localhost:3000',WELMITY_ADMIN_SECURITY_NOTICES_ENABLED:'true',WELMITY_EMAIL_ENABLED:'true',WELMITY_ADMIN_OTP_TEST_EMAIL:email};
assert.equal(noticeEnabled(env,email,true,false),true);
for(const [key,value] of [['NODE_ENV','production'],['WELMITY_ADMIN_ORIGIN','https://welmity.com'],['WELMITY_ADMIN_SECURITY_NOTICES_ENABLED','false'],['WELMITY_EMAIL_ENABLED','false'],['WELMITY_ADMIN_OTP_TEST_EMAIL','someone@welmity.com']])assert.equal(noticeEnabled({...env,[key]:value},email,true,false),false);
assert.equal(noticeEnabled(env,email,false,false),false);assert.equal(noticeEnabled(env,email,true,true),false);
assert.equal(noticeEnabled({...env,WELMITY_ADMIN_OTP_TEST_EMAIL:'a@example.com'},'a@example.com',true,false),false);
console.log('PASS: local trial, explicit enablement, verified allowlisted email, owner excluded');
const id='d8a719d5-1290-4a74-bc28-9e627ddf2a10',at='2026-12-16T11:00:00.000Z';
for(const kind of ['password_changed','password_recovered_email','password_recovered_whatsapp']){const m=buildSecurityNotice(kind,at,id);assert.match(m.htmlbody,/cid:welmity-brand-logo/);assert.match(m.htmlbody,/Beyond Borders\. Closer to Care\./);assert.ok(m.textbody.includes(id));assert.ok(m.textbody.includes('2026-12-16 11:00:00 UTC'));assert.ok(m.htmlbody.includes('2026-12-16 11:00:00 UTC'));assert.ok(m.textbody.includes('Do not share passwords or verification codes'));}
assert.throws(()=>buildSecurityNotice('<script>',at,id));assert.throws(()=>buildSecurityNotice('password_changed','<script>',id));assert.throws(()=>buildSecurityNotice('password_changed',at,'<script>'));
console.log('PASS: all three security email variants, timestamp, inline brand image and validated event references');
console.log('Helper checks only. Live database claim, history isolation and provider acceptance require integration tests.');
