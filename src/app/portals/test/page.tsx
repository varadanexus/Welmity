import Link from 'next/link';
import {PublicPage} from '../../../components/public-page';
import TestWorkspace from '../../../components/test-workspace';
export const dynamic='force-dynamic';
export const metadata={title:'Test workspace | Welmity',robots:{index:false,follow:false}};
export default function Page(){const enabled=process.env.WELMITY_ENABLE_TEST_WORKSPACE==='true';return <PublicPage eyebrow="AUTHORIZED PREVIEW" title="Test workspace" description="Validate the future account and request workflow without handling patient information." cta={false}><section className="wrap section">{enabled?<TestWorkspace/>:<div className="tool-panel"><p className="eyebrow">TESTING IS DISABLED</p><h2>Account testing is not enabled.</h2><p>Welmity’s public preview remains open for exploration. Account testing requires administrator approval and dedicated test accounts.</p><Link href="/portals" className="btn btn-outline">Return to portal previews</Link></div>}</section></PublicPage>}
