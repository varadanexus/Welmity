'use client';
import {useCopy} from './edition-context';
import {ContentLink as Link} from './edition-context';
import type { ReactNode } from 'react';
import SiteShell from './site-chrome';
import Photograph from './photograph';
import type {Slot} from '../lib/photography';
export function Intro({eyebrow,title,description,trail,scene}:{scene?:Slot;eyebrow:string;title:string;description:string;trail?:{label:string;href:string}}){
 const tr=useCopy();
return <section className="catalog-intro premium-intro"><div className="wrap intro-layout"><div><nav className="breadcrumbs" aria-label={tr("Breadcrumb")}><Link href="/">{tr("Home")}</Link><span>/</span>{trail&&<><Link href={trail.href}>{trail.label}</Link><span>/</span></>}<span aria-current="page">{title}</span></nav><p className="eyebrow"><span className="dot"/>{eyebrow}</p><h1>{title}</h1><p className="lead">{description}</p></div><Photograph id={scene}/></div></section>}
export function Notice({children}:{children:ReactNode}){
 const tr=useCopy();
return <div className="guide-notice"><strong>{tr("Service information")}</strong><p>{children}</p></div>}
export function Cta({title='Take the next step.',text='Prepare a private planning checklist before speaking to a qualified healthcare provider.'}:{title?:string;text?:string}){
 const tr=useCopy();
return <section className="wrap section short-section"><div className="bottom-cta"><div><p className="eyebrow light">{tr("WELMITY / YOUR JOURNEY")}</p><h2>{title}</h2><p>{text}</p></div><Link className="btn btn-outline" href="/plan">{tr("Plan your journey →")}</Link></div></section>}
export function PublicPage({eyebrow,title,description,children,trail,scene,cta=true}:{scene?:Slot;eyebrow:string;title:string;description:string;children:ReactNode;trail?:{label:string;href:string};cta?:boolean}){return <SiteShell><Intro scene={scene} eyebrow={eyebrow} title={title} description={description} trail={trail}/>{children}{cta&&<Cta/>}</SiteShell>}
export function LinkCards({items}:{items:{title:string;text:string;href:string;label?:string}[]}){return <div className="quick-grid three">{items.map((item,i)=><Link className="quick-card" key={item.href} href={item.href}><span className="number-tag">{String(i+1).padStart(2,'0')}</span><h3>{item.title}</h3><p>{item.text}</p><span className="text-button">{item.label||'Explore'} →</span></Link>)}</div>}
