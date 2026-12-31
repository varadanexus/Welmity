import 'server-only';
import {createCipheriv,createDecipheriv,createHash,randomBytes} from 'node:crypto';

// Internal codec only. No provider access or route. Bindings and expected hashes
// must come from an authorized, immutable EMS version, never from Drive or a client.
type Binding=Readonly<{reference:string;version:number}>;
type Integrity=Readonly<{sha256:string;storedSha256:string}>;
const digest=(data:Buffer)=>createHash('sha256').update(data).digest('hex');
const format='WLM-CUSTODY-A256GCM-V1';
function context({reference,version}:Binding){
 if(!/^WLM-DOC-\d{6,19}$/.test(reference)||!Number.isSafeInteger(version)||version<1)throw Error('Invalid version binding.');
 return Buffer.from(JSON.stringify([format,reference,version]));
}
function key(){
 const raw=process.env.WELMITY_CUSTODY_KEY_V1;
 if(!raw||raw===process.env.WELMITY_ADMIN_MFA_ENCRYPTION_KEY||!/^[A-Za-z0-9+/]{43}=$/.test(raw))throw Error('Custody key unavailable.');
 const bytes=Buffer.from(raw,'base64');
 if(bytes.length!==32||bytes.toString('base64')!==raw)throw Error('Invalid custody key.');
 return bytes;
}

export function sealVersion(binding:Binding,plain:Buffer){
 if(!plain.length)throw Error('Empty document.');
 const aad=context(binding),iv=randomBytes(12),secret=key();
 try{
  const cipher=createCipheriv('aes-256-gcm',secret,iv,{authTagLength:16});
  cipher.setAAD(aad);
  const stored=Buffer.concat([iv,cipher.update(plain),cipher.final(),cipher.getAuthTag()]);
  return {stored,integrity:{sha256:digest(plain),storedSha256:digest(stored)}};
 }finally{secret.fill(0)}
}

export function openVerifiedVersion(binding:Binding,stored:Buffer,expected:Integrity){
 if(stored.length<=28||digest(stored)!==expected.storedSha256)throw Error('Stored document integrity check failed.');
 const aad=context(binding),secret=key();
 try{
  const decipher=createDecipheriv('aes-256-gcm',secret,stored.subarray(0,12),{authTagLength:16});
  decipher.setAAD(aad);
  decipher.setAuthTag(stored.subarray(-16));
  const pending=decipher.update(stored.subarray(12,-16));
  try{
   const plain=Buffer.concat([pending,decipher.final()]);
   if(digest(plain)!==expected.sha256){plain.fill(0);throw Error()}
   return plain;
  }finally{pending.fill(0)}
 }catch{throw Error('Document authentication failed.')}
 finally{secret.fill(0)}
}