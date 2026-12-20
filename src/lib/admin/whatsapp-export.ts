export const fields={firstName:'First name',lastName:'Last name',name:'Display name',phone:'WhatsApp number',alternate:'Alternate mobile',email:'Email',country:'Country',state:'State',city:'City',organization:'Organisation',category:'Category',language:'Preferred language',channel:'Preferred channel',tags:'Tags',consent:'Consent status',source:'Consent source',obtained:'Consent date',status:'Record status',created:'Created',activity:'Last communication',updated:'Last updated',notes:'Internal notes'};
export type Field=keyof typeof fields;
export type Row=Partial<Record<Field,string>>;
export type Packet={name:string;format:string;title:string;range:string;date:string;columns:Field[];rows:Row[];messages:{time:string;sender:string;text:string;status?:string;files:string[]}[];files:{path:string;state:string;bytes?:string}[]};
const enc=new TextEncoder();
const bytes=(s:string)=>enc.encode(s);
function join(parts:Uint8Array[]){const out=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let i=0;for(const p of parts){out.set(p,i);i+=p.length;}return out;}
function words(...numbers:number[]){return new Uint8Array(numbers.flatMap(n=>[n&255,n>>>8&255]));}
const long=(n:number)=>words(n,n>>>16);
const table=Array.from({length:256},(_,n)=>{for(let i=0;i<8;i++)n=n&1?(n>>>1)^0xedb88320:n>>>1;return n;});
// Bounded, stored ZIP entries. No user-controlled paths.
export function archive(files:Record<string,string|Uint8Array>){
 const local:Uint8Array[]=[],central:Uint8Array[]=[];let offset=0;
 for(const [path,data] of Object.entries(files)){
  if(!/^[\p{L}\p{N}_. /\[\]-]+$/u.test(path)||path.startsWith('/')||path.includes('..'))throw Error('Unsafe path');
  const b=typeof data==='string'?bytes(data):data,n=bytes(path);let crc=-1;
  for(const x of b)crc=(crc>>>8)^table[(crc^x)&255];
  const info=join([words(20,2048,0,0,33),long(~crc),long(b.length),long(b.length),words(n.length,0)]);
  const head=join([long(0x04034b50),info,n]);local.push(head,b);
  central.push(join([long(0x02014b50),words(20),info,words(0,0,0),long(0),long(offset),n]));offset+=head.length+b.length;
 }
 const dir=join(central);return join([...local,dir,long(0x06054b50),words(0,0,central.length,central.length),long(dir.length),long(offset),words(0)]);
}
const xml=(s:string)=>s.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const fold=(s:string)=>{let size=0,out='';for(const ch of s){const n=bytes(ch).length;if(size+n>75){out+='\r\n ';size=1;}size+=n;out+=ch;}return out;};
function card(r:Row){
 const esc=(s='')=>s.replace(/([\\,;])/g,'\\$1').replace(/\r?\n/g,'\\n');
 const lines=['BEGIN:VCARD','VERSION:3.0','N:'+esc(r.lastName)+';'+esc(r.firstName)+';;;','FN:'+esc(r.name||[r.firstName,r.lastName].filter(Boolean).join(' ')||r.phone||'Contact')];
 for(const [key,v] of Object.entries(r))if(v){
  const tag=({phone:'TEL;TYPE=CELL',alternate:'TEL;TYPE=VOICE',email:'EMAIL;TYPE=INTERNET',organization:'ORG',notes:'NOTE',tags:'CATEGORIES'} as Record<string,string>)[key];
  if(tag)lines.push(tag+':'+esc(v));else if(!['name','firstName','lastName','city','country','state'].includes(key))lines.push('X-WELMITY-'+key.toUpperCase()+':'+esc(v));
 }
 if(r.city||r.country||r.state)lines.push(`ADR:;;;${esc(r.city)};${esc(r.state)};;${esc(r.country)}`);
 return [...lines,'END:VCARD'].map(fold).join('\r\n')+'\r\n';
}
export function contactsFile({format,columns,rows}:Packet){
 if(format==='vcf')return bytes(rows.map(card).join(''));
 const matrix=[columns.map(k=>fields[k]),...rows.map(r=>columns.map(k=>r[k]||''))];
 if(format==='csv')return bytes('\ufeff'+matrix.map(row=>row.map(s=>'"'+(/^[\s\u200b]*[=+@\-＝＋－＠]|^[\t\r\n]/u.test(s)?"'":'')+s.replaceAll('"','""')+'"').join(',')).join('\r\n'));
 const ns='http://schemas.openxmlformats.org/',rel=ns+'officeDocument/2006/relationships',sheet=ns+'spreadsheetml/2006/main';
 const link=(type:string,target:string)=>`<Relationships xmlns="${ns}package/2006/relationships"><Relationship Id="rId1" Type="${rel}/${type}" Target="${target}"/></Relationships>`;
 return archive({'[Content_Types].xml':`<Types xmlns="${ns}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`,
 '_rels/.rels':link('officeDocument','xl/workbook.xml'),'xl/_rels/workbook.xml.rels':link('worksheet','worksheets/sheet1.xml'),
 'xl/workbook.xml':`<workbook xmlns="${sheet}" xmlns:r="${rel}"><sheets><sheet name="Contacts" sheetId="1" r:id="rId1"/></sheets></workbook>`,
 'xl/worksheets/sheet1.xml':`<worksheet xmlns="${sheet}"><cols><col min="1" max="${columns.length}" width="25" customWidth="1"/></cols><sheetData>${matrix.map(row=>'<row>'+row.map(s=>`<c t="inlineStr"><is><t xml:space="preserve">${xml(s)}</t></is></c>`).join('')+'</row>').join('')}</sheetData></worksheet>`});
}
