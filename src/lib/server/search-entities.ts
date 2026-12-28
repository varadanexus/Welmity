import 'server-only';
import {evidence,contentRevision} from './editorial';
import {variants,type Edition} from './translations';
import {localeOf} from '../locales';
import {cache} from 'react';
import {getCareCatalog} from '../catalog-server';
import {readPublishedCms} from '../cms-server';
import {revision} from './revision.mjs';
import {copyText,type CmsMap} from '../cms-fields';
import {articles} from '../knowledge';
import {specialities} from '../specialities';
import {guideArea} from '../care-links';
import {destinations} from '../public-catalog';
import {publicPaths,privateRoots} from './search-config.mjs';

export type Kind = 'page'|'collection'|'service'|'destination'|'article'|'speciality'|
  'hospital'|'doctor'|'condition'|'disease'|'treatment'|'procedure'|'public-plan'|'public-price'|'package';
export type PublicEntity = {
  kind: Kind; path: string; name: string; summary: string; title?: string;
  audience: 'public'; published: boolean; verified: boolean;
  modified?: Date; related?: string[]; locale?: string; translationGroup?: string;
  translationReviewed?: boolean; revision?:string; editions?:readonly Edition[];
  sections?:Edition['sections'];
};
// One module owns each prefix. Only project already-public fields, never raw rows.
export interface PublicAdapter {
  prefix: string;
  list: () => Promise<PublicEntity[]>;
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
export const catalogForRequest=getCareCatalog;
// Retain M02.2's editorial gate until these sources expose publication evidence.
const approvedArticles = new Set<string>();
const approvedSpecialities = new Set<string>();
const reviewed = (row:object, legacy:boolean) =>
  'published' in row || 'verified' in row
    ? 'published' in row && row.published===true && 'verified' in row && row.verified===true
    : legacy;

const adapters:PublicAdapter[] = [
  {prefix:'/destinations',list:async()=>destinations.filter(d=>d.slug==='india').map(d=>({
    ...publicState,kind:'destination',path:`/destinations/${d.slug}`,name:d.name,
    revision:revision(`/destinations/${d.slug}`,d,JSON.parse(process.env.WELMITY_SEARCH_SOURCES||'{}')[`/destinations/${d.slug}`]||'destination-v1'),
    title:`Planning treatment in ${d.name}: a patient travel guide`,summary:d.focus+' '+d.note,
    related:['/why-india','/travel-support','/treatments'],
  }))},
  {prefix:'/treatments',list:async()=>{
    const catalog=await catalogForRequest();
    if(catalog.source==='unavailable')throw new Error('Public catalogue unavailable');
    if(catalog.source!=='supabase')return [];
    return catalog.rows.filter(g=>typeof g.slug==='string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(g.slug) &&
      typeof g.questions==='string' && g.questions.trim()).map(g=>({
      ...publicState,kind:'treatment',path:`/treatments/${g.slug}`,name:g.name,summary:g.description,revision:contentRevision(`/treatments/${g.slug}`,g),
      title:`${g.name} in India: patient guide`,related:[...specialities.filter(s=>s.name===guideArea[g.slug]&&!s.urgent).map(s=>`/specialities/${s.slug}`),'/second-opinion','/destinations/india','/travel-support'],
    }));
  }},
  {prefix:'/knowledge',list:async()=>articles.filter(a=>a.sections.length && reviewed(a,approvedArticles.has(a.slug))).map(a=>({
    ...publicState,kind:'article',path:`/knowledge/${a.slug}`,name:a.title,summary:a.summary,revision:contentRevision(`/knowledge/${a.slug}`,a),
    related:['/services','/travel-support'],
  }))},
  {prefix:'/specialities',list:async()=>specialities.filter(s=>s.areas && !s.urgent && reviewed(s,approvedSpecialities.has(s.slug))).map(s=>({
    ...publicState,kind:'speciality',path:`/specialities/${s.slug}`,name:s.name,revision:contentRevision(`/specialities/${s.slug}`,s),
    title:`${s.name} consultations in India`,summary:`Prepare questions for a specialist about ${s.areas}. Plan a consultation and follow-up in India.`,
    related:[...Object.keys(guideArea).filter(key=>guideArea[key]===s.name).map(key=>`/treatments/${key}`),'/treatments','/second-opinion'],
  }))},
];

export const submissionPrefixes=adapters.map(adapter=>adapter.prefix);
const safePath=/^\/(?:[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)*)?$/;
export function validEntity(e:PublicEntity) {
  const parts=e.path.split('/');
  const translated=!!e.locale && e.locale!=='en';
  if(['article','speciality','treatment','condition','disease','procedure'].includes(e.kind)&&!evidence(e.path,e.revision))return false;
  return e.audience==='public' && e.published===true && e.verified===true &&
    safePath.test(e.path) && !privateRoots.includes(parts[1]) &&
    !(translated && privateRoots.includes(parts[2])) &&
    [e.name,e.summary].every(t=>typeof t==='string' && t.trim()) &&
    (!e.locale || e.locale==='en' || (e.translationReviewed===true && !!e.translationGroup &&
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
    if(path==='/treatments'&&!snapshot&&(await catalogForRequest()).source==='unavailable')return undefined;
    const copy=Object.entries(cms).filter(([k])=>slot&&(k.startsWith(slot+'.')||k.startsWith('seo.'+slot+'.')));
    const sources:Record<string,string>=JSON.parse(process.env.WELMITY_SEARCH_SOURCES||'{}');
    const publishedText=(key:string)=>cms[key]?.trim()?copyText(cms,key).trim():'';
    const intro=slot==='home'?'home.hero.deck':`${slot}.description`;
    return {...publicState,kind,path,name,revision:revision(path,Object.fromEntries(copy),sources[path]),title:publishedText(`seo.${slot}.title`)||name,
      summary:publishedText(`seo.${slot}.description`)||publishedText(intro)||fallback};
  }
  const adapter=adapters.find(a=>path.startsWith(a.prefix+'/'));
  return adapter?(await collection(adapter)).get(path):undefined;
});

function family(base:PublicEntity|undefined):PublicEntity[]{
  if(!base||!validEntity(base))return [];
  return [{...base,locale:'en',translationGroup:base.path},...variants(base).filter(validEntity)];
}
export const siblings=cache(async(path:string)=>family(await baseEntity(path)));
export const publicEntity=cache(async(path:string):Promise<PublicEntity|undefined>=>{
  const prefix=path.split('/')[1];
  const root=localeOf(prefix)==='en'?path:path.slice(prefix.length+1)||'/';
  return (await siblings(root)).find(item=>item.path===path);
});
export async function publicEntities() {
  const cms=await readPublishedCms();
  if(!cms)throw new Error('Public CMS unavailable');
  const [groups,fixed]=await Promise.all([
    Promise.all(adapters.map(adapter=>collection(adapter))),
    Promise.all(publicPaths.filter(path=>pages[path]).map(path=>baseEntity(path,cms))),
  ]);
  return [...fixed,...groups.flatMap(group=>[...group.values()])].flatMap(family);
}