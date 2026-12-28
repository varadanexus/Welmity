import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { destinations } from '../../../lib/public-catalog';
import GuideDetail from '../../../components/guide-detail';
type Props={params:Promise<{slug:string}>};
export function generateStaticParams(){return destinations.map(x=>({slug:x.slug}));}
import {searchMetadata} from '../../../lib/server/search-policy';
export async function generateMetadata({params}:Props):Promise<Metadata>{
 const {slug}=await params;
 const x=destinations.find(v=>v.slug===slug)??notFound();
 return {title:`${x.name} | Welmity destination guides`,description:x.focus,...await searchMetadata(`/destinations/${x.slug}`)};
}
import {SearchGraph} from '../../../components/search-graph';
export default async function Page(props:Props){const {slug}=await props.params;return <><DestinationGuide {...props}/><SearchGraph path={`/destinations/${slug}`}/></>}
async function DestinationGuide({params}:Props){const {slug}=await params;const x=destinations.find(v=>v.slug===slug);if(!x)notFound();return <GuideDetail kind="destinations" slug={x.slug} title={x.name} subtitle={x.focus} badge={`${x.region} / DESTINATION GUIDE`} related={destinations.filter(v=>v.slug!==slug)}><a className="editorial-link" href="/why-india">Discover healthcare in India →</a><h2>Planning a specialist visit</h2><p>{x.note}</p><h2>Provider and cost verification</h2><ul><li>Check licensing, facility credentials and relevant specialist experience independently.</li><li>Obtain a personalized written estimate, including inclusions, exclusions and possible additional expenses.</li><li>Confirm language assistance, payment arrangements and cancellation terms.</li></ul><h2>Choosing a base</h2><p>For visits in Hyderabad, Mumbai, Chennai, Delhi NCR, Bengaluru or Kochi, confirm the exact branch. Check arrival transport, accessible rooms, companion space and flexible dates.</p><a className="editorial-link" href="/travel-support">Travel checklist →</a><h2>Travel arrangements</h2><p>Verify current entry and medical visa requirements with official authorities before booking. Discuss fitness to travel, insurance coverage, accommodation and companion support with appropriate professionals.</p><a className="editorial-link" href="https://indianvisaonline.gov.in/visa/">Government of India visa information ↗</a><p>Check requirements for each traveller with your Indian mission. Visa approval is not guaranteed.</p><h2>Continuity of care</h2><p>Agree how records, discharge instructions and follow-up will be shared with your local treating team. This guide does not establish any active Welmity partnership or operating location.</p></GuideDetail>}
