import {readFile,stat} from 'node:fs/promises';
import path from 'node:path';
import {readServerMedicalIndex} from '../amity-medical-server';
import {searchMedicalIndex} from '../amity-medical-explorer';
const dir=()=>path.join(process.cwd(),'public','amity-medical');
const safeNum=(v:unknown)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0?v:null;
const safeText=(v:unknown)=>typeof v==='string'?v.slice(0,160):null;
export async function knowledgeOverview(){
 const index=await readServerMedicalIndex();let size:null|number=null;try{size=(await stat(path.join(dir(),'index.json'))).size}catch{}
 const v=index as (typeof index & {generatedAt?:unknown;counts?:Record<string,unknown>;sources?:Record<string,Record<string,unknown>>});
 const sources=['doid','mondo','wikidata','rxnorm'].map(id=>{const s=v?.sources?.[id];return {id,status:s?safeText(s.status)??'imported':'unavailable',version:safeText(s?.version),concepts:safeNum(s?.concepts),mapped:safeNum(s?.mapped),entities:safeNum(s?.entities),license:safeText(s?.license)};});
 let history:{at:string;status:string;detail:string}[]=[];try{const file=path.join(process.cwd(),'.amity-medical-history.json');if((await stat(file)).size<100000){const rows:unknown=JSON.parse(await readFile(file,'utf8'));if(Array.isArray(rows))history=rows.slice(-20).reverse().flatMap(x=>x&&typeof x.at==='string'&&typeof x.status==='string'&&typeof x.detail==='string'?[{at:x.at.slice(0,40),status:x.status.slice(0,30),detail:x.detail.slice(0,300)}]:[]);}}catch{}
 return {available:!!index,generatedAt:safeText(v?.generatedAt),bytes:index?size:null,counts:{disease:safeNum(v?.counts?.disease),medication:safeNum(v?.counts?.medication),ambiguous:safeNum(v?.counts?.ambiguous)},sources,history};
}
export async function lookupKnowledge(query:string,kind:string){return searchMedicalIndex(await readServerMedicalIndex(),query,kind);}
