import type { Metadata } from 'next';
import CatalogShell from '../../components/catalog-shell';
import CatalogExplorer from '../../components/catalog-explorer';
export const metadata: Metadata = {title:'Treatment in India | Welmity',description:'Explore practical considerations for planning healthcare across borders.'};
export default function Destinations(){return <CatalogShell active="destinations"><section className="catalog-intro"><div className="wrap"><p className="eyebrow">WELMITY / INDIA</p><h1>Explore care in India.</h1><p className="lead">India is Welmity’s initial treatment destination. Explore hospital coordination, practical arrangements and continuity of care.</p><span className="catalog-badge">India-only launch scope · Provider participation pending verification</span></div></section><CatalogExplorer kind="destinations"/></CatalogShell>}
