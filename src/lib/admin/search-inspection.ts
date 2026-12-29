import 'server-only';
import type {PoolClient} from 'pg';
import {readPublishedCms} from '../cms-server';
import {getCareCatalog} from '../catalog-server';
import {groups} from '../site-navigation';
import {inventory} from '../server/clinical-source';
import {englishEntities,validEntity,type PublicEntity} from '../server/search-entities';
import {languageRows,variants} from '../server/translations';
import {origin,privateRoots,publicPaths,releasedLocales} from '../server/search-config.mjs';
import {indexingActive,resolveSearch,sitemapInventory,releasedForSearch} from '../server/search-policy';
import {publicCopy,aliasSource,type Presentation} from '../server/search-overrides';
import {searchSchema} from '../server/search-schema';
import {defaults,type SearchBoard,type SearchRow,type Fields} from './search-model';
import {editionReport} from './search-languages';

function graphReport(graph:unknown){
 const types=new Set<string>(),errors:string[]=[],ids=new Set<string>(),refs=new Set<string>();
 const required:Record<string,string[]>={Organization:['@id','name','url','description'],WebSite:['@id','name','url','publisher'],Person:['name'],Article:['headline','description','author','publisher','datePublished'],Service:['name','description','provider'],BreadcrumbList:['itemListElement'],ListItem:['position','name','item']};
 function visit(value:unknown){
  if(!value||typeof value!=='object')return;
  const node=value as Record<string,unknown>,type=String(node['@type']??'');
  if(node['@id'])(type?ids:refs).add(String(node['@id']));
  if(type){
   types.add(type);
   const keys=type.endsWith('Page')?['@id','name','url','description','inLanguage','isPartOf',...(type==='MedicalWebPage'?['reviewedBy','lastReviewed']:[])]:required[type]??[];
   for(const k of keys)if(!node[k]||!String(node[k]).trim())errors.push(`${type}: missing ${k}`);
   for(const k of ['url','item','@id','logo'])if(node[k]&&!String(node[k]).startsWith(origin+'/'))errors.push(`${type}: invalid ${k}`);
  }
  Object.values(node).forEach(visit);
 }
 visit(graph);
 for(const ref of refs)if(!ids.has(ref))errors.push('Unresolved relationship '+ref);
 return {types:[...types],errors};
}

