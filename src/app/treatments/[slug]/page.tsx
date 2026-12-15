import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { specialties } from '../../../lib/public-catalog';
import {getCareGuides} from '../../../lib/catalog-server';
export const dynamic='force-dynamic';
import GuideDetail from '../../../components/guide-detail';
type Props={params:Promise<{slug:string}>};
export function generateStaticParams(){return specialties.map(x=>({slug:x.slug}));}
export async function generateMetadata({params}:Props):Promise<Metadata>{const {slug}=await params;const guides=await getCareGuides();const x=guides.find(v=>v.slug===slug);return x?{title:`${x.name} | Welmity care guides`,description:x.description}:{title:'Care guide not found | Welmity'};}
export default async function TreatmentGuide({params}:Props){const {slug}=await params;const guides=await getCareGuides();const x=guides.find(v=>v.slug===slug);if(!x)notFound();return <GuideDetail kind="treatments" slug={x.slug} title={x.name} subtitle={x.description} badge={`${x.category} / CARE GUIDE`} related={guides.filter(v=>v.slug!==slug).slice(0,4)}><h2>Questions to prepare</h2><p>{x.questions}</p><h2>Before choosing a provider</h2><ul><li>Ask how your individual needs will be assessed and who will be responsible for clinical decisions.</li><li>Request a written explanation of the proposed care pathway, alternatives, risks and estimated costs.</li><li>Confirm the provider's credentials and available language support.</li></ul><h2>Planning travel and recovery</h2><p>Discuss whether travel is suitable for you with your treating team. Clarify the expected stay, recovery support, follow-up appointments and whom to contact if complications arise.</p><h2>What Welmity is designed to do</h2><p>Support exploration and practical coordination across borders. Clinical evaluation and treatment remain the responsibility of qualified providers.</p></GuideDetail>}
