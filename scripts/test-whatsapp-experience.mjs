import assert from 'node:assert/strict';
import {validateBytes,mediaDescriptors,encryptAttachment,decryptAttachment} from '../src/lib/server/whatsapp-attachment-crypto.ts';
import {outboundMime,canCaption,outboundLimit} from '../src/lib/admin/whatsapp-outbound-media.ts';

// Synthetic container fixtures: these test admission and sealing, not playback quality.
function page(n,payload){
 const b=Buffer.alloc(28);b.write('OggS');b[5]=[2,0,4][n];b[18]=n;b[26]=1;b[27]=payload.length;
 return Buffer.concat([b,Buffer.from(payload)]);
}
const ogg=Buffer.concat([page(0,'OpusHead\x01\x01'+'0'.repeat(9)),page(1,'OpusTags'),page(2,'voice')]);
const frame=Buffer.alloc(417);frame.set([255,251,144,0]);const mp3=Buffer.concat([frame,frame]);
function box(name,...payload){const b=Buffer.concat([Buffer.alloc(8),...payload]);b.writeUInt32BE(b.length);b.write(name,4);return b;}
const track=entry=>box('trak',box('mdia',box('minf',box('stbl',box('stsd',Buffer.from([0,0,0,0,0,0,0,1]),entry)))));
const video=track(box('avc1',Buffer.alloc(78),box('avcC',Buffer.from([1,66,0,30,0]))));
const audio=track(box('mp4a',Buffer.alloc(28),box('esds',Buffer.alloc(4),Buffer.from([4,12,64,21]),Buffer.alloc(10))));
const movie=(...tracks)=>Buffer.concat([box('ftyp',Buffer.from('mp42isom')),box('moov',...tracks),box('mdat',Buffer.alloc(64))]);
for(const [mime,bytes] of [['audio/ogg',ogg],['audio/mpeg',mp3],['video/mp4',movie(video,audio)]]){
 assert(outboundMime(mime));assert(!canCaption(mime));assert.equal(outboundLimit(mime),4194304);
 assert(validateBytes(mime,bytes),mime);assert(!validateBytes(mime,bytes.subarray(0,-1)));
 assert(!validateBytes(mime,Buffer.alloc(4194305)));assert(!validateBytes(mime,Buffer.from('spoof')));
 const stored=encryptAttachment('fixture',mime,bytes);
 assert.deepEqual(decryptAttachment('fixture',mime,stored.payload,stored.key,stored.sha,bytes.length),bytes);
 assert.throws(()=>decryptAttachment('other',mime,stored.payload,stored.key,stored.sha,bytes.length));
}
assert(!validateBytes('video/mp4',movie(video)));assert(!validateBytes('video/mp4',movie(video,audio,audio)));
assert(!outboundMime('audio/webm'));assert(!outboundMime('video/webm'));
const sid='MM'+'1'.repeat(32),account='AC'+'2'.repeat(32),media='ME'+'3'.repeat(32);
assert.deepEqual(mediaDescriptors(new URLSearchParams({MediaUrl0:`https://api.twilio.com/2010-04-01/Accounts/${account}/Messages/${sid}/Media/${media}`,MediaContentType0:'audio/ogg; codecs=opus'}),sid,account,1),[{sid:media,mime:'audio/ogg'}]);
console.log('PASS: voice, MP3, MP4 admission, invalid containers, MIME, size, encryption and binding');