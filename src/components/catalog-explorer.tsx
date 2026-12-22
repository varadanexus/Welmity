'use client';
import { useState } from 'react';
import Link from 'next/link';
import { destinations } from '../lib/public-catalog';
import type {CareGuide} from '../lib/catalog-server';
import Photograph from './photograph';
import {treatmentSlot} from '../lib/photography';
import { Icon } from './public-home';

export default function CatalogExplorer({kind,guides=[]}:{kind:'treatments'|'destinations';guides?:CareGuide[]}) {
 const [query,setQuery]=useState(''); const [filter,setFilter]=useState('All');
 const q=query.trim().toLowerCase();
 const care=guides.filter(x=>(filter==='All'||x.category===filter)&&`${x.name} ${x.description}`.toLowerCase().includes(q));
 const locations=destinations.filter(x=>(filter==='All'||x.region===filter)&&`${x.name} ${x.region} ${x.focus}`.toLowerCase().includes(q));
 const filters=kind==='treatments'?['All','Medical','Surgical','Wellness']:['All',...Array.from(new Set(destinations.map(d=>d.region)))];
 const count=kind==='treatments'?care.length:locations.length;
 return <section className="wrap section catalog-results"><div className="filter-row"><div className="tabs" role="group" aria-label="Filter guides">{filters.map(x=><button key={x} type="button" className={`tab ${filter===x?'active':''}`} aria-pressed={filter===x} onClick={()=>setFilter(x)}>{x}</button>)}</div><label className="search"><Icon name="search" size={20}/><input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search by name or topic" aria-label="Search guides"/></label></div><p className="results-count" aria-live="polite">{count} {count===1?'guide':'guides'}</p>{kind==='treatments'?<div className="care-grid">{care.map(x=><article key={x.slug} className="care-card"><Photograph id={treatmentSlot(x.slug)}/><div className="card-top"><span className="care-icon"><Icon name={x.icon} size={27}/></span><span className="category">{x.category}</span></div><h3>{x.name}</h3><p>{x.description}</p><Link className="text-button" href={`/treatments/${x.slug}`}>Read {x.name.toLowerCase()} guide <Icon name="arrow" size={18}/></Link></article>)}</div>:<div className="destination-grid">{locations.map(x=><Link href={`/destinations/${x.slug}`} key={x.slug} className={`destination-card ${x.color}`}><span className="destination-code">{x.code}</span><span className="dest-region">{x.region}</span><strong>{x.name}</strong><span className="dest-focus">{x.focus}</span><span className="dest-link">Read destination guide <Icon name="arrow" size={18}/></span></Link>)}</div>}{count===0&&<div className="empty-state">Try a shorter term or choose another category. <button type="button" className="text-button" onClick={()=>{setQuery('');setFilter('All')}}>Reset filters</button></div>}</section>;
}
