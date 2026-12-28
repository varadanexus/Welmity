import {Directory} from '../../components/patient-experience';
import CatalogShell from '../../components/catalog-shell';
import CatalogExplorer from '../../components/catalog-explorer';
import {searchMetadata} from '../../lib/server/search-policy';
import {SearchGraph} from '../../components/search-graph';
export function generateMetadata(){return searchMetadata('/treatments');}
export default function SearchPage(){return <><Content/><SearchGraph path="/treatments"/></>}
import {getCareGuides} from '../../lib/catalog-server';
export const dynamic='force-dynamic';
async function Content(){return <CatalogShell active="treatments"><section className="catalog-intro"><div className="wrap"><nav className="breadcrumbs" aria-label="Breadcrumb"><a href="/">Home</a> / Treatments</nav><p className="eyebrow">WELMITY / EXPLORE CARE</p><h1>Explore specialities.</h1><p className="lead">Use the speciality directory to identify a team for a consultation in India. To compare care options, risks and recovery questions, <a href="#guides" className="editorial-link">browse treatment guides →</a></p></div></section><Directory/><section id="guides"><h2 className="wrap">Treatment guides</h2><CatalogExplorer kind="treatments" guides={await getCareGuides()}/></section><section className="wrap"><Email box="care"/></section></CatalogShell>}
import {Email} from '../../components/email';
