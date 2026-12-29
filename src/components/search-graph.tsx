import {searchSchema} from '../lib/server/search-schema';
import {searchPage,relatedPages} from '../lib/server/search-policy';
import {siblings} from '../lib/server/search-entities';
import {EnglishPicker} from './edition-controls';

export async function SearchGraph({path}:{path:string}){
  const page=await searchPage(path);
  const links=!page||page.entity.locale==='en'?Object.fromEntries((await siblings(path).catch(()=>[])).filter(x=>x.translationGroup===path).map(x=>[x.locale!,x.path])):{};
  if(!page?.primary)return <EnglishPicker links={links}/>;
  const graph=await searchSchema(page);
  const e=page.entity;
  return <>{e.locale==='en'&&<EnglishPicker links={links}/>}
    <script type="application/ld+json" dangerouslySetInnerHTML={{__html:JSON.stringify(graph).replace(/</g,'\\u003c')}}/></>;
}

export async function RelatedGuides({path}:{path:string}){
  const links=await relatedPages(path);
  return <>{links.map(link=><a key={link.href} href={link.href}>{link.label} <span aria-hidden="true">→</span></a>)}</>;
}