'use client';
import dynamic from 'next/dynamic';
import {useEdition,useCopy,ContentLink} from './edition-context';
import {DestinationDirectory} from './destination-directory';
import type {CareGuide} from '../lib/catalog-server';
import {Email} from './email';
import Photograph from './photograph';
import {useState} from 'react';
import {Choice} from './choice';
import {Pick} from './preferences';
import {choices,eligibility} from '../lib/specialities';
import {Converter} from './converter';
import Enquiry from './amity-live-enquiry';
import {actions} from '../lib/website-request';
import {specialities} from '../lib/specialities';
import {guideArea} from '../lib/care-links';
import {Directory,Planner,Lead} from './patient-experience';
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
function LocalConsultation({follow}:{follow:boolean}){
 const [method,set]=useState(''),[area,choose]=useState(''),tr=useCopy(),edition=useEdition();
 return <div className="request-area"><h2>{tr('Consultation preference')}</h2><p>{edition?.words.warning}</p>
 <div className="tiles">{['Online consultation','In-person consultation','Second opinion'].map(x=><button className="choice" aria-pressed={method===x} onClick={()=>set(x)} key={x}>{tr(x)}</button>)}</div>
 <Enquiry service={follow?'recovery':'consult'} source="contact" custom context={method?{consultation:[method]}:{}}>
 <label>{tr('Medical speciality')}<Choice label="Medical speciality" name="speciality" required value={area} onChange={choose} options={choices}/></label>
 {specialities.find(x=>x.name===area)?.restricted&&<p>{tr(eligibility)}</p>}
 <label>{tr('Preferred date')}<input type="date" name="date"/></label><Pick label="Interpreter required" values={['Yes','No','Unsure']}/></Enquiry></div>;
}
// The desk and the public route render the same public-only snapshot.
export function EditionPage({data,fixed}:{data:PreviewData;fixed:boolean}){
 const e=useEdition(),tr=useCopy();
 if(!e)return null;
 const {words:t,root,lang,preview}=e,c=data.clinical;
 const safety=root==='/specialities/emergency-medicine'||root==='/specialities/critical-care-medicine';
 const slug=root.split('/')[2],area=specialities.find(x=>x.slug===slug);
 const knowledge=root.startsWith('/knowledge/'),travel=slug==='questions-before-medical-travel',verify=slug==='verify-provider-credentials',cost=slug==='understand-written-estimates',review=slug==='prepare-for-specialist-review',follow=slug==='continuity-of-care';
 const service=travel?'prepare':verify?'guidance':cost?'cost':review?'consult':follow?'recovery':'opinion';
 return <>{fixed?<EditionBody {...data}/>:<article className="wi-page">
 <h1>{t.title}</h1>{!safety&&<p>{t.summary}</p>}<strong>{t.urgent}</strong>{t.restriction&&<p>{t.restriction}</p>}
 {(!t.speciality||t.summary!==t.body)&&<p style={{whiteSpace:'pre-line'}}>{t.body}</p>}
 {t.visit&&<><h2>{t.visit}</h2><p>{t.speciality||t.treatment}</p>{t.specific&&<p>{t.specific}</p>}<p>{t.department||t.recovery}</p><p>{t.costs}</p></>}
 {c?.information&&!safety&&<><ContentLink className="line" href="/contact">{tr('Report a correction without personal medical details')}</ContentLink>
 <a className="line" href="https://www.cdc.gov/yellow-book/hcp/health-care-abroad/medical-tourism.html">CDC · {t.resources} ↗</a>
 {(follow||t.treatment)&&<a className="line" href="https://medlineplus.gov/aftersurgery.html">MedlinePlus · {t.resources} ↗</a>}
 {/opinion|specialist-review|cancer-care/.test(root)&&<a className="line" href="https://www.cancer.gov/about-cancer/diagnosis-staging/diagnosis/pathology-reports-fact-sheet">NCI · {t.resources} ↗</a>}
 {travel&&<a href="https://indianvisaonline.gov.in/" className="line">{tr('Government of India visa information')} ↗</a>}</>}
 {c&&!c.information&&<><p>{t.scope}</p><p>{t.disclosure}</p>
 <p lang="en" dir="ltr">English source: {c.author} · {c.publishedOn}. Medically reviewed by {c.reviewer}, {c.qualification}, {c.speciality} · {c.reviewedOn} · Review due {c.expires}</p>
 <ol>{citations(c.sources).map((r,i)=>r&&<li key={i}><ContentLink plain href={r.href} rel="noreferrer">{r.name}</ContentLink></li>)}</ol>
 <ContentLink href="/contact">{tr('Report a correction without personal medical details')}</ContentLink></>}
 <p>{t.role}</p></article>}
 {c?.information==='original'&&!safety&&(area?<section id="request" className="wrap section"><Lead service="speciality" initial={area.name}/></section>:root.startsWith('/treatments/')?<><section id="request" className="wrap section"><Lead service="guide" guide={slug} initial={guideArea[slug]}/></section><Planner initial={guideArea[slug]}/></>:<PatientSheet slug={slug} title={t.title}/>)}
 {knowledge&&c?.information==='original'&&<section className="wrap section" id="request">
 {(cost||travel)&&<Converter/>}
 {(travel||verify)&&<div className="patient-sheet">{t.body.split('\n\n').map((item,i)=><label className="line" key={i}><input type="checkbox"/> {item}</label>)}</div>}
 {review&&<details className="fold"><summary>{tr(actions.records)}</summary><Enquiry service="records" source="contact"/></details>}
 {review||follow?<LocalConsultation follow={follow}/>:<div className="request-area"><Enquiry service={service} source="contact" custom={travel||verify}>{travel&&<label>{tr('Assistance required')}<input name="assistance" maxLength={120}/></label>}</Enquiry></div>}
 </section>}
 <div className="wi-page"><p className="guide-notice">{t.disclaimer}</p><aside id="resources"><h2>{t.resources}</h2>
 {data.related.map(r=><ContentLink className="line" key={r.path} href={r.path}><bdi>{r.title}</bdi></ContentLink>)}
 <a href={preview?undefined:root} lang="en">English · WELMITY</a>
 {root==='/partners'&&<p><a dir="ltr" href={preview?undefined:'mailto:partnerships@welmity.com'}>partnerships@welmity.com</a></p>}</aside>
 {!safety&&<Callback t={t} lang={lang} preview={preview}/>}</div></>;
}
