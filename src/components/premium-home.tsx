'use client';
import {useCopy} from './edition-context';
import {useEffect,useRef} from 'react';
import './home-motion.css';
import {useLanguage} from './public-language';
import {ContentLink as Link} from './edition-context';
import {Icon} from './public-home';
import SiteShell from './site-chrome';
import {copyText,type CmsMap} from '../lib/cms-fields';
import PatientContact from './patient-contact';
import Photograph from './photograph';
import {Directory,Planner,Milestones} from './patient-experience';
import {HomeStory,Approach} from './editorial';

import {familyQuestions} from '../lib/family-questions';

function ResourceLink({href,label}:{href:string;label:string}){
  return <Link className="editorial-link" href={href}>{label}<Icon name="arrow" size={18}/></Link>;
}

const founderPreview=process.env.NODE_ENV==='development';
export default function PremiumHome({cms={}}:{cms?:CmsMap}){
 const tr=useCopy();

 const hero=useRef<HTMLElement>(null);
 useEffect(()=>{
  const root=hero.current?.closest('main');
  if(!root||!('IntersectionObserver' in window))return;
  const motion=matchMedia('(prefers-reduced-motion: no-preference)');
  if(!motion.matches)return;
  const observer=new IntersectionObserver(entries=>{
   for(const entry of entries){
    if(!entry.isIntersecting)continue;
    observer.unobserve(entry.target);
    entry.target.classList.add('arrived');
   }
  });
  root.querySelectorAll<HTMLElement>('h2,h2+p,.contact-copy>p,.section .eyebrow,.contact-topics button,.guide-index>a,.passage li,.places>span,.cost-chapter dl>*,.faq-list details').forEach(node=>{
   const i=Array.prototype.indexOf.call(node.parentElement!.children,node);
   const order=node.matches('h2')?0:node.matches('h2+p')?1:node.matches('dt,dd')?Math.floor(i/2):i;
   node.style.setProperty('--stagger',`${Math.min(order,5)*65}ms`);
   observer.observe(node);
  });
  const stop=()=>observer.disconnect();
  motion.addEventListener('change',stop);
  return ()=>{stop();motion.removeEventListener('change',stop)};
 },[]);
 const {t}=useLanguage();const text=(key:string)=>t(key,copyText(cms,key));
 return <SiteShell>
 <section className="atrium" ref={hero}>
   <div className="wrap">
     <div className="opening">
       <p className="eyebrow light">{founderPreview?tr("Doctor-founded healthcare facilitation in India"):tr("International patient support in India")}</p>
       <h1><span className="first-line">{text('home.hero.line1')}</span><br/><span>{text('home.hero.line2')}</span></h1>
       <p className="deck">{text('home.hero.deck')}</p>
       <div className="hero-actions">
         <Link className="btn btn-primary" href="/plan">{text('home.hero.primary')} <Icon name="arrow" size={20}/></Link>
         <Link className="btn secondary" href="/treatments">{text('home.hero.secondary')}</Link>
       </div>
       <div className="boundary"><Icon name="shield" size={18}/> {tr("Doctor-founded coordination for care in India. Enquiries welcome worldwide.")}</div>
     </div>
   </div>
   <Photograph id="HERO-01"/>
 </section>
 <nav className="shortcuts" aria-label={tr("Care planning shortcuts")}>
   <div className="wrap">
     <Link href="#callback"><Icon name="people"/><span>{tr("Contact us")}<small>{tr("Get assistance")}</small></span><Icon name="arrow" size={17}/></Link>
     <Link href="/second-opinion"><Icon name="message"/><span>{tr("Second opinion")}<small>{tr("Request a specialist review")}</small></span><Icon name="arrow" size={17}/></Link>
     <Link href="/cost-planner"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="5" y="2" width="14" height="20" rx="2"/><path d="M8 6h8v3H8zM8.5 13h.1m3.4 0h.1m3.4 0h.1M8.5 17h.1m3.4 0h.1m3.4 0h.1"/></svg><span>{tr("Cost planner")}<small>{tr("Get a personalised estimate")}</small></span><Icon name="arrow" size={17}/></Link>
     <Link href="/travel-support"><Icon name="plane"/><span>{tr("Travel support")}<small>{tr("Plan your stay in India")}</small></span><Icon name="arrow" size={17}/></Link>
   </div>
 </nav>
 <HomeStory/>
 <PatientContact/>
 <IndiaStory/>
 <Approach/>
 <Directory home/>
 <section className="wrap section" id="journey"><h2>{tr("Your journey to better care.")}<br/><em>{tr("One step at a time.")}</em></h2><Milestones/></section>
 <Planner/>
<Stay/><section className="wrap section split cost-chapter">
    <div><p className="eyebrow">{tr("Your private budget")}</p><h2>{text('home.tools.title')}</h2>
      <p>{tr("Start with a written estimate. Add only costs that are not already included, using one currency throughout.")}</p>
      <Link className="btn btn-primary" href="/cost-planner">{tr("Get a personalised estimate")} <Icon name="arrow" size={18}/></Link>
      <Converter/>
    </div>
    <div><dl>
      <dt>{tr("Hospital estimate")}</dt><dd>{tr("Check consultations, tests, treatment and the number of hospital nights included.")}</dd>
      <dt>{tr("Possible extras")}</dt><dd>{tr("Request a list of excluded services and the charge for each additional night.")}</dd>
      <dt>{tr("Travel and accommodation")}</dt><dd>{tr("Allow for flights, local transport, rooms and meals for you and your companion.")}</dd>
      <dt>{tr("Coordination")}</dt><dd>{tr("Ask whether a separate coordination fee applies, what it covers and who charges it.")}</dd>
    </dl><div className="chapter-links"><ResourceLink href="/compare" label={tr("Compare hospital options")}/><ResourceLink href="/packages" label={tr("Read an estimate")}/></div></div>
  </section>
<section className="faq-section"><div className="wrap section faq-layout"><div><p className="eyebrow">{tr("Frequently asked questions")}</p><h2>{text('home.faq.title')}</h2><p>{tr("Practical answers about planning for yourself or someone close to you.")}</p><Link className="editorial-link" href="/faq">{tr("All questions")} <Icon name="arrow" size={18}/></Link></div><div className="faq-list">{familyQuestions.map(([q,a])=><details key={q}><summary>{tr(q)}<Icon name="plus" size={19}/></summary><p>{tr(a)}</p></details>)}</div></div></section>
 <section className="wrap section"><div className="final-banner"><p className="eyebrow light">{tr("WELMITY / BEYOND BORDERS")}</p><h2>{text('home.final.title')}</h2><p>{text('home.final.description')}</p><Link href="/plan" className="btn btn-primary">{tr("Plan your journey")} <Icon name="arrow" size={18}/></Link> <Link href="#callback" className="btn btn-outline">{tr("Contact us")}</Link></div></section>
 </SiteShell>;
}
import {IndiaStory} from './india-story';
import {Stay} from './builder';
import {Converter} from './converter';
