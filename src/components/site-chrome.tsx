'use client';
import dynamic from 'next/dynamic';
import {preload} from 'react-dom';
const WelmityConcierge=dynamic(()=>import('./welmity-concierge'));
import AmityPublicLauncher from './amity-public-launcher';
import './signature.css';
import {useLanguage} from './public-language';
import './experience.css';
import './atelier.css';
import {policies} from '../lib/contacts';
import {Icon} from './public-home';
import {useEffect,useState,useRef} from 'react';
import NextLink from 'next/link';
import {useContext,type ComponentProps} from 'react';
import {EditionContext,type EditionShell} from './edition-context';
import {direction} from '../lib/locales';
import type {Words} from '../lib/translation';
import {EditionMenu} from './edition-controls';
import {usePathname} from 'next/navigation';
import type {ReactNode} from 'react';
import {copyText,type CmsMap} from '../lib/cms-fields';
import {groups as englishGroups,groupKeys} from '../lib/site-navigation';
function Link({href,children,prefetch,...props}:Omit<ComponentProps<'a'>,'href'>&{href:string;prefetch?:boolean}){
 const edition=useContext(EditionContext);
 if(!edition)return <NextLink {...props} href={href} prefetch={prefetch}>{children}</NextLink>;
 const [path,fragment]=href.split('#');
 if(edition.hidden.includes(path))return null;
 const target=edition.routes[path]??(path==='/plan'&&edition.routes['/']?edition.routes['/']+'#planner':undefined);
 const url=target?target+(fragment?'#'+fragment:''):href;
 return <a {...props} href={edition.preview?undefined:url} hrefLang={target?edition.lang:'en'}>{children}</a>;
}
function useChrome(){
 const edition=useContext(EditionContext),legacy=useLanguage(),w=edition?.words;
 const text=(i:number,fallback:string)=>w?w['shell.label.'+i]:fallback;
 const groups=!w?englishGroups:englishGroups.map((g,i)=>{
  const field=(n:number)=>w[`shell.group${i}.${n}`]??'';
  return {...g,heading:field(0),description:field(1),links:g.links.filter(([,url])=>url!=='/about#chairman').map(([,url],j)=>[field(j?2*j+1:2),url,j?field(2*j+2):''])};
 });
 const t=(label:string)=>!w?legacy.t(label):({'Home':w.home,'Skip to content':w.skip,'Care in India':text(0,''),'For partners':text(1,''),'Contact us':w.contact,'Open navigation':text(2,'')} as Words)[label]??label;
 return {edition,w,text,groups,t};
}
export function Brand(){const {w}=useChrome();return <Link href="/" className="brand" dir="ltr" translate="no" style={{unicodeBidi:'isolate'}} aria-label={w?'WELMITY · '+w.home:'WELMITY home'}><img className="brand-image" src="/brand/welmity-388.webp" srcSet="/brand/welmity-388.webp 2x, /brand/welmity-776.webp 4x" alt="WELMITY" width={388} height={68}/></Link>}
const utilities=[['For partners','/partners'],['Contact us','/contact']];
function Utilities(){const {t}=useChrome();return <>{utilities.map(([label,url])=><Link key={url} href={url}>{t(label)}</Link>)}</>}
export function SiteHeader(){
  preload('/fonts/welmity/manrope-latin-wght-normal.woff2',{as:'font',type:'font/woff2',crossOrigin:'anonymous'});
 const {t,edition,w,text,groups}=useChrome();
 const legacy=useLanguage(),pathname=usePathname();
 const path=edition?.root??pathname??'';
  const [open,setOpen]=useState(-1);
  const [expanded,expand]=useState(false),trigger=useRef<HTMLButtonElement>(null);
 const [hash,setHash]=useState('');
 useEffect(()=>{const sync=()=>setHash(location.hash);sync();window.addEventListener('hashchange',sync);return()=>window.removeEventListener('hashchange',sync)},[path,open]);
 const home=<Link href="/" aria-current={path==='/'?'page':undefined}>{t("Home")}</Link>;
 const [cms,setCms]=useState<CmsMap>({});

 const header=useRef<HTMLElement>(null), drawer=useRef<HTMLDialogElement>(null);
 useEffect(()=>{
  const ac=new AbortController();
  if(!edition)fetch('/api/welmity-content',{signal:ac.signal}).then(r=>r.ok?r.json():{}).then(v=>{if(v&&typeof v==='object'&&!Array.isArray(v))setCms(Object.fromEntries(Object.entries(v).filter((entry):entry is [string,string]=>typeof entry[1]==='string')))}).catch(()=>{});
  function outside(e:Event){if(!header.current?.contains(e.target as Node))setOpen(-1)}
  const shade=()=>header.current?.toggleAttribute('data-raised',window.scrollY>36);
  shade();window.addEventListener('scroll',shade,{signal:ac.signal,passive:true});
  const wide=matchMedia('(min-width: 1000px)');
  function reset(){setOpen(-1);drawer.current?.close()}
  for(const event of ['pointerdown','focusin'])document.addEventListener(event,outside,{signal:ac.signal});
  wide.addEventListener('change',reset,{signal:ac.signal});return ()=>ac.abort();
 },[edition]);
 const label=(key:string)=>{
  if(w)return w[key]??'';
  const value=legacy.t(key,copyText(cms,key));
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
 <div className="ribbon" role="region" aria-label={text(4,'Site utilities')}><div className="wrap">
   <span><Link className="india-link" aria-current={path==="/why-india"?"page":undefined} href="/why-india"><Icon name="globe" size={15}/>{t('Care in India')}</Link></span>
  <Link className="contact-mobile" href="/contact">{w?.contact??'Contact'}</Link>
  <Utilities/>
 </div></div>
 {label('nav.announcement')&&<div className="bulletin" role="status">{label('nav.announcement')}</div>}
 </div>
 <header className={longLabels?"mast compact-nav":"mast"} ref={header} onKeyDown={e=>{if(e.key==='Escape'&&open>=0){document.getElementById('sig-nav-'+open)?.focus();setOpen(-1)}}} onClick={e=>{if((e.target as Element).closest('a')){setOpen(-1);drawer.current?.close()}}}>
 <div className="wrap mast-row"><Brand/><nav aria-label={text(5,'Primary navigation')}>{home}{groups.map((g,i)=><div key={g.label} onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setOpen(n=>n===i?-1:n)}}>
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
  <Link className="btn btn-primary" href="/plan"><span className="long-plan">{label('nav.cta')}</span><span className="short-plan">{text(8,'Plan')}</span> <Icon name="arrow" size={18}/></Link>
  {edition?(!edition.preview&&<EditionMenu links={edition.links} lang={edition.lang} label={edition.words.language}/>):<span id="edition-picker"/>}
  <button ref={trigger} className="drawer-trigger" aria-label={t("Open navigation")} aria-controls="mobile-nav" aria-expanded={expanded} aria-haspopup="dialog" onClick={()=>{drawer.current?.showModal();expand(true)}}><Icon name="menu" size={26}/></button></div>
  <dialog id="mobile-nav" ref={drawer} aria-label={w?.menu??'Site navigation'} onClose={()=>{expand(false);if(document.activeElement===document.body)trigger.current?.focus({preventScroll:true})}}>
    <button onClick={()=>drawer.current?.close()}>{text(3,'Close')} ×</button>
    {edition?!edition.preview&&<EditionMenu links={edition.links} lang={edition.lang} label={edition.words.language}/>:<div id="edition-drawer-picker"/>}
    <nav aria-label={text(6,'Mobile navigation')}>{home}{groups.map((g,i)=><details key={g.label}>
      <summary data-active={active===i}>{label(groupKeys[g.label])}</summary>
      {g.links.map(([title,url])=><Link href={url} key={url} aria-current={path+hash===url?'page':undefined}>{t(title)}</Link>)}
    </details>)}
    <Link href="/why-india">{t("Care in India")}</Link><Utilities/>
    <Link className="btn btn-primary" href="/plan">{label('nav.cta')} →</Link></nav>
  </dialog>
 </header></>
}
export function SiteFooter(){
 const {w,text,groups,edition}=useChrome();
 const company={label:'Company',links:[[text(10,'About WELMITY'),'/about'],[text(11,'India destination guide'),'/destinations/india'],[text(12,'Partner planner'),'/partner-planner'],[text(1,'For partners'),'/partners'],[w?.contact??'Contact us','/contact']]};
 return <footer className="colophon"><div className="wrap"><div className="folio">
 <div><Brand/><p>{text(15,'Helping international patients and families prepare for care in India.')}</p><Link href="/contact">{text(13,'Contact & assistance')} {direction(edition?.lang??'en')==='rtl'?'←':'→'}</Link></div>
 {[...groups.slice(0,3),company].map(g=><div key={g.label}><h3>{g===company?text(9,'Company'):w?.[groupKeys[g.label]]??g.label}</h3>{g.links.map(([name,url])=><Link prefetch={false} key={url} href={url}>{name}</Link>)}</div>)} </div>
 <p>{text(16,'WELMITY is a brand of Varada Nexus Private Limited. Your treating doctors make all clinical decisions. We facilitate healthcare journeys, not medical treatment or emergency care. This site does not accept medical records, bookings or payments.')}</p>
 <p className="image-note">{text(17,'The reception is an AI-generated architectural concept, not an actual office.')}</p>
 <details className="fold"><summary>{text(14,'Legal & Policy Centre')}</summary>{Object.entries(policies).map(([k,v],i)=><Link key={k} href={'/'+k}>{w?.['shell.policy.'+i]??v}</Link>)}</details>
 <div className="fine"><span dir="ltr" translate="no" style={{unicodeBidi:'isolate'}}>© 2026 Varada Nexus Private Limited</span><Link href="/privacy">{w?.privacy??'Privacy'}</Link><Link href="/terms">{w?.terms??'Terms'}</Link><Link href="/accessibility">{w?.accessibility??'Accessibility'}</Link></div></div></footer>
}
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
export default function SiteShell({children,edition}:{children:ReactNode;edition?:EditionShell}){
 const parent=useContext(EditionContext);
 const emergency=edition?.root==='/specialities/emergency-medicine'||edition?.root==='/specialities/critical-care-medicine';
 const {locale}=useLanguage(),lang=edition?.lang??locale,w=edition?.words;
 if(parent&&!edition)return <>{children}</>;
 return <EditionContext.Provider value={edition??null}><div className="signature" data-edition={edition?.lang} lang={lang} dir={direction(lang)}>
  <SiteHeader/>{!edition?.preview&&<ChapterMotion/>}
  <main id="main" tabIndex={-1}>{!edition&&locale!=='en'&&<p className="wrap" lang="en" dir="ltr">Some sections, including medical information and consent, are in English.</p>}{children}</main>
  {!emergency&&!edition?.preview&&<div className="amity-dock"><nav aria-label={w?.['shell.label.7']??'Quick access'}>
   <Link href="/"><Icon name="home" size={19}/>{w?.home??'Home'}</Link>
   {w?<a href="#contact"><Icon name="message" size={19}/>{w.contact}</a>:<Link href="/contact#callback"><Icon name="message" size={19}/>Contact us</Link>}
  </nav>{process.env.NODE_ENV==='development'?<WelmityConcierge/>:<AmityPublicLauncher/>}</div>}
  <SiteFooter/>
 </div></EditionContext.Provider>
}
