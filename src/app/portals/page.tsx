import Link from 'next/link';
import type { Metadata } from 'next';
import {PublicPage,LinkCards,Notice} from '../../components/public-page';

export const metadata:Metadata={title:'Portal access | Welmity',robots:{index:false}};
export default function Page(){return <PublicPage eyebrow="Access" title="Portal access" description="WELMITY Partner Connect for hospitals" cta={false}><section className="wrap section"><Link className="btn btn-primary" href="/portals/hospital">Hospital sign in</Link> <a className="btn" href="/portals/hospital#register">Partner with WELMITY · Free registration →</a></section></PublicPage>}
