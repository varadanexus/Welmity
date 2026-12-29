export const states=['Draft','Awaiting Review','Under Review','Corrections Required','Approved','Published','Withdrawn','Archived','Expired','Suspended'] as const;
export type State=typeof states[number];
export type Copy={title:string;summary:string;body:string;sources:string;scope:string;disclosure:string};
export type Credit={author:string;reviewer:string;qualification:string;speciality:string};
export type Edition=Copy&Credit&{information?:'original'|'edited';source:string;revision:string;reviewedOn:string;expires:string;publishedOn:string};
export type Card={path:string;title:string;category:string;status:State;version:number;source:string;match:string;urgent:boolean;expires:string;author:string;reviewer:string};
export type Person={id:string;name:string};
export type Entry=Card&{copy:Copy;baseline:Copy;revision:string;credit:Credit;verified:boolean;allowed:string[];restricted:boolean;reviewedOn:string;publishedOn:string};
export type EventRow={version:number;occurred:string;operation:string;actor:string;note:string;copy:Copy;revision:string;status:State};
export type Register={rows:Card[];people:Person[];rights:string[];owner:boolean;me:string};
export const fields:Record<keyof Copy,string>={title:'Headline',summary:'Summary',body:'Guide · separate paragraphs with blank lines',sources:'References · one title | https://… per line',scope:'Clinical review scope',disclosure:'Disclosures and interests'};
export function citations(text:string){
 const lines=text.split('\n').filter(s=>s.trim());
 return lines.map(line=>{
  const [name,href,...extra]=line.split('|').map(v=>v.trim());
  if(!name||!href||extra.length||!/^https:\/\/[^\s]+$/.test(href))return null;
  try{const u=new URL(href);return u.username||u.password?null:{name,href:u.href}}catch{return null}
 });
}