// Storage validates the PDF container, not whether its contents are safe to
// execute. A name in a stream, attachment or previous revision is not an action.
// Keep only the bounded suffix needed when the trailer crosses a chunk boundary.
export function pdfEnvelope(bytes:Buffer,offset:number,size:number,previous=''){
 if(!offset&&!/^(?:\xef\xbb\xbf)?[\x00\t\r\n ]{0,1013}%PDF-[12]\.\d\b/.test(bytes.toString('latin1',0,1024)))
  throw Error('Missing PDF header. Choose the original PDF, not a renamed file.');
 const prefix=Buffer.from(previous,'base64');
 const tail=bytes.length>=4096?bytes.subarray(-4096):Buffer.concat([prefix,bytes]).subarray(-4096);
 if(offset+bytes.length<size)return tail.toString('base64');
 const text=tail.toString('latin1'),eof=text.lastIndexOf('%%EOF');
 if(eof<0||!/^[\x00\t\n\f\r ]*$/.test(text.slice(eof+5)))throw Error('PDF end marker missing or unexpected trailing data. Check for truncation.');
 // The last revision can point to either a classic table or an indirect
 // cross-reference stream. Do not fetch or unpack unrelated file content.
 const pos=text.lastIndexOf('startxref',eof);
 const match=pos<0?null:/^startxref\s+(\d+)\s*$/.exec(text.slice(pos,eof));
 const xref=Number(match?.[1]);
 if(!Number.isSafeInteger(xref)||xref<=0||xref>=size-tail.length+pos)throw Error('PDF cross-reference is missing or invalid. Export the original again.');
 if(xref>=offset-prefix.length){
  const head=xref>=offset?bytes.toString('latin1',xref-offset,xref-offset+128):
   Buffer.concat([prefix.subarray(xref-offset),bytes.subarray(0,128)]).toString('latin1');
  if(!/^\s*(?:xref\b|\d+\s+\d+\s+obj\b)/.test(head))throw Error('PDF cross-reference does not point to a table or stream. Check the original file.');
 }
 return '';
}