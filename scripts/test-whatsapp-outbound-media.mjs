import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {encryptAttachment,decryptAttachment} from '../src/lib/server/whatsapp-attachment-crypto.ts';
const mod=code=>({shortCircuit:true,url:'data:text/javascript,'+encodeURIComponent(code)});
registerHooks({resolve(s,c,next){
 if(s==='next/server')return mod('export const after=()=>{},NextRequest=Request,NextResponse=globalThis.fakeNextResponse;');
 if(s.endsWith('/admin/db'))return mod('export const transaction=(fn)=>globalThis.fakeTx(fn),adminOrigin=()=>new URL("https://outbound.test.invalid");');
 if(s.endsWith('/admin/security'))return mod('export const sha=()=>"synthetic";');
 if(s.endsWith('/whatsapp-attachment-storage'))return mod('export const outboundStorageEnabled=()=>true,attachmentsEnabled=()=>true,readAttachment=(...v)=>globalThis.fakeRead(...v),storeAttachment=()=>{throw Error("Unexpected write")},storeOutboundAttachment=storeAttachment,outboundTrashEnabled=()=>false,trashOutboundOrphan=storeAttachment;');
 return next(s.startsWith('.')&&!/\.[a-z]+$/i.test(s)?s+'.ts':s,c);
}});
const {validOutboundBytes,newMediaProof,proofDigest,outboundMediaUrl}=await import('../src/lib/server/whatsapp-outbound-media.ts');
const {sendLiveFreeform}=await import('../src/lib/server/whatsapp-live-transport.ts');
const {newDispatchCorrelation}=await import('../src/lib/server/whatsapp-live-callback-security.ts');
const origin='https://outbound.test.invalid',id='00000000-0000-4000-8000-000000000001';
const pdfOfSize=(size=128)=>{
 const begin='%PDF-1.7\n',end='xref\n0 1\n0000000000 65535 f \ntrailer\n<< /Size 1 >>\nstartxref\n';
 const tail='%%EOF\n',offset=size-end.length-tail.length-11;
 return Buffer.from(begin+' '.repeat(offset-begin.length)+end+String(offset).padStart(10,'0')+'\n'+tail);
};
const pdf=pdfOfSize();
const png=Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010802000000907753de0000000c4944415408d763f8cfc000000301010018dd8db00000000049454e44ae426082','hex');
assert.equal(validOutboundBytes('application/pdf',pdf),true);
assert.equal(validOutboundBytes('image/png',png),true);
assert.equal(validOutboundBytes('image/jpeg',Buffer.from('ffd8ffc0000b080001000101011100ffda0008010100003f0000ffd9','hex')),true);
assert.equal(validOutboundBytes('image/jpeg',Buffer.from('ffd8ff0102','hex')),false);
const hugePng=Buffer.from(png);hugePng.writeUInt32BE(100000,16);
assert.equal(validOutboundBytes('image/png',hugePng),false);
assert.equal(validOutboundBytes('image/png',png.subarray(0,-1)),false);
assert.equal(validOutboundBytes('application/pdf',Buffer.from('%PDF-1.7\ntruncated')),false);
const nearLimit=pdfOfSize(4*1024*1024);
assert.equal(nearLimit.length,4*1024*1024);
assert.equal(validOutboundBytes('application/pdf',nearLimit),true);
assert.equal(validOutboundBytes('application/pdf',pdfOfSize(nearLimit.length+1)),false);
assert.equal(Math.ceil(nearLimit.length/3)*4,5592408);
assert.equal(validOutboundBytes('image/jpeg',png),false);
assert.equal(validOutboundBytes('text/html',pdf),false);
assert.equal(validOutboundBytes('application/pdf',Buffer.concat([pdf,Buffer.alloc(4194304)])),false);
const webp=Buffer.alloc(26);webp.write('RIFF');webp.writeUInt32LE(18,4);webp.write('WEBPVP8L',8);webp.writeUInt32LE(6,16);webp[20]=0x2f;webp.writeUInt32LE((1<<28)|(511<<14)|511,21);
assert.equal(validOutboundBytes('image/webp',webp),true);
webp.writeUInt32LE((1<<28)|(511<<14)|63,21);assert.equal(validOutboundBytes('image/webp',webp),false);
const encrypted=encryptAttachment(id,'application/pdf',pdf);
assert.equal(encrypted.payload.includes(pdf),false);
assert.deepEqual(decryptAttachment(id,'application/pdf',encrypted.payload,encrypted.key,encrypted.sha,pdf.length),pdf);
assert.throws(()=>decryptAttachment(id+'x','application/pdf',encrypted.payload,encrypted.key,encrypted.sha,pdf.length));
assert.deepEqual(encryptAttachment(id,'application/pdf',pdf,encrypted.material).payload,encrypted.payload);
const proof=newMediaProof(),correlation=newDispatchCorrelation();
assert.equal(proof.digest,proofDigest(proof.value));assert.notEqual(proof.digest,proof.value);
Object.assign(process.env,{WELMITY_WHATSAPP_ENABLED:'true',WELMITY_WHATSAPP_FREEFORM_ENABLED:'true',WELMITY_WHATSAPP_OUTBOUND_ATTACHMENTS_ENABLED:'true',WELMITY_WHATSAPP_PUBLIC_ORIGIN:origin,
 WELMITY_TWILIO_AUTH_TOKEN:'synthetic-auth-token-1234567890',WELMITY_TWILIO_ACCOUNT_SID:'AC'+'a'.repeat(32),WELMITY_TWILIO_API_KEY_SID:'SK'+'b'.repeat(32),WELMITY_TWILIO_API_KEY_SECRET:'synthetic-only',WELMITY_WHATSAPP_FROM:'whatsapp:+12025550101'});
