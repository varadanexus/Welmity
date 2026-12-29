export type Fields=Record<string,string>;
export const deliveryOutcome=(code:number|null)=>code===null?'No result':code===204?'Unchanged · no submission':code===200?'200 · received':code===202?'202 · received, key validation pending':code===0?'Deferred or source / transport failure':`Failed · HTTP ${code}`;
export type Saved={id:string;version:number;data:Fields;changed:string};
export const keywordFields=['keyword','group','cluster','intent','language','market','priority','landing','competitor','opportunity','attribution','observed','status'];
export const pageFields=['mode','title','description','socialTitle','socialDescription','canonical','primary','secondary','intent'];
export const regionalFields=['keyword','market','intent','title','description'];
export const redirectFields=['destination','code','status','reason'];
export const settingsFields=['freshnessDays','titleLimit','descriptionLimit'];
export const defaults:Fields={freshnessDays:'365',titleLimit:'65',descriptionLimit:'160'};
export type Finding={path:string;issue:string;fix:string};
export type SearchRow={path:string;kind:string;name:string;title:string;description:string;socialTitle:string;socialDescription:string;canonical:string;source:string;manual:boolean;published:boolean;eligible:boolean;sitemap:boolean;reason:string;links:string[];inbound:string[];modified:string;expires:string;clinical:string;alternates:Fields;schema?:unknown;types:string[];errors:string[]};
export type EditionRow={lang:string;path:string;url:string;status:string;enabled:boolean;eligible:boolean;canonical:string;title:string;description:string;missing:number;total:number;live:boolean;alternates:Fields;holds:string[];current:boolean;bundleMissing:number};
export type Ledger={registered:number;acknowledged:number;checking:number;changed:number;lastSuccess:string|null;enabled:boolean;failures:number;pending:number;outcome:number|null;due:string;busy:boolean;queue:{path:string;pending:string|null;claimed:boolean;acknowledged:boolean}[];history:{occurred:string;outcome:number;failures:number;paths:string[]|null}[]};
export const stamp=(s?:string|null)=>s&&Number.isFinite(Date.parse(s))?new Date(s).toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'long',timeZone:'UTC'}):'Unavailable';
export type Pulse={provider:string;state:string;last:string|null;day:string|null;clicks:number|null;impressions:number|null;updated:string|null};
export type SearchBoard={rights:string[];rows:SearchRow[];records:Saved[];issues:Finding[];metrics:Fields;policy:Fields;ledger?:Ledger;editions:EditionRow[];languages:Fields;paths:string[];links:Fields;inspected:boolean;opportunities:Fields[];pulse?:Pulse[];total?:number;offset?:number;distribution?:Record<string,number>};

// Strict header, quoted commas and doubled quotes. Reject malformed rows rather than shifting columns.
export function parseKeywords(input:string){return parseRegister(input,keywordFields)}
export function parseRegister(input:string,keywordFields:string[]){
 const rows=parseCsvRows(input),header=rows.shift();
 if(!header||header.length!==keywordFields.length||header.some((v,i)=>v!==keywordFields[i])||!rows.length||rows.length>25||rows.some(r=>r.length!==keywordFields.length))throw Error('Use the exact CSV header and 1–25 complete rows.');
 return rows.map(r=>Object.fromEntries(keywordFields.map((key,i)=>[key,r[i]])) as Fields);
}
export function parseCsvRows(input:string){
 const rows:string[][]=[];let row:string[]=[],cell='',quoted=false,closed=false;
 const text=input.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n');
 for(let i=0;i<=text.length;i++){
  const ch=text[i]??'\n';
  if(quoted){
   if(ch==='"'&&text[i+1]==='"'){cell+='"';i++;}
   else if(ch==='"'){quoted=false;closed=true;}
   else cell+=ch;
  }else if(ch===','||ch==='\n'){
   row.push(cell.trim());closed=false;cell='';
   if(ch==='\n'){if(row.some(Boolean))rows.push(row);row=[];}
  }else if(ch==='"'&&!cell&&!closed)quoted=true;
  else if(ch==='"'||closed)throw Error('Unexpected CSV quote.');
  else cell+=ch;
 }
 if(quoted)throw Error('Unclosed CSV quote.');
 return rows;
}