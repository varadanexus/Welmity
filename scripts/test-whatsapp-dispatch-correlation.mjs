import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHmac} from 'node:crypto';
import {newDispatchCorrelation,correlationDigest,correlatedStatusUrl,parseStatusCallback,twilioSignature} from '../src/lib/server/whatsapp-live-callback-security.ts';
const env={WELMITY_WHATSAPP_PUBLIC_ORIGIN:'https://qa.example.invalid',WELMITY_TWILIO_AUTH_TOKEN:'x'.repeat(32),WELMITY_TWILIO_ACCOUNT_SID:'AC'+'a'.repeat(32),WELMITY_WHATSAPP_FROM:'whatsapp:+12025550100'};
const id='00000000-0000-4000-8000-000000000001',other='00000000-0000-4000-8000-000000000002',proof=newDispatchCorrelation(),p=new URLSearchParams({AccountSid:env.WELMITY_TWILIO_ACCOUNT_SID,MessageSid:'SM'+'b'.repeat(32),MessageStatus:'sent',From:env.WELMITY_WHATSAPP_FROM,To:'whatsapp:+12025550101'});
const url=correlatedStatusUrl(id,proof.value,env),search=new URL(url).search,sig=twilioSignature(url,p,env.WELMITY_TWILIO_AUTH_TOKEN);
const check=(v,m)=>{assert(v,m);console.log('PASS: '+m)};
const signed=(query,params)=>parseStatusCallback(new URL(query).search,params.toString(),twilioSignature(query,params,env.WELMITY_TWILIO_AUTH_TOKEN),env);
check(proof.value.length===64&&proof.digest===correlationDigest(proof.value)&&proof.digest!==proof.value&&proof.value!==newDispatchCorrelation().value,'random callback proof and digest');
const parsed=parseStatusCallback(search,p.toString(),sig,env);
check(parsed.ok&&parsed.value.binding.requestId===id&&parsed.value.binding.proofDigest===proof.digest&&parsed.value.binding.phone==='+12025550101'&&!JSON.stringify(parsed).includes(proof.value),'signed attempt bound, raw proof not returned');
check(!parseStatusCallback(search.replace(id,other),p.toString(),sig,env).ok&&!parseStatusCallback(search,p.toString(),null,env).ok,'request substitution and unsigned rejection');
check(!parseStatusCallback(search+'&extra=x',p.toString(),sig,env).ok&&!parseStatusCallback(search,p.toString()+'&MessageStatus=failed',sig,env).ok,'extra query and duplicate form key rejected');
for(const [field,bad] of [['AccountSid','AC'+'f'.repeat(32)],['From','whatsapp:+12025550103'],['To','+12025550101']]){
 const q=new URLSearchParams(p);q.set(field,bad);check(!signed(url,q).ok,'signed wrong '+field+' rejected');
}
const q=new URLSearchParams(p);q.set('SmsSid','SM'+'c'.repeat(32));check(!signed(url,q).ok,'conflicting SID alias denied');
const legacy=env.WELMITY_WHATSAPP_PUBLIC_ORIGIN+'/api/welmity-whatsapp-webhook/status';check(signed(legacy,p).value.binding===null,'legacy signed callback still supported');
const expected=createHmac('sha1',env.WELMITY_TWILIO_AUTH_TOKEN).update(url+[...p.keys()].sort().map(k=>k+p.get(k)).join('')).digest('base64');
check(expected===sig,'exact URL and sorted form signature reference');
const route=fs.readFileSync('src/app/api/welmity-whatsapp-live/route.ts','utf8'),transport=fs.readFileSync('src/lib/server/whatsapp-live-transport.ts','utf8'),status=fs.readFileSync('src/app/api/welmity-whatsapp-webhook/status/route.ts','utf8'),sql=fs.readFileSync('supabase/migrations/20261219172359_welmity_whatsapp_dispatch_correlation.sql','utf8');
check((route.match(/correlation\.digest\]/g)||[]).length===3&&route.includes('correlation.digest,templateId,b.version,recipient.price')&&route.includes('finalizeCorrelatedDispatch(r,requestId,result,!started,false,reason)')&&route.includes('finalizeCorrelatedDispatch(r,requestId,result,blocked,media,rejection)')&&route.includes('finalizeCorrelatedDispatch(r,requestId,result,blocked)')&&(transport.match(/StatusCallback:correlatedStatusUrl\(requestId,proof\)/g)||[]).length===2,'all three send paths persist and propagate correlation, read DB finalization');
check(status.indexOf('parseStatusCallback(new URL')<status.indexOf('await transaction')&&status.includes('livePhoneDigest(binding.phone)')&&status.includes('chunk.value.byteLength'),'signature validation before bounded callback persistence');
check(sql.includes('whatsapp_live_dispatch_one_unresolved')&&sql.includes('pg_advisory_xact_lock(28410,77)')&&sql.includes('for update;')&&sql.includes('callback_correlation_digest is distinct from p_token_digest')&&sql.includes('rec_digest is distinct from p_phone_digest'),'database lock, unique unresolved guard and identity checks');
console.log('PASS: static and local cryptographic correlation checks. No external calls.');
