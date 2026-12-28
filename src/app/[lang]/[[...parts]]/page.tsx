import {notFound} from 'next/navigation';
import {releasedLocales} from '../../../lib/server/search-config.mjs';
import {locales,localeOf,direction} from '../../../lib/locales';
import {searchPage,searchMetadata,alternates} from '../../../lib/server/search-policy';
import {SearchGraph,RelatedGuides} from '../../../components/search-graph';
import {evidence} from '../../../lib/server/editorial';
import SiteShell from '../../../components/site-chrome';

type Props={params:Promise<{lang:string;parts?:string[]}>};
async function lookup({params}:Props){
 const {lang,parts=[]}=await params;
 if(!releasedLocales.includes(lang)||localeOf(lang)==='en'||parts.some(p=>!/^([a-z0-9]+-)*[a-z0-9]+$/.test(p)))notFound();
 const page=await searchPage('/'+[lang,...parts].join('/'));
 if(!page?.primary||!page.entity.sections?.length||page.entity.locale!==lang)notFound();
 const languages=await alternates(page.entity);
 if(!languages)notFound();
 return {entity:page.entity,languages,lang};
}
export async function generateMetadata(props:Props){return searchMetadata((await lookup(props)).entity.path)}
export default async function Localized(props:Props){
 const {entity:e,languages,lang}=await lookup(props);
 const credit=evidence(e.path,e.revision);
 return <><SiteShell><article className="wrap section" lang={lang} dir={direction(lang)}>
  <nav aria-label="Languages" lang="en">{Object.entries(languages).map(([code,url])=>code!=='x-default'&&<a className="line" key={code} href={url} hrefLang={code} lang={code} dir={direction(code)} aria-current={code===lang?'page':undefined}>{locales[localeOf(code)]}</a>)}</nav>
  <h1>{e.name}</h1><p className="lead">{e.summary}</p>
  {e.sections?.map(([heading,body],i)=><section key={i}><h2>{heading}</h2><p>{body}</p></section>)}
  {credit&&<p lang="en" dir="ltr">By {credit.author}, published {credit.publishedOn}. Reviewed by {credit.reviewer}, {credit.qualification}, {credit.reviewedOn}. {credit.scope}. {credit.disclosure}</p>}
  <RelatedGuides path={e.path}/>
 </article></SiteShell><SearchGraph path={e.path}/></>;
}