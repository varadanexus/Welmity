import { specialties as editorialGuides } from './public-catalog';
export type CareGuide = (typeof editorialGuides)[number];
export type Provider = {slug:string;name:string;kind:'hospital'|'doctor';city:string;description:string;specialty_slugs:string[];website:string|null};
// Public content only. The publishable key is not a privileged service-role key.
async function readPublic<T>(table:string, query:string):Promise<T[]|null>{
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key || !url.startsWith('https://') || !(key.startsWith('sb_publishable_')||key.split('.').length===3)) return null;
  try {
    const headers:Record<string,string>={apikey:key};
    if (!key.startsWith('sb_publishable_')) headers.Authorization=`Bearer ${key}`;
    const response=await fetch(`${url.replace(/\/$/,'')}/rest/v1/${table}?${query}`,{headers,cache:'no-store',signal:AbortSignal.timeout(5000)});
    if(!response.ok)return null;
    const data:unknown=await response.json();
    return Array.isArray(data)?data as T[]:null;
  } catch {return null;}
}
export async function getCareCatalog():Promise<{source:'local-preview'|'supabase'|'unavailable';rows:CareGuide[]}>{
  // Explicit activation prevents unpublished guides from reappearing during a remote outage.
  if(process.env.WELMITY_USE_REMOTE_CATALOG!=='true')return {source:'local-preview',rows:editorialGuides};
  const rows=await readPublic<CareGuide>('welmity_care_guides','select=slug,name,category,icon,description,questions&published=eq.true&order=sort_order.asc');
  return rows===null?{source:'unavailable',rows:[]}:{source:'supabase',rows};
}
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
