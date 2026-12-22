import SiteShell from '../../components/site-chrome';
import {Edition,Features} from '../../components/editorial';
import {Lead} from '../../components/patient-experience';
import {CostTool} from '../../components/planning-tools';
export const metadata={title:'Healthcare cost planner | WELMITY',description:'Plan treatment and travel expenses in India.'};
export default function Page(){return <SiteShell>
 <Edition photo="cost-planner" icon="calendar" label="Healthcare cost planner" title="Plan your treatment." accent="Understand your costs." description="Request a personalised estimate for your treatment and stay in India." action="Request a personalised estimate"/>
 <section className="wrap section" id="request"><Lead service="cost"/></section>
 <section className="parchment"><div className="wrap section"><h2>What your estimate may include</h2><p>Published ranges are indicative. Ask for a dated hospital quotation covering your proposed care and length of stay. Tests, treatment changes or extra nights may change the total. We request separate travel and accommodation estimates and explain any WELMITY facilitation charges before you agree. Unpriced items need a personalised quotation. Currency conversions are not guaranteed payment rates.</p><Features rows={[["heart","Hospital and treatment expenses"],["search","Investigations and consultations"],["home","Accommodation"],["pin","Local transportation"],["people","Additional patient support services"]]}/></div></section>
 <section className="wrap section"><details className="fold"><summary>Calculate a private budget</summary><CostTool currencies={Intl.supportedValuesOf('currency')}/></details></section></SiteShell>}
