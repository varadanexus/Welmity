import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { specialties } from '../../../lib/public-catalog';
import {getCareGuides} from '../../../lib/catalog-server';
export const dynamic='force-dynamic';
import GuideDetail from '../../../components/guide-detail';
type Props={params:Promise<{slug:string}>};
export function generateStaticParams(){return specialties.map(x=>({slug:x.slug}));}
export async function generateMetadata({params}:Props):Promise<Metadata>{const {slug}=await params;const guides=await getCareGuides();const x=guides.find(v=>v.slug===slug);return x?{title:`${x.name} | Welmity care guides`,description:x.description}:{title:'Care guide not found | Welmity'};}
const links:Record<string,string[]>={
 'cardiac-care':['rehabilitation'],'cancer-care':['rehabilitation','gastroenterology'],orthopaedics:['rehabilitation','neurosciences'],gastroenterology:['cancer-care'],neurosciences:['rehabilitation','orthopaedics'],'eye-care':['neurosciences'],'dermatology-aesthetics':['cancer-care'],rehabilitation:['orthopaedics','neurosciences'],urology:['nephrology','fertility-care'],nephrology:['urology'],'dental-care':['cancer-care'],'fertility-care':['urology']};
export default async function TreatmentGuide({params}:Props){const {slug}=await params;const guides=await getCareGuides();const x=guides.find(v=>v.slug===slug);if(!x)notFound();return <GuideDetail kind="treatments" slug={x.slug} title={x.name} subtitle={x.description} badge={`${x.category} / CARE GUIDE`} related={guides.filter(v=>links[slug]?.includes(v.slug))}>
<h2>What brings you to a specialist?</h2><p>Whether you have a referral or want another view on a proposed plan, ask what the assessment can clarify.</p><h2>Questions about {x.name.toLowerCase()}</h2><p>{x.questions}</p>
{[['Before your appointment','Check credentials and language support. Which records will the specialist need, and how can you share them securely?','/second-opinion','Prepare a second opinion'],['Reading an estimate','Which tests and visits are included? What changes if the proposed plan changes?','/compare','Compare estimates'],['Travel and recovery','How long should you stay nearby? Who will assess when you can travel?','/travel-support','Plan your stay'],['Follow-up at home','Who sends your summary and answers questions about recovery or complications?','/knowledge/continuity-of-care','Prepare a handover']].map(([name,question,url,label])=><details className="fold" key={name}><summary>{name}</summary><p>{question}</p><a className="editorial-link" href={url}>{label} →</a></details>)}
</GuideDetail>}
