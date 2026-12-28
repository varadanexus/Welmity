import CatalogShell from '../../components/catalog-shell';
import CatalogExplorer from '../../components/catalog-explorer';
import {searchMetadata} from '../../lib/server/search-policy';
import {SearchGraph} from '../../components/search-graph';
export function generateMetadata(){return searchMetadata('/destinations');}
export default function SearchPage(){return <><Content/><SearchGraph path="/destinations"/></>}
function Content(){return <CatalogShell active="destinations"><section className="catalog-intro"><div className="wrap"><nav className="breadcrumbs" aria-label="Breadcrumb"><a href="/">Home</a> / Destinations</nav><p className="eyebrow">WELMITY / INDIA</p><h1>Explore care in India.</h1><p className="lead">India is Welmity’s initial treatment destination. Explore hospital coordination, practical arrangements and continuity of care.</p><a className="editorial-link" href="/destinations/india">Read the India guide →</a></div></section><CatalogExplorer kind="destinations"/></CatalogShell>}
