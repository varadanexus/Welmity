import type { Metadata } from 'next';
import CatalogShell from '../../components/catalog-shell';
import CatalogExplorer from '../../components/catalog-explorer';
export const metadata: Metadata = {title:'Treatment & care guides | Welmity',description:'Explore care areas and prepare questions for your healthcare provider.'};
import {getCareGuides} from '../../lib/catalog-server';
export const dynamic='force-dynamic';
export default async function Treatments(){return <CatalogShell active="treatments"><section className="catalog-intro"><div className="wrap"><p className="eyebrow">WELMITY / EXPLORE CARE</p><h1>Find your care pathway.</h1><p className="lead">Explore care areas, understand what to ask and take the next step with greater clarity.</p><span className="catalog-badge">Editorial guides · No confirmed provider listings</span></div></section><CatalogExplorer kind="treatments" guides={await getCareGuides()}/></CatalogShell>}
