// Server-only decode. No provider identifiers or paths accepted from the client.
import {mailFileMime,combinedMailFilesAllowed,MAIL_FILE_MAX_BYTES,LOCAL_MAIL_MAX_BYTES} from './mail-composer-format.mjs';
type OutgoingZohoFile={name:string;mime:string;bytes:Buffer};
function attachmentMatches(mime:string,bytes:Buffer){return mime==='application/pdf'&&bytes.subarray(0,5).toString()==='%PDF-'||mime==='image/png'&&bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))||mime==='image/jpeg'&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255;}
export function validateLocalMailFiles(value:unknown):OutgoingZohoFile[]|null{
 if(!Array.isArray(value)||value.length<1||value.length>3)return null;
 let size=0;const files:OutgoingZohoFile[]=[];
 for(const entry of value){if(!entry||typeof entry!=='object'||Array.isArray(entry)||Object.keys(entry).sort().join(',')!=='data,name'||typeof entry.name!=='string'||typeof entry.data!=='string')return null;
  const mime=mailFileMime(entry.name),encoded=entry.data;if(!mime||encoded.length>Math.ceil(MAIL_FILE_MAX_BYTES/3)*4||encoded.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded))return null;
  const bytes=Buffer.from(encoded,'base64');size+=bytes.length;if(size>LOCAL_MAIL_MAX_BYTES||bytes.length>MAIL_FILE_MAX_BYTES||bytes.toString('base64')!==encoded||!attachmentMatches(mime,bytes))return null;files.push({name:entry.name,mime,bytes});
 }
 return combinedMailFilesAllowed([],files.map(f=>({name:f.name,size:f.bytes.length})))?files:null;
}
