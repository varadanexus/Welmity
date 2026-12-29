import {Directory} from '../../components/patient-experience';
import CatalogShell from '../../components/catalog-shell';
import CatalogExplorer from '../../components/catalog-explorer';
import {searchMetadata} from '../../lib/server/search-policy';
import {SearchGraph} from '../../components/search-graph';
export function generateMetadata(){return searchMetadata('/treatments');}
import {ReviewedLinks} from '../../components/clinical-page';
export default function SearchPage(){return <><Content/><SearchGraph path="/treatments"/></>}
import {getCareGuides} from '../../lib/catalog-server';
export const dynamic='force-dynamic';
import {hubEditions} from '../../lib/server/clinical-public';
async function Content(){
 const managed=new Map(await hubEditions('/treatments'));
 const hidden=[...managed].filter(([,e])=>!e).map(([p])=>p);
 const guides=(await getCareGuides()).flatMap(g=>{
  const e=managed.get('/treatments/'+g.slug);
  return e===null?[]:[e?{...g,name:e.title,description:e.summary}:g];
 });
 return <CatalogShell active="treatments"><section className="catalog-intro"><div className="wrap"><nav className="breadcrumbs" aria-label="Breadcrumb"><a href="/">Home</a> / Treatments</nav><p className="eyebrow">WELMITY / EXPLORE CARE</p><h1>Explore specialities.</h1><p className="lead">Use the speciality directory to identify a team for a consultation in India. To compare care options, risks and recovery questions, <a href="#guides" className="editorial-link">browse treatment guides →</a></p></div></section>
  <ReviewedLinks hub="/treatments"/><Directory hidden={hidden}/><section id="guides"><h2 className="wrap">Treatment guides</h2><CatalogExplorer kind="treatments" guides={guides}/></section><section className="wrap"><Email box="care"/></section></CatalogShell>;
}
import {Email} from '../../components/email';