let calls=0;
globalThis.fetch=async(url,init)=>{
 calls++;assert.match(url,/^https:\/\/api\.twilio\.com\/.+\/Messages\.json$/);
 const body=init.body;
 assert.equal(body.get('MediaUrl'),outboundMediaUrl(id,proof.value));
 assert.equal(body.get('ValidityPeriod'),'60');assert.equal(body.has('Body'),false);
 assert.match(body.get('StatusCallback'),/\/status\?/);
 return Response.json({sid:'MM'+'c'.repeat(32),status:'queued'});
};
const recent=new Date(Date.now()-1000).toISOString();
await assert.rejects(sendLiveFreeform('+12025550102','not supported',recent,id,correlation.value,{mime:'application/pdf',proof:proof.value}));
await assert.rejects(sendLiveFreeform('+12025550102','',new Date(Date.now()-86400000).toISOString(),id,correlation.value,{mime:'application/pdf',proof:proof.value}));
assert.equal(calls,0);
assert.equal((await sendLiveFreeform('+12025550102','',recent,id,correlation.value,{mime:'application/pdf',proof:proof.value})).status,'queued');
assert.equal(calls,1);
const sendMedia=()=>sendLiveFreeform('+12025550102','',recent,id,correlation.value,{mime:'application/pdf',proof:proof.value});
for(const [status,code,reason] of [[429,20429,'rate_limited'],[401,20003,'rejected'],[500,20429,undefined],[400,12300,undefined]]){
 globalThis.fetch=async()=>Response.json({status,code,message:'untrusted provider details '+proof.value},{status});
 await assert.rejects(sendMedia(),e=>e.reason===reason&&!e.message.includes(proof.value));
}
globalThis.fetch=async()=>assert.fail('No further provider requests permitted');
let reads=0,modes=[],denyAfterRead=false,storageFails=false,bodyBytes=pdf;
globalThis.fakeTx=fn=>fn({query:async(sql,[request,digest,mode])=>{
 modes.push(sql.includes('read_failed')?'failed':mode);
 return {rows:request===id&&digest===proof.digest&&!(mode==='get'&&denyAfterRead)?[{id,mime:'application/pdf',size_bytes:bodyBytes.length}]:[]};
}});
globalThis.fakeRead=async()=>{reads++;if(storageFails)throw Error('synthetic failure');return bodyBytes;};
const {HEAD,GET}=await import('../src/app/api/welmity-whatsapp-media/route.ts');
const url=outboundMediaUrl(id,proof.value);
assert.equal((await GET(new Request(url.replace(proof.value,correlation.value)))).status,404);
assert.equal((await GET(new Request(url+'&proof='+proof.value))).status,404);
const head=await HEAD(new Request(url));assert.equal(head.status,200);assert.equal(head.headers.get('content-length'),String(pdf.length));assert.equal(await head.text(),'');assert.equal(reads,0);
const get=await GET(new Request(url));assert.equal(get.status,200);assert.equal(get.headers.get('content-type'),'application/pdf');assert.match(get.headers.get('cache-control'),/no-store/);assert.deepEqual(Buffer.from(await get.arrayBuffer()),pdf);assert.deepEqual(modes.slice(-2),['check','get']);
assert.equal(get.headers.get('netlify-cdn-cache-control'),'no-store');
assert.equal(get.headers.get('cdn-cache-control'),'no-store');
bodyBytes=nearLimit;
const large=await GET(new Request(url));assert.equal(large.status,200);assert.equal(Number(large.headers.get('content-length')),nearLimit.length);assert.deepEqual(Buffer.from(await large.arrayBuffer()),nearLimit);
bodyBytes=pdf;
denyAfterRead=true;
assert.equal((await GET(new Request(url))).status,404,'revoked/expired during read returns no bytes');
storageFails=true;assert.equal((await GET(new Request(url))).status,503);assert.equal(modes.at(-1),'failed');

