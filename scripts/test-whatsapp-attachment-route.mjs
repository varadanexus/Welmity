import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
import {twilioSignature} from '../src/lib/server/whatsapp-live-callback-security.ts';
import {openInboxText} from '../src/lib/server/whatsapp-live-inbox-crypto.ts';
const secret=Buffer.alloc(32,8).toString('base64url');
const url='https://test.invalid/api/welmity-whatsapp-webhook',sid='MM'+'a'.repeat(32),account='AC'+'b'.repeat(32),media='ME'+'c'.repeat(32);
const form={MessageSid:sid,AccountSid:account,From:'whatsapp:+999999998',To:'whatsapp:+12025550101',Body:'',NumMedia:'1',MediaUrl0:'https://api.twilio.com/2010-04-01/Accounts/'+account+'/Messages/'+sid+'/Media/'+media,MediaContentType0:'application/pdf'};
Object.assign(process.env,{WELMITY_WHATSAPP_PUBLIC_ORIGIN:'https://test.invalid',WELMITY_TWILIO_ACCOUNT_SID:account,WELMITY_TWILIO_AUTH_TOKEN:secret,WELMITY_WHATSAPP_FROM:form.To,WELMITY_WHATSAPP_INBOX_KEY:secret,WELMITY_WHATSAPP_RECIPIENT_KEY:Buffer.alloc(32,9).toString('base64url'),WELMITY_WHATSAPP_INBOX_CAPTURE:'true',WELMITY_WHATSAPP_UNKNOWN_CAPTURE:'true',WELMITY_GDRIVE_ENABLED:'true',WELMITY_WHATSAPP_ATTACHMENTS_ENABLED:'true'});
let queue=0,store=0,after=[],envelopes=[],rejectQueue=false,rejectStore=false,admission='media';
const messages=new Map();
globalThis.fakeAfter=fn=>after.push(fn);
globalThis.fakeStore=async()=>{store++;if(rejectStore)throw Error('synthetic upload failure');};
globalThis.fakeTx=fn=>fn({query:async(sql,params)=>{
 if(sql.includes('pg_advisory_xact_lock'))return {rows:[]};
 if(sql.includes('whatsapp_live_inbound_admit'))return {rows:[{admission}]};
 if(sql.includes('attachment_enqueue')){queue++;assert.equal(params[2],media);if(rejectQueue)throw Error('synthetic queue failure');return {rows:[{id:'00000000-0000-4000-8000-000000000001'}]};}
 envelopes.push(params);
 if(messages.has(params[0]))return {rows:[{outcome:'duplicate'}]};
 const unknown=sql.includes('ingest_unknown');
 messages.set(params[0],{unknown,text:params.at(-2)?openInboxText(params[0],params.at(-2),params.at(-1),'inbound'):null});
 return {rows:[{outcome:unknown?'unknown_stored':'stored'}]};
}});
globalThis.fetch=async()=>assert.fail('No actual provider requests permitted in fixture');
registerHooks({resolve(s,c,next){
 if(s==='next/server')return {shortCircuit:true,url:'data:text/javascript,export const after=globalThis.fakeAfter'};
 if(s.endsWith('/admin/db'))return {shortCircuit:true,url:'data:text/javascript,export const transaction=globalThis.fakeTx'};
 if(s.endsWith('/whatsapp-attachment-storage'))return {shortCircuit:true,url:'data:text/javascript,export const storeAttachment=globalThis.fakeStore'};
 return next(s.startsWith('../../../lib/')?s+'.ts':s,c);
}});
const {POST}=await import('../src/app/api/welmity-whatsapp-webhook/route.ts');
async function post(f=form,bad=false){
 const body=new URLSearchParams(f);
 return (await POST(new Request(url,{method:'POST',body,headers:{'x-twilio-signature':bad?'invalid':twilioSignature(url,body,secret)}}))).status;
}
assert.equal(await post(form,true),403);assert.equal(queue,0);
assert.equal(await post(),200);assert.equal(queue,1);assert.match(envelopes[0][8],/^v1\./);assert.equal(store,0);assert.equal(after.length,1);
await after.shift()();assert.equal(store,1);
process.env.WELMITY_WHATSAPP_ATTACHMENTS_ENABLED='false';
assert.equal(await post(),200);assert.equal(queue,1);assert.equal(envelopes[1][8],null);
process.env.WELMITY_WHATSAPP_ATTACHMENTS_ENABLED='true';
assert.equal(await post({...form,MediaUrl0:'https://evil.invalid/ME'+'c'.repeat(32)}),200);assert.equal(queue,1);

function caption(id){
 const MessageSid='MM'+id.repeat(32);
 return {...form,MessageSid,Body:'Caption for '+id,MediaUrl0:form.MediaUrl0.replace(sid,MessageSid)};
}
process.env.WELMITY_WHATSAPP_ATTACHMENTS_ENABLED='false';
const unknown=caption('1');
assert.equal(await post(unknown),200);
assert.deepEqual(messages.get(unknown.MessageSid),{unknown:true,text:unknown.Body});
assert.equal(queue,1);
process.env.WELMITY_WHATSAPP_ATTACHMENTS_ENABLED='true';
process.env.WELMITY_WHATSAPP_UNKNOWN_CAPTURE='false';
const known=caption('2');
rejectQueue=true;
assert.equal(await post(known),503);
assert.deepEqual(messages.get(known.MessageSid),{unknown:false,text:known.Body});
rejectQueue=false;
assert.equal(await post(known),200);
rejectStore=true;
await after.shift()();
assert.equal(store,2);
assert.equal(messages.size,3,'attachment queue and upload retries do not create new messages');
assert.equal(messages.get(known.MessageSid).text,known.Body);
const invalidMedia={...caption('3'),MediaUrl0:'https://invalid.example/file.pdf'};
assert.equal(await post(invalidMedia),200);
assert.equal(messages.get(invalidMedia.MessageSid).text,invalidMedia.Body);
admission='text';
const captionOnly=caption('4');
assert.equal(await post(captionOnly),200);
assert.equal(messages.get(captionOnly.MessageSid).text,captionOnly.Body);
assert.equal(queue,3,'database attachment pause does not enqueue new media');
console.log('PASS: signature enforcement, attachment queue, captions with media disabled or failed, known/unknown routing, idempotent retry');
