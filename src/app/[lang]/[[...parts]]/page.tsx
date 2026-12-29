import {notFound} from 'next/navigation';
import {localeOf} from '../../../lib/locales';
import {publicEntity,siblings,editionNavigation} from '../../../lib/server/search-entities';
import {searchMetadata} from '../../../lib/server/search-policy';
import {SearchGraph} from '../../../components/search-graph';
import {Callback} from '../../../components/edition-controls';
import SiteShell from '../../../components/site-chrome';
import {citations} from '../../../lib/clinical';
import {EditionPage} from '../../../components/edition-body';
import {editionData} from '../../../lib/server/edition-data';
import {publicPaths} from '../../../lib/server/search-config.mjs';

type Props={params:Promise<{lang:string;parts?:string[]}>};
async function lookup({params}:Props){
 const {lang,parts=[]}=await params;
 if(localeOf(lang)==='en'||parts.some(p=>!/^([a-z0-9]+-)*[a-z0-9]+$/.test(p)))notFound();
 const entity=await publicEntity('/'+[lang,...parts].join('/'));
 if(!entity?.translation||entity.locale!==lang||!entity.translationGroup)notFound();
 return {entity,t:entity.translation,root:entity.translationGroup,lang};
}
export async function generateMetadata(props:Props){const {entity}=await lookup(props);return {title:entity.name,description:entity.summary,openGraph:{title:entity.name,description:entity.summary},...await searchMetadata(entity.path)}}
// Display only: never insert bidi controls in stored words, source digests or SEO.
function displayText(text:string,lang:string){
 const brands:Record<string,string>={'welmity':'WELMITY','amity ai':'AMITY AI','varada nexus private limited':'Varada Nexus Private Limited'};
 return text.replace(/(?<![\w@/])(?:WELMITY|AMITY AI|Varada Nexus Private Limited)(?!\w|\.\w|@)/gi,match=>{
  const name=brands[match.toLowerCase()];
  return lang==='ar'||lang==='ur'?'\u2066'+name+'\u2069':name;
 });
}
export default async function Localized(props:Props){
 const {entity:e,t,root,lang}=await lookup(props),c=e.clinical;
 const links=Object.fromEntries((await siblings(root)).map(x=>[x.locale!,x.path]));
 const {routes,hidden}=await editionNavigation(lang);
 const related=(await Promise.all((e.related??[]).map(p=>routes[p]?publicEntity(routes[p]):undefined))).flatMap(item=>item?[{path:item.translationGroup!,title:item.name}]:[]);
 const words=Object.fromEntries(Object.entries(t).map(([key,value])=>[key,displayText(value,lang)]));
 const data={...await editionData(root),clinical:c,related:related.map(item=>({...item,title:displayText(item.title,lang)})),routes};
 return <SiteShell edition={{lang,root,words,links,routes,hidden}}>
 <EditionPage data={data} fixed={publicPaths.includes(root)}/>
 <SearchGraph path={e.path}/></SiteShell>;
}