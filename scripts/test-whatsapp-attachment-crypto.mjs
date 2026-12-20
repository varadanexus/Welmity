import assert from 'node:assert/strict';
import {ATTACHMENT_MAX,mediaDescriptors,encryptAttachment,decryptAttachment,fetchTwilioAttachment,validateBytes,boundedBytes} from '../src/lib/server/whatsapp-attachment-crypto.ts';
const account='AC'+'1'.repeat(32),message='MM'+'2'.repeat(32),media='ME'+'3'.repeat(32);
const api='SK'+'4'.repeat(32),secret='synthetic-secret';
const url='https://api.twilio.com/2010-04-01/Accounts/'+account+'/Messages/'+message+'/Media/'+media;
const form=new URLSearchParams({MediaUrl0:url,MediaContentType0:'application/pdf'});
assert.deepEqual(mediaDescriptors(form,message,account,1),[{sid:media,mime:'application/pdf'}]);
for(const u of [url+'?x=1',url.replace('api.twilio.com','evil.invalid'),url.replace(message,'MM'+'5'.repeat(32)),url.replace(account,'AC'+'6'.repeat(32))]){
 form.set('MediaUrl0',u);assert.deepEqual(mediaDescriptors(form,message,account,1),[]);
}
const bytes=Buffer.from('%PDF-1.7\nsynthetic');
const record=encryptAttachment('fixture','application/pdf',bytes);
assert.notDeepEqual(record.payload,bytes);
assert.deepEqual(decryptAttachment('fixture','application/pdf',record.payload,record.key,record.sha,bytes.length),bytes);
assert.throws(()=>decryptAttachment('other','application/pdf',record.payload,record.key,record.sha,bytes.length));
const damaged=Buffer.from(record.payload);damaged[15]^=1;
assert.throws(()=>decryptAttachment('fixture','application/pdf',damaged,record.key,record.sha,bytes.length));
assert.equal(validateBytes('image/jpeg',bytes),false);
assert.equal(validateBytes('application/pdf',Buffer.alloc(ATTACHMENT_MAX+1)),false);
let calls=0;
const fake=async(u,opts)=>{
 calls++;
 if(calls===1){assert.equal(u,url);assert.match(opts.headers.Authorization,/^Basic /);assert.equal(opts.redirect,'manual');return new Response(null,{status:302,headers:{location:'https://mms.twiliocdn.com/fake'}});}
 assert.equal(u,'https://mms.twiliocdn.com/fake');assert.equal(opts.headers,undefined);assert.equal(opts.redirect,'error');
 return new Response(bytes,{headers:{'content-type':'application/pdf'}});
};
assert.deepEqual(await fetchTwilioAttachment(account,api,secret,message,media,'application/pdf',fake),bytes);
assert.equal(calls,2);
await assert.rejects(fetchTwilioAttachment(account,api,secret,message,media,'application/pdf',async()=>new Response(null,{status:302,headers:{location:'https://169.254.169.254/metadata'}})));
await assert.rejects(boundedBytes(new Response(Buffer.alloc(100)),10));
console.log('PASS: receipt URL binding, encryption/tamper rejection, bounded file validation and credential-safe CDN redirects');
