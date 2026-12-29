import 'server-only';
import type {PoolClient} from 'pg';
import {readPublishedCms} from '../cms-server';
import {localizedPath} from '../locales';
import {groups} from '../site-navigation';
import {articles} from '../knowledge';
import {specialities} from '../specialities';
import {inventory} from '../server/clinical-source';
import {catalogForRequest as getCareCatalog,englishEntities,validEntity,type PublicEntity} from '../server/search-entities';
import {languageRows,navigationRows,variants} from '../server/translations';
import {origin,privateRoots,publicPaths,releasedLocales} from '../server/search-config.mjs';
import {indexingActive,resolveSearch,sitemapInventory,releasedForSearch,searchPage} from '../server/search-policy';
import {publicCopy,aliasSource,type Presentation} from '../server/search-overrides';
import {searchSchema} from '../server/search-schema';
import {defaults,type SearchBoard,type SearchRow,type Fields} from './search-model';
import {editionReport} from './search-languages';
import {publicRegister} from './search-pulse';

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

export async function graphDetail(path:string){
 if(!releasedForSearch(path))return;
 const page=await searchPage(path);if(!page?.primary)return;
 const schema=await searchSchema(page);return {schema,...graphReport(schema)};
}
export async function inspectSearch(c:PoolClient,board:SearchBoard,section:string,lang:string,translations:boolean,args:Record<string,unknown>){
 const {rows,issues,metrics}=board;
 const report=(path:string,issue:string,fix:string)=>issues.push({path,issue,fix});
 const cms=await readPublishedCms();if(!cms)throw Error('CMS unavailable');
 const term=String(args.term??'').trim().toLowerCase().slice(0,300),offset=Number(args.offset??0);
 const windowed=!term&&args.slice!=='details'&&['schema','indexing','pages','content'].includes(section);
 const [bases,catalog]=await Promise.all([englishEntities(cms),getCareCatalog()]);
 const start=Number.isSafeInteger(offset)&&offset>=0&&offset<2147483647?offset:0;
 const roots=bases.map(b=>b.path);
 const projection=windowed?await publicRegister(c,board,roots,start):undefined;
 const selected=new Set(projection?.keys);
 // Keep the validated public projections for readiness checks in this request only.
 const tables=new Map<string,Awaited<ReturnType<typeof languageRows>>>();
 const codes=section==='redirects'?[]:section==='international'&&args.slice!=='details'?[lang]:projection?[...new Set(projection.items.map(r=>r.lang))]:releasedLocales;
 for(let i=0;i<codes.length;i+=3){
  await Promise.all(codes.slice(i,i+3).map(async code=>{
   if(!projection){tables.set(code,await languageRows(code));return}
   const wanted=projection.items.filter(r=>r.lang===code).map(r=>r.path);
   const table:Awaited<ReturnType<typeof languageRows>>=new Map();
   for(let j=0;j<wanted.length;j+=16)for(const row of await navigationRows(code,wanted.slice(j,j+16)))table.set(row.path,row);
   tables.set(code,table);
  }));
 }
 const entities:PublicEntity[]=[];
 for(const base of bases){
  const batch=codes.flatMap(code=>{if(projection&&!selected.has(localizedPath(base.path,code)))return [];const item=tables.get(code)?.get(base.path);return item?[item]:[]});
  if(!projection||selected.has(base.path))entities.push({...base,locale:'en',translationGroup:base.path});
  if(batch.length)entities.push(...(await variants(base,batch,cms)).filter(validEntity));
 }
 if(catalog.source==='unavailable')throw Error('Catalogue unavailable');
 board.policy.Catalogue=catalog.source;
 const candidates=inventory(catalog.rows);
 const clinical=(await c.query<{path:string;status:string;expires:string;source:string}>(`select path,data->>'status' status,data->>'expires' expires,data->>'source' source from welmity_admin.clinical_register`)).rows;
 const reviews=new Map(clinical.map(r=>[r.path,r]));
 const publicMap=new Map(entities.map(e=>[e.path,e]));
 const registered=new Set([...publicPaths,...roots,...candidates.keys(),...reviews.keys()]);
 const extra:string[]=[];
 if(projection){
  const live=new Set(roots);for(const p of registered)if(!live.has(p))extra.push(p);
  const begin=Math.max(0,start-projection.total);
  for(const p of extra.slice(begin,begin+60-selected.size))selected.add(p);
 }
 const paths=projection?selected:new Set([...registered,...publicMap.keys()]);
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
 const local=(path:string,code:string)=>{const translated=localizedPath(path,code);return publicMap.has(translated)?translated:path};
 for(const code of codes){
  if(!entities.some(e=>e.locale===code))continue;
  for(const href of ['/','/contact','/partners','/why-india',...groups.flatMap(g=>g.links.map(([,h])=>h.split('#')[0]))])if(href.startsWith('/'))link('Navigation · '+code,local(href,code));
  for(const href of ['/','/about','/destinations/india','/partner-planner','/partners','/contact',...groups.slice(0,3).flatMap(g=>g.links.map(([,h])=>h.split('#')[0]))])if(href.startsWith('/'))link('Footer · '+code,local(href,code));
 }
 const directory=new Set([...specialities.map(s=>'/specialities/'+s.slug),...catalog.rows.map(g=>'/treatments/'+g.slug),...articles.map(a=>'/knowledge/'+a.slug)]);
 for(const e of entities){
  const code=e.locale??'en',root=e.translationGroup??e.path;
  for(const target of contextual[root]??[])link(e.path,local(target,code));
  if(e.kind==='destination'){
   link(e.path,local('/why-india',code));
   if(code==='en')link(e.path,'/destinations');
  }
  if(e.clinical){
   const hub=local(root.startsWith('/knowledge/')?'/knowledge':'/treatments',code);
   if(code==='en'&&publicMap.has(hub))link(e.path,hub);
   if((directory.has(root)||!e.clinical.information)&&publicMap.has(hub)&&hub===localizedPath(root.startsWith('/knowledge/')?'/knowledge':'/treatments',code))link(hub,e.path);
  }
  // EditionMenu renders document anchors; hreflang metadata alone is not a link.
  if(code!=='en'&&publicMap.has(root)&&urls.has(origin+root)&&urls.has(origin+e.path)){
   link(root+' · language menu',e.path);link(e.path+' · language menu',root);
  }
 }
 const findings=['overview','technical'].includes(section)||section==='content'&&args.slice==='details';
 const limits:Fields=findings?{...defaults,...(await c.query("select data from welmity_admin.search_records where section='settings' and id='inspection'")).rows[0]?.data}:defaults;
 const related=new Map<string,string[]>(),kind=new Map<string,string[]>();
 const targets=projection?bases:entities;
 const rank=new Map(targets.map((e,index)=>[e.path,index]));
 const linked=new Set<string>();
 if(section==='pages'||section==='content')for(const e of targets){
  if(projection?!releasedForSearch(e.path):!urls.has(origin+e.path))continue;
  linked.add(e.path);
  const group=kind.get(e.kind)??[];if(group.length<5)group.push(e.path);kind.set(e.kind,group);
  for(const ref of e.related??[]){const list=related.get(ref)??[];if(list.length<5)list.push(e.path);related.set(ref,list)}
 }
 const seen=new Map<string,string>();
 for(const path of paths){
  const e=publicMap.get(path),s=candidates.get(path),review=reviews.get(path);
  const page=e?await resolveSearch(e,copy):null;
  const expired=!!review?.expires&&review.expires<=today;
  const clinical=e?.clinical?.information?'Informational':e?.clinical?'Verified public':expired?'Expired':review&&review.source!==s?.source?'Source changed':review?.status??(s?'Unpublished':'');
  const graph=page?.primary&&(['overview','technical'].includes(section)||section==='schema'&&args.slice==='details')?await searchSchema(page):undefined;
  const entry=urls.get(origin+path);
  const row:SearchRow={path,name:e?.name??s?.copy.title??path,kind:s?.category??e?.kind??'Removed',source:e?.revision??'',published:!!e,manual:!!page?.manual,
   eligible:!!page?.primary,reason:page?.primary?'Eligible':!e?clinical?'No current public projection · '+clinical:'No public record':!releasedForSearch(path)?'Outside release set':page?'Canonical points elsewhere':'Excluded by policy',
   title:page?.title??'',description:page?.description??'',socialTitle:page?.socialTitle??'',socialDescription:page?.socialDescription??'',canonical:page?.url??'',sitemap:!!entry,
   alternates:entry?.alternates?.languages??{},modified:e?.modified?.toISOString()??'',clinical,expires:review?.expires??e?.clinical?.expires??'',links:[],inbound:[...(incoming.get(path)??[])],...graphReport(graph)};
  rows.push(row);
  if(e&&kind.size){
   const suggestions=[...(kind.get(e.kind)??[]),...(related.get(path)??[])].sort((a,b)=>rank.get(a)!-rank.get(b)!);
   row.links=[...new Set([...(e.related??[]),...suggestions,'/services','/knowledge'])].filter(t=>t!==path&&linked.has(t)).slice(0,4);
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
  for(const [field,value] of Object.entries({content:e.translation?.body??e.clinical?.body??e.summary,...(row.eligible?{title:row.title,description:row.description}:{})})){
   if(!value.trim()){report(path,'Missing '+field,'Complete the authoritative copy.');continue;}
   const key=e.locale+':'+field+':'+value.toLowerCase().replace(/\s+/g,' ').trim();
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
 if(['overview','technical','international'].includes(section)||section==='content'&&findings)await editionReport(c,board,entities.filter(e=>e.locale==='en'),cms,section,lang,translations,tables);
 metrics['Source findings']=String(issues.length);
 if(section==='overview')board.rows=[];
 if(section==='international'){
  const english=new Set(bases.map(base=>base.path));board.rows=rows.filter(r=>english.has(r.path));
 }
 if(section==='redirects')board.rows=rows.filter(r=>publicPaths.includes(r.path));
 if(!findings)board.issues=section==='redirects'?issues.filter(i=>i.issue==='Redirect conflict'):[];
 if(['schema','indexing','content','pages'].includes(section)){
  if(!findings)delete metrics['Source findings'];
  if(section==='schema'&&args.slice!=='details')delete metrics['Schema complete'];
  const byId=new Map(board.records.map(r=>[r.id,r.data]));
  const matched=rows.filter(r=>!term||[r.path,r.kind,r.name,r.reason,r.title,r.clinical,...r.types,...Object.values(byId.get(r.path)??{})].join(' ').toLowerCase().includes(term));
  board.total=matched.length;board.offset=Number.isSafeInteger(offset)&&offset>=0&&offset<matched.length?offset:0;
  board.rows=matched.slice(board.offset,board.offset+60);
  if(projection){
   const {total,eligible:admitted}=projection;
   board.total=total+extra.length;board.offset=start;board.rows=rows;
   Object.assign(metrics,{'Registered paths':String(board.total),'Published projection':String(total),'Index eligible':String(admitted),'Sitemap candidates':String(admitted),'Active sitemap on canonical host':String(indexingActive?admitted:0)});
   if(section==='content'){
    board.languages=Object.fromEntries(Object.entries(board.distribution??{}).map(([k,v])=>[k,String(v)+' projected']));
    const kinds:Record<string,number>={};
    const byRoot=new Map(bases.map(e=>[e.path,e.kind]));
    for(const root of registered){const label=candidates.get(root)?.category??byRoot.get(root)??'Removed';kinds[label]=(kinds[label]??0)+1+(projection.families[root]??0)}
    board.distribution=kinds;
   }
  }
  if(section==='content'&&!projection){
   board.distribution={};for(const r of rows)board.distribution[r.kind]=(board.distribution[r.kind]??0)+1;
  }
 }
 if(section!=='overview')for(const row of board.rows){
  row.alternates={};if(section!=='technical')row.inbound=[];
  if(section!=='pages')row.socialTitle=row.socialDescription=row.description='';
 }
}