import SiteShell from '../../components/site-chrome';
import {Head} from '../../components/editorial';
import {Questions} from '../../components/questions';
import {searchMetadata} from '../../lib/server/search-policy';
import {SearchGraph} from '../../components/search-graph';
export function generateMetadata(){return searchMetadata('/faq');}
export default function SearchPage(){return <><Content/><SearchGraph path="/faq"/></>}
function Content(){return <SiteShell><Head label="Frequently asked questions" title="Questions on your mind?|We're here to help." body="Planning treatment abroad? Find answers about appointments in India, estimates, travel and follow-up. A coordinator can clarify arrangements; ask your clinician about medical decisions."/>
 <section className="wrap duo"><div><h2>Can I ask about care in India from abroad?</h2><p>Yes. WELMITY accepts enquiries worldwide. A coordinator can help request an appointment or a written estimate. The hospital confirms availability and its clinicians advise on care.</p><a className="line" href="/services">How patient coordination works →</a></div>
 <div><h2>What can I prepare without sending records?</h2><p>Start with questions for your specialist, check what each hospital estimate includes and agree who will arrange follow-up at home. No account is needed to use these resources.</p><a className="line" href="/knowledge/second-opinion-checklist">Questions for a second opinion →</a><a className="line" href="/knowledge/understand-written-estimates">Comparison worksheet →</a><a className="line" href="/knowledge/continuity-of-care">Discharge checklist →</a></div></section><Questions/></SiteShell>}
