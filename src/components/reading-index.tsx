'use client';
import {useCopy} from './edition-context';
import {useState} from 'react';
import {ContentLink as Link} from './edition-context';
import {articles} from '../lib/knowledge';

const stages:Record<string,string>={Consultations:'Discover','Provider selection':'Explore','Cost planning':'Explore',Travel:'Coordinate',Recovery:'Continue'};
export default function ReadingIndex({managed=[]}:{managed?:string[]}){
 const tr=useCopy();

 const [term,setTerm]=useState('');
 const [topic,setTopic]=useState('');
 const results=articles.filter(a=>!managed.includes(a.slug)&&(!topic||a.category===topic)&&[a.title,a.category,a.summary,stages[a.category],tr(a.title),tr(a.category),tr(a.summary)].join(' ').toLowerCase().includes(term.trim().toLowerCase()));
 return <div className="ledger">
  <div className="directory-filters"><label>{tr("Search articles")}<input type="search" value={term} onChange={e=>setTerm(e.target.value)}/></label>
   <label>{tr("Topic")}<select value={topic} onChange={e=>setTopic(e.target.value)}><option value="">{tr("All topics")}</option>{Array.from(new Set(articles.map(x=>x.category))).map(t=><option key={t} value={t}>{tr(t)}</option>)}</select></label>
   <button className="btn btn-outline" onClick={()=>{setTerm('');setTopic('')}}>{tr("Clear filters")}</button>
  </div>
  <p role="status">{results.length?`${tr('Articles')}: ${results.length}`:tr("Try a shorter search or clear the topic.")}</p>
  {results.map(a=><Link key={a.slug} href={`/knowledge/${a.slug}`}><div><p className="eyebrow">{tr(stages[a.category])} · {tr(a.category)}</p><h2>{tr(a.title)}</h2></div><span>{tr(a.summary)}</span><b aria-hidden="true">↗</b></Link>)}
 </div>;
}