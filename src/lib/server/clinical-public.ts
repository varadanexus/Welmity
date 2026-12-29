import 'server-only';
import {cache} from 'react';
import {getCareCatalog,readPublic,type CareGuide} from '../catalog-server';
import {bundled,clinicalDigest,treatment,type Source} from './clinical-source';
import {citations,type Edition} from '../clinical';

type Projection={path:string;edition:Edition|null};
export const hubFor=(path:string)=>path.startsWith('/knowledge/')?'/knowledge':'/treatments';
export function verified(s:Source|undefined,e:Edition|null):e is Edition{
 if(!s?.source||s.urgent||!e||s.source!==e.source)return false;
 const {title,summary,body,sources,scope,disclosure,author,reviewer,qualification,speciality,expires,publishedOn,reviewedOn}=e;
 const copy={title,summary,body,sources,scope,disclosure},credit={author,reviewer,qualification,speciality};
 const today=new Date().toISOString().slice(0,10);
 if(![publishedOn,reviewedOn,expires].every(day=>/^\d{4}-\d{2}-\d{2}$/.test(day)&&Number.isFinite(Date.parse(day))&&new Date(day).toISOString().startsWith(day))||publishedOn>today||reviewedOn>today||expires<=today)return false;
 return [...Object.values(copy),...Object.values(credit)].every(v=>typeof v==='string'&&v.trim())&&citations(sources).length>0&&citations(sources).every(Boolean)&&clinicalDigest(s,copy,credit)===e.revision;
}
import {revision} from './revision.mjs';
import {emergency} from '../specialities';
const templates:Record<string,string>=JSON.parse(process.env.WELMITY_CLINICAL_TEMPLATES||'{}');
function published(s:Source|undefined,e:Edition|null):Edition|null{
 if(!e?.information)return verified(s,e)?e:null;
 if(!s?.source||s.source!==e.source)return null;
 const original=e.information==='original';
 if(!original&&(e.information!=='edited'||s.urgent))return null;
 const {title,summary,body}=original?s.copy:e;
 if(![title,summary,body].every(t=>typeof t==='string'&&t.trim()))return null;
 const digest=revision(s.path,[s.source,e.information,title,summary,body],templates[s.path.split('/')[1]]);
 if(!digest)return null;
 return {information:e.information,title,summary:s.urgent?emergency:summary,body:s.urgent?emergency:body,
  source:s.source,revision:digest,author:'',reviewer:'',qualification:'',speciality:'',reviewedOn:'',expires:'',publishedOn:'',sources:'',scope:'',disclosure:''};
}
const byPath=new Map(bundled.map(s=>[s.path,s]));
const connected=()=>process.env.WELMITY_USE_REMOTE_CATALOG==='true'&&process.env.WELMITY_USE_REMOTE_CMS==='true';
// Undefined: untouched legacy page. Null: managed but no longer safe to serve.
export const clinicalPage=cache(async(path:string):Promise<Edition|null|undefined>=>{
 if(!connected()){
  if(['active','suspended'].includes(process.env.WELMITY_SEARCH_BUILD??''))throw Error('Clinical sources unavailable');
  return;
 }
 if(!/^\/(knowledge|specialities|treatments)\/[a-z0-9]+(-[a-z0-9]+)*$/.test(path))return null;
 const rows=await readPublic<Projection>('welmity_clinical',`select=path,edition&path=eq.${encodeURIComponent(path)}&limit=2`,{});
 if(!rows||rows.length>1||rows.some(row=>row.path!==path||!('edition' in row)))throw Error('Clinical projection unavailable');
 if(!rows.length)return;
 const e=rows[0].edition;if(!e)return null;
 let s=byPath.get(path);
 if(path.startsWith('/treatments/')){
  const guides=await readPublic<CareGuide>('welmity_care_guides',`select=slug,name,category,icon,description,questions&published=eq.true&slug=eq.${path.slice(12)}&limit=2`,{});
  if(!guides||guides.length>1)throw Error('Guide unavailable');
  if(guides.length)s=treatment(guides[0]);
 }
 return published(s,e);
});
export const clinicalCollection=cache(async()=>{
 const result=new Map<string,Edition|null>();
 if(!connected()){
   if(['active','suspended'].includes(process.env.WELMITY_SEARCH_BUILD??'')||process.env.WELMITY_USE_REMOTE_CATALOG==='true'||process.env.WELMITY_USE_REMOTE_CMS==='true')throw Error('Clinical sources unavailable');
   return result;
  }
 let total:number|undefined;
 for(let page=0;page<100;page++){
  const count:{total?:number}={};
  const batch=await readPublic<Projection>('welmity_clinical',`select=path,edition&order=path&limit=200&offset=${result.size}`,count);
  if(!batch||count.total===undefined||total!==undefined&&total!==count.total)throw Error('Incomplete clinical register');
  total=count.total;
  for(const row of batch){
   if(result.has(row.path)||!('edition' in row))throw Error('Ambiguous clinical register');
   let s=byPath.get(row.path);
   if(row.edition&&row.path.startsWith('/treatments/')){
    const catalog=await getCareCatalog();if(catalog.source!=='supabase')throw Error('Incomplete clinical catalogue');
    const g=catalog.rows.find(g=>'/treatments/'+g.slug===row.path);if(g)s=treatment(g);
   }
   result.set(row.path,published(s,row.edition));
  }
  if(result.size===total)return result;
  if(!batch.length)break;
 }
 throw Error('Clinical register truncated');
});
export async function hubEditions(hub:string){
 return [...await clinicalCollection()].filter(([path])=>hubFor(path)===hub);
}