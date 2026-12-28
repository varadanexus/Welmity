import {origin} from '../lib/server/search-config.mjs';
import {evidence} from '../lib/server/editorial';
import {searchPage,relatedPages,alternates} from '../lib/server/search-policy';
import {locales,localeOf,direction} from '../lib/locales';

export async function SearchGraph({path}:{path:string}){
  const page=await searchPage(path);
  if(!page?.primary)return null;
  const {entity:e,url,description,title,lastModified}=page;
  const org={'@id':origin+'/#organization'};
  const site={'@id':origin+'/#website'};
  const trail=path==='/'?[]:[{name:'WELMITY',item:origin+'/'}];
  const parent=path.slice(0,path.lastIndexOf('/'));
  const hub=parent&&parent!==`/${e.locale}`?await searchPage(parent):null;
  if(hub?.primary)trail.push({name:hub.entity.name,item:hub.url});
  if(trail.length)trail.push({name:e.name,item:url});
  const breadcrumbs=trail.length?{'@type':'BreadcrumbList',itemListElement:trail.map((entry,i)=>({
    '@type':'ListItem',position:i+1,...entry,
  }))}:undefined;
  const dateModified=lastModified?.toISOString();
  const review=evidence(path,e.revision);
  const credit=review?{author:{'@type':'Person',name:review.author},datePublished:review.publishedOn}:{};
  const mainEntity=e.kind==='article'?{'@type':'Article',headline:e.name,description,dateModified,publisher:org,...credit}:
    e.kind==='service'?{'@type':'Service',name:e.name,description,provider:org}:undefined;
  const graph={'@context':'https://schema.org','@graph':[
    {...org,'@type':'Organization',name:'WELMITY',url:origin+'/',logo:origin+'/brand/welmity-776.webp',description:'International patient coordination for planned care in India. WELMITY is a facilitator, not a hospital.'},
    {...site,'@type':'WebSite',name:'WELMITY',url:origin+'/',publisher:org},
    {'@type':e.kind==='collection'?'CollectionPage':path==='/about'?'AboutPage':path==='/contact'?'ContactPage':'WebPage',
      '@id':url+'#page',url,name:title,description,isPartOf:site,inLanguage:e.locale||'en',
      ...credit,reviewedBy:review?{'@type':'Person',name:review.reviewer}:undefined,lastReviewed:review?.reviewedOn,
      dateModified,breadcrumb:breadcrumbs,mainEntity},
  ]};
  const languages:Record<string,string>|undefined=e.locale==='en'?await alternates(e):undefined;
  return <>{languages&&<nav className="wrap" aria-label="Available languages">{Object.entries(languages).map(([code,href])=>code!=='x-default'&&<a key={code} style={{display:'inline-block',padding:'1rem'}} lang={code} dir={direction(code)} hrefLang={code} href={href} aria-current={code==='en'?'page':undefined}>{locales[localeOf(code)]}</a>)}</nav>}
    <script type="application/ld+json" dangerouslySetInnerHTML={{__html:JSON.stringify(graph).replace(/</g,'\\u003c')}}/></>;
}

export async function RelatedGuides({path}:{path:string}){
  const links=await relatedPages(path);
  return <>{links.map(link=><a key={link.href} href={link.href}>{link.label} <span aria-hidden="true">→</span></a>)}</>;
}