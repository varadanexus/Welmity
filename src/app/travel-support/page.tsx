import SiteShell from '../../components/site-chrome';
import {Edition,Features} from '../../components/editorial';
import {Lead,Milestones} from '../../components/patient-experience';
export const metadata={title:'Travel and recovery support | WELMITY',description:'Plan your arrival, stay and return home.'};
export default function Page(){return <SiteShell>
 <Edition photo="travel-support" icon="plane" label="Travel and recovery" title="Your journey to India." accent="Supported every step of the way." description="From arrival to your return home, WELMITY helps you plan a comfortable and coordinated healthcare journey." action="Arrange my travel"/>
 <section className="wrap section" id="stay"><h2>Support for your stay</h2><Features rows={[
 ['plane','Flights and airport assistance','We can help book international, domestic, connecting and return flights for you and your companions. Ask about airline assistance and fitness-to-fly paperwork. Your clinician and airline determine whether you can travel.'],
 ['home','Accommodation reservations','Request a hotel, serviced apartment or guesthouse near your hospital. We can ask about accessible rooms, companion stays, flexible check-in and extensions if dates change.'],
 ['pin','Getting around','Request an airport welcome, pickup or drop-off, local and hospital transfers, wheelchair-accessible vehicles, rail or intercity travel. Medical transfers and ambulances require authorised providers. For emergencies call local emergency services immediately.'],
 ['globe','Documentation','Ask about medical and attendant visa documents, hospital invitations, appointment letters and translation. Check requirements with the Indian mission for your passport. Only the authorities decide entry.'],
 ['message','Daily support','Ask for interpreters, cultural assistance or religious dietary preferences. Agree medical diets with the treating team. Discuss local outings and wellness activities with your clinician first.'],
 ['heart','Recovery and return','We can coordinate a longer stay, rehabilitation, discharge documents and return travel after clinical clearance. Ask about follow-up with your specialist and local clinician.']
 ]}/><a className="editorial-link" href="#request">Arrange my stay →</a></section>
 <Builder mode="travel"/><section className="parchment"><div className="wrap service-lead"><p>Our team checks availability, travel and room estimates, change terms and any coordination fees with you. Reservations require provider confirmation. This website does not issue tickets or take payments.</p></div></section>
 <section className="wrap section"><h2>From departure to follow-up</h2><Milestones travel/>
 <details className="fold"><summary>What should I confirm before departure?</summary>Discuss travel suitability with your clinician. Check documents, accessibility and companion costs. <a href="/destinations/india">India guide →</a></details>
 <details className="fold"><summary>What if my stay changes?</summary>Check flexible dates and extra-night charges. <a href="/cost-planner">Plan your costs →</a></details>
 <details className="fold"><summary>How do I arrange follow-up?</summary>Confirm the handover with your local clinician. <a href="/knowledge/continuity-of-care">Continuity of care →</a></details></section></SiteShell>}
import {Builder} from '../../components/builder';
