import assert from 'node:assert/strict';
import {
 LIVE_CALLBACK_BODY_LIMIT,parseTwilioForm,readTwilioFormRequest,
 twilioAccountMatches,twilioSignature,validateTwilioFormSignature
} from '../src/lib/server/whatsapp-live-callback-security.ts';

const url='https://www.welmity.com/api/welmity-whatsapp-webhook';
const env={
 WELMITY_WHATSAPP_PUBLIC_ORIGIN:'https://www.welmity.com',
 WELMITY_TWILIO_AUTH_TOKEN:'x'.repeat(32),
 WELMITY_WHATSAPP_FROM:'whatsapp:+919999999999',
 WELMITY_TWILIO_ACCOUNT_SID:'AC'+'a'.repeat(32)
};
const raw='MessageSid=SM'+'1'.repeat(32)+'&AccountSid='+env.WELMITY_TWILIO_ACCOUNT_SID+
 '&From=whatsapp%3A%2B919876543210&To=whatsapp%3A%2B919999999999&Body=hello%2Bworld&NumMedia=0';
function request(body,headers={}){
 return new Request(url,{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded; charset=UTF-8',...headers},body,duplex:'half'});
}
const valid=await readTwilioFormRequest(request(raw));
assert(valid.ok);
assert.equal(valid.params.get('Body'),'hello+world');
assert.equal(twilioAccountMatches(valid.params,env),true);
const signature=twilioSignature(url,valid.params,env.WELMITY_TWILIO_AUTH_TOKEN);
assert.equal(validateTwilioFormSignature(url,valid.params,signature,env),true);
assert.equal(validateTwilioFormSignature(url,valid.params,'invalid',env),false);
assert.equal(twilioAccountMatches(new URLSearchParams(valid.params),{...env,WELMITY_TWILIO_ACCOUNT_SID:'AC'+'b'.repeat(32)}),false);
const missingAccount=new URLSearchParams(valid.params);missingAccount.delete('AccountSid');
assert.equal(twilioAccountMatches(missingAccount,env),false);

for(const contentType of ['text/plain','application/x-www-form-urlencodedx','application/x-www-form-urlencoded; charset=iso-8859-1','application/x-www-form-urlencoded; charset=utf-8; version=1']){
 assert.deepEqual(await readTwilioFormRequest(request(raw,{'content-type':contentType})),{ok:false,status:415});
}
assert.deepEqual(await readTwilioFormRequest(request(raw,{'content-encoding':'gzip'})),{ok:false,status:415});
assert.deepEqual(await readTwilioFormRequest(request(raw,{'content-length':String(LIVE_CALLBACK_BODY_LIMIT+1)})),{ok:false,status:413});
assert.deepEqual(await readTwilioFormRequest(request('x'.repeat(LIVE_CALLBACK_BODY_LIMIT+1))),{ok:false,status:413});
assert.deepEqual(await readTwilioFormRequest(request(new Uint8Array([0xc3,0x28]))),{ok:false,status:400});
for(const body of ['Body=%XX','Body=%FF','Body=x&Body=y','%42ody=x&Body=y','Body=x&&To=y','Body=%00']){
 assert.deepEqual(await readTwilioFormRequest(request(body)),{ok:false,status:400});
}
assert.deepEqual(await readTwilioFormRequest(request('Body=x',{'content-length':'7'})),{ok:false,status:400});
assert.equal(parseTwilioForm('Body=+hello%2B+').get('Body'),' hello+ ');

console.log('PASS: strict bounded inbound form stream, UTF-8 and percent decoding, duplicate denial, account binding and canonical signatures. No database or provider requests.');
