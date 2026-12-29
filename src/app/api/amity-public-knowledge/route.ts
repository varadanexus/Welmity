import {getCareCatalog,getProviders} from '../../../lib/catalog-server';
import {clinicalCollection} from '../../../lib/server/clinical-public';
import {validSlug,type Catalog,type Guide,type Provider} from '../../../lib/amity-knowledge';
export const dynamic='force-dynamic';
const clean=(s:unknown,max:number)=>typeof s==='string'?s.trim().slice(0,max):'';
function providerRows(rows:Awaited<ReturnType<typeof getProviders>>['rows']):Provider[]{return rows.flatMap(p=>validSlug(p.slug)&&clean(p.name,200)?[{slug:p.slug,name:clean(p.name,200),city:clean(p.city,120),specialty_slugs:Array.isArray(p.specialty_slugs)?p.specialty_slugs.filter(validSlug):[]}]:[]);}
async function loadPublicCatalog():Promise<Catalog>{
 const [guides,hospitals,doctors]=await Promise.all([getCareCatalog(),getProviders('hospital'),getProviders('doctor')]);
 const clinical=await clinicalCollection();
 const rows:Guide[]=guides.rows.flatMap(g=>{
  const e=clinical.get('/treatments/'+g.slug),name=clean(e?.title??g.name,200);
  return e!==null&&validSlug(g.slug)&&name?[{slug:g.slug,name,category:clean(g.category,120)}]:[];
 });
 const result:Catalog={guides:rows,guideSource:guides.source,hospitals:providerRows(hospitals.rows),doctors:providerRows(doctors.rows),hospitalsAvailable:hospitals.available,doctorsAvailable:doctors.available};
 return result;
}
// Recheck withdrawals on every public request.
const getPublicCatalog=loadPublicCatalog;
export async function GET(){
 const result=await getPublicCatalog();
 return Response.json(result,{headers:{'Cache-Control':'no-store, max-age=0'}});
}
