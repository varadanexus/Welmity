import {Directory} from '../../components/patient-experience';
import type { Metadata } from 'next';
import CatalogShell from '../../components/catalog-shell';
import CatalogExplorer from '../../components/catalog-explorer';
export const metadata: Metadata = {title:'Treatment & care guides | Welmity',description:'Explore care areas and prepare questions for your healthcare provider.'};
import {getCareGuides} from '../../lib/catalog-server';
export const dynamic='force-dynamic';
export default async function Treatments(){return <CatalogShell active="treatments"><section className="catalog-intro"><div className="wrap"><nav className="breadcrumbs" aria-label="Breadcrumb"><a href="/">Home</a> / Treatments</nav><p className="eyebrow">WELMITY / EXPLORE CARE</p><h1>Explore specialities.</h1><p className="lead">Search by speciality or procedure, or <a href="#guides" className="editorial-link">browse treatment guides →</a></p></div></section><Directory/><section id="guides"><h2 className="wrap">Treatment guides</h2><CatalogExplorer kind="treatments" guides={await getCareGuides()}/></section><section className="wrap"><Email box="care"/></section></CatalogShell>}
import {Email} from '../../components/email';
