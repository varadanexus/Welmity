'use client';
import { useState } from 'react';
import Link from 'next/link';
import { destinations } from '../lib/public-catalog';
import type {CareGuide} from '../lib/catalog-server';
import Photograph from './photograph';
import {treatmentSlot} from '../lib/photography';
import { Icon } from './public-home';

import type {Words} from '../lib/translation';
import {useCopy,ContentLink} from './edition-context';
export default function CatalogExplorer({kind,guides=[],words:t,india='/destinations/india',lang='en'}:{kind:'treatments'|'destinations';guides?:CareGuide[];words?:Words;india?:string;lang?:string}) {
 const [query,setQuery]=useState(''); const [filter,setFilter]=useState('All');
 const q=query.trim().toLowerCase();
 const tr=useCopy();
 const care=guides.filter(x=>(filter==='All'||x.category===filter)&&[x.name,x.description,tr(x.name),tr(x.description),tr(x.category)].join(' ').toLowerCase().includes(q));
 const locations=destinations.filter(x=>(filter==='All'||x.region===filter)&&[x.name,x.region,x.focus,t?.india,t?.region,t?.focus].join(' ').toLowerCase().includes(q));
 const filters=kind==='treatments'?['All','Medical','Surgical','Wellness']:['All',...Array.from(new Set(destinations.map(d=>d.region)))];
 const count=kind==='treatments'?care.length:locations.length;
 return <section className="wrap section catalog-results"><div className="filter-row"><div className="tabs" role="group" aria-label={t?.filter??'Filter guides'}>{filters.map(x=><button key={x} type="button" className={`tab ${filter===x?'active':''}`} aria-pressed={filter===x} onClick={()=>setFilter(x)}>{t?(x==='All'?t.all:kind==='treatments'?tr(x):t.region):x}</button>)}</div>
 <label className="search"><Icon name="search" size={20}/><input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder={t?.searchHint??'Search by name or topic'} aria-label={t?.search??'Search guides'}/></label></div>
 <p className="results-count" aria-live="polite">{count.toLocaleString(lang)} {count===1?t?.countOne??'guide':t?.countMany??'guides'}</p>
 {kind==='treatments'?<div className="care-grid">{care.map(x=><article key={x.slug} className="care-card"><Photograph id={treatmentSlot(x.slug)}/><div className="card-top"><span className="care-icon"><Icon name={x.icon} size={27}/></span><span className="category">{tr(x.category)}</span></div><h3>{tr(x.name)}</h3><p>{tr(x.description)}</p><ContentLink className="text-button" href={`/treatments/${x.slug}`}>{t?`${tr('Read guide')} · ${tr(x.name)}`:`Read ${x.name.toLowerCase()} guide`} <Icon name="arrow" size={18}/></ContentLink></article>)}</div>:
 <div className="destination-grid">{locations.map(x=>{const card=<><span className="destination-code" dir="ltr">{x.code}</span><span className="dest-region">{t?.region??x.region}</span><strong>{t?.india??x.name}</strong><span className="dest-focus">{t?.focus??x.focus}</span><span className="dest-link">{t?.readGuide??'Read destination guide'} <Icon name="arrow" size={18}/></span></>;return t?<a href={india} hrefLang={india==='/destinations/india'?'en':lang} key={x.slug} className={`destination-card ${x.color}`}>{card}</a>:<Link href={`/destinations/${x.slug}`} key={x.slug} className={`destination-card ${x.color}`}>{card}</Link>})}</div>}
 {count===0&&<div className="empty-state">{t?.empty??'Try a shorter term or choose another category.'} <button type="button" className="text-button" onClick={()=>{setQuery('');setFilter('All')}}>{t?.reset??'Reset filters'}</button></div>}</section>;
}
