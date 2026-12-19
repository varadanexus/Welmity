import {createCipheriv,createDecipheriv,createHash,randomBytes,timingSafeEqual} from 'node:crypto';

type Direction='inbound'|'outbound';

function inboxKey(){
 const raw=process.env.WELMITY_WHATSAPP_INBOX_KEY?.trim()??'';
 if(!/^[A-Za-z0-9_-]{43}$/.test(raw))
  throw Error('Inbox key unavailable');

 const key=Buffer.from(raw,'base64url');

 if(key.length!==32)
  throw Error('Inbox key unavailable');

 return key;
}

function aad(reference:string,direction:Direction){
 return Buffer.from(`welmity/inbox/v1/${reference}/${direction}`);
}

export function sealInboxText(
 sid:string,
 text:string,
 direction:Direction='inbound'
){
 const key=inboxKey();
 const bytes=Buffer.from(text,'utf8');

 if(!bytes.length||bytes.length>16384)
  throw Error('Invalid inbox text length');

 const iv=randomBytes(12);
 const cipher=createCipheriv('aes-256-gcm',key,iv);

 cipher.setAAD(aad(sid,direction));

 const ct=Buffer.concat([
  cipher.update(bytes),
  cipher.final()
 ]);

 return {
  ciphertext:`v1.${iv.toString('hex')}.${ct.toString('hex')}.${cipher.getAuthTag().toString('hex')}`,
  fingerprint:createHash('sha256').update(key).digest('hex')
 };
}

export function openInboxText(
 reference:string,
 ciphertext:string,
 fingerprint:string,
 direction:Direction='inbound'
){
 const key=inboxKey();

 if(!/^[0-9a-f]{64}$/.test(fingerprint))
  throw Error('Invalid inbox key fingerprint');

 const expected=createHash('sha256').update(key).digest();

 if(!timingSafeEqual(expected,Buffer.from(fingerprint,'hex')))
  throw Error('Inbox key mismatch');

 if(ciphertext.length<63||ciphertext.length>32829||
    !/^v1\.[0-9a-f]{24}\.([0-9a-f]{2})+\.[0-9a-f]{32}$/.test(ciphertext))
  throw Error('Invalid inbox ciphertext');

 const [,iv,ct,tag]=ciphertext.split('.');

 const decipher=createDecipheriv(
  'aes-256-gcm',
  key,
  Buffer.from(iv,'hex')
 );

 decipher.setAAD(aad(reference,direction));
 decipher.setAuthTag(Buffer.from(tag,'hex'));

 return Buffer.concat([
  decipher.update(Buffer.from(ct,'hex')),
  decipher.final()
 ]).toString('utf8');
}
