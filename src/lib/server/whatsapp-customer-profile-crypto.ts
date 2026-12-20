import {
 createCipheriv,
 createDecipheriv,
 createHash,
 createHmac,
 randomBytes,
 timingSafeEqual
} from 'node:crypto';

export type CustomerProfile={
 displayName:string;
 country:string;
 language:string;
 organization:string;
};

function key(){
 const raw=process.env.WELMITY_WHATSAPP_RECIPIENT_KEY?.trim()??'';

 if(!/^[A-Za-z0-9_-]{43}$/.test(raw))
  throw Error('Customer profile key unavailable.');

 const b=Buffer.from(raw,'base64url');

 if(b.length!==32)
  throw Error('Invalid customer profile key.');

 return createHmac('sha256',b)
  .update('welmity-whatsapp-customer-profile-v1')
  .digest();
}

function fingerprint(){
 return createHash('sha256').update(key()).digest('hex');
}

// Independent authenticated contexts; keep v1 profiles readable on application rollback.
export function sealContactField(context:string,value:string){
 const iv=randomBytes(12);
 const c=createCipheriv('aes-256-gcm',key(),iv);
 c.setAAD(Buffer.from('welmity/contact/v1/'+context));
 const bytes=Buffer.concat([c.update(value,'utf8'),c.final()]);
 return ['v1',iv.toString('hex'),bytes.toString('hex'),c.getAuthTag().toString('hex')].join('.');
}

export function openContactField(context:string,value:string){
 const parts=/^v1\.([0-9a-f]{24})\.((?:[0-9a-f]{2}){1,8192})\.([0-9a-f]{32})$/.exec(value);
 if(!parts)throw Error('Invalid contact envelope.');
 const d=createDecipheriv('aes-256-gcm',key(),Buffer.from(parts[1],'hex'));
 d.setAAD(Buffer.from('welmity/contact/v1/'+context));
 d.setAuthTag(Buffer.from(parts[3],'hex'));
 return Buffer.concat([d.update(Buffer.from(parts[2],'hex')),d.final()]).toString('utf8');
}

function aad(id:string){
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))
  throw Error('Invalid recipient identifier.');

 return Buffer.from(
  'welmity/whatsapp/customer-profile/v1/'+id.toLowerCase()
 );
}

export function validateCustomerProfile(
 value:unknown
):CustomerProfile|null{
 if(!value||typeof value!=='object'||Array.isArray(value))
  return null;

 const v=value as Record<string,unknown>;

 if(Object.keys(v).sort().join(',')!==
  'country,displayName,language,organization')
  return null;

 function field(name:string,max:number){
  const raw=v[name];

  if(typeof raw!=='string'||
     /[\u0000-\u001f\u007f]/.test(raw))
   return null;

  const text=raw.trim().normalize('NFC');

  return text.length<=max?text:null;
 }

 const displayName=field('displayName',150);
 const country=field('country',100);
 const language=field('language',80);
 const organization=field('organization',150);

 if(displayName===null||displayName.length<2||
    country===null||language===null||organization===null)
  return null;

 return {displayName,country,language,organization};
}

export function sealCustomerProfile(
 recipientId:string,
 value:unknown
){
 const profile=validateCustomerProfile(value);

 if(!profile)throw Error('Invalid customer profile.');

 const iv=randomBytes(12);
 const cipher=createCipheriv('aes-256-gcm',key(),iv);

 cipher.setAAD(aad(recipientId));

 const encrypted=Buffer.concat([
  cipher.update(JSON.stringify(profile),'utf8'),
  cipher.final()
 ]);

 return {
  ciphertext:[
   'v1',
   iv.toString('hex'),
   encrypted.toString('hex'),
   cipher.getAuthTag().toString('hex')
  ].join('.'),
  keyFingerprint:fingerprint()
 };
}

export function openCustomerProfile(
 recipientId:string,
 ciphertext:string,
 keyFingerprint:string
):CustomerProfile{
 if(!/^[0-9a-f]{64}$/.test(keyFingerprint)||
    !timingSafeEqual(
     Buffer.from(keyFingerprint,'hex'),
     Buffer.from(fingerprint(),'hex')
    ))
  throw Error('Customer profile key mismatch.');

 if(ciphertext.length>16445)
  throw Error('Invalid encrypted profile.');

 const m=/^v1\.([0-9a-f]{24})\.([0-9a-f]+)\.([0-9a-f]{32})$/.exec(ciphertext);

 if(!m||m[2].length%2!==0)
  throw Error('Invalid encrypted profile.');

 const decipher=createDecipheriv(
  'aes-256-gcm',key(),Buffer.from(m[1],'hex')
 );

 decipher.setAAD(aad(recipientId));
 decipher.setAuthTag(Buffer.from(m[3],'hex'));

 const raw=Buffer.concat([
  decipher.update(Buffer.from(m[2],'hex')),
  decipher.final()
 ]).toString('utf8');

 const profile=validateCustomerProfile(JSON.parse(raw));

 if(!profile)throw Error('Invalid decrypted profile.');

 return profile;
}
