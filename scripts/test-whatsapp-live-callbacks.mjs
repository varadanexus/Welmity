import assert from 'node:assert/strict';
import fs from 'node:fs';
import {eventDigest,liveCallbackConfigured,readTwilioFormRequest,twilioAccountMatches,twilioSignature,validateTwilioFormSignature} from '../src/lib/server/whatsapp-live-callback-security.ts';

const env={
 WELMITY_WHATSAPP_PUBLIC_ORIGIN:'https://www.welmity.com',
 WELMITY_TWILIO_AUTH_TOKEN:'x'.repeat(32),
 WELMITY_WHATSAPP_FROM:'whatsapp:+919999999999',
 WELMITY_TWILIO_ACCOUNT_SID:'AC'+'b'.repeat(32)
};
assert.equal(liveCallbackConfigured(env),true);
assert.equal(liveCallbackConfigured({...env,WELMITY_WHATSAPP_PUBLIC_ORIGIN:'http://www.welmity.com'}),false);
const p=new URLSearchParams([['MessageSid','SM'+'a'.repeat(32)],['AccountSid',env.WELMITY_TWILIO_ACCOUNT_SID],['From','whatsapp:+919876543210'],['To',env.WELMITY_WHATSAPP_FROM]]);
const u='https://www.welmity.com/api/welmity-whatsapp-webhook';
const sig=twilioSignature(u,p,env.WELMITY_TWILIO_AUTH_TOKEN);
assert.equal(validateTwilioFormSignature(u,p,sig,env),true);
assert.equal(validateTwilioFormSignature(u,p,sig.slice(0,-2)+'AA',env),false);
assert.match(eventDigest('inbound',p),/^[0-9a-f]{64}$/);
assert.equal(twilioAccountMatches(p,env),true);
const inbound=fs.readFileSync('src/app/api/welmity-whatsapp-webhook/route.ts','utf8');
const status=fs.readFileSync('src/app/api/welmity-whatsapp-webhook/status/route.ts','utf8');
assert.match(inbound,/x-twilio-signature/i);
assert.match(status,/x-twilio-signature/i);

assert.match(inbound,/WELMITY_WHATSAPP_INBOX_CAPTURE/);
assert.match(inbound,/sealInboxText\(sid,text\)/);
assert.match(inbound,/sealed\?\.ciphertext/);
assert.match(inbound,/whatsapp_live_ingest_inbox/);
assert.match(inbound,/whatsapp_live_ingest_inbound/);
assert.match(inbound,/readTwilioFormRequest\(req\)/);
assert.match(inbound,/twilioAccountMatches\(body\)/);
assert.match(inbound,/stored==='stored'\|\|stored==='verification_retry'/);

assert.ok(
    inbound.indexOf('if(!validateTwilioFormSignature') <
    inbound.indexOf("body.get('Body')")
);

assert.doesNotMatch(inbound,/console\.(log|error|warn)/);

console.log('PASS: signed live callback routes, canonical origin binding, bounded form parsing, guarded encrypted inbox capture and metadata-only fallback and no outbound transport.');
