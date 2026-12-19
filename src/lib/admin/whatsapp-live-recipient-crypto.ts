import {createCipheriv,createDecipheriv,createHash,createHmac,randomBytes,timingSafeEqual} from 'node:crypto';

function key(){
 const raw=process.env.WELMITY_WHATSAPP_RECIPIENT_KEY?.trim()??'';
 if(!/^[A-Za-z0-9_-]{43}$/.test(raw))throw Error('WhatsApp recipient key unavailable.');
 const b=Buffer.from(raw,'base64url'); if(b.length!==32)throw Error('WhatsApp recipient key unavailable.');
 return b;
}
function derive(label:string){return createHmac('sha256',key()).update(label).digest();}
export function liveRecipientKeyFingerprint(){return createHash('sha256').update(derive('welmity-whatsapp-live-fingerprint-v1')).digest('hex');}
export function livePhoneDigest(phone:string){return createHmac('sha256',derive('welmity-whatsapp-live-index-v1')).update(phone).digest('hex');}
export function sealLivePhone(phone:string){
 if(!/^\+[1-9]\d{7,14}$/.test(phone)||/^\+120255501\d{2}$/.test(phone))throw Error('Invalid real WhatsApp number.');
 const iv=randomBytes(12), k=derive('welmity-whatsapp-live-encryption-v1');
 const c=createCipheriv('aes-256-gcm',k,iv);
 c.setAAD(Buffer.from('welmity/whatsapp/live-recipient/v2'));
 const ct=Buffer.concat([c.update(phone,'utf8'),c.final()]),tag=c.getAuthTag();
 return `v2.${iv.toString('hex')}.${ct.toString('hex')}.${tag.toString('hex')}`;
}
export function openLivePhone(value:string){
 const m=/^v2\.([0-9a-f]{24})\.((?:[0-9a-f]{2}){9,16})\.([0-9a-f]{32})$/.exec(value);
 if(!m)throw Error('Invalid encrypted recipient.');
 const d=createDecipheriv('aes-256-gcm',derive('welmity-whatsapp-live-encryption-v1'),Buffer.from(m[1],'hex'));
 d.setAAD(Buffer.from('welmity/whatsapp/live-recipient/v2')); d.setAuthTag(Buffer.from(m[3],'hex'));
 const phone=Buffer.concat([d.update(Buffer.from(m[2],'hex')),d.final()]).toString('utf8');
 if(!/^\+[1-9]\d{7,14}$/.test(phone))throw Error('Invalid decrypted recipient.');
 return phone;
}
