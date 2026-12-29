import 'server-only';
import {evidence} from './editorial';
import {clinicalCollection as loadClinical,clinicalPage,hubFor} from './clinical-public';
import {deskRead} from './publication-reads';
import type {Edition as ClinicalEdition} from '../clinical';
import {languageRows,navigationRows,variants,type Edition} from './translations';
import {localeOf} from '../locales';
import {cache} from 'react';
import {getCareCatalog} from '../catalog-server';
import {readPublishedCms} from '../cms-server';
import {revision} from './revision.mjs';
import {copyText,type CmsMap} from '../cms-fields';
import {destinations} from '../public-catalog';
import {publicPaths,privateRoots,releasedLocales} from './search-config.mjs';

export type Kind = 'page'|'collection'|'service'|'destination'|'article'|'speciality'|
  'hospital'|'doctor'|'condition'|'disease'|'treatment'|'procedure'|'public-plan'|'public-price'|'package';
export type PublicEntity = {
  displayCopy?:string[];translationBody?:string;translation?:Record<string,string>;
  kind: Kind; path: string; name: string; summary: string; title?: string;
  audience: 'public'; published: boolean; verified: boolean;
  modified?: Date; related?: string[]; locale?: string; translationGroup?: string;
  translationPublished?: boolean; revision?:string; editions?:readonly Edition[];
  sections?:Edition['sections'];
  clinical?:ClinicalEdition;
};
// One module owns each prefix. Only project already-public fields, never raw rows.
export interface PublicAdapter {
  prefix: string;
  list: () => Promise<PublicEntity[]>;
  // Undefined means authoritative absence only. Throw on partial/ambiguous reads.
  lookup?: (path:string) => Promise<PublicEntity|undefined>;
  fromClinical?: (path:string,edition:ClinicalEdition) => PublicEntity;
}
const publicState = {audience:'public', published:true, verified:true} as const;
const pages: Record<string,[Kind,string,string]> = {
  '/':['page','Medical tourism in India for international patients','Plan treatment in India with WELMITY. Explore care options, prepare for a specialist consultation and arrange travel and follow-up from any country.'],
  '/about':['page','About WELMITY | International patient coordination','Learn how WELMITY helps international patients prepare for care in India and how coordination differs from medical advice.'],
  '/contact':['page','Contact WELMITY about treatment in India','Enquire from any country about planning a consultation, travel assistance or follow-up for treatment in India.'],
  '/faq':['page','Treatment abroad: international patient FAQs','Find answers to common questions about planning treatment in India, arranging a consultation and preparing to travel.'],
  '/how-it-works':['page','How to plan medical treatment in India','Follow the steps from your first enquiry and specialist review to travel preparation, your stay in India and follow-up at home.'],
  '/our-approach':['page','Our approach to international patient support','Understand the role of WELMITY in coordinating care abroad and the decisions to discuss with your treating team.'],
  '/partners':['page','Partner with WELMITY','Contact WELMITY about working together to support international patients seeking treatment in India.'],
  '/services':['service','International patient services in India','Explore support for consultations, written estimates, medical travel, accommodation and follow-up after treatment in India.'],
  '/second-opinion':['service','Medical second opinions in India','Prepare for a specialist second opinion before travelling to India. Learn which questions to ask and how to organise your records.'],
  '/travel-support':['service','Medical travel support in India','Plan your arrival, accommodation, companion support and return home after treatment in India.'],
  '/treatments':['collection','Treatment and speciality guides for India','Explore medical specialities and care guides for treatment in India. Prepare questions for a specialist before travelling abroad.'],
  '/knowledge':['collection','Guides to planning treatment abroad','Prepare for specialist consultations, compare written estimates and plan follow-up care after medical travel.'],
  '/destinations':['collection','Medical travel destinations: India','Explore India as a treatment destination and learn what to confirm before arranging care abroad.'],
  '/why-india':['page','Why consider India for medical treatment?','Explore healthcare in India and the practical questions international patients should ask before deciding where to seek care.'],
};
const slots:Record<string,string> = {'/':'home','/about':'about','/services':'services'};
const clinicalCollection=deskRead(loadClinical);
export const catalogForRequest=deskRead(getCareCatalog);
function clinicalAdapter(prefix:string,kind:Kind):PublicAdapter{
 const project=(path:string,e:ClinicalEdition):PublicEntity=>({...publicState,path,kind,clinical:e,name:e.title,summary:e.summary,
  revision:revision(path,e,'clinical-public-1'),related:[hubFor(path),'/second-opinion','/travel-support']});
 return {prefix,fromClinical:project,list:async()=>[...await clinicalCollection()].flatMap(([path,e])=>e&&path.startsWith(prefix+'/')?[project(path,e)]:[]),
  lookup:async path=>{const e=await clinicalPage(path);return e?project(path,e):undefined}};
}

