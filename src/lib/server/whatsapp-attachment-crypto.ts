import {createCipheriv,createDecipheriv,createHash,randomBytes} from 'node:crypto';
export const ATTACHMENT_MAX=4*1024*1024;
export const ATTACHMENT_TYPES={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','application/pdf':'pdf','audio/ogg':'ogg','audio/mpeg':'mp3','video/mp4':'mp4'} as const;
export type AttachmentMime=keyof typeof ATTACHMENT_TYPES;
export const validMime=(s:unknown):s is AttachmentMime=>typeof s==='string'&&Object.hasOwn(ATTACHMENT_TYPES,s);
export function mediaDescriptors(form:URLSearchParams,sid:string,account:string,n:number){
 const out:{sid:string,mime:string}[]=[];
 if(!/^(SM|MM)[0-9a-fA-F]{32}$/.test(sid)||!/^AC[0-9a-fA-F]{32}$/.test(account)||!Number.isInteger(n)||n<0||n>10)return out;
 for(let i=0;i<n;i++){
  const url=form.get('MediaUrl'+i),mime=(form.get('MediaContentType'+i)||'application/octet-stream').toLowerCase().replace(/^audio\/ogg;\s*codecs="?opus"?$/,'audio/ogg');
  if(!url||!mime.match(/^[a-z0-9.+-]+\/[a-z0-9.+-]+$/)||mime.length>100)continue;
  const prefix='https://api.twilio.com/2010-04-01/Accounts/'+account+'/Messages/'+sid+'/Media/';
  if(!url.startsWith(prefix))continue;
  const media=url.slice(prefix.length);
  if(/^ME[0-9a-fA-F]{32}$/.test(media)&&!out.some(x=>x.sid===media))out.push({sid:media,mime});
 }
 return out;
}
function opus(b:Buffer){
 let p=0,seq=0,serial=0,end=false;
 while(p<b.length){
  if(end||p+27>b.length||b.toString('latin1',p,p+5)!=='OggS\0'||b.readUInt32LE(p+18)!==seq++)return false;
  if(!p)serial=b.readUInt32LE(p+14);
  if(serial!==b.readUInt32LE(p+14))return false;
  const n=b[p+26],start=p+27+n;
  if(!n||start>b.length)return false;
  let next=start;for(let i=p+27;i<start;i++)next+=b[i];
  if(next>b.length)return false;
  if(!p&&(b[5]!==2||next-start<19||b.toString('latin1',start,start+9)!=='OpusHead\x01'||![1,2].includes(b[start+9])))return false;
  if(seq===2&&b.toString('latin1',start,start+8)!=='OpusTags')return false;
  end=!!(b[p+5]&4);p=next;
 }
 return end&&seq>=3;
}
function mp3(b:Buffer){
 let p=0,frames=0;
 if(b.toString('latin1',0,3)==='ID3'){
  if(b.length<10||b.subarray(6,10).some(v=>v>127))return false;
  p=10+b.subarray(6,10).reduce((n,v)=>n*128+v,0);
 }
 while(p+4<=b.length){
  if(b.length-p===128&&b.toString('latin1',p,p+3)==='TAG')return frames>=2;
  if(b[p]!==255||(b[p+1]&230)!==226)return false;
  const v=(b[p+1]>>3)&3,rate=[44100,48000,32000][(b[p+2]>>2)&3],index=b[p+2]>>4;
  const kb=(v===3?[0,32,40,48,56,64,80,96,112,128,160,192,224,256,320]:[0,8,16,24,32,40,48,56,64,80,96,112,128,144,160])[index];
  if(!rate||!kb||v===1)return false;
  p+=Math.floor((v===0?288000:144000)*kb/rate)+((b[p+2]>>1)&1);frames++;
 }
 return frames>=2&&p===b.length;
}
// Inspect sample descriptions, not codec strings in arbitrary metadata or media payloads.
function mp4(b:Buffer){
 let video=0,audio=0,data=false,count=0;
 function boxes(p:number,end:number,path:string):boolean{
  while(p<end){
   if(p+8>end||++count>4096)return false;
   const size=b.readUInt32BE(p),next=p+size,type=b.toString('latin1',p+4,p+8),key=path+'/'+type;
   if(size<8||next>end||(!p&&(type!=='ftyp'||size<16)))return false;
   if(key==='/mdat'&&size>16)data=true;
   if(['/moov','/moov/trak','/moov/trak/mdia','/moov/trak/mdia/minf','/moov/trak/mdia/minf/stbl'].includes(key)&&!boxes(p+8,next,key))return false;
   if(key==='/moov/trak/mdia/minf/stbl/stsd'){
    if(size<32||b.readUInt32BE(p+12)!==1||b.readUInt32BE(p+16)!==size-16)return false;
    const codec=b.toString('latin1',p+20,p+24);
    if(codec==='avc1'&&size>114&&b.toString('latin1',p+106,p+110)==='avcC'&&b[p+110]===1)video++;
    else if(codec==='mp4a'&&size>72&&b.toString('latin1',p+56,p+60)==='esds'&&/\x04[\x80-\xff]{0,3}[\x00-\x7f]\x40\x15/.test(b.toString('latin1',p+64,next)))audio++;
    else return false;
   }
   p=next;
  }
  return true;
 }
 return boxes(0,b.length,'')&&data&&video===1&&audio===1;
}
export function validateBytes(mime:AttachmentMime,bytes:Buffer){
 if(!bytes.length||bytes.length>ATTACHMENT_MAX)return false;
 if(mime==='audio/ogg')return opus(bytes);
 if(mime==='audio/mpeg')return mp3(bytes);
 if(mime==='video/mp4')return mp4(bytes);
 if(mime==='application/pdf')return bytes.subarray(0,5).toString()==='%PDF-';
 if(mime==='image/jpeg')return bytes.subarray(0,3).equals(Buffer.from([255,216,255]));
 if(mime==='image/png')return bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
 return bytes.length>=12&&bytes.subarray(0,4).toString()==='RIFF'&&bytes.subarray(8,12).toString()==='WEBP';
}
export const digestBytes=(b:Buffer)=>createHash('sha256').update(b).digest('hex');
export function encryptAttachment(id:string,mime:AttachmentMime,bytes:Buffer,material?:string){
 if(!validateBytes(mime,bytes))throw Error('unsupported');
 if(material&&!/^[A-Za-z0-9_-]{43}\.[0-9a-f]{24}$/.test(material))throw Error("Invalid reservation");
 const key=material?Buffer.from(material.split(".")[0],"base64url"):randomBytes(32),iv=material?Buffer.from(material.split(".")[1],"hex"):randomBytes(12);
 const cipher=createCipheriv('aes-256-gcm',key,iv);
 cipher.setAAD(Buffer.from('welmity/whatsapp/attachment/v1/'+id+'/'+mime));
 const payload=Buffer.concat([iv,cipher.update(bytes),cipher.final(),cipher.getAuthTag()]);
 return {key:key.toString('base64url'),material:key.toString('base64url')+"."+iv.toString("hex"),payload,sha:digestBytes(payload)};
}
export function decryptAttachment(id:string,mime:AttachmentMime,payload:Buffer,keyText:string,expectedSha:string,size:number){
 if(!/^[A-Za-z0-9_-]{43}$/.test(keyText)||payload.length!==size+28||size>ATTACHMENT_MAX||digestBytes(payload)!==expectedSha)throw Error('Attachment integrity');
 const key=Buffer.from(keyText,'base64url');
 const dec=createDecipheriv('aes-256-gcm',key,payload.subarray(0,12));
 dec.setAAD(Buffer.from('welmity/whatsapp/attachment/v1/'+id+'/'+mime));
 dec.setAuthTag(payload.subarray(-16));
 const bytes=Buffer.concat([dec.update(payload.subarray(12,-16)),dec.final()]);
 if(!validateBytes(mime,bytes))throw Error('Attachment integrity');
 return bytes;
}
export async function boundedBytes(r:Response,limit:number){
 if(!r.ok||!r.body)throw Error('Provider unavailable');
 const declared=r.headers.get('content-length');
 if(declared!==null&&(!/^\d+$/.test(declared)||Number(declared)>limit)){await r.body.cancel();throw Error('oversize');}
 const reader=r.body.getReader();let n=0;const chunks:Uint8Array[]=[];
 try{for(;;){const part=await reader.read();if(part.done)break;n+=part.value.length;if(n>limit)throw Error('oversize');chunks.push(part.value);}return Buffer.concat(chunks);}
 finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
}
export async function fetchTwilioAttachment(account:string,apiKey:string,secret:string,message:string,media:string,mime:AttachmentMime,request:typeof fetch=fetch){
 if(!/^AC[0-9a-fA-F]{32}$/.test(account)||!/^SK[0-9a-fA-F]{32}$/.test(apiKey)||!secret||! /^(SM|MM)[0-9a-fA-F]{32}$/.test(message)||!/^ME[0-9a-fA-F]{32}$/.test(media))throw Error('Provider unavailable');
 const signal=AbortSignal.timeout(12000);
 let r=await request('https://api.twilio.com/2010-04-01/Accounts/'+account+'/Messages/'+message+'/Media/'+media,{headers:{Authorization:'Basic '+Buffer.from(apiKey+':'+secret).toString('base64')},redirect:'manual',cache:'no-store',signal});
 if([301,302,303,307,308].includes(r.status)){
  const loc=r.headers.get('location');await r.body?.cancel();
  if(!loc)throw Error('Provider redirect');const u=new URL(loc);
  if(u.protocol!=='https:'||u.hostname!=='mms.twiliocdn.com'||u.port||u.username||u.password)throw Error('Provider redirect');
  // Signed CDN URL is never saved, logged, returned to the browser, or given provider credentials.
  r=await request(u.href,{redirect:'error',cache:'no-store',signal});
 }
 if(!r.ok){await r.body?.cancel();throw Error('Provider unavailable');}
 const type=r.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
 if(type!==mime){await r.body?.cancel();throw Error('unsupported');}
 const bytes=await boundedBytes(r,ATTACHMENT_MAX);
 if(!validateBytes(mime,bytes))throw Error('unsupported');
 return bytes;
}
