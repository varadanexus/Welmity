import {getCareCatalog,getProviders} from '../../../lib/catalog-server';
import {createPublicCatalogLoader} from '../../../lib/amity-catalog-cache';
import {validSlug,type Catalog,type Guide,type Provider} from '../../../lib/amity-knowledge';
export const dynamic='force-dynamic';
const clean=(s:unknown,max:number)=>typeof s==='string'?s.trim().slice(0,max):'';
function providerRows(rows:Awaited<ReturnType<typeof getProviders>>['rows']):Provider[]{return rows.flatMap(p=>validSlug(p.slug)&&clean(p.name,200)?[{slug:p.slug,name:clean(p.name,200),city:clean(p.city,120),specialty_slugs:Array.isArray(p.specialty_slugs)?p.specialty_slugs.filter(validSlug):[]}]:[]);}
async function loadPublicCatalog():Promise<Catalog>{
 const [guides,hospitals,doctors]=await Promise.all([getCareCatalog(),getProviders('hospital'),getProviders('doctor')]);
 const rows:Guide[]=guides.rows.flatMap(g=>validSlug(g.slug)&&clean(g.name,200)?[{slug:g.slug,name:clean(g.name,200),category:clean(g.category,120)}]:[]);
 const result:Catalog={guides:rows,guideSource:guides.source,hospitals:providerRows(hospitals.rows),doctors:providerRows(doctors.rows),hospitalsAvailable:hospitals.available,doctorsAvailable:doctors.available};
 return result;
}
// AMITY_RETRIEVAL_V1: short process-local snapshot; never cache degraded results.
const getPublicCatalog=createPublicCatalogLoader(loadPublicCatalog,c=>c.guideSource==='supabase'&&c.hospitalsAvailable&&c.doctorsAvailable);
export async function GET(){
 const result=await getPublicCatalog();
 return Response.json(result,{headers:{'Cache-Control':'no-store, max-age=0'}});
}
