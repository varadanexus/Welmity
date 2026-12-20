import assert from 'node:assert/strict';
import fs from 'node:fs';
import {twilioSignature,validateTwilioFormSignature} from '../src/lib/server/whatsapp-live-callback-security.ts';
import {sealLivePhone,openLivePhone,livePhoneDigest,liveRecipientKeyFingerprint} from '../src/lib/admin/whatsapp-live-recipient-crypto.ts';
const route=fs.readFileSync('src/app/api/welmity-whatsapp-webhook/route.ts','utf8');
const sql=fs.readFileSync('supabase/migrations/20261219101108_welmity_whatsapp_unknown_capture.sql','utf8');
const check=(condition,label)=>{assert(condition,label);console.log('PASS: '+label)};
const env={
 WELMITY_WHATSAPP_PUBLIC_ORIGIN:'https://fixture.invalid',
 WELMITY_TWILIO_AUTH_TOKEN:'mock-token-only-not-a-secret',
 WELMITY_WHATSAPP_FROM:'whatsapp:+99999999'
};
const url=env.WELMITY_WHATSAPP_PUBLIC_ORIGIN+'/api/welmity-whatsapp-webhook';
const params=new URLSearchParams({MessageSid:'SM'+'1'.repeat(32),AccountSid:'AC'+'2'.repeat(32),From:'whatsapp:+999999998',To:env.WELMITY_WHATSAPP_FROM,Body:'fictional QA text',NumMedia:'0'});
const sig=twilioSignature(url,params,env.WELMITY_TWILIO_AUTH_TOKEN);
check(validateTwilioFormSignature(url,params,sig,env),'synthetic signed callback accepted');
params.set('Body','tampered fixture');
check(!validateTwilioFormSignature(url,params,sig,env)&&!validateTwilioFormSignature(url,params,null,env),'tampered and unsigned callback rejected');
check(route.indexOf('validateTwilioFormSignature(url,body')<route.indexOf('whatsapp_live_ingest_unknown('),'signature before storage');
check(route.includes("WELMITY_WHATSAPP_UNKNOWN_CAPTURE==='true'")&&route.includes("WELMITY_WHATSAPP_INBOX_CAPTURE==='true'"),'separate local environment gates');
check(route.includes('twilioAccountMatches(body)')&&route.includes('readTwilioFormRequest(req)'),'unconditional account binding and strict duplicate denial');
check(route.includes("stored==='stored'||stored==='verification_retry'")&&!route.includes("stored==='unknown_stored'"),'unknown never triggers timestamp verification');
check(sql.includes('unknown_capture_enabled boolean not null default false')&&sql.includes('v_release is distinct from true')&&sql.includes('v_callback is distinct from true'),'database gates fail closed');
check(sql.includes('whatsapp_live_conversation_identity_check')&&sql.includes('last_verified_inbound_at is null'),'unknown has no service window');
check(sql.includes('whatsapp_live_unknown_enrollment_guard')&&sql.includes('pg_advisory_xact_lock(28412,0)'),'enrollment serialized and guarded');
check(!/\b(?:insert into|update)\s+welmity_admin\.whatsapp_live_(?:dispatch|recipients)\b/i.test(sql),'capture cannot enroll or dispatch');
check(sql.includes("if result<>'created' then return result")&&sql.includes('receipt_id uuid unique'),'dedup and receipt binding');
process.env.WELMITY_WHATSAPP_RECIPIENT_KEY=Buffer.alloc(32,17).toString('base64url');
const key=liveRecipientKeyFingerprint();
for(const phone of ['+99999999','+999999999999999']){
 const ciphertext=sealLivePhone(phone);
 check(/^v2[.][0-9a-f]{24}[.]([0-9a-f]{2}){9,16}[.][0-9a-f]{32}$/.test(ciphertext)&&openLivePhone(ciphertext)===phone,'E.164 boundary encryption roundtrip');
 check(!ciphertext.includes(phone)&&sealLivePhone(phone)!==ciphertext&&livePhoneDigest(phone)===livePhoneDigest(phone),'randomized encryption and stable blind digest');
 const tail=ciphertext.at(-1)==='0'?'1':'0';
 assert.throws(()=>openLivePhone(ciphertext.slice(0,-1)+tail));
}
const ciphertext=sealLivePhone('+99999999');
process.env.WELMITY_WHATSAPP_RECIPIENT_KEY=Buffer.alloc(32,18).toString('base64url');
check(liveRecipientKeyFingerprint()!==key,'key fingerprint changes');
assert.throws(()=>openLivePhone(ciphertext));
console.log('PASS: tamper and mismatched key rejected. Static and local crypto tests only; no DB or provider requests.');
