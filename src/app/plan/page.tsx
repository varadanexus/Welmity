import {Planner} from '../../components/patient-experience';
import type { Metadata } from 'next';
import {PublicPage,LinkCards,Notice} from '../../components/public-page';
import {JourneyTool} from '../../components/planning-tools';
export const metadata:Metadata={title:"Plan your healthcare journey | Welmity",description:"Prepare your care preferences and questions for a future consultation."};
import {getCareGuides} from '../../lib/catalog-server';
export const dynamic='force-dynamic';
export default async function Page(){const guides=await getCareGuides();return <SiteShell><Head title="Your journey begins here.|Let’s plan it together." label="Personalised planning" body="Whether you’re exploring treatment options, seeking a second opinion or preparing to travel to India, WELMITY is here to help you take the next step with confidence." action="Start planning"/><Builder mode="plan"/><section className="wrap duo"><h2>You’re never alone in this journey.</h2><p>From your first conversation to your return home, our team is here to listen, answer your questions and help coordinate the details of your healthcare journey.</p><a className="editorial-link" href="/why-india">Why India →</a></section><section className="wrap section"><details className="fold"><summary>Private journey checklist</summary><JourneyTool guides={guides}/></details></section></SiteShell>}
import SiteShell from '../../components/site-chrome';
import {Head} from '../../components/editorial';
import {Builder} from '../../components/builder';
