'use client';
import dynamic from 'next/dynamic';
import {useEdition,useCopy,ContentLink} from './edition-context';
import {DestinationDirectory} from './destination-directory';
import type {CareGuide} from '../lib/catalog-server';
import {Email} from './email';
import Photograph from './photograph';
import {Directory,Planner} from './patient-experience';
import ReadingIndex from './reading-index';
import CatalogExplorer from './catalog-explorer';
import PatientSheet from './patient-sheet';
import {Intro,Cta} from './public-page';
import {Callback} from './edition-controls';
import {citations} from '../lib/clinical';
import type {PreviewData} from '../lib/translation';
import {destinations} from '../lib/public-catalog';

const Home=dynamic(()=>import('./premium-home'));
const About=dynamic(()=>import('../app/about/view'));
const Approach=dynamic(()=>import('../app/our-approach/view'));
const Why=dynamic(()=>import('../app/why-india/view'));
const Contact=dynamic(()=>import('../app/contact/view'));
const Services=dynamic(()=>import('../app/services/view'));
const Partners=dynamic(()=>import('../app/partners/view'));
const FAQ=dynamic(()=>import('../app/faq/view'));
const Journey=dynamic(()=>import('../app/how-it-works/view'));
const Opinion=dynamic(()=>import('../app/second-opinion/view'));
const Travel=dynamic(()=>import('../app/travel-support/view'));
const sheets=[['understand-written-estimates','Compare two hospital estimates'],['prepare-for-specialist-review','Prepare for a specialist review'],['second-opinion-checklist','Second opinion checklist'],['continuity-of-care','Print a discharge checklist']];
export default function EditionBody({guides=[],reviewed=[],managed=[]}:{guides?:CareGuide[];reviewed?:{path:string;title:string}[];managed?:string[]}){
 const edition=useEdition(),tr=useCopy();
 if(!edition)return null;
 const {root,lang,words:t,routes,hidden}=edition;
 const links=reviewed.length>0&&<section className="wrap section"><h2>{tr('Medically reviewed guides')}</h2>{reviewed.map(r=><ContentLink key={r.path} className="line" href={r.path}><bdi lang={tr(r.title)===r.title?'en':lang}>{tr(r.title)}</bdi> →</ContentLink>)}</section>;
 switch(root){
 case '/':return <Home cms={t}/>;
 case '/about':return <About cms={t}/>;
 case '/our-approach':return <Approach/>;
 case '/why-india':return <Why/>;
 case '/contact':return <Contact/>;
 case '/services':return <Services cms={t}/>;
 case '/partners':return <Partners/>;
 case '/faq':return <FAQ/>;
 case '/how-it-works':return <Journey/>;
 case '/second-opinion':return <Opinion guides={guides}/>;
 case '/travel-support':return <Travel/>;
 case '/destinations':return <DestinationDirectory t={t} lang={lang} home={routes['/']} india={routes['/destinations/india']}/>;
 case '/treatments':return <><Intro eyebrow={t['nav.care']} title={t.title} description={t.summary}/><div className="wrap"><a href="#guides">{t['shell.group0.5']} →</a></div>{links}<Directory hidden={hidden}/><section id="guides"><h2 className="wrap">{t['shell.group0.5']}</h2><CatalogExplorer words={t} lang={lang} kind="treatments" guides={guides}/></section><section className="wrap"><Email box="care"/></section></>;
 case '/knowledge':return <><Intro title={t.title} description={t.summary} eyebrow={t.resources}/>{links}<section className="wrap section">
 {sheets.filter(([slug])=>!managed.includes('/knowledge/'+slug)&&!hidden.includes('/knowledge/'+slug)).map(([slug,label])=><details className="fold" key={slug}><summary>{tr(label)}</summary><PatientSheet slug={slug} title={tr(label)}/></details>)}
 <ReadingIndex managed={managed.map(p=>p.split('/')[2])}/></section><Cta title={t['nav.cta']} text={t.body}/></>;
 case '/destinations/india':return <><Intro title={t.title} description={t.summary} eyebrow={t['shell.label.11']}/><section className="wrap section guide-layout"><article className="guide-body"><Photograph id="DESTINATION-01"/><ContentLink href="/why-india">{t['shell.group0.2']} →</ContentLink>
 <h2>{tr('Planning a specialist visit')}</h2><p>{tr(destinations.find(d=>d.slug==='india')?.note??'')}</p>
 <h2>{tr('Provider and cost verification')}</h2><ul>{['Check licensing, facility credentials and relevant specialist experience independently.','Obtain a personalized written estimate, including inclusions, exclusions and possible additional expenses.','Confirm language assistance, payment arrangements and cancellation terms.'].map(v=><li key={v}>{tr(v)}</li>)}</ul>
 <h2>{tr('Choosing a base')}</h2><p>{tr('For visits in Hyderabad, Mumbai, Chennai, Delhi NCR, Bengaluru or Kochi, confirm the exact branch. Check arrival transport, accessible rooms, companion space and flexible dates.')}</p>
 <h2>{tr('Travel arrangements')}</h2><p>{tr('Verify current entry and medical visa requirements with official authorities before booking. Discuss fitness to travel, insurance coverage, accommodation and companion support with appropriate professionals.')}</p><ContentLink href="https://indianvisaonline.gov.in/visa/">{tr('Government of India visa information')} ↗</ContentLink><p>{tr('Check requirements for each traveller with your Indian mission. Visa approval is not guaranteed.')}</p>
 <h2>{tr('Continuity of care')}</h2><p>{tr('Agree how records, discharge instructions and follow-up will be shared with your local treating team. This guide does not establish any active Welmity partnership or operating location.')}</p><p className="guide-notice">{t.role}</p></article>
 <aside className="guide-sidebar"><ContentLink className="line" href="/travel-support#request">{t['shell.group1.9']} →</ContentLink><a className="line" href="#planner">{t['nav.cta']} →</a><ContentLink className="line" href="/destinations">{t['nav.resources']} →</ContentLink></aside></section><Planner initial="Not sure yet"/></>;
 default:return null;
 }
}
// The desk and the public route render the same public-only snapshot.
export function EditionPage({data,fixed}:{data:PreviewData;fixed:boolean}){
 const e=useEdition(),tr=useCopy();
 if(!e)return null;
 const {words:t,root,lang,preview}=e,c=data.clinical;
 return <>{fixed?<EditionBody {...data}/>:<article className="wi-page">
 <h1>{t.title}</h1><p>{t.summary}</p><strong>{t.urgent}</strong>{t.restriction&&<p>{t.restriction}</p>}
 <p style={{whiteSpace:'pre-line'}}>{t.body}</p>
 {c&&<><p>{t.scope}</p><p>{t.disclosure}</p>
 <p lang="en" dir="ltr">English source: {c.author} · {c.publishedOn}. Medically reviewed by {c.reviewer}, {c.qualification}, {c.speciality} · {c.reviewedOn} · Review due {c.expires}</p>
 <ol>{citations(c.sources).map((r,i)=>r&&<li key={i}><ContentLink plain href={r.href} rel="noreferrer">{r.name}</ContentLink></li>)}</ol>
 <ContentLink href="/contact">{tr('Report a correction without personal medical details')}</ContentLink></>}
 <p>{t.role}</p></article>}
 <div className="wi-page"><aside id="resources"><h2>{t.resources}</h2>
 {data.related.map(r=><ContentLink className="line" key={r.path} href={r.path}><bdi lang="en">{r.title}</bdi></ContentLink>)}
 <a href={preview?undefined:root} lang="en">English · WELMITY</a>
 {root==='/partners'&&<p><a dir="ltr" href={preview?undefined:'mailto:partnerships@welmity.com'}>partnerships@welmity.com</a></p>}</aside>
 <Callback t={t} lang={lang} preview={preview}/></div></>;
}
