import {RelatedGuides} from './search-graph';
import {Lead,Planner} from './patient-experience';
import {guideArea} from '../lib/care-links';
import type { ReactNode } from 'react';
import Link from 'next/link';
import Photograph from './photograph';
import {treatmentSlot} from '../lib/photography';
import CatalogShell from './catalog-shell';
export default function GuideDetail({kind,title,subtitle,badge,slug,children,related}:{kind:'treatments'|'destinations';title:string;subtitle:string;badge:string;slug:string;children:ReactNode;related:{slug:string;name:string}[]}){
 const label=kind==='treatments'?'Treatment guides':'Destination guides';
 const initial=guideArea[slug]||'Not sure yet';
 return <CatalogShell active={kind}><section className="catalog-intro"><div className="wrap"><nav className="breadcrumbs" aria-label="Breadcrumb"><Link href="/">Home</Link><span>/</span><Link href={`/${kind}`}>{label}</Link><span>/</span><span aria-current="page">{title}</span></nav><p className="eyebrow">{badge}</p><h1>{title}</h1><p className="lead">{subtitle}</p></div></section><section className="wrap section guide-layout"><article className="guide-body"><Photograph id={kind==='treatments'?treatmentSlot(slug):slug==='india'?'DESTINATION-01':undefined}/>{children}<div className="guide-notice"><strong>Important</strong><p>These are general planning considerations, not medical advice, a referral, or confirmation of treatment availability. Decisions about clinical care and travel suitability should be made with qualified healthcare professionals.</p></div></article><aside className="guide-sidebar"><div className="guide-action"><p className="eyebrow">YOUR NEXT STEP</p><h2>Plan your journey.</h2><a className="btn btn-primary" href={kind==='treatments'?'#request':'/travel-support#request'}>{kind==='treatments'?'Enquire about treatment':'Request travel assistance'} →</a><p><a className="editorial-link" href="#planner">Add to my journey →</a></p></div><div className="guide-related"><h3>Related guides</h3>{related.map(x=><Link key={x.slug} href={`/${kind}/${x.slug}`}>{x.name} <span aria-hidden="true">→</span></Link>)}<RelatedGuides path={`/${kind}/${slug}`}/><Link href={`/${kind}`}>View all guides <span aria-hidden="true">→</span></Link></div></aside></section>{kind==='treatments'&&<section id="request" className="wrap section"><Lead service="guide" initial={initial} guide={slug}/></section>}<Planner initial={initial}/></CatalogShell>
}