export async function inspectSearch(c:PoolClient,board:SearchBoard,section:string,lang:string,translations:boolean){
 const {rows,issues,metrics}=board;
 const report=(path:string,issue:string,fix:string)=>issues.push({path,issue,fix});
 const cms=await readPublishedCms();if(!cms)throw Error('CMS unavailable');
 const [bases,catalog]=await Promise.all([englishEntities(cms),getCareCatalog()]);
 // Keep the validated public projections for readiness checks in this request only.
 const tables=new Map<string,Awaited<ReturnType<typeof languageRows>>>();
 for(let i=0;i<releasedLocales.length;i+=2){
  await Promise.all(releasedLocales.slice(i,i+2).map(async code=>{tables.set(code,await languageRows(code))}));
 }
 const entities:PublicEntity[]=[];
 for(const base of bases){
  const batch=releasedLocales.flatMap(code=>{const item=tables.get(code)?.get(base.path);return item?[item]:[]});
  entities.push({...base,locale:'en',translationGroup:base.path},...(await variants(base,batch,cms)).filter(validEntity));
 }
 if(catalog.source==='unavailable')throw Error('Catalogue unavailable');
 board.policy.Catalogue=catalog.source;
 const candidates=inventory(catalog.rows);
 const clinical=(await c.query<{path:string;status:string;expires:string;source:string}>(`select path,data->>'status' status,data->>'expires' expires,data->>'source' source from welmity_admin.clinical_register`)).rows;
 const reviews=new Map(clinical.map(r=>[r.path,r]));
 const publicMap=new Map(entities.map(e=>[e.path,e]));
 const paths=new Set([...publicPaths,...publicMap.keys(),...candidates.keys(),...reviews.keys()]);
 const today=new Date().toISOString().slice(0,10);
 let copy=new Map<string,Presentation>();
 try{copy=await publicCopy()}catch{report('/','Metadata projection unavailable','Check migration 175 and the public view. Automatic fallback shown.')}
 const entries=await sitemapInventory(entities,copy);
 const urls=new Map(entries.map(entry=>[entry.url,entry]));
 // Count source placements, not suggested targets. Keep the referring surface for inspection.
 const incoming=new Map<string,Set<string>>();
 function link(from:string,href:string){
  const target=href.split(/[?#]/)[0];
  if(!target||target===from)return;
  const refs=incoming.get(target)??new Set<string>();
  refs.add(from);incoming.set(target,refs);
 }
 link('Header','/');
 for(const group of groups)for(const [,href] of group.links)link('Navigation',href);
 // SiteChrome utility links and the separate Company column in SiteFooter.
 for(const href of ['/partners','/contact'])link('Header',href);
 for(const href of ['/about','/destinations/india','/partner-planner','/partners','/contact'])link('Footer',href);
 for(const group of groups.slice(0,3))for(const [,href] of group.links)link('Footer',href);
 // English ContentLink views and DestinationDirectory. Only count available referrers.
 const contextual:Record<string,string[]>={
  '/services':['/contact','/destinations/india'], '/why-india':['/destinations/india'],
  '/travel-support':['/destinations/india'], '/destinations':['/destinations/india']
 };
 for(const e of entities){
  for(const target of [...(e.related??[]),...(contextual[e.path]??[])])link(e.path,target);
  // GuideDetail renders both a parent breadcrumb and a View all guides link.
  if(e.kind==='destination'&&e.path.startsWith('/destinations/'))link(e.path,e.path.slice(0,e.path.lastIndexOf('/')));
 }
 const findings=['overview','technical','content','redirects'].includes(section);
 const limits:Fields=findings?{...defaults,...(await c.query("select data from welmity_admin.search_records where section='settings' and id='inspection'")).rows[0]?.data}:defaults;
 const related=new Map<string,string[]>(),kind=new Map<string,string[]>();
 const rank=new Map(entities.map((e,index)=>[e.path,index]));
 if(section==='pages'||section==='content')for(const e of entities){
  if(!urls.has(origin+e.path))continue;
  const group=kind.get(e.kind)??[];if(group.length<5)group.push(e.path);kind.set(e.kind,group);
  for(const ref of e.related??[]){const list=related.get(ref)??[];if(list.length<5)list.push(e.path);related.set(ref,list)}
 }
 const seen=new Map<string,string>();
 for(const path of paths){
  const e=publicMap.get(path),s=candidates.get(path),review=reviews.get(path);
  const page=e?await resolveSearch(e,copy):null;
  const expired=!!review?.expires&&review.expires<=today;
  const clinical=e?.clinical?.information?'Informational':e?.clinical?'Verified public':expired?'Expired':review&&review.source!==s?.source?'Source changed':review?.status??(s?'Unpublished':'');
  const graph=page?.primary&&['overview','technical','schema'].includes(section)?await searchSchema(page):undefined;
  const entry=urls.get(origin+path);
  const row:SearchRow={path,name:e?.name??s?.copy.title??path,kind:s?.category??e?.kind??'Removed',source:e?.revision??'',published:!!e,manual:!!page?.manual,
   eligible:!!page?.primary,reason:page?.primary?'Eligible':!e?clinical?'No current public projection · '+clinical:'No public record':!releasedForSearch(path)?'Outside release set':page?'Canonical points elsewhere':'Excluded by policy',
   title:page?.title??'',description:page?.description??'',socialTitle:page?.socialTitle??'',socialDescription:page?.socialDescription??'',canonical:page?.url??'',sitemap:!!entry,
   alternates:entry?.alternates?.languages??{},modified:e?.modified?.toISOString()??'',clinical,expires:review?.expires??e?.clinical?.expires??'',links:[],inbound:[...(incoming.get(path)??[])],schema:section==='schema'?graph:undefined,...graphReport(graph)};
  rows.push(row);
  if(e&&kind.size){
   const suggestions=[...(kind.get(e.kind)??[]),...(related.get(path)??[])].sort((a,b)=>rank.get(a)!-rank.get(b)!);
   row.links=[...new Set([...(e.related??[]),...suggestions,'/services','/knowledge'])].filter(t=>t!==path&&urls.has(origin+t)).slice(0,4);
  }
  if(!findings)continue;
  if(expired)report(path,'Clinical review expired','Reassess evidence in Clinical Editorial. Do not reinstate via SEO.');
  if(review?.status==='Published'&&!e)report(path,'Clinical publication not visible','Check withdrawal, expiry and authoritative source revision.');
  if(publicPaths.includes(path)&&!page?.primary)report(path,'Released path unavailable','Check publication, source and canonical policy.');
  if(!e)continue;
  if(copy.has(path)&&!page?.manual)report(path,'Manual revision superseded','Compare the current source and re-save or restore automatic mode.');
  if(!incoming.has(path))report(path,'No registered inbound reference','Check navigation and contextual links before adding a related resource.');
  for(const ref of e.related??[])if(!publicMap.has(ref))report(path,'Unavailable reference '+ref,'Replace or remove the registered relation.');
  if(row.sitemap!==row.eligible)report(path,'Sitemap / eligibility mismatch','Inspect the primary URL and sitemap override.');
  if(row.eligible&&privateRoots.includes(path.split('/')[1]))report(path,'Conflicting robots exclusion','Keep private prefixes blocked. Remove the public registration.');
  if(row.eligible&&row.canonical!==origin+path)report(path,'Canonical mismatch','Restore the canonical HTTPS self URL.');
  if(row.eligible)for(const language of releasedLocales)if(!row.alternates[language])report(path,'Missing alternate: '+language,'Review equivalent publication and reciprocal locale group.');
  if(row.modified&&Date.parse(row.modified)<Date.now()-Number(limits.freshnessDays)*86400000)report(path,'Freshness window passed','Review content; do not reset dates without a material edit.');
  for(const error of row.errors)report(path,error,'Correct the public entity or graph adapter.');
  for(const [field,value] of Object.entries({content:e.clinical?.body??e.summary,...(row.eligible?{title:row.title,description:row.description}:{})})){
   if(!value.trim()){report(path,'Missing '+field,'Complete the authoritative copy.');continue;}
   const key=field+':'+value.toLowerCase().replace(/\s+/g,' ').trim();
   if(seen.has(key))report(path,'Duplicate '+field+' · '+seen.get(key),'Differentiate the page intent or review consolidation.');
   seen.set(key,path);
   if(field!=='content'&&value.length>Number(limits[field+'Limit']))report(path,field+' above editorial target','Review the preview; this is not a provider limit.');
  }
 }
 for(const path of incoming.keys())if(!paths.has(path)&&!privateRoots.includes(path.split('/')[1])&&path!=='/privacy')report(path,'Unregistered navigation target','Check route existence and registration.');
 if(['overview','technical','redirects'].includes(section)){
  const rules=await c.query("select id,data->>'destination' target from welmity_admin.search_records where section='redirects' and data->>'status'='Active'");
  for(const {id,target} of rules.rows)if(!aliasSource(id)||paths.has(id)||!publicPaths.includes(target)||!urls.has(origin+target))report(id,'Redirect conflict','Suspend the alias and choose a live self-canonical destination.');
 }
 const eligible=rows.filter(r=>r.eligible),published=rows.filter(r=>r.published);
 const coverage=(check:(r:SearchRow)=>boolean)=>`${eligible.filter(check).length}/${eligible.length}`;
 Object.assign(metrics,{'Registered paths':String(rows.length),'Published projection':String(published.length),'Index eligible':String(eligible.length),'Excluded':String(rows.length-eligible.length),'Restricted / unavailable':String(rows.length-published.length),'Metadata complete':coverage(r=>!!r.title&&!!r.description),'Self canonical':coverage(r=>r.canonical===origin+r.path),'Schema complete':coverage(r=>!!r.types.length&&!r.errors.length),'Informational guides':String(published.filter(r=>r.clinical==='Informational').length),'Clinical verified':`${published.filter(r=>r.clinical==='Verified public').length}/${rows.filter(r=>r.clinical).length}`,'Sitemap candidates':String(entries.length),'Active sitemap on canonical host':String(indexingActive?entries.length:0)});
 if(['overview','technical','international','content'].includes(section))await editionReport(c,board,entities.filter(e=>e.locale==='en'),cms,section,lang,translations,tables);
 metrics['Source findings']=String(issues.length);
 if(section==='overview')board.rows=[];
 if(section==='international'){
  const english=new Set(bases.map(base=>base.path));board.rows=rows.filter(r=>english.has(r.path));
 }
 if(section==='redirects')board.rows=rows.filter(r=>publicPaths.includes(r.path));
 if(!findings)board.issues=[];
 if(section!=='overview')for(const row of board.rows){
  row.alternates={};if(section!=='technical')row.inbound=[];
  if(section!=='pages')row.socialTitle=row.socialDescription=row.description='';
 }
}