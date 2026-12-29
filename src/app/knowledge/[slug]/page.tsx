import type { Metadata } from 'next';
import {notFound} from 'next/navigation';
import {articles} from '../../../lib/knowledge';
import {PublicPage,LinkCards} from '../../../components/public-page';
type Props={params:Promise<{slug:string}>};
export const dynamic='force-dynamic';
import {clinicalPage} from '../../../lib/server/clinical-public';
import {ClinicalPage} from '../../../components/clinical-page';
import {searchMetadata} from '../../../lib/server/search-policy';
export async function generateMetadata({params}:Props):Promise<Metadata>{
 const {slug}=await params;
 const edition=await clinicalPage(`/knowledge/${slug}`);
 if(edition===null)notFound();
 if(edition)return {title:edition.title,description:edition.summary,...await searchMetadata(`/knowledge/${slug}`)};
 const x=articles.find(a=>a.slug===slug)??notFound();
 return {title:`${x.title} | Welmity`,description:x.summary,...await searchMetadata(`/knowledge/${x.slug}`)};
}
import SiteShell from '../../../components/site-chrome';
import {Reading,Checklist} from '../../../components/reading';
import PatientSheet from '../../../components/patient-sheet';
import GuideSources from '../../../components/guide-sources';
import {Head} from '../../../components/editorial';
import {Converter} from '../../../components/converter';
import {Consultation} from '../../../components/consultation';
import {Email} from '../../../components/email';
import Enquiry from '../../../components/amity-live-enquiry';
const guides:Record<string,[string,string,string[][],string[]]>={
 'verify-provider-credentials':['Know your hospital.|Know your specialist.','Choosing a healthcare provider in another country is a significant decision. WELMITY helps you ask the right questions, understand professional credentials and explore your options with greater confidence.',[
 ['Hospital credentials','Ask for the legal name, branch, registration and licences applicable to that facility and service. Check the issuing authority, scope and validity rather than relying on a logo.','Ask whether NABH or international JCI accreditation applies to that location. For laboratory work check the specific tests within the laboratory’s NABL-accredited scope. Accreditation is not universally mandatory and cannot guarantee an outcome.'],
 ['Safety and facilities','Ask which speciality-specific equipment and trained staff are available on site. Check intensive care and emergency cover, escalation or transfer arrangements, infection prevention and how incidents are handled. Ask the international patient desk about language support.'],
 ['Doctor credentials','Match the full name and registration number with the issuing medical council. Check educational qualifications, specialisation and relevant clinical experience. Ask the hospital to confirm current affiliation and privileges for the proposed procedure.','Ask about experience with comparable cases, who performs each stage and who is available for follow-up. If a register is incomplete, verify directly with the relevant council.'],
 ['How WELMITY can help','We can help frame credential questions for a particular hospital and coordinate requests for clarification. Verify answers independently before making a decision.']
 ],['Hospital credential information reviewed','Doctor registration reviewed','Treatment plan received','Written estimate obtained','Package inclusions understood','Follow-up arrangements discussed']],
 'prepare-for-specialist-review':['Every consultation matters.|Let’s help you make the most of yours.','Meeting a specialist can bring both hope and uncertainty. WELMITY helps you organise your information, prepare your questions and approach your consultation with greater confidence.',[
 ['Organise your records','Keep dated copies in order. Ask the specialist which originals, translations or image formats are needed. Arrange secure transfer directly with the provider, not through this checklist.'],['Prepare for the appointment','Prioritise two or three questions. Ask whether a companion or interpreter may attend and how to receive a written summary.'],['How WELMITY supports you','We can help clarify documentation requirements, coordinate appointment requests, ask about language assistance and help you prepare questions.']
 ],['Previous prescriptions','Consultation summaries','Laboratory investigations','Imaging reports','Histopathology reports where applicable','Surgical records','Discharge summaries','Current medication list','Allergy information','Previous treatment records']],
 'questions-before-medical-travel':['A little preparation.|Greater peace of mind.','Travelling abroad for healthcare is a significant decision. From understanding your treatment options to preparing for an unfamiliar destination, WELMITY helps you navigate the practical details with confidence.',[
 ['Medical readiness','Ask your treating clinician whether travel is suitable now, how long to allow and what assistance is needed in transit.'],['Passport and visa','Check passport validity, entry category and supporting evidence for every traveller with the responsible Indian mission. Ask about an invitation if applicable.'],['Hospital arrangements','Confirm the campus, appointment, interpreter and itemised written estimate directly. Check which records to bring.'],['Travel arrangements','Compare change conditions, flight connections, airport assistance and the onward journey. Confirm meeting points in writing.'],['Accommodation','Check access, room layout, meals, companion arrangements and extension rates near the hospital.'],['Financial preparation','Confirm insurance exclusions and authorisation. Separate treatment, daily living and return costs. Allow for exchange charges.'],['Personal essentials','Check medicine carriage rules with the authorities. Ask about prescriptions, supporting letters and secure copies of important records.'],['Return planning','Agree follow-up, obtain your clinician’s advice on travel and confirm any airline documentation before fixing a return date.']
 ],['Travel discussed with clinician','Passports and entry permissions checked','Visit and costs confirmed','Flights and transfers checked','Room access confirmed','Insurance checked','Personal documents prepared','Return plan discussed']],
 'continuity-of-care':['Returning home.|Still connected to care.','Your healthcare journey doesn’t necessarily end when you leave the hospital. Recovery can bring new questions, concerns and uncertainties. WELMITY helps you coordinate follow-up arrangements and maintain communication with your treating healthcare providers, even after returning home.',[
 ['Before discharge','Collect your discharge summary, prescriptions and written instructions. Ask about warning signs and local emergency contacts.'],['Recovery in India','Check whether you need a longer stay or additional appointments and ask about accessible accommodation.'],['Preparing to travel','Confirm travel suitability with your treating clinician and any carrier requirements before changing tickets.'],['Returning home','Arrange a secure handover of records to your local healthcare team. Confirm who will review pending results.'],['Follow-up consultations','Request remote review where available. Confirm the time zone, charges and any limits on cross-border consultations.'],['Continued support','Ask for help coordinating subsequent appointments. In an emergency contact local emergency services immediately; do not wait for a website reply.']
 ],['Discharge summary','Prescriptions','Written recovery instructions','Results and pending investigations','Emergency contacts','Follow-up plan','Travel advice']]
};
import {SearchGraph} from '../../../components/search-graph';
export default async function Page(props:Props){
 const {slug}=await props.params;
 const path=`/knowledge/${slug}`,edition=await clinicalPage(path);
 if(edition===null)notFound();
 if(edition&&edition.information!=='original')return <ClinicalPage path={path} edition={edition}/>;
 return <><Article {...props}/><SearchGraph path={`/knowledge/${slug}`}/></>;
}
async function Article({params}:Props){const {slug}=await params;const x=articles.find(a=>a.slug===slug);if(!x)notFound();
 const [title,body,sections,list]=guides[slug]||[x.title,x.summary,x.sections,x.sections.map(([t])=>t)];
 const verify=slug.startsWith('verify'),travel=slug.startsWith('questions'),follow=slug.startsWith('continuity'),review=slug.startsWith('prepare'),cost=slug.startsWith('understand');
 const questions=review?['Diagnosis|What findings support the diagnosis?','Treatment options|What are the goals of each option?','Alternatives|What happens if I wait?','Risks|Which risks matter most in my circumstances?','Recovery|What help will I need at home?','Expenses|What could change the estimate?','Travel duration|When might I be fit to travel?','Remote follow-up|Which visits require my presence?']:follow?['Can I arrange a remote review?|Ask the treating team about availability in your country and which results to prepare.','What if symptoms change?|Contact a clinician promptly. Seek immediate local help in an emergency.']:verify?['Is an accreditation enough?|No. Verify the scope, current validity, treating professional and facility directly.']:travel?['Can a coordinator issue a visa?|No. Only the authorities decide entry and visa applications.']:cost?['Is an estimate binding?|Check the written conditions and request revisions if the scope changes.']:['Should I wait for another opinion?|Do not delay urgent care. Discuss safe timing with your treating clinician.'];
 return <SiteShell><Head label={x.category} title={review||follow?x.title:title} body={body} action={verify?'Request personalised guidance':travel?'Help me prepare for my journey':follow?'Request follow-up assistance':review?'Request my consultation':'Ask for guidance'}/>
 <PatientSheet key={slug} slug={slug} title={cost?'Compare two hospital estimates':follow?'Before leaving hospital':review?'Records and translations':'Questions to take to your appointment'}/>
 <Reading sections={sections}/>
 <section className="wrap section">
  {verify&&<><h2>Check independently before paying</h2><p>Call the branch through a number you found independently. Confirm the named clinician, service, written quote and payment recipient. Pause if bank details change unexpectedly. Ask for the patient rights policy, an interpreter, a copy of the consent form and the complaints process.</p></>}
  {cost&&<a className="line" href="/compare">Continue to the private comparison tool →</a>}
  {(review||slug==='second-opinion-checklist')&&<a className="line" href="/second-opinion">Ask about a second opinion in India →</a>}
  {follow&&<a className="line" href="/travel-support">Ask about support for the journey home →</a>}
  <GuideSources path={`/knowledge/${slug}`} row={x}/>
 </section>
 <section className="wrap">{verify&&<><h2>Official resources</h2><a className="line" href="https://nabh.co/find-a-healthcare-organisation/">NABH directory ↗</a><a className="line" href="https://nabl-india.org/">NABL · Search laboratories ↗</a><a className="line" href="https://www.nmc.org.in/information-desk/indian-medical-register/">National Medical Commission register ↗</a><a className="btn btn-primary" href="/compare">Compare hospitals →</a></>}{travel&&<><a href="https://indianvisaonline.gov.in/" className="line">Government of India · Visa portal ↗</a><Email box="visa"/><a href="/travel-support">Plan your stay →</a></>}{(travel||cost)&&<Converter/>}</section>
 {(travel||verify)&&<Checklist items={list}/>}<section className="wrap section layout" id="request"><div><h2>{review?'Questions to ask your specialist':'Common questions'}</h2>{questions.map(q=>{const [t,a]=q.split('|');return <details className="fold" key={t}><summary>{t}</summary><p>{a}</p></details>})}<h3>Related resources</h3><a className="line" href="/why-india">Why India →</a>{articles.filter(a=>a!==x).map(a=><a className="line" href={'/knowledge/'+a.slug} key={a.slug}>{a.title} →</a>)}</div>
 {review&&<details className="fold"><summary>Request a medical review</summary><p>Organise reports, diagnostic results, medication lists and discharge summaries by date. Ask us about translation and a pre-travel specialist review. Share documents only through a provider-approved secure channel after consent.</p><div className="request-area"><Enquiry service="records" source="contact"/></div></details>}
 {review||follow?<Consultation follow={follow}/>:<div className="request-area"><Enquiry custom={verify||travel} service={verify?'guidance':travel?'prepare':cost?'cost':'opinion'} source="contact">{travel&&<label>Travel assistance needed<input name="assistance" maxLength={120}/></label>}</Enquiry></div>}</section></SiteShell>}
