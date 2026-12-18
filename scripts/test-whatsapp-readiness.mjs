import assert from 'node:assert/strict';
import fs from 'node:fs';
import {whatsappReadiness} from '../src/lib/server/whatsapp-readiness.ts';

const empty=whatsappReadiness({});
assert.equal(empty.transportConfigured,false);
assert(Object.values(empty.checks).every(v=>v===false));
assert.equal(empty.operationsEnabled,false);
assert.equal(empty.providerVerified,false);
const fake={
 WELMITY_TWILIO_ACCOUNT_SID:'AC'+'a'.repeat(32),
 WELMITY_TWILIO_API_KEY_SID:'SK'+'b'.repeat(32),
 WELMITY_TWILIO_API_KEY_SECRET:'synthetic-test-secret',
 WELMITY_WHATSAPP_FROM:'whatsapp:+12025550124',
 WELMITY_TWILIO_WHATSAPP_CONTENT_SID:'HX'+'c'.repeat(32),
 WELMITY_WHATSAPP_ENABLED:'true',
 WELMITY_ADMIN_MOBILE_VERIFICATION_ENABLED:'true',
 WELMITY_WHATSAPP_OPERATIONS_ENABLED:'true'
};
const valid=whatsappReadiness(fake);
assert.equal(valid.transportConfigured,true);
assert(Object.values(valid.checks).every(Boolean));
assert.equal(valid.otpTransportFlag,true);
assert.equal(valid.mobileVerificationFlag,true);
assert.equal(valid.operationsEnabled,false);
assert.equal(valid.providerVerified,false);
assert.equal(whatsappReadiness({...fake,WELMITY_WHATSAPP_ENABLED:'TRUE'}).otpTransportFlag,false);
assert.equal(whatsappReadiness({...fake,WELMITY_WHATSAPP_FROM:'invalid'}).transportConfigured,false);
assert.equal(whatsappReadiness({...fake,WELMITY_TWILIO_API_KEY_SECRET:' '}).transportConfigured,false);
assert.equal(whatsappReadiness({...fake,WELMITY_TWILIO_WHATSAPP_CONTENT_SID:'invalid'}).checks.otpTemplate,false);
for(const [key,value] of Object.entries(fake))if(key.includes('SID')||key.includes('SECRET')||key.endsWith('_FROM'))assert(!JSON.stringify(valid).includes(value));
const route=fs.readFileSync(new URL('../src/app/api/welmity-admin/route.ts',import.meta.url),'utf8');
assert(route.includes("if(m==='whatsapp-readiness'){if(!a.is_owner||a.must_change_password)fail(403,'Owner access required.');return whatsappReadiness();}"));
const ui=fs.readFileSync(new URL('../src/app/admin/communications-overview.tsx',import.meta.url),'utf8');
assert(ui.includes("workspace==='whatsapp'?<WhatsAppReadiness/>"));
console.log('PASS: WhatsApp configuration validation, secret masking, disabled operational delivery, owner API guard and dashboard integration. No external calls.');
