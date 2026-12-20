import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
import {twilioSignature} from '../src/lib/server/whatsapp-live-callback-security.ts';
const key=Buffer.alloc(32,4).toString('base64url');
const url='https://fixture.invalid/api/welmity-whatsapp-webhook';
const fields={MessageSid:'SM'+'3'.repeat(32),AccountSid:'AC'+'4'.repeat(32),From:'whatsapp:+999999998',To:'whatsapp:+12025550101',Body:'synthetic',NumMedia:'0'};
Object.assign(process.env,{WELMITY_WHATSAPP_PUBLIC_ORIGIN:new URL(url).origin,WELMITY_TWILIO_ACCOUNT_SID:fields.AccountSid,WELMITY_TWILIO_AUTH_TOKEN:key,WELMITY_WHATSAPP_FROM:fields.To,WELMITY_WHATSAPP_INBOX_KEY:key,WELMITY_WHATSAPP_RECIPIENT_KEY:Buffer.alloc(32,5).toString('base64url'),WELMITY_TWILIO_API_KEY_SID:'SK'+'5'.repeat(32),WELMITY_TWILIO_API_KEY_SECRET:key,WELMITY_WHATSAPP_INBOX_CAPTURE:'true',WELMITY_WHATSAPP_UNKNOWN_CAPTURE:'false'});
let calls=0,writes=0,reads=0,outcome='stored',admission='media';
globalThis.fakeTx=fn=>fn({query:async sql=>{
 calls++;
 if(sql.includes('whatsapp_live_inbound_admit'))return {rows:[{admission}]};
 if(sql.includes('whatsapp_live_verify_inbound'))writes++;
 return {rows:[{outcome}]};
}});
globalThis.fetch=async()=>{
 if(++reads===1)throw Error('simulated timeout');
 return Response.json({sid:fields.MessageSid,account_sid:fields.AccountSid,from:fields.From,to:fields.To,direction:'inbound',date_created:new Date(Date.now()-5000).toISOString()});
};
registerHooks({resolve(s,c,next){
 if(s.endsWith('/admin/db'))return {shortCircuit:true,url:'data:text/javascript,export const transaction=globalThis.fakeTx'};
 return next(s.startsWith('../../../lib/')?s+'.ts':s,c);
}});
const {POST}=await import('../src/app/api/welmity-whatsapp-webhook/route.ts');
async function post(params=fields,bad=false){
 const body=new URLSearchParams(params);
 return (await POST(new Request(url,{method:'POST',body,headers:{'x-twilio-signature':bad?'bad':twilioSignature(url,body,key)}}))).status;
}
assert.equal(await post(fields,true),403);
const missing={...fields};delete missing.AccountSid;
assert.equal(await post(missing),403);
assert.equal(await post({...fields,AccountSid:'AC'+'7'.repeat(32)}),403);
assert.equal(await post([...Object.entries(fields),['Body','extra']]),400);
assert.equal(calls,0);
admission='paused';
assert.equal(await post(),200);
assert.deepEqual([calls,reads,writes],[1,0,0]);
admission='media';
assert.equal(await post(),200);
assert.deepEqual([reads,writes],[1,0]);
outcome='verification_retry';
assert.equal(await post(),200);
assert.deepEqual([reads,writes],[2,1]);
process.env.WELMITY_WHATSAPP_UNKNOWN_CAPTURE='true';
for(outcome of ['duplicate','unknown_stored','disabled','metadata_only','unregistered_or_no_consent'])assert.equal(await post(),200);
process.env.WELMITY_WHATSAPP_INBOX_CAPTURE='false';
assert.equal(await post(missing),403);
assert.equal(await post(),200);
assert.deepEqual([reads,writes],[2,1]);
console.log('PASS: offline inbound route, verification timeout and signed retry');
