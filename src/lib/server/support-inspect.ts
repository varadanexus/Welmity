import 'server-only';
import {inflateRawSync} from 'node:zlib';
import {inspectPart} from '../admin/file-inspection';
import {sha} from '../admin/confidential-drive';
import {mimeFor,limit,type SupportFile} from '../support-types';
function reject():never{throw Error('Unsupported or active file')}
// Only XML text is returned for Office preview. Never execute or embed Office documents.
function packageText(b:Buffer){
 const end=b.lastIndexOf('PK\x05\x06');if(end<22||end+22!==b.length)reject();
 const count=b.readUInt16LE(end+10);let pos=b.readUInt32LE(end+16),total=0,text='';
 const seen=new Set<string>();
 if(count>512||!count)reject();
 for(let n=0;n<count;n++){
  if(b.readUInt32LE(pos)!==0x02014b50)reject();
  const local=b.readUInt32LE(pos+42),length=b.readUInt16LE(pos+28),name=b.toString('utf8',pos+46,pos+46+length),method=b.readUInt16LE(pos+10);
  const size=b.readUInt32LE(pos+24),packed=b.readUInt32LE(pos+20),start=local+30+length+b.readUInt16LE(local+28);
  total+=size;
  if(total>16*1024*1024||start+packed>end||!([0,8].includes(method))||b.readUInt32LE(local)!==0x04034b50||b.readUInt16LE(local+26)!==length||b.toString('utf8',local+30,local+30+length)!==name||seen.has(name)||/vba|macro|activex|embeddings|externalLinks|\.\.|\\|^\/|\.(bin|exe|js|vbs|html?|svg|com|bat|cmd|dll|ps1)$/i.test(name))reject();
  seen.add(name);
  if(/\.(xml|rels)$/i.test(name)){
   const raw=b.subarray(start,start+packed),xml=(method===8?inflateRawSync(raw,{maxOutputLength:size+1}):raw);
   if(xml.length!==size)reject();const value=xml.toString('utf8');
   if(/\x00|macroEnabled|vbaProject|oleObject|<!(DOCTYPE|ENTITY)|DDEAUTO|<script\b|<ddelink|javascript:|<f[ >][^<]*\|/i.test(value))reject();
  if(/^word\/document.xml$|^xl\/(sharedStrings|worksheets\/sheet\d+)\.xml$/.test(name)&&text.length<10000)text+=(value.split('<').map(s=>s.slice(s.indexOf('>')+1)).join(' ').replace(/\s+/g,' ').slice(0,10000)+'\n');
  }
  pos+=46+length+b.readUInt16LE(pos+30)+b.readUInt16LE(pos+32);
 }
 if(pos!==end||!seen.has('[Content_Types].xml'))reject();return text.slice(0,10000);
}
function legacy(b:Buffer,word:boolean){
 if(b.length<1024||b.subarray(0,8).toString('hex')!=='d0cf11e0a1b11ae1'||b.readUInt16LE(28)!==65534||![9,12].includes(b.readUInt16LE(30)))reject();
 const wide=b.toString('utf16le'),plain=b.toString('latin1');
 if(!wide.includes((word?'WordDocument':'Workbook')+'\0')||/VBA|_VBA_PROJECT|Macros|ObjectPool|Ole10Native|EncryptedPackage|EncryptionInfo|ActiveX|Package\0|PROJECTwm|DDEAUTO|Auto_Open|AutoOpen/i.test(wide+'\n'+plain))reject();
 // Reject BIFF macro sheets, macro substreams and encrypted workbooks.
 if(!word&&/\x85\x00[\s\S]{7}[\x01\x06]|\x09\x08[\s\S]{4}\x40\x00|\x2f\x00\x06\x00/.test(plain))reject();
 return ((wide.match(/[\p{L}\p{N} .,;:-]{5,}/gu)||[]).slice(0,120).join('\n')+'\n'+(plain.match(/[ -~]{8,}/g)||[]).slice(0,100).join('\n')).slice(0,8000);
}
export function inspectSupport(f:SupportFile,b:Buffer){
 if(!b.length||b.length>limit||b.length!==f.bytes||sha(b)!==f.digest||mimeFor(f.name)!==f.mime)reject();
 const ext=f.name.split('.').pop()!.toLowerCase();
 if(ext==='doc'||ext==='xls')return legacy(b,ext==='doc');
 if(ext==='webp'){
  if(b.length<30||b.toString('latin1',0,4)!=='RIFF'||b.readUInt32LE(4)+8!==b.length||!/^WEBPVP8[ LX]$/.test(b.toString('latin1',8,16))||b.readUInt32LE(16)>b.length-20)reject();return '';
 }
 inspectPart({name:f.name,mime:f.mime,size:b.length,offset:0,bytes:Buffer.from(b),hash:f.digest},{});
 if(ext==='docx'||ext==='xlsx')return packageText(b);
 if(ext==='pdf'&&/\/(JavaScript|JS|Launch|EmbeddedFile|OpenAction|RichMedia|Encrypt|XFA|AA|ObjStm)\b/i.test(b.toString('latin1').replace(/#([a-f0-9]{2})/gi,(_,x)=>String.fromCharCode(parseInt(x,16)))))reject();
 return '';
}