import type { Metadata } from 'next';
import GuideSources from '../../../components/guide-sources';
import { notFound } from 'next/navigation';
import {catalogForRequest} from '../../../lib/server/search-entities';
import {SearchGraph} from '../../../components/search-graph';
import {searchMetadata,searchPage,excluded} from '../../../lib/server/search-policy';
export const dynamic='force-dynamic';
import GuideDetail from '../../../components/guide-detail';
import {clinicalPage} from '../../../lib/server/clinical-public';
import {ClinicalPage} from '../../../components/clinical-page';
type Props={params:Promise<{slug:string}>};
export async function generateMetadata({params}:Props):Promise<Metadata>{
 const {slug}=await params;
 const edition=await clinicalPage(`/treatments/${slug}`);
 if(edition===null)notFound();
 if(edition)return {title:edition.title,description:edition.summary,...await searchMetadata(`/treatments/${slug}`)};
 const catalog=await catalogForRequest();
 const x=catalog.rows.find(v=>v.slug===slug)??notFound();
 const policy=catalog.source==='supabase'?await searchMetadata(`/treatments/${x.slug}`):excluded;
 return {title:`${x.name} | Welmity care guides`,description:x.description,...policy};
}
export default async function TreatmentPage(props:Props){
 const {slug}=await props.params;
 const path=`/treatments/${slug}`,edition=await clinicalPage(path);
 if(edition===null)notFound();
 if(edition&&edition.information!=='original')return <ClinicalPage path={path} edition={edition}/>;
 return <><TreatmentGuide {...props}/><SearchGraph path={`/treatments/${slug}`}/></>;
}
const links:Record<string,string[]>={
 'cardiac-care':['rehabilitation'],'cancer-care':['rehabilitation','gastroenterology'],orthopaedics:['rehabilitation','neurosciences'],gastroenterology:['cancer-care'],neurosciences:['rehabilitation','orthopaedics'],'eye-care':['neurosciences'],'dermatology-aesthetics':['cancer-care'],rehabilitation:['orthopaedics','neurosciences'],urology:['nephrology','fertility-care'],nephrology:['urology'],'dental-care':['cancer-care'],'fertility-care':['urology']};
async function TreatmentGuide({params}:Props){
 const {slug}=await params;
 const {rows:guides,source}=await catalogForRequest();
 const x=guides.find(v=>v.slug===slug)??notFound();
 const preferred=guides.filter(v=>v.slug!==slug && links[slug]?.includes(v.slug));
 const related=preferred.slice();
 if(source==='supabase'){
   related.length=0;
   const peers=guides.filter(v=>v.slug!==slug && v.category===x.category && !preferred.includes(v));
   for(const guide of [...preferred,...peers]){
     if((await searchPage(`/treatments/${guide.slug}`))?.primary)related.push(guide);
     if(related.length===2)break;
   }
 }
 return <GuideDetail kind="treatments" slug={x.slug} title={x.name} subtitle={x.description} badge={`${x.category} / CARE GUIDE`} related={related}>
<h2>What brings you to a specialist?</h2><p>Whether you have a referral or want another view on a proposed plan, ask what the assessment can clarify.</p><h2>Questions about {x.name.toLowerCase()}</h2><p>{x.questions}</p>
{[['Before your appointment','Check credentials and language support. Which records will the specialist need, and how can you share them securely?','/second-opinion','Prepare a second opinion'],['Reading an estimate','Which tests and visits are included? What changes if the proposed plan changes?','/compare','Compare estimates'],['Travel and recovery','How long should you stay nearby? Who will assess when you can travel?','/travel-support','Plan your stay'],['Follow-up at home','Who sends your summary and answers questions about recovery or complications?','/knowledge/continuity-of-care','Prepare a handover']].map(([name,question,url,label])=><details className="fold" key={name}><summary>{name}</summary><p>{question}</p><a className="editorial-link" href={url}>{label} →</a></details>)}
<h2>Comparing approaches to {x.name.toLowerCase()}</h2>
<p>Ask which findings would change the recommendation. How would monitoring, medicines, rehabilitation or a procedure compare, where relevant? Ask what each option can and cannot achieve, and what waiting could mean.</p>
{slug==='cancer-care'&&<p>Ask whether a pathology review could change the plan and how different specialists would agree the order of treatment.</p>}
{slug==='orthopaedics'&&<p>Discuss the activities you want to regain. If joint replacement is proposed, ask about alternatives, implant records and rehabilitation after returning home.</p>}
{slug==='cardiac-care'&&<p>Which existing heart tests can the team review before travel? Ask how medicine management and cardiac rehabilitation would be coordinated at home.</p>}
<details className="fold"><summary>What if recovery takes longer?</summary><p>Before overseas surgery, ask about bleeding, infection and other risks specific to the procedure. Who handles complications after discharge? Agree on warning signs, emergency contacts, mobility support and a travel reassessment before booking your return.</p><a className="editorial-link" href="/knowledge/understand-written-estimates">Check extra nights and exclusions →</a></details>
<GuideSources path={`/treatments/${slug}`} row={x}/>
</GuideDetail>}
