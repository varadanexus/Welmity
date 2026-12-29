import {cache} from 'react';
import {deskRead} from './server/publication-reads';
import {publicDatabase} from './server/search-config.mjs';
import { specialties as editorialGuides } from './public-catalog';
export type CareGuide = (typeof editorialGuides)[number];
export type Provider = {slug:string;name:string;kind:'hospital'|'doctor';city:string;description:string;specialty_slugs:string[];website:string|null};
// Public content only. The publishable key is not a privileged service-role key.
const metadataRead=deskRead(async(query:string)=>{
 const count:{total?:number}={};
 const rows=await fetchPublic<unknown>('welmity_search_copy',query,count);
 return {rows,total:count.total};
});
export async function readPublic<T>(table:string,query:string,range?:{total?:number}):Promise<T[]|null>{
 if(table==='welmity_search_copy'&&range){
  const result=await metadataRead(query);range.total=result.total;return result.rows as T[]|null;
 }
 return fetchPublic<T>(table,query,range);
}
async function fetchPublic<T>(table:string, query:string,range?:{total?:number}):Promise<T[]|null>{
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if(url?.replace(/\/$/,'')!==publicDatabase||!key?.startsWith('sb_publishable_'))return null;
  try {
    const headers:Record<string,string>={apikey:key};
    if(range)headers.Prefer='count=exact';
    const response=await fetch(`${publicDatabase}/rest/v1/${table}?${query}`,{headers,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(5000)});
    if(!response.ok)return null;
    const data:unknown=await response.json();
    if(!Array.isArray(data))return null;
    if(range){
      const offset=Number(new URLSearchParams(query).get('offset'));
      const header=response.headers.get('content-range');
      const count=header?.split('/')[1];
      if(!count||!/^\d+$/.test(count)||header!==(data.length?`${offset}-${offset+data.length-1}/${count}`:'*/0'))return null;
      range.total=Number(count);
    }
    return data as T[];
  } catch {return null;}
}
export const getCareCatalog=deskRead(cache(async ():Promise<{source:'local-preview'|'supabase'|'unavailable';rows:CareGuide[]}>=>{
  // Explicit activation prevents unpublished guides from reappearing during a remote outage.
  if(process.env.WELMITY_USE_REMOTE_CATALOG!=='true')return ['active','suspended'].includes(process.env.WELMITY_SEARCH_BUILD||'')
    ?{source:'unavailable',rows:[]}:{source:'local-preview',rows:editorialGuides};
  const rows:CareGuide[]=[];
  const seen=new Set<string>();
  let total:number|undefined;
  for(let page=0;page<100;page++){
    const range:{total?:number}={};
    const batch=await readPublic<CareGuide>('welmity_care_guides',`select=slug,name,category,icon,description,questions&published=eq.true&order=sort_order.asc,slug.asc&limit=250&offset=${rows.length}`,range);
    if(!batch||range.total===undefined||total!==undefined&&total!==range.total)break;
    total=range.total;
    if(!batch.length&&total!==0)break;
    for(const row of batch){
      if(!row||![row.slug,row.name,row.description,row.category,row.questions,row.icon].every(v=>typeof v==='string'&&v.trim())||
        !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(row.slug)||seen.has(row.slug))return {source:'unavailable',rows:[]};
      seen.add(row.slug);rows.push(row);
    }
    if(rows.length===total)return {source:'supabase',rows};
    if(rows.length>total)break;
  }
  return {source:'unavailable',rows:[]};
}));
export async function getCareGuides():Promise<CareGuide[]>{return (await getCareCatalog()).rows;}
export async function getProviders(kind:'hospital'|'doctor'){
  const rows=await readPublic<Provider>('welmity_providers',`select=slug,name,kind,city,description,specialty_slugs,website&kind=eq.${kind}&country=eq.India&published=eq.true&order=name.asc`);
  return {available:rows!==null,rows:rows??[]};
}
export type HospitalProfile={slug:string;group_name:string;branch_name:string;state:string;address:string;beds:number|null;icu_beds:number|null;facilities:string};
export async function getHospitalProfile(slug:string){
 if(!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)||slug.length>100)return null;
 const p=await readPublic<Provider>('welmity_providers',`select=slug,name,kind,city,description,specialty_slugs,website&kind=eq.hospital&published=eq.true&slug=eq.${slug}&limit=1`);
 if(!p?.[0])return null;
 const details=await readPublic<HospitalProfile>('welmity_hospital_profiles',`select=slug,group_name,branch_name,state,address,beds,icu_beds,facilities&slug=eq.${slug}&limit=1`);
 return {provider:p[0],details:details?.[0]??null};
}

export type DoctorProfile={slug:string;state:string;designation:string;qualifications:string;experience_years:number|null;clinical_expertise:string;languages:string;affiliation_slugs:string[]};
export async function getDoctorProfile(slug:string){
 if(!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)||slug.length>100)return null;
 const p=await readPublic<Provider>('welmity_providers',`select=slug,name,kind,city,description,specialty_slugs,website&kind=eq.doctor&published=eq.true&slug=eq.${slug}&limit=1`);
 if(!p?.[0])return null;
 const details=await readPublic<DoctorProfile>('welmity_doctor_profiles',`select=slug,state,designation,qualifications,experience_years,clinical_expertise,languages,affiliation_slugs&slug=eq.${slug}&limit=1`);
 const d=details?.[0]??null;
 const hospitals=d?.affiliation_slugs.length?(await getProviders('hospital')).rows.filter(h=>d.affiliation_slugs.includes(h.slug)):[];
 return {provider:p[0],details:d,hospitals};
}
