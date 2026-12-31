import {TransferError,type Part} from './drive-ranges';
import {pdfEnvelope} from './pdf-envelope';
export type Scan={words?:number[];tail?:string;image?:boolean;office?:boolean;types?:boolean;directory?:boolean};
export function inspectPart({offset,bytes:b,size,mime}:Part,s:Scan){
 const last=offset+b.length===size;
 if(mime==='application/pdf'){
  try{s.tail=pdfEnvelope(b,offset,size,s.tail)}catch(e){throw new TransferError((e as Error).message)}
  return;
 }
 if(mime==='image/jpeg'){
  s.image=!!s.image||b.includes(Buffer.from([255,218]))||s.tail==='ff'&&b[0]===218;
  if(!offset&&b.subarray(0,3).toString('hex')!=='ffd8ff'||last&&(!s.image||!((s.tail??'')+b.subarray(-2).toString('hex')).endsWith('ffd9')))throw new TransferError('Invalid JPEG header, scan or end marker.');
  s.tail=b.subarray(-1).toString('hex');return;
 }
 if(mime==='image/png'){
  const tail=(s.tail??'')+b.subarray(-12).toString('hex');
  if(!offset&&(b.length<33||b.subarray(0,8).toString('hex')!=='89504e470d0a1a0a'||b.toString('ascii',12,16)!=='IHDR'||!b.readUInt32BE(16)||!b.readUInt32BE(20))||last&&!tail.endsWith('49454e44ae426082'))throw new TransferError('Invalid PNG dimensions, header or end marker.');
  s.tail=tail.slice(-24);return;
 }
 // Inspect ZIP records without decompressing the document or its media.
 const z=Buffer.concat([Buffer.from(s.tail??'','base64'),b]);
 if(!offset&&(z.length<30||z.readUInt32LE()!==0x04034b50))throw new TransferError('Not an Office ZIP package. Remove password protection or export as DOCX/XLSX.');
 const main=mime.includes('wordprocessingml')?'word/document.xml':'xl/workbook.xml';
 for(let i=z.indexOf('PK\x01\x02');i>=0&&i+46<=z.length;i=z.indexOf('PK\x01\x02',i+4)){
  const end=i+46+z.readUInt16LE(i+28);if(end>z.length)break;
  const name=z.toString('utf8',i+46,end);
  if(z.readUInt16LE(i+8)&1||/vbaProject|\.\.|^\/|\\/i.test(name))throw new TransferError('Office package contains macros, encryption or unsafe paths.');
  if(name==='[Content_Types].xml')s.types=true;
  if(name===main)s.office=true;
 }
 if(last&&(!s.types||!s.office||z.lastIndexOf('PK\x05\x06')<0))throw new TransferError('Office package is incomplete or does not match its extension.');
 s.tail=z.subarray(-65600).toString('base64');
}