const adapters:PublicAdapter[] = [
  {prefix:'/destinations',list:async()=>destinations.filter(d=>d.slug==='india').map(d=>({
    ...publicState,kind:'destination',path:`/destinations/${d.slug}`,name:d.name,
    revision:revision(`/destinations/${d.slug}`,d,JSON.parse(process.env.WELMITY_SEARCH_SOURCES||'{}')[`/destinations/${d.slug}`]||'destination-v1'),
    title:`Planning treatment in ${d.name}: a patient travel guide`,summary:d.focus+' '+d.note,
    related:['/why-india','/travel-support','/treatments'],
  }))},
  clinicalAdapter('/treatments','treatment'),clinicalAdapter('/knowledge','article'),clinicalAdapter('/specialities','speciality'),
];

export const submissionPrefixes=adapters.map(adapter=>adapter.prefix);
const safePath=/^\/(?:[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)*)?$/;
export function validEntity(e:PublicEntity) {
  const parts=e.path.split('/');
  const translated=!!e.locale && e.locale!=='en';
  if(e.clinical){
    if(!e.clinical.information&&e.clinical.expires<=new Date().toISOString().slice(0,10))return false;
    if(translated?!e.translation:e.revision!==revision(e.path,e.clinical,'clinical-public-1'))return false;
  }else if(['article','speciality','treatment','condition','disease','procedure'].includes(e.kind)&&!evidence(e.path,e.revision))return false;
  return e.audience==='public' && e.published===true && e.verified===true &&
    safePath.test(e.path) && !privateRoots.includes(parts[1]) &&
    !(translated && privateRoots.includes(parts[2])) &&
    [e.name,e.summary].every(t=>typeof t==='string' && t.trim()) &&
    (!e.locale || e.locale==='en' || (e.translationPublished===true&&!!e.translation && !!e.translationGroup &&
      localeOf(e.locale)===e.locale && (e.path===`/${e.locale}`||e.path.startsWith(`/${e.locale}/`))));
}

// Request-scoped only. Drop ambiguous paths and repeated copies within a collection.
const collection=cache(async(adapter:PublicAdapter)=>{
  const rows=new Map<string,PublicEntity>();
  const paths=new Set<string>();
  const content=new Set<string>();
  const records=await adapter.list();
  const duplicates=new Set<string>();
  for(const row of records){
    if(paths.has(row.path))duplicates.add(row.path);
    paths.add(row.path);
  }
  for(const row of records) {
    if(!validEntity(row) || !row.path.startsWith(adapter.prefix+'/')) continue;
    if(duplicates.has(row.path))continue;
    const key=[row.locale||'en',row.kind,row.name,row.summary].join('|').toLowerCase().replace(/\s+/g,' ');
    if(content.has(key))continue;
    content.add(key);
    rows.set(row.path,row);
  }
  return rows;
});

