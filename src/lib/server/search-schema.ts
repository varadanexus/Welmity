import {origin} from './search-config.mjs';
import {evidence} from './editorial';
import {searchPage} from './search-policy';
export async function searchSchema(page:NonNullable<Awaited<ReturnType<typeof searchPage>>>){
 const path=page.entity.path;
  const {entity:e,url,description,title,lastModified}=page;
  const org={'@id':origin+'/#organization'};
  const site={'@id':origin+'/#website'};
  const root=e.translationGroup??path;
  const trail=root==='/'?[]:[{name:e.translation?.home??'WELMITY',item:origin+(e.translation?`/${e.locale}`:'/')}];
  const parent=path.slice(0,path.lastIndexOf('/'));
  const hub=parent&&parent!==`/${e.locale}`?await searchPage(parent):null;
  if(hub?.primary)trail.push({name:hub.entity.name,item:hub.url});
  if(trail.length)trail.push({name:e.name,item:url});
  const breadcrumbs=trail.length?{'@type':'BreadcrumbList',itemListElement:trail.map((entry,i)=>({
    '@type':'ListItem',position:i+1,...entry,
  }))}:undefined;
  const dateModified=lastModified?.toISOString();
  const review=e.clinical?.information?undefined:e.clinical??evidence(path,e.revision);
  const credit=review?{author:{'@type':'Person',name:review.author},datePublished:review.publishedOn}:{};
  const mainEntity=e.kind==='article'?{'@type':'Article',headline:e.name,description,dateModified,publisher:org,...credit}:
    e.kind==='service'?{'@type':'Service',name:e.name,description,provider:org}:undefined;
  const graph={'@context':'https://schema.org','@graph':[
    {...org,'@type':'Organization',name:'WELMITY',url:origin+'/',logo:origin+'/brand/welmity-776.webp',description:e.translation?.role??'International patient coordination for planned care in India. WELMITY is a facilitator, not a hospital.'},
    {...site,'@type':'WebSite',name:'WELMITY',url:origin+'/',publisher:org},
    {'@type':review?'MedicalWebPage':e.kind==='collection'?'CollectionPage':root==='/about'?'AboutPage':root==='/contact'?'ContactPage':'WebPage',
      '@id':url+'#page',url,name:title,description,isPartOf:site,inLanguage:e.locale||'en',
      ...credit,reviewedBy:review?{'@type':'Person',name:review.reviewer}:undefined,lastReviewed:review?.reviewedOn,
      dateModified,breadcrumb:breadcrumbs,mainEntity},
  ]};
 return graph;
}