// Exercise the actual owner API's exact replay branch; any new reservation or
// provider call would fail this fixture, including a second budget check.
globalThis.fakeNextResponse=class extends Response{};
const {POST}=await import('../src/app/api/welmity-whatsapp-live/route.ts');
const {sealInboxText}=await import('../src/lib/server/whatsapp-live-inbox-crypto.ts');
process.env.WELMITY_WHATSAPP_INBOX_KEY=Buffer.alloc(32,55).toString('base64url');
const other='00000000-0000-4000-8000-000000000002';
const caption=sealInboxText(id,' ','outbound');
let isOwner=true,tx=0;
globalThis.fakeTx=fn=>{
 tx++;
 return fn({query:async sql=>{
  if(sql.includes('from welmity_admin.sessions'))return {rows:isOwner?[{id}]:[]};
  if(sql.includes('set_config')||sql.includes('pg_advisory_xact_lock'))return {rows:[]};
  if(sql.includes('select request_id,recipient_id'))return {rows:[{recipient_id:other,message_type:'freeform',outcome:'uncertain'}]};
  if(sql.includes('a.media_sid is null'))return {rows:[{body_ciphertext:caption.ciphertext,key_fingerprint:caption.fingerprint,content_removed_at:null,conversation_id:id,media:true}]};
  if(sql.includes('select submission'))return {rows:[]};
  if(sql.includes('cleanup_claim'))return {rows:[{id,drive_id:'syntheticDriveId'}]};
  if(sql.includes('cleanup_finish'))return {rows:[{ok:true}]};
  assert.fail('A replay must not reserve, deduct or write again');
 }});
};
function ownerPost(body,{site=origin,cookie=true,upload=false}={}){
 const request=new Request(origin+(upload?'/api/welmity-whatsapp-live?view=outbound_upload':'/api/welmity-whatsapp-live'),{
  method:'POST',headers:{origin:site,'content-type':upload?'application/pdf':'application/json'},body:upload?pdf:JSON.stringify(body),
 });
 return POST(Object.assign(request,{nextUrl:new URL(request.url),cookies:{get:()=>cookie?{value:'synthetic'}:undefined}}));
}
const send={action:'send_outbound_attachment',requestId:id,recipientId:other,conversationId:id,text:''};
assert.equal((await ownerPost(send,{site:'https://other.invalid',upload:true})).status,403);assert.equal(tx,0);
assert.equal((await ownerPost(send,{cookie:false,upload:true})).status,401);
isOwner=false;assert.equal((await ownerPost(send,{upload:true})).status,403);isOwner=true;
assert.equal((await ownerPost({...send,conversationId:other})).status,409);
assert.equal((await ownerPost({...send,text:'different'})).status,409);
assert.deepEqual(await (await ownerPost(send)).json(),{ok:true,replayed:true,outcome:'uncertain'});
assert.deepEqual(await (await ownerPost({action:'cleanup_outbound_upload'})).json(),{ok:true,result:'cleanup_deferred'});
console.log('PASS: outbound format/near-limit validation and retrieval, encrypted retry, definite versus ambiguous Twilio outcomes, CDN controls, owner/origin guards, safe cleanup and idempotent dispatch replay');