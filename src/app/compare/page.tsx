import SiteShell from '../../components/site-chrome';
import {Head,Moments} from '../../components/editorial';
import {Lead,ReviewAction} from '../../components/patient-experience';
import EstimateSheet from '../../components/estimate-sheet';
import {CompareTool} from '../../components/planning-tools';
export const metadata={title:'Hospital comparison | WELMITY',description:'Compare hospital options and written estimates.'};
const criteria=['Hospital name','Location','Accreditation','Relevant speciality','Specialist availability','Treatment estimate','Expected hospital stay','Room category','Package inclusions','Package exclusions','Additional expenses','International patient services','Airport distance','Follow-up support'] as const;
type Verified={approved:true;verified:true;facts:Record<typeof criteria[number],string>};
function Comparison({providers}:{providers:Verified[]}){
 const approved=providers.filter(x=>x.approved&&x.verified).slice(0,3);
 return approved.length?<section className="wrap section features">{approved.map(({facts})=><dl key={facts['Hospital name']}>{criteria.map(k=><div className="feature" key={k}><dt>{k}</dt><dd>{facts[k]}</dd></div>)}</dl>)}</section>:null;
}
export default function Page(){return <SiteShell>
 <Head label="Hospital comparison" title="Choosing a hospital is a personal decision.|You don't have to make it alone." body="Different recommendations, varying costs and unfamiliar healthcare systems can leave you with more questions than answers." action="Compare hospital options"/>
 <Moments title="How we help" copy={["We take time to understand your concerns through one-to-one conversations with a patient coordinator. Explore hospital options, compare written estimates and coordinate discussions with relevant specialists.","Guidance from a coordinator is not a medical consultation. You choose whether to proceed with a provider."]} quote="Your questions matter. Your priorities come first." items={['Personalised one-to-one patient coordination','Hospital comparison','Specialist consultation coordination','Cost transparency','Personalised guidance','Decision support']}/>
 <section className="wrap"><details className="fold" id="one-to-one"><summary>Request a 1:1 consultation →</summary><Lead service="guidance"/></details></section>
 <section className="wrap section service-lead" id="request"><h2>Find your hospital</h2><Lead service="compare"/></section><Comparison providers={[]}/>
 <section className="parchment"><div className="wrap duo"><h2>Already have hospital estimates?</h2><div><p>Compare the same length of stay, additional charges and follow-up. Share estimates only through a separate approved secure channel.</p><ReviewAction/></div></div></section>
 <section className="wrap section sheet-tools"><details className="fold"><summary>Private comparison worksheet</summary><EstimateSheet currencies={Intl.supportedValuesOf('currency')}/></details><details className="fold" id="credentials"><summary>Credential checklist</summary><CompareTool/></details></section></SiteShell>}
