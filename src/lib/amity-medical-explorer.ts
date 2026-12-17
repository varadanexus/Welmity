import {medicalMatch,type MedicalIndex} from './amity-medical';
export const normalizeTerm=(s:string)=>s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu,' ').trim();
export function searchMedicalIndex(index:MedicalIndex|null,query:string,kind:string='all'){
 const q=normalizeTerm(query);if(!index||!q||q.length>160)return {available:!!index,match:null,results:[],elapsedMs:0};
 const start=performance.now(),ranked:{term:string;kind:string;specialty:string;id:string;rank:number}[]=[];let total=0;
 for(const [term,value] of Object.entries(index.terms)){
  if(!Array.isArray(value)||value.length!==3||!['disease','medication','ambiguous'].includes(value[0])||typeof value[1]!=='string'||typeof value[2]!=='string'||(kind!=='all'&&value[0]!==kind))continue;
  const rank=term===q?0:term.startsWith(q)?1:q.length>=3&&term.includes(q)?2:3;if(rank===3)continue;total++;
  const row={term,kind:value[0],specialty:value[1],id:value[2],rank};
  ranked.push(row);ranked.sort((a,b)=>a.rank-b.rank||a.term.length-b.term.length||a.term.localeCompare(b.term));if(ranked.length>25)ranked.pop();
 }
 return {available:true,match:medicalMatch(query,index),results:ranked.map(({rank,...r})=>r),total,elapsedMs:Math.round(performance.now()-start)};
}
