import 'server-only';
import {revision} from './revision.mjs';
const templates:Record<string,string>=JSON.parse(process.env.WELMITY_CLINICAL_TEMPLATES||'{}');
export function contentRevision(path:string,row:object){
 return revision(path,row,templates[path.split('/')[1]]);
}

type Evidence={
 author:string; reviewer:string; qualification:string; scope:string; disclosure:string;
 publishedOn:string; reviewedOn:string; verified:true; revision:string; role:'qualified-owner'|'specialist';
};
// Public, signed-off evidence only. Never infer review from publication or founder status.
const approvals=new Map<string,Evidence>();
function genuineDate(day:string){
 const time=Date.parse(day);
 return /^\d{4}-\d{2}-\d{2}$/.test(day)&&time<=Date.now()&&new Date(time).toISOString().startsWith(day);
}
export function evidence(path:string,current?:string){
 const item=approvals.get(path);
 if(!current||item?.revision!==current||!/^[0-9a-f]{64}$/.test(current))return;
 if(item?.verified!==true||!genuineDate(item.publishedOn)||!genuineDate(item.reviewedOn))return;
 if([item.author,item.reviewer,item.scope,item.qualification,item.disclosure].every(s=>s?.trim()))return item;
}