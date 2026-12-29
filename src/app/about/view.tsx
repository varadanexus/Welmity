'use client';
import {useCopy} from '../../components/edition-context';
import {ContentLink} from '../../components/edition-context';
import {copyText} from '../../lib/cms-fields';

import SiteShell from '../../components/site-chrome';
import {Edition,Features} from '../../components/editorial';
import {Lead} from '../../components/patient-experience';
export default function Content({cms={},founderSlot}:{cms?:Record<string,string>;founderSlot?:React.ReactNode}){
 const tr=useCopy();

 const text=(key:string)=>copyText(cms,'about.'+key);
 const [title,...accent]=text('title').split('. ');
 return <SiteShell><Edition photo="about-hero" title={title+(accent.length?'.':'')} accent={accent.join('. ')} label={tr("About WELMITY")} description={text('description')} icon="heart"/>
 <section className="wrap duo"><h2>{tr("About WELMITY")}</h2><p>{tr("WELMITY is a doctor-founded international healthcare facilitator, not a hospital. We coordinate appointments; your clinician explains the risks, alternatives and proposed care. We help families explore care in India, connect with treating teams and plan the practical details around each visit.")}</p></section><section className="wrap duo"><div><p className="eyebrow">{tr("Our story")}</p><h2>{tr("Wellness and amity.")}</h2></div><div><p>{text('purpose')}</p><p>{tr("When care means crossing borders, families have to make decisions in unfamiliar surroundings. We founded WELMITY to bring those conversations together, so patients can weigh their options with their doctors and plan the details around their care.")}</p></div></section>
 <section className="wrap section wordmark"><h2>{tr("Two words. One purpose.")}</h2><div className="tiles"><p><b>{tr("WELLNESS")}</b><br/>{tr("The pursuit of health and well-being.")}</p><p><b dir="ltr" translate="no" style={{unicodeBidi:'isolate'}}>AMITY</b><br/>{tr("The warmth of friendship, trust and mutual understanding.")}</p><p><b dir="ltr" translate="no" style={{unicodeBidi:'isolate'}}>WELMITY</b><br/>{tr("Where wellness meets amity.")}</p></div>
 <div aria-hidden="true" dir="ltr" translate="no" style={{unicodeBidi:'isolate'}}><span dir="ltr" translate="no" style={{unicodeBidi:'isolate'}}>WEL</span><span dir="ltr" translate="no" style={{unicodeBidi:'isolate'}}>MITY</span></div>
 <p>{tr("Together, these words embody our commitment to making healthcare across borders a more personal, reassuring and connected experience.")}</p></section>
 {founderSlot}
  <section id="mission-vision" className="wrap duo">
   <div><h2>{tr('Our mission')}</h2><p>{text('mission')}</p></div>
   <div><h2>{tr('Our vision')}</h2><p>{text('vision')}</p></div>
  </section>
 <section className="wrap section"><h2 id="values">{tr("Our values")}</h2><Features rows={[["people","Patient first"],["eye","Transparency"],["shield","Integrity"],["heart","Compassion"],["message","Confidentiality"],["check","Accountability"]]}/></section>
 <section id="our-approach" className="ink-band"><div className="wrap duo"><div><p className="eyebrow">{tr("Our commitment to international patients")}</p><h2>{tr("A doctor-founded organisation.")}</h2></div><p>{tr("Personalised patient coordination starts with your priorities. We help international patients plan treatment transparently, understand written estimates and arrange continuity of support after returning home.")} <ContentLink plain href="/our-approach">{tr("Our Approach →")}</ContentLink></p></div></section>
 <section className="wrap duo"><div><p className="eyebrow">{tr("Parent organisation")}</p><h2><bdi dir="ltr" translate="no">Varada Nexus Private Limited</bdi></h2></div><div><p>{tr("WELMITY is the healthcare facilitation brand of Varada Nexus Private Limited.")}</p><ContentLink plain className="editorial-link" href="https://varadanexus.com" rel="noreferrer">{tr("Visit Varada Nexus ↗")}</ContentLink></div></section>
 <section className="wrap section service-lead"><h2>{tr("Let us help you take the next step.")}</h2><ContentLink plain className="btn btn-primary" href="/plan">{tr("Plan your journey →")}</ContentLink><details className="fold"><summary>{tr("Contact WELMITY")}</summary><Lead service="about"/></details></section></SiteShell>
}
