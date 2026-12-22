'use client';
import {useState} from 'react';
import Link from 'next/link';
import {articles} from '../lib/knowledge';

const stages:Record<string,string>={Consultations:'Discover','Provider selection':'Explore','Cost planning':'Explore',Travel:'Coordinate',Recovery:'Continue'};
export default function ReadingIndex(){
 const [term,setTerm]=useState('');
 const [topic,setTopic]=useState('');
 const results=articles.filter(a=>(!topic||a.category===topic)&&[a.title,a.category,a.summary,stages[a.category]].join(' ').toLowerCase().includes(term.trim().toLowerCase()));
 return <div className="ledger">
  <div className="directory-filters"><label>Search articles<input type="search" value={term} onChange={e=>setTerm(e.target.value)}/></label>
   <label>Topic<select value={topic} onChange={e=>setTopic(e.target.value)}><option value="">All topics</option>{Array.from(new Set(articles.map(x=>x.category))).map(t=><option key={t}>{t}</option>)}</select></label>
   <button className="btn btn-outline" onClick={()=>{setTerm('');setTopic('')}}>Clear filters</button>
  </div>
  <p role="status">{results.length?`Articles: ${results.length}`:'Try a shorter search or clear the topic.'}</p>
  {results.map(a=><Link key={a.slug} href={`/knowledge/${a.slug}`}><div><p className="eyebrow">{stages[a.category]} · {a.category}</p><h2>{a.title}</h2></div><span>{a.summary}</span><b aria-hidden="true">↗</b></Link>)}
 </div>;
}