'use client';
import {useCopy} from '../../components/edition-context';
import {ContentLink} from '../../components/edition-context';
import SiteShell from '../../components/site-chrome';
import {Edition,Features} from '../../components/editorial';
import {Lead,Milestones} from '../../components/patient-experience';
export default function Content(){
 const tr=useCopy();
return <SiteShell>
 <Edition photo="travel-support" icon="plane" label={tr("Travel and recovery")} title={tr("Your journey to India.")} accent={tr("Supported every step of the way.")} description={tr("From arrival to your return home, WELMITY helps you plan a comfortable and coordinated healthcare journey.")} action={tr("Arrange my travel")}/>
 <section className="wrap duo"><h2>{tr("Before booking medical travel to India")}</h2><div><p>{tr("Check passport validity, the correct medical or attendant category for each traveller and hospital letter requirements with the responsible Indian mission. A booking does not guarantee entry.")}</p><ContentLink plain className="line" href="https://indianvisaonline.gov.in/evisa/tvoa.html">{tr("Government of India · e-Visa eligibility and documents ↗")}</ContentLink><ContentLink plain className="line" href="/knowledge/continuity-of-care">{tr("Plan discharge and the journey home →")}</ContentLink></div></section><section className="wrap section" id="stay"><h2>{tr("Support for your stay")}</h2><Features rows={[
 ['plane','Flights and airport assistance','We can help book international, domestic, connecting and return flights for you and your companions. Ask about airline assistance and fitness-to-fly paperwork. Your clinician and airline determine whether you can travel.'],
 ['home','Accommodation reservations','Request a hotel, serviced apartment or guesthouse near your hospital. We can ask about accessible rooms, companion stays, flexible check-in and extensions if dates change.'],
 ['pin','Getting around','Request an airport welcome, pickup or drop-off, local and hospital transfers, wheelchair-accessible vehicles, rail or intercity travel. Medical transfers and ambulances require authorised providers. For emergencies call local emergency services immediately.'],
 ['globe','Documentation','Ask about medical and attendant visa documents, hospital invitations, appointment letters and translation. Check requirements with the Indian mission for your passport. Only the authorities decide entry.'],
 ['message','Daily support','Ask for interpreters, cultural assistance or religious dietary preferences. Agree medical diets with the treating team. Discuss local outings and wellness activities with your clinician first.'],
 ['heart','Recovery and return','We can coordinate a longer stay, rehabilitation, discharge documents and return travel after clinical clearance. Ask about follow-up with your specialist and local clinician.']
 ]}/><ContentLink plain className="editorial-link" href="#request">{tr("Arrange my stay →")}</ContentLink></section>
 <Builder mode="travel"/><section className="parchment"><div className="wrap service-lead"><p>{tr("Our team checks availability, travel and room estimates, change terms and any coordination fees with you. Reservations require provider confirmation. This website does not issue tickets or take payments.")}</p></div></section>
 <section className="wrap section"><h2>{tr("From departure to follow-up")}</h2><Milestones travel/>
 <details className="fold"><summary>{tr("What should I confirm before departure?")}</summary>{tr("Discuss travel suitability with your clinician. Check documents, accessibility and companion costs.")} <ContentLink plain href="/destinations/india">{tr("India guide →")}</ContentLink></details>
 <details className="fold"><summary>{tr("What if my stay changes?")}</summary>{tr("Check flexible dates and extra-night charges.")} <ContentLink plain href="/cost-planner">{tr("Plan your costs →")}</ContentLink></details>
 <details className="fold"><summary>{tr("How do I arrange follow-up?")}</summary>{tr("Confirm the handover with your local clinician.")} <ContentLink plain href="/knowledge/continuity-of-care">{tr("Continuity of care →")}</ContentLink></details></section></SiteShell>}
import {Builder} from '../../components/builder';
