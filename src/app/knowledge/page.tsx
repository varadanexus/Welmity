import { PublicPage,LinkCards } from '../../components/public-page';
import ReadingIndex from '../../components/reading-index';
import {searchMetadata} from '../../lib/server/search-policy';
import {SearchGraph} from '../../components/search-graph';
export function generateMetadata(){return searchMetadata('/knowledge');}
export default function SearchPage(){return <><Content/><SearchGraph path="/knowledge"/></>}
function Content(){return <PublicPage eyebrow="INFORMED CHOICES" title="Knowledge centre" description="Planning treatment abroad? Compare hospital estimates, prepare for a second opinion and organise follow-up at home. Print your own copy without registering."><section className="wrap section"><nav aria-label="Printable patient resources"><a className="line" href="/knowledge/understand-written-estimates">Compare two hospital estimates →</a><a className="line" href="/knowledge/prepare-for-specialist-review">Prepare for a specialist review →</a><a className="line" href="/knowledge/continuity-of-care">Print a discharge checklist →</a></nav><ReadingIndex/></section></PublicPage>}
