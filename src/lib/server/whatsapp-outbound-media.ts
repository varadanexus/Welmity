import {createHash,randomBytes} from 'node:crypto';
import {OUTBOUND_MEDIA_PATH,outboundLimit,outboundMime} from '../admin/whatsapp-outbound-media';
import {validateBytes} from './whatsapp-attachment-crypto';
import {liveCallbackConfigured} from './whatsapp-live-callback-security';

// Only static WebP containers declaring alpha and a 512×512 canvas qualify.
// Twilio still validates/decodes the actual sticker before delivery.
function sticker(b:Buffer){
 if(b.length<26||b.readUInt32LE(4)!==b.length-8)return false;
 let i=12,extended=false,alpha=false,alphaChunk=false,image=false;
 while(i+8<=b.length){
  const type=b.toString('ascii',i,i+4),size=b.readUInt32LE(i+4),start=i+8;
  if(start+size+(size&1)>b.length)return false;
  if(type==='VP8X'){
   if(i!==12||size!==10||(b[start]&0x02)||b.readUIntLE(start+4,3)!==511||b.readUIntLE(start+7,3)!==511)return false;
   extended=true;alpha=!!(b[start]&0x10);
  }else if(type==='ANIM'||type==='ANMF')return false;
  else if(type==='ALPH'){
   if(!extended||!alpha||image||alphaChunk||size<2)return false;
   alphaChunk=true;
  }else if(type==='VP8L'){
   if(image||alphaChunk||size<6||b[start]!==0x2f)return false;
   const bits=b.readUInt32LE(start+1);
   if((bits&0x3fff)!==511||((bits>>>14)&0x3fff)!==511||(bits>>>29)!==0||!(bits&(1<<28))||(extended&&!alpha))return false;
   image=true;alpha=true;
  }else if(type==='VP8 '){
   if(image||!alphaChunk||size<11||(b[start]&1)||b.readUIntLE(start+3,3)!==0x2a019d||
    (b.readUInt16LE(start+6)&0x3fff)!==512||(b.readUInt16LE(start+8)&0x3fff)!==512)return false;
   image=true;
  }
  i=start+size+(size&1);
 }
 return i===b.length&&alpha&&image;
}

const dimensions=(w:number,h:number)=>w>0&&h>0&&w<=8192&&h<=8192&&w*h<=16000000;
function png(b:Buffer){
 if(b.length<45||b.readUInt32BE(8)!==13||b.toString('ascii',12,16)!=='IHDR'||!dimensions(b.readUInt32BE(16),b.readUInt32BE(20)))return false;
 let i=33,data=false;
 while(i+12<=b.length){
  const n=b.readUInt32BE(i),type=b.toString('ascii',i+4,i+8);
  if(n>b.length-i-12||type==='acTL'||type==='fdAT'||type==='fcTL'||type==='IHDR')return false;
  if(type==='IDAT'&&n)data=true;
  if(type==='IEND')return data&&n===0&&i+12===b.length;
  i+=n+12;
 }
 return false;
}
function jpeg(b:Buffer){
 if(b.length<16||b.readUInt16BE(b.length-2)!==0xffd9)return false;
 let i=2,frame=false;
 while(i+4<=b.length){
  if(b[i++]!==255)return false;
  while(i<b.length&&b[i]===255)i++;
  if(i+3>b.length)return false;
  const marker=b[i++],n=b.readUInt16BE(i);
  if(n<2||i+n>b.length-2)return false;
  if([0xc0,0xc1,0xc2].includes(marker)){
   if(frame||n<8||!dimensions(b.readUInt16BE(i+5),b.readUInt16BE(i+3)))return false;
   frame=true;
  }else if(marker===0xda)return frame&&n>=6&&i+n<b.length-2;
  else if(!((marker>=0xe0&&marker<=0xef)||[0xc4,0xdb,0xdd,0xfe].includes(marker)))return false;
  i+=n;
 }
 return false;
}
function pdf(b:Buffer){
 if(!/^%PDF-(?:1\.[0-7]|2\.0)[\r\n]/.test(b.toString('latin1',0,12)))return false;
 const tail=b.toString('latin1',Math.max(0,b.length-2048));
 const end=/startxref[\t\r\n ]+(\d{1,10})[\t\r\n ]+%%EOF[\t\r\n ]*$/.exec(tail);
 if(!end)return false;
 const offset=Number(end[1]);
 return offset>=9&&offset<b.length&&/^(?:xref[\t\r\n ]|\d{1,10} +\d{1,5} +obj\b)/.test(b.toString('latin1',offset,offset+48));
}
export function validOutboundBytes(mime:unknown,b:Buffer){
 return outboundMime(mime)&&b.length<=outboundLimit(mime)&&validateBytes(mime,b)&&
  (mime==='image/webp'?sticker(b):mime==='image/png'?png(b):mime==='image/jpeg'?jpeg(b):mime==='application/pdf'?pdf(b):true);
}
export const proofDigest=(proof:string)=>createHash('sha256').update('welmity/whatsapp/media/v1/'+proof).digest('hex');
export const validMediaProof=(proof:unknown):proof is string=>typeof proof==='string'&&/^[A-Za-z0-9_-]{43}$/.test(proof);
export function newMediaProof(){const value=randomBytes(32).toString('base64url');return {value,digest:proofDigest(value)};}
export function outboundMediaUrl(requestId:string,proof:string){
 if(!liveCallbackConfigured()||!validMediaProof(proof)||!/^[a-f0-9-]{36}$/.test(requestId))throw Error('Media delivery unavailable');
 const url=new URL(OUTBOUND_MEDIA_PATH,process.env.WELMITY_WHATSAPP_PUBLIC_ORIGIN!.trim());
 url.searchParams.set('requestId',requestId);url.searchParams.set('proof',proof);
 return url.href;
}