import Link from 'next/link';
import type { Metadata } from 'next';
import {PublicPage,LinkCards,Notice} from '../../components/public-page';

export const metadata:Metadata={title:'Portal access | Welmity',description:'Account access is unavailable.'};
export default function Page(){return <PublicPage eyebrow="Access" title="Portal access" description="Account access is unavailable. Do not send personal data or medical documents." cta={false}><section className="wrap section"><a className="btn btn-primary" href="/contact">Contact and assistance →</a></section></PublicPage>}