const baseEntity=cache(async(path:string,snapshot?:CmsMap):Promise<PublicEntity|undefined>=>{
  if(publicPaths.includes(path) && pages[path]) {
    const [kind,name,fallback]=pages[path];
    const slot=slots[path];
    const cms:CmsMap|null=slot?snapshot??await readPublishedCms():{};
    if(!cms)return undefined;
    const catalog=['/treatments','/second-opinion'].includes(path)?await catalogForRequest():null;
    if(catalog?.source==='unavailable')throw Error('Public catalogue unavailable');
    const copy=Object.entries(cms).filter(([k])=>slot&&(k.startsWith(slot+'.')||k.startsWith('seo.'+slot+'.')));
    const sources:Record<string,string>=JSON.parse(process.env.WELMITY_SEARCH_SOURCES||'{}');
    const publishedText=(key:string)=>cms[key]?.trim()?copyText(cms,key).trim():'';
    const intro=slot==='home'?'home.hero.deck':`${slot}.description`;
    const links=(path==='/knowledge'||catalog)?[...await clinicalCollection()].filter(([p])=>hubFor(p)===(path==='/knowledge'?path:'/treatments')).map(([p,e])=>[p,e?.revision??null,e?.title??null,e?.summary??null]):[];
    if(catalog)links.push(...catalog.rows.map(g=>[g.slug,g.name,g.category,g.description]));
    const clinical=path==='/knowledge'||catalog?await clinicalCollection():null;
    const displayCopy=[...(clinical?[...clinical].flatMap(([p,e])=>e&&hubFor(p)===path?[e.title]:[]):[]),
     ...(catalog?.rows.flatMap(g=>{
      const e=clinical?.get('/treatments/'+g.slug);
      if(e===null)return [];
      return path==='/second-opinion'?[e?.title??g.name]:[e?.title??g.name,e?.summary??g.description,g.category];
     })??[])];
    return {...publicState,kind,path,name,displayCopy,revision:revision(path,links.length?[Object.fromEntries(copy),links]:Object.fromEntries(copy),sources[path]),title:publishedText(`seo.${slot}.title`)||name,
      summary:publishedText(`seo.${slot}.description`)||publishedText(intro)||fallback};
  }
  const adapter=adapters.find(a=>path.startsWith(a.prefix+'/'));
  if(adapter?.lookup)return adapter.lookup(path);
  return adapter?(await collection(adapter)).get(path):undefined;
});

