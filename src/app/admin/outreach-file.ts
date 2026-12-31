import {dates,labels,normalize,stages,type Fields} from '../../lib/admin/outreach-fields';
type Grid={line:number;cells:string[]}[];
function check(ok:unknown,message='Malformed or unsupported spreadsheet'):asserts ok{if(!ok)throw Error(message)}
function csv(text:string):Grid{
 const rows:Grid=[];let line=1,start=1,quoted=false,value='',cells:string[]=[];
 for(let i=0;i<=text.length;i++){
  const c=text[i]??'\n';
  if(c==='"'&&quoted&&text[i+1]==='"'){value+='"';i++;continue}
  if(c==='"'&&(quoted||!value)){quoted=!quoted;continue}
  if(c==='\n')line++;
  if(!quoted&&(c===','||c==='\n'||c==='\r')){
   if(c==='\r'&&text[i+1]==='\n')continue;
   cells.push(value.trim());value='';check(cells.length<=100,'Maximum 100 columns');
   if(c!==','){rows.push({line:start,cells});start=line;cells=[];check(rows.length<=550,'Maximum 500 prospects')}
  }else value+=c;
 }
 check(!quoted,'Unclosed CSV quote');return rows;
}
// Read only workbook metadata, shared strings and the selected sheet. Never execute formulas or resolve remote relationships.
async function workbook(buf:ArrayBuffer){
 const view=new DataView(buf),u=(n:number)=>view.getUint16(n,true),v=(n:number)=>view.getUint32(n,true),decoder=new TextDecoder('utf-8',{fatal:true});
 let end=buf.byteLength-22;
 while(end>=0&&end>=buf.byteLength-65557&&v(end)!==0x06054b50)end--;
 check(end>=0&&v(end)===0x06054b50&&u(end+10)<=300);
 const entries=new Map<string,number>();let p=v(end+16),budget=12*1024*1024;
 for(let i=0;i<u(end+10);i++){
  check(v(p)===0x02014b50);const name=decoder.decode(buf.slice(p+46,p+46+u(p+28)));
  check(!entries.has(name));entries.set(name,p);p+=46+u(p+28)+u(p+30)+u(p+32);
 }
 async function xml(name:string){
  const at=entries.get(name);check(at!==undefined);const local=v(at+42),from=local+30+u(local+26)+u(local+28),method=u(at+10);
  check(!(u(at+8)&1)&&[0,8].includes(method)&&v(local)===0x04034b50&&v(at+24)<=budget);
  const stream=new Blob([buf.slice(from,from+v(at+20))]).stream();
  const reader=(method===8?stream.pipeThrough(new DecompressionStream('deflate-raw')):stream).getReader();let text='',size=0;
  try{for(;;){const r=await reader.read();if(r.done)break;size+=r.value.length;budget-=r.value.length;check(budget>=0,'Expanded workbook exceeds 12 MB');text+=decoder.decode(r.value,{stream:true})}}finally{await reader.cancel()}
  text+=decoder.decode();check(size===v(at+24)&&!/<!(DOCTYPE|ENTITY)/i.test(text));
  const doc=new DOMParser().parseFromString(text,'application/xml');check(!doc.querySelector('parsererror'));return doc;
 }
 const book=await xml('xl/workbook.xml'),rels=await xml('xl/_rels/workbook.xml.rels');
 const sheets=Array.from(book.querySelectorAll('sheet')).filter(s=>normalize(s.getAttribute('name')||'')!=='hubsummary'&&['visible',null].includes(s.getAttribute('state')));
 const preferred=sheets.find(s=>normalize(s.getAttribute('name')||'')==='hospitalprospects');
 check(preferred||sheets.length===1,'Use Hospital Prospects or supply one visible data sheet');
 const sheet=preferred||sheets[0],path=Array.from(rels.querySelectorAll('Relationship')).find(r=>r.getAttribute('Id')===sheet.getAttribute('r:id'))?.getAttribute('Target')||'';
 check(/^\/?(xl\/)?worksheets\/[\w-]+\.xml$/.test(path));
 const strings=entries.has('xl/sharedStrings.xml')?Array.from((await xml('xl/sharedStrings.xml')).querySelectorAll('si'),s=>s.textContent||''):[];
 const part=path.replace(/^\/?(xl\/)?/,''),links='xl/worksheets/_rels/'+part.split('/').pop()+'.rels';
 const doc=await xml('xl/'+part),rows:Grid=[];
 const targets=new Map<string,string>(),refs=new Map<string,string>();
 if(entries.has(links))for(const rel of Array.from((await xml(links)).querySelectorAll('Relationship'))){
  const target=rel.getAttribute('Target')||'';
  if(/^https?:\/\//i.test(target)&&target.length<=2000)targets.set(rel.getAttribute('Id')||'',target);
 }
 for(const link of Array.from(doc.querySelectorAll('hyperlink'))){const url=targets.get(link.getAttribute('r:id')||'');if(url)refs.set(link.getAttribute('ref')||'',url)}
 for(const row of Array.from(doc.querySelectorAll('sheetData row'))){
  const cells:string[]=[];
  for(const cell of Array.from(row.querySelectorAll('c'))){
   const letters=cell.getAttribute('r')?.match(/^[A-Z]+/)?.[0]||'';
   const i=Array.from(letters).reduce((n,c)=>26*n+c.charCodeAt(0)-64,0)-1;check(i>=0&&i<100,'Maximum 100 columns');
   const val=cell.querySelector('v')?.textContent||'',t=cell.getAttribute('t');
   cells[i]=(t==='s'?strings[Number(val)]:t==='inlineStr'?cell.querySelector('is')?.textContent:val)?.trim()||'';
   const url=refs.get(cell.getAttribute('r')||'');if(url&&!cells[i].includes(url))cells[i]=[cells[i],url].filter(Boolean).join('\n');
  }
  rows.push({line:Number(row.getAttribute('r')),cells});check(rows.length<=550,'Maximum 500 prospects');
 }
 return {rows,sheet:sheet.getAttribute('name')!,epoch:book.querySelector('workbookPr')?.getAttribute('date1904')==='1'?24107:25569};
}
const aliases:Fields={name:'name',hospital:'name',hospitalname:'name',hospitalgroup:'group',group:'group',campus:'campus',branchname:'campus',address:'address',state:'state',specialties:'focus',phone:'phone',status:'status',outreachpriority:'priority',internationaldeskphone:'deskPhone'};
for(const [k,v] of Object.entries(labels))aliases[normalize(v)]=k;
export async function parseFile(file:File,doctor=false){
 check(file.size>0&&file.size<=4*1024*1024,'Choose a CSV or XLSX up to 4 MB');
 const data=/\.xlsx$/i.test(file.name)?await workbook(await file.arrayBuffer()):{rows:csv(await file.text()),sheet:'CSV',epoch:25569};
 const scores=data.rows.slice(0,32).map(r=>r.cells.filter(c=>Object.hasOwn(aliases,normalize(c))).length);
 const index=doctor?0:scores.indexOf(Math.max(...scores));check(index>=0&&(doctor||scores[index]>=1),'No recognizable header row');
 const header=data.rows[index],rows=data.rows.slice(index+1).filter(r=>r.cells.some(Boolean));
 check(rows.length>0&&rows.length<=500,'Supply 1–500 data rows');
 return {...data,rows,header,map:header.cells.map(c=>Object.hasOwn(aliases,normalize(c))?aliases[normalize(c)]:'')};
}
export function mapped(cells:string[],map:string[],epoch:number){
 const f:Fields={};map.forEach((k,i)=>{
  let v=cells[i]?.trim();if(!k||!v||/^(?:n\/?a|unknown|—|-|not available)$/i.test(v))return;
  if(dates.includes(k)&&/^\d{5}(\.\d+)?$/.test(v))v=new Date((Math.floor(Number(v))-epoch)*86400000).toISOString().slice(0,10);
  if(k==='status'){const source=normalize(v);v=stages.find(s=>normalize(s)===source)||(/^(not started|new|pending outreach)$/i.test(v)?stages[0]:v)}
  f[k]=v;
 });return f;
}