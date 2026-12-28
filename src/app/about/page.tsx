import {copyText} from '../../lib/cms-fields';
import Image from 'next/image';
import SiteShell from '../../components/site-chrome';
import {Edition,Features} from '../../components/editorial';
import {Lead} from '../../components/patient-experience';
import {getPublicCms} from '../../lib/cms-server';
export const dynamic='force-dynamic';
import {searchMetadata} from '../../lib/server/search-policy';
import {SearchGraph} from '../../components/search-graph';
export function generateMetadata(){return searchMetadata('/about');}
export default function SearchPage(){return <><Content/><SearchGraph path="/about"/></>}
// Local owner review only. Keep out of published UI until quote and rights approval.
const founder={name:'Dr. Althi Prudhvi',message:['I founded WELMITY with a simple belief — that distance should never stand between a patient and the opportunity to explore quality healthcare.','Our purpose is to make that journey more informed, more personal and less overwhelming for patients and their families.']};
async function Content(){
 const cms=await getPublicCms(),text=(key:string)=>copyText(cms,'about.'+key);
 const [title,...accent]=text('title').split('. ');
 return <SiteShell><Edition photo="about-hero" title={title+(accent.length?'.':'')} accent={accent.join('. ')} label="About WELMITY" description={text('description')} icon="heart"/>
 <section className="wrap duo"><h2>About WELMITY</h2><p>WELMITY is a doctor-founded international healthcare facilitator, not a hospital. We coordinate appointments; your clinician explains the risks, alternatives and proposed care. We help families explore care in India, connect with treating teams and plan the practical details around each visit.</p></section><section className="wrap duo"><div><p className="eyebrow">Our story</p><h2>Wellness and amity.</h2></div><div><p>{text('purpose')}</p><p>When care means crossing borders, families have to make decisions in unfamiliar surroundings. We founded WELMITY to bring those conversations together, so patients can weigh their options with their doctors and plan the details around their care.</p></div></section>
 <section className="wrap section wordmark"><h2>Two words. One purpose.</h2><div className="tiles"><p><b>WELLNESS</b><br/>The pursuit of health and well-being.</p><p><b>AMITY</b><br/>The warmth of friendship, trust and mutual understanding.</p><p><b>WELMITY</b><br/>Where wellness meets amity.</p></div><div aria-hidden="true"><span>WEL</span><span>MITY</span></div><p>Together, these words embody our commitment to making healthcare across borders a more personal, reassuring and connected experience.</p></section>
 {process.env.NODE_ENV==='development'&&<section id="chairman" className="parchment"><div id="founder" className="wrap duo"><Image loading="eager" className="portrait" src="/images/about/chairman.jpg" width={1800} height={1800} sizes="(max-width:800px) 92vw, (max-width:1440px) 40vw, 600px" alt={founder.name}/><div><p className="eyebrow">WELMITY · Leadership</p><h2>From the Chairman&apos;s Desk</h2>{founder.message.map(s=><p key={s}>{s}</p>)}<h3>{founder.name}</h3><strong>Founder, WELMITY</strong><p>Founder &amp; Chairman<br/>Varada Nexus Private Limited</p></div></div></section>}
 <section id="mission-vision" className="wrap duo">{['mission','vision'].map(k=><div key={k}><h2>Our {k}</h2><p>{text(k)}</p></div>)}</section>
 <section className="wrap section"><h2 id="values">Our values</h2><Features rows={[["people","Patient first"],["eye","Transparency"],["shield","Integrity"],["heart","Compassion"],["message","Confidentiality"],["check","Accountability"]]}/></section>
 <section id="our-approach" className="ink-band"><div className="wrap duo"><div><p className="eyebrow">Our commitment to international patients</p><h2>A doctor-founded organisation.</h2></div><p>Personalised patient coordination starts with your priorities. We help international patients plan treatment transparently, understand written estimates and arrange continuity of support after returning home. <a href="/our-approach">Our Approach →</a></p></div></section>
 <section className="wrap duo"><div><p className="eyebrow">Parent organisation</p><h2>Varada Nexus Private Limited</h2></div><div><p>WELMITY is the healthcare facilitation brand of Varada Nexus Private Limited.</p><a className="editorial-link" href="https://varadanexus.com" rel="noreferrer">Visit Varada Nexus ↗</a></div></section>
 <section className="wrap section service-lead"><h2>Let us help you take the next step.</h2><a className="btn btn-primary" href="/plan">Plan your journey →</a><details className="fold"><summary>Contact WELMITY</summary><Lead service="about"/></details></section></SiteShell>
}
