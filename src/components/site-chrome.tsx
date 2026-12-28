'use client';
import dynamic from 'next/dynamic';
import {preload} from 'react-dom';
const WelmityConcierge=dynamic(()=>import('./welmity-concierge'));
import AmityPublicLauncher from './amity-public-launcher';
import './signature.css';
import {LanguageMenu,useLanguage} from './public-language';
import './experience.css';
import './atelier.css';
import {policies} from '../lib/contacts';
import {Icon} from './public-home';
import {useEffect,useState,useRef} from 'react';
import Link from 'next/link';
import {usePathname} from 'next/navigation';
import type {ReactNode} from 'react';
import {copyText,type CmsMap} from '../lib/cms-fields';
const groupKeys:Record<string,string>={'Find care':'nav.care','Patient services':'nav.services','Resources':'nav.resources','About':'nav.about'};
const groups=[
 {
  label:'Find care', heading:'What would you like to understand?',
  description:'Start with a specialty, or bring the questions you already have.',
  links:[
   ['Why India','/why-india','Discover healthcare in India'],
   ['Specialities','/treatments','Explore all care areas'],
   ['Treatment guides','/treatments#guides','Prepare for a consultation'],
   ['Second opinion','/second-opinion','Request a specialist review'],
   ['Compare hospital estimates','/knowledge/understand-written-estimates','Check what each proposal covers'],
   ['Check provider credentials','/knowledge/verify-provider-credentials','Know what to verify before you decide'],
  ]
 },
 {
  label:'Patient services', heading:'Plan your visit to India.',
  description:'Work out the steps, costs and travel arrangements for you and anyone coming with you.',
  links:[
   ['Explore patient services','/services','See how Welmity can help'],
   ['How it works','/how-it-works','From your first questions to follow-up'],
   ['Cost planner','/cost-planner','Get a personalised estimate'],
   ['Healthcare packages','/packages','Separate hospital and travel expenses'],
   ['Travel and recovery','/travel-support','Plan your stay and return home'],
    ['Journey planner','/plan','Plan your care in India'],
  ]
 },
 {
  label:'Resources', heading:'Prepare for your next conversation.',
  description:'Take a list of practical questions to your hospital or specialist.',
  links:[
   ['Knowledge centre','/knowledge','Browse all patient guides'],
    ['Preparing for consultations','/knowledge/prepare-for-specialist-review','Decide what to ask at your appointment'],
   ['Questions before travel','/knowledge/questions-before-medical-travel','Check arrangements before booking'],
   ['Follow-up at home','/knowledge/continuity-of-care','Plan the handover to your local doctor'],
   ['Frequently asked questions','/faq','Find answers about planning and support'],
  ]
 },
 {
  label:'About', heading:'Get to know Welmity.',
  description:'Learn how we help international patients and families prepare for care in India.',
  links:[
   ['About Us','/about','Our purpose and values'],
   ...(process.env.NODE_ENV==='development'?[["Chairman's Message",'/about#chairman','From the Chairman’s Desk']]:[]),
   ['Mission & Vision','/about#mission-vision','What guides our work'],
   ['Our Values','/about#values','What you can expect'],
   ['Our Approach','/our-approach','How we support informed choices'],
   ['Partner with us','/partners','For hospitals and referral organisations'],
   ['Privacy notice','/privacy','How information is handled'],
  ]
 },
];
export function Brand(){return <Link href="/" className="brand" aria-label="Welmity home"><img className="brand-image" src="/brand/welmity-388.webp" srcSet="/brand/welmity-388.webp 2x, /brand/welmity-776.webp 4x" alt="WELMITY" width={388} height={68}/></Link>}
const utilities=[['For partners','/partners'],['Contact us','/contact']];
function Utilities(){const {t}=useLanguage();return <>{utilities.map(([label,url])=><Link key={url} href={url}>{t(label)}</Link>)}</>}
export function SiteHeader(){
  preload('/fonts/welmity/manrope-latin-wght-normal.woff2',{as:'font',type:'font/woff2',crossOrigin:'anonymous'});
 const {t}=useLanguage();
 const path=usePathname() ?? '';
  const [open,setOpen]=useState(-1);
  const [expanded,expand]=useState(false),trigger=useRef<HTMLButtonElement>(null);
 const [hash,setHash]=useState('');
 useEffect(()=>{const sync=()=>setHash(location.hash);sync();window.addEventListener('hashchange',sync);return()=>window.removeEventListener('hashchange',sync)},[path,open]);
 const home=<Link href="/" aria-current={path==='/'?'page':undefined}>{t("Home")}</Link>;
 const [cms,setCms]=useState<CmsMap>({});

 const header=useRef<HTMLElement>(null), drawer=useRef<HTMLDialogElement>(null);
 useEffect(()=>{
  const ac=new AbortController();
  fetch('/api/welmity-content',{signal:ac.signal}).then(r=>r.ok?r.json():{}).then(v=>{if(v&&typeof v==='object'&&!Array.isArray(v))setCms(Object.fromEntries(Object.entries(v).filter((entry):entry is [string,string]=>typeof entry[1]==='string')))}).catch(()=>{});
  function outside(e:Event){if(!header.current?.contains(e.target as Node))setOpen(-1)}
  const shade=()=>header.current?.toggleAttribute('data-raised',window.scrollY>36);
  shade();window.addEventListener('scroll',shade,{signal:ac.signal,passive:true});
  const wide=matchMedia('(min-width: 1000px)');
  function reset(){setOpen(-1);drawer.current?.close()}
  for(const event of ['pointerdown','focusin'])document.addEventListener(event,outside,{signal:ac.signal});
  wide.addEventListener('change',reset,{signal:ac.signal});return ()=>ac.abort();
 },[]);
 const label=(key:string)=>{
  const value=t(key,copyText(cms,key));
  return /\b(?:website preview|portal access\s*·?\s*preview|form preview|sample visitor)\b/i.test(value)?copyText({},key):value;
 };
 const currentGroup=groups.findIndex(group=>group.links.some(([,url])=>url===path)) ;
 const active=currentGroup>=0?currentGroup:
   /^\/(treatments|specialities|doctors|hospitals)(\/|$)/.test(path)?0:
   /^\/(plan|destinations)(\/|$)/.test(path)?1:
   path.startsWith('/knowledge/')?2:-1;
  const lengths=groups.map(g=>label(groupKeys[g.label]).length);
  const longLabels=lengths.some(n=>n>16)||lengths.reduce((sum,n)=>sum+n,0)>43||label('nav.cta').length>19;
 return <><a className="skip-link" href="#main">{t("Skip to content")}</a>
 <div className={longLabels?"utility compact-nav":"utility"}>
 <div className="ribbon" role="region" aria-label="Site utilities"><div className="wrap">
   <span><Link className="india-link" aria-current={path==="/why-india"?"page":undefined} href="/why-india"><Icon name="globe" size={15}/>{t('Care in India')}</Link></span>
  <LanguageMenu/><Link className="contact-mobile" href="/contact">Contact</Link>
  <Utilities/>
 </div></div>
 {label('nav.announcement')&&<div className="bulletin" role="status">{label('nav.announcement')}</div>}
 </div>
 <header className={longLabels?"mast compact-nav":"mast"} ref={header} onKeyDown={e=>{if(e.key==='Escape'&&open>=0){document.getElementById('sig-nav-'+open)?.focus();setOpen(-1)}}} onClick={e=>{if((e.target as Element).closest('a')){setOpen(-1);drawer.current?.close()}}}>
 <div className="wrap mast-row"><Brand/><nav aria-label="Primary navigation">{home}{groups.map((g,i)=><div key={g.label} onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setOpen(n=>n===i?-1:n)}}>
 <button id={'sig-nav-'+i} data-active={active===i} aria-expanded={open===i} aria-controls={'sig-links-'+i} onClick={()=>setOpen(open===i?-1:i)}>{label(groupKeys[g.label])}<Icon name="chevron" size={15}/></button>
 <div className="flyout" id={'sig-links-'+i} hidden={open!==i}>
  <div className="wrap split">
   <div>
    <h2>{g.heading}</h2>
    <p>{g.description}</p>
    <Link className="editorial-link" aria-current={path+hash===g.links[0][1]?'page':undefined} href={g.links[0][1]}>{t(g.links[0][0])} <Icon name="arrow" size={18}/></Link>
   </div>
   <div>{g.links.slice(1).map(([title,url,desc])=>
    <Link className="fly-link" href={url} key={url} aria-current={path+hash===url?'page':undefined}>
     <span>{title}<small>{desc}</small></span><Icon name="arrow" size={18}/>
    </Link>
   )}</div>
  </div>
 </div>
 </div>)}</nav>
 <Link className="btn btn-primary" href="/plan"><span className="long-plan">{label('nav.cta')}</span><span className="short-plan">Plan</span> <Icon name="arrow" size={18}/></Link>
  <button ref={trigger} className="drawer-trigger" aria-label={t("Open navigation")} aria-controls="mobile-nav" aria-expanded={expanded} aria-haspopup="dialog" onClick={()=>{drawer.current?.showModal();expand(true)}}><Icon name="menu" size={26}/></button></div>
  <dialog id="mobile-nav" ref={drawer} aria-label="Site navigation" onClose={()=>{expand(false);if(document.activeElement===document.body)trigger.current?.focus({preventScroll:true})}}>
    <button onClick={()=>drawer.current?.close()}>Close ×</button>
    <nav aria-label="Mobile navigation">{home}{groups.map((g,i)=><details key={g.label}>
      <summary data-active={active===i}>{label(groupKeys[g.label])}</summary>
      {g.links.map(([title,url])=><Link href={url} key={url} aria-current={path+hash===url?'page':undefined}>{t(title)}</Link>)}
    </details>)}
    <Link href="/why-india">{t("Care in India")}</Link><Utilities/>
    <Link className="btn btn-primary" href="/plan">{label('nav.cta')} →</Link></nav>
  </dialog>
 </header></>
}
export function SiteFooter(){return <footer className="colophon"><div className="wrap"><div className="folio">
 <div><Brand/><p>Helping international patients and families prepare for care in India.</p><Link href="/contact">Contact & assistance →</Link></div>
 {[...groups.slice(0,3),{label:'Company',links:[['About WELMITY','/about'],['India destination guide','/destinations/india'],['Partner planner','/partner-planner'],...utilities]}].map(g=><div key={g.label}><h3>{g.label}</h3>{g.links.map(([name,url])=><Link prefetch={false} key={url} href={url}>{name}</Link>)}</div>)} </div>
 <p>WELMITY is a brand of Varada Nexus Private Limited. Your treating doctors make all clinical decisions. We facilitate healthcare journeys, not medical treatment or emergency care. This site does not accept medical records, bookings or payments.</p>
 <p className="image-note">The reception is an AI-generated architectural concept, not an actual office.</p>
 <details className="fold"><summary>Legal &amp; Policy Centre</summary>{Object.entries(policies).map(([k,v])=><Link key={k} href={"/"+k}>{v}</Link>)}</details><div className="fine"><span>© 2026 Varada Nexus Private Limited</span><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link><Link href="/accessibility">Accessibility</Link></div></div></footer>}
