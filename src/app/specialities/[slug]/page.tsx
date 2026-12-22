import {notFound} from 'next/navigation';
import {specialities,emergency,eligibility} from '../../../lib/specialities';
import SiteShell from '../../../components/site-chrome';
import {Lead} from '../../../components/patient-experience';
type Props={params:Promise<{slug:string}>};
export function generateStaticParams(){return specialities.map(({slug})=>({slug}))}
async function lookup({params}:Props){const {slug}=await params;return specialities.find(s=>s.slug===slug)??notFound()}
export async function generateMetadata(props:Props){const area=await lookup(props);return {title:`${area.name} | WELMITY`,robots:{index:false,follow:false}}}
export default async function Page(props:Props){
 const area=await lookup(props);
 return <SiteShell><section className="catalog-intro"><div className="wrap"><a className="editorial-link" href="/treatments">← Specialities</a><p className="eyebrow">{area.department}</p><h1>{area.name}</h1><p className="lead">{area.urgent?emergency:`Explore consultations in India for ${area.areas}.`}</p>{area.restricted&&<p>{eligibility}</p>}</div></section>
 {!area.urgent&&<><section className="wrap duo"><div><p className="eyebrow">Care and treatment areas</p><h2>{area.name}</h2><p>{area.areas.split(', ').join(' · ')}</p></div><div><h3>Planning your visit</h3><p>We help coordinate consultation enquiries, written estimates and arrangements around your hospital visit. Your specialist determines which options are appropriate.</p><a className="editorial-link" href="#request">Request treatment assistance →</a></div></section>
 <section id="request" className="parchment"><div className="wrap section"><Lead initial={area.name} service="speciality"/></div></section>
 <section className="wrap section"><h2>Questions about {area.name}</h2><details className="fold"><summary>What should I ask before travelling?</summary>Confirm that the specialist reviews your area of interest, the expected stay and arrangements for follow-up at home.</details><details className="fold"><summary>How can I compare costs?</summary>Ask for written inclusions, exclusions and the cost of additional visits. <a href="/compare">Compare hospital options →</a></details></section></>}
 </SiteShell>
}
