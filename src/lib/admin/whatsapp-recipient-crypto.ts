import {createCipheriv,createHmac,randomBytes} from 'node:crypto';
if(typeof window!=='undefined')throw Error('Server-only module');
export type RecipientKey={encryption:Buffer;index:Buffer;fingerprint:string};
export function recipientKey(value:string|undefined):RecipientKey|null{
 if(!value||!(/^[A-Za-z0-9+/]{43}=$/).test(value))return null;
 const raw=Buffer.from(value,'base64');
 if(raw.length!==32||raw.toString('base64')!==value)return null;
 const derive=(label:string)=>createHmac('sha256',raw).update('welmity/whatsapp/recipient/v1/'+label).digest();
 return {encryption:derive('encryption'),index:derive('blind-index'),fingerprint:derive('key-id').toString('hex')};
}
export function phoneDigest(phone:string,key:RecipientKey){return createHmac('sha256',key.index).update(phone).digest('hex')}
export function sealRehearsalPhone(phone:string,reference:string,key:RecipientKey){
 // Fixed fictional-format fixtures only; not arbitrary phone input.
 if(!/^\+120255501\d{2}$/.test(phone)||!/^WA-OP-[0-9A-F]{12}$/.test(reference))throw Error('Invalid rehearsal fixture');
 const nonce=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key.encryption,nonce);
 cipher.setAAD(Buffer.from('welmity/whatsapp/rehearsal/v1/'+reference));
 const encrypted=Buffer.concat([cipher.update(phone,'utf8'),cipher.final()]);
 return {ciphertext:'v1.'+nonce.toString('hex')+'.'+encrypted.toString('hex')+'.'+cipher.getAuthTag().toString('hex'),digest:phoneDigest(phone,key),suffix:phone.slice(-4),fingerprint:key.fingerprint};
}
