import {TransferError,type Part} from './drive-ranges';
export type Scan={words?:number[];tail?:string;image?:boolean;office?:boolean;types?:boolean;directory?:boolean};
export function inspectPart({offset,bytes:b,size,mime}:Part,s:Scan){
 const last=offset+b.length===size;
 if(mime==='application/pdf'){
  const text=Buffer.from(s.tail??'','base64').toString('latin1')+b.toString('latin1');
  if(!offset&&!/^(?:\xef\xbb\xbf)?[\x00\t\r\n ]{0,1013}%PDF-[12]\.\d\b/.test(text))throw new TransferError('Missing PDF header. Choose the original PDF, not a renamed file.');
  // OpenAction is also used for benign initial zoom and page destinations.
  // Screen explicit active dictionary names, not arbitrary occurrences of JS.
  const names=text.replace(/#([\da-f]{2})/gi,(_,v)=>String.fromCharCode(parseInt(v,16)));
  if(/\/Encrypt(?=[\s/<\[])(?:\s*<<|\s+\d+\s+\d+\s+R\b)/.test(names))throw new TransferError('Encrypted PDF. Provide an authorized, unlocked copy.');
  if(/(?:\/(?:JavaScript|Launch|RichMedia|EmbeddedFile)(?=[\s/<>()[\]{}%])|\/JS(?:\s*[(<]|\s+\d+\s+\d+\s+R\b))/.test(names))throw new TransferError('PDF contains a script, launch action, embedded file or rich media. Provide a passive PDF.');
  if(last){
   const eof=text.lastIndexOf('%%EOF'),xref=text.lastIndexOf('startxref',eof);
   if(eof<0||!/^[\x00\t\n\f\r ]*$/.test(text.slice(eof+5)))throw new TransferError('PDF end marker missing or unexpected trailing data. Check for truncation.');
   const m=xref<0?null:/^startxref\s+(\d+)/.exec(text.slice(xref,eof));
   if(!m||!Number(m[1])||Number(m[1])>=size)throw new TransferError('PDF cross-reference is missing or invalid. Export the original again.');
  }
  s.tail=Buffer.from(text.slice(-4096),'latin1').toString('base64');return;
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