function ChapterMotion(){
 const path=usePathname();
 useEffect(()=>{
  if(!('IntersectionObserver' in window)||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const observer=new IntersectionObserver(entries=>entries.forEach(({target,isIntersecting})=>{
   if(isIntersecting){target.classList.add('appeared');observer.unobserve(target)}
  }));
  document.querySelectorAll<HTMLElement>('.signature main :is(.wordmark,.chapter,.feature,.milestones,.milestones li,.portrait,#founder>div>*,.duo h2,.planner-surface,.service-lead,.plate)').forEach(n=>{
   n.style.setProperty('--delay',`${Math.min(5,Array.from(n.parentElement!.children).indexOf(n))*65}ms`);observer.observe(n);
  });
  return ()=>observer.disconnect();
 },[path]);return null;
}
export default function SiteShell({children}:{children:ReactNode}){const {locale}=useLanguage();return <div className="signature" lang={locale} dir={locale==='ar'?'rtl':'ltr'}><SiteHeader/><ChapterMotion/><main id="main" tabIndex={-1}>{locale!=="en"&&<p className="wrap" lang="en" dir="ltr">Some sections, including medical information and consent, are in English.</p>}{children}</main><div className="amity-dock"><nav aria-label="Quick access"><Link href="/"><Icon name="home" size={19}/>Home</Link><Link href="/contact#callback"><Icon name="message" size={19}/>Contact us</Link></nav>{process.env.NODE_ENV==='development'?<WelmityConcierge/>:<AmityPublicLauncher/>}</div><SiteFooter/></div>}