const english=(base:PublicEntity):PublicEntity=>({...base,locale:'en',translationGroup:base.path});
async function family(base:PublicEntity|undefined):Promise<PublicEntity[]>{
  if(!base||!validEntity(base))return [];
  return [english(base),...(await variants(base)).filter(validEntity)];
}
export const siblings=cache(async(path:string)=>family(await baseEntity(path)));
export const editionNavigation=cache(async(lang:string)=>{
  const [rows,clinical,bases]=await Promise.all([languageRows(lang),clinicalCollection(),englishEntities()]);
  const routes:Record<string,string>={};
  await Promise.all(bases.map(async base=>{
    const row=rows.get(base.path);if(!row)return;
    const translated=(await variants(base,[row])).find(validEntity);
    if(translated)routes[row.path]=translated.path;
  }));
  return {routes,hidden:[...clinical].filter(([,edition])=>!edition).map(([path])=>path)};
});
// Only resolve claimed paths. No partial result can reach search_prepare.
export async function publicationEntities(paths:string[],cms:CmsMap,until:number){
  const check=()=>{if(Date.now()>=until)throw Error('Source deadline')};
  const roots=new Set<string>(),groups=new Map<string,string[]>();
  for(const path of paths){
    const lang=localeOf(path.split('/')[1]);
    const root=lang==='en'?path:path.slice(lang.length+1)||'/';
    roots.add(root);
    if(lang!=='en'){
      const group=groups.get(lang)??[];
      group.push(root);groups.set(lang,group);
    }
  }
  const bases=new Map<string,PublicEntity>(),result=new Map<string,PublicEntity>();
  // These hubs already require the complete, count-checked clinical projection.
  // Reuse it only within this wake; other claims keep indexed point lookups.
  check();
  const clinical=['/knowledge','/treatments','/second-opinion'].some(p=>roots.has(p))?await clinicalCollection():undefined;
  async function resolveBase(root:string){
    check();
    let base:PublicEntity|undefined;
    if(publicPaths.includes(root)){
      base=await baseEntity(root,cms);
      if(!base?.revision)throw Error('Incomplete public revision');
    }else{
      const adapter=adapters.find(a=>root.startsWith(a.prefix+'/'));
      if(!adapter?.lookup)throw Error('Publication lookup not registered');
      if(clinical&&adapter.fromClinical){
        const edition=clinical.get(root);
        if(edition)base=adapter.fromClinical(root,edition);
      }else base=await adapter.lookup(root);
    }
    if(base&&(base.path!==root||!base.revision))throw Error('Ambiguous public revision');
    if(base&&validEntity(base))bases.set(root,base);
  }
  const unique=[...roots];
  for(let i=0;i<unique.length;i+=5)await Promise.all(unique.slice(i,i+5).map(resolveBase));
  for(const path of paths){const base=bases.get(path);if(base)result.set(path,english(base))}
  // Bound query length even for 243-character slugs. Avoid reconstructing all
  // nine siblings for each localized URL; variants still checks every digest.
  const chunks=[...groups].flatMap(([lang,group])=>{
    const work:{lang:string;batch:string[]}[]=[];
    for(let i=0;i<group.length;i+=16)work.push({lang,batch:group.slice(i,i+16)});
    return work;
  });
  for(let i=0;i<chunks.length;i+=2){
    check();
    const rows=await Promise.all(chunks.slice(i,i+2).map(({lang,batch})=>navigationRows(lang,batch)));
    for(const row of rows.flat()){
      check();
      const base=bases.get(row.path);if(!base)continue;
      const [entity]=await variants(base,[row],cms);
      if(entity&&validEntity(entity))result.set(entity.path,entity);
    }
  }
  return result;
}
export const publicEntity=deskRead(cache(async(path:string):Promise<PublicEntity|undefined>=>{
  const prefix=path.split('/')[1];
  const root=localeOf(prefix)==='en'?path:path.slice(prefix.length+1)||'/';
  if(root===path){
    const base=await baseEntity(root);
    return base&&validEntity(base)?{...base,locale:'en',translationGroup:root}:undefined;
  }
  return (await siblings(root)).find(item=>item.path===path);
}));
export async function englishEntities(snapshot?:CmsMap) {
  const cms=snapshot??await readPublishedCms();
  if(!cms)throw new Error('Public CMS unavailable');
  const [groups,fixed]=await Promise.all([
    Promise.all(adapters.map(adapter=>collection(adapter))),
    Promise.all(publicPaths.filter(path=>pages[path]).map(path=>baseEntity(path,cms))),
  ]);
  return [...fixed,...groups.flatMap(group=>[...group.values()])].filter((e):e is PublicEntity=>!!e&&validEntity(e));
}
export async function publicEntities(snapshot?:CmsMap){
  const cms=snapshot??await readPublishedCms();if(!cms)throw Error('Public CMS unavailable');
  const bases=await englishEntities(cms);
  if(!releasedLocales.length)return bases.map(english);
  const tables:Awaited<ReturnType<typeof languageRows>>[]=[];
  for(let i=0;i<releasedLocales.length;i+=2){
    tables.push(...await Promise.all(releasedLocales.slice(i,i+2).map(lang=>languageRows(lang))));
  }
  const result:PublicEntity[]=[];
  for(const base of bases){
    const rows=tables.flatMap(table=>{const row=table.get(base.path);return row?[row]:[]});
    result.push(english(base),...(await variants(base,rows,cms)).filter(validEntity));
  }
  return result;
}