import {notFound} from 'next/navigation';
import GuideSources from '../../../components/guide-sources';
import GuideDisclaimer from '../../../components/guide-disclaimer';
import {specialities,emergency,eligibility} from '../../../lib/specialities';
import SiteShell from '../../../components/site-chrome';
import {Lead} from '../../../components/patient-experience';
type Props={params:Promise<{slug:string}>};
export const dynamic='force-dynamic';
import {clinicalPage} from '../../../lib/server/clinical-public';
import {ClinicalPage} from '../../../components/clinical-page';
async function lookup({params}:Props){const {slug}=await params;return specialities.find(s=>s.slug===slug)??notFound()}
import {searchMetadata} from '../../../lib/server/search-policy';
import {SearchGraph,RelatedGuides} from '../../../components/search-graph';
export async function generateMetadata(props:Props){
 const area=await lookup(props),path=`/specialities/${area.slug}`;
 const edition=await clinicalPage(path);if(edition===null)notFound();
 return {title:edition?.title??`${area.name} | WELMITY`,description:edition?.summary,...await searchMetadata(path)};
}
export default async function Page(props:Props){
 const area=await lookup(props);
 const path=`/specialities/${area.slug}`,edition=await clinicalPage(path);
 if(edition===null)notFound();
 if(edition&&edition.information!=='original')return <ClinicalPage path={path} edition={edition}/>;
 return <><Speciality {...props}/><SearchGraph path={`/specialities/${area.slug}`}/></>;
}
async function Speciality(props:Props){
 const area=await lookup(props);
 return <SiteShell><section className="catalog-intro"><div className="wrap"><a className="editorial-link" href="/treatments">← Specialities</a><p className="eyebrow">{area.department}</p><h1>{area.name}</h1><p className="lead">{area.urgent?emergency:`Explore consultations in India for ${area.areas}.`}</p>{area.restricted&&<p>{eligibility}</p>}</div></section>
 {!area.urgent&&<><section className="wrap duo"><div><p className="eyebrow">Care and treatment areas</p><h2>{area.name}</h2><p>{area.areas.split(', ').join(' · ')}</p></div><div><h3>Planning your visit</h3><p>We help coordinate consultation enquiries, written estimates and arrangements around your hospital visit. Your specialist determines which options are appropriate.</p><a className="editorial-link" href="#request">Request treatment assistance →</a></div></section>
  <section className="wrap duo"><div><h2>Is this the right department?</h2><p>Ask your referring clinician which question the {area.name} team should answer. Confirm whether the hospital sees your age group, requires a referral or needs another department involved.</p><p>Check the specialist’s registration and hospital privileges at the named branch. Ask about interpretation, consent and how to request a copy of your consultation notes.</p><a className="line" href="/knowledge/verify-provider-credentials">Verify a provider →</a><a className="line" href="/treatments#guides">Explore treatment decisions →</a><a className="line" href="/second-opinion">Request a second opinion →</a></div><div><RelatedGuides path={`/specialities/${area.slug}`}/><GuideSources row={area} path={`/specialities/${area.slug}`}/></div></section>
  <section id="request" className="parchment"><div className="wrap section"><Lead initial={area.name} service="speciality"/></div></section>
 <section className="wrap section"><h2>Questions about {area.name}</h2><details className="fold"><summary>What should I ask before travelling?</summary>Confirm that the specialist reviews your area of interest, the expected stay and arrangements for follow-up at home.</details><details className="fold"><summary>How can I compare costs?</summary>Ask for written inclusions, exclusions and the cost of additional visits. <a href="/compare">Compare hospital options →</a></details></section></>}
 {area.urgent&&<section className="wrap section"><h2>{area.slug==='emergency-medicine'?'Emergency help is local':'Critical care is arranged by medical teams'}</h2><p>{area.slug==='emergency-medicine'?'This website cannot dispatch an ambulance, assess symptoms or provide emergency care. Do not travel abroad to seek emergency help.':'If someone is already in hospital, speak directly with the treating team about intensive care or transfer. This website cannot arrange emergency transfers.'}</p><GuideDisclaimer/></section>}
 </SiteShell>
}
