import {readFile,stat} from 'node:fs/promises';
import path from 'node:path';
import {medicalMatch,type MedicalIndex} from './amity-medical';
// Only public ontology data is cached. No visitor text or results are stored here.
let cache:{key:string;value:Promise<MedicalIndex|null>}|null=null;
export async function readServerMedicalIndex(file=path.join(process.cwd(),'public','amity-medical','index.json')):Promise<MedicalIndex|null>{
 try{
  const s=await stat(file);if(!s.isFile()||s.size>35_000_000)return null;
  const key=`${file}:${s.mtimeMs}:${s.size}:${s.ino}`;
  if(cache?.key!==key){const value=readFile(file,'utf8').then(raw=>{const v=JSON.parse(raw);return v?.schema===1&&v.terms&&typeof v.terms==='object'&&!Array.isArray(v.terms)?v as MedicalIndex:null;}).catch(()=>null);cache={key,value};}
  const current=cache;const result=await current.value;if(!result&&cache===current)cache=null;return result;
 }catch{return null;}
}
export async function recognizeOnServer(text:string){const index=await readServerMedicalIndex();return index?{available:true as const,match:medicalMatch(text,index)}:{available:false as const,match:null};}
