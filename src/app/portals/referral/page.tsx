import type { Metadata } from 'next';
import {PublicPage,LinkCards,Notice} from '../../../components/public-page';
import {PortalTool} from '../../../components/planning-tools';
export const metadata:Metadata={title:'Referral partner portal | Welmity',description:'Account access is unavailable.'};
export default function Page(){return <PublicPage eyebrow="Access" title="Referral partner portal" description="Account access is unavailable. Do not send personal data or medical documents." cta={false}><section className="wrap section"><a className="btn btn-primary" href="/partners">Partnership information →</a></section></PublicPage>}
