import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {fetchWhatsAppPdf,whatsappAttachmentUrl,WHATSAPP_ATTACHMENT_MAX} from '../src/lib/admin/whatsapp-attachment-preview.ts';

const id='00000000-0000-4000-8000-000000000001';
const pdf='%PDF-1.7 synthetic bytes';
const origin='https://preview.test.invalid';
const signal=new AbortController().signal;
let owner=false,eligible=true,audit=true,storageReads=0,transactions=0;
globalThis.fakeDb=fn=>{
 transactions++;
 return fn({query:async(sql)=>{
  if(sql.includes('from welmity_admin.sessions'))return {rows:owner?[{id}]:[]};
  if(sql.includes("set_config('welmity.whatsapp_actor'"))return {rows:[]};
  if(sql.includes('select a.*,m.provider_message_sid')){
   assert.match(sql,/a.state='ready'.*i.enabled.*m.content_removed_at is null/s);
   assert.match(sql,/m.created_at>clock_timestamp\(\)-make_interval\(days=>i.retention_days\)/);
   return {rows:eligible?[{mime:'application/pdf'}]:[]};
  }
  if(sql.includes('whatsapp_attachment_audit'))return {rows:[{ok:audit}]};
  assert.fail('Unexpected DB query');
 }});
};
globalThis.fakeStorage=async()=>{storageReads++;return Buffer.from(pdf);};
globalThis.fakeNextResponse=class extends Response{};
const mod=code=>({shortCircuit:true,url:'data:text/javascript,'+encodeURIComponent(code)});
registerHooks({resolve(specifier,context,next){
 if(specifier==='next/server')return mod('export const after=()=>{},NextRequest=Request,NextResponse=globalThis.fakeNextResponse;');
 if(specifier.endsWith('/admin/db'))return mod('export const transaction=globalThis.fakeDb,adminOrigin=()=>new URL("https://preview.test.invalid");');
 if(specifier.endsWith('/admin/security'))return mod('export const sha=()=>"synthetic";');
  if(specifier.endsWith('/whatsapp-attachment-storage'))return mod('export const attachmentsEnabled=()=>true,outboundStorageEnabled=()=>false,readAttachment=globalThis.fakeStorage,storeAttachment=()=>{throw Error("Unexpected write")},storeOutboundAttachment=storeAttachment;');
  if(specifier.endsWith('/whatsapp-live-transport'))return mod('export const sendLiveOperationalTemplate=()=>{throw Error("Unexpected send")},sendLiveFreeform=sendLiveOperationalTemplate,DefiniteMediaRejection=class extends Error{},TemplateRejection=class extends Error{};');
 if(specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(specifier+'.ts',context);
 return next(specifier,context);
}});
globalThis.fetch=async()=>assert.fail('No real networking permitted');
const {GET,POST}=await import('../src/app/api/welmity-whatsapp-live/route.ts');
function request(cookie,extra=''){
 return {nextUrl:new URL(whatsappAttachmentUrl(id)+extra,origin),cookies:{get:()=>cookie?{value:'fixture'}:undefined}};
}
assert.equal((await GET(request(false))).status,401);
assert.equal((await GET(request(true))).status,403);
owner=true;eligible=false;
assert.equal((await GET(request(true))).status,404);
assert.equal(storageReads,0,'access and policy checked before storage');
eligible=true;audit=false;
assert.equal((await GET(request(true))).status,403,'audit denial withholds downloaded bytes');
audit=true;
const blob=await fetchWhatsAppPdf(id,signal,async(url,options)=>{
 assert.equal(url,whatsappAttachmentUrl(id));
 assert.deepEqual(options,{credentials:'same-origin',cache:'no-store',redirect:'error',signal});
 const result=await GET(request(true,'&preview=1'));
 assert.equal(result.status,200);
 assert.match(result.headers.get('content-disposition'),/^attachment;/);
 assert.equal(result.headers.get('cache-control'),'no-store, private');
 assert.equal(result.headers.get('x-content-type-options'),'nosniff');
 return result;
});
assert.equal(await blob.text(),pdf);
for(const response of [new Response(null,{status:403}),new Response(pdf),new Response('not a PDF',{headers:{'content-type':'application/pdf'}}),new Response('%PDF-'+ 'x'.repeat(WHATSAPP_ATTACHMENT_MAX),{headers:{'content-type':'application/pdf'}})]){
 await assert.rejects(fetchWhatsAppPdf(id,signal,async()=>response));
}
const count=transactions;
const response=await POST(new Request(origin,{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://invalid.example'},body:JSON.stringify({action:'ack_inbox',conversationId:id,messageIds:[id]})}));
assert.equal(response.status,403);
assert.equal(transactions,count);
console.log('PASS: authenticated PDF route, owner/expiry/audit denials, private attachment headers, client PDF validation, cross-origin write denial');