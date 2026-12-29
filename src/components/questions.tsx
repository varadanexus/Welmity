'use client';
import {useCopy,ContentLink} from './edition-context';
import {useState} from 'react';
import {faq as originalFaq} from '../lib/patient-faq';
import Enquiry from './amity-live-enquiry';
const actions:Record<string,string>={'/cost-planner':'Get my personalised estimate','/second-opinion':'Request a second opinion','/travel-support':'Plan my stay','/packages':'Build my package','/compare':'Compare hospitals','#request':'Ask our team'};
export function Questions(){
 const tr=useCopy();

 const [term,search]=useState(''),[filter,show]=useState(''),[topic,set]=useState('');
 const faq=originalFaq.map(g=>({...g,label:tr(g.name),rows:g.rows.map(r=>({...r,q:tr(r.q),a:tr(r.a)}))}));
 const groups=faq.filter(g=>!filter||g.name===filter).map(g=>({...g,rows:g.rows.filter(r=>`${g.label} ${r.q} ${r.a}`.toLowerCase().includes(term.trim().toLowerCase()))})).filter(g=>g.rows.length);
 return <><section className="wrap section searchbar"><label>{tr("Search questions")}<input type="search" autoComplete="off" value={term} onChange={e=>{search(e.target.value);show('')}}/></label><p role="status">{groups.reduce((sum,g)=>sum+g.rows.length,0)} {tr("answers")}</p></section><div className="wrap reading"><nav className="toc" aria-label={tr("FAQ categories")}>{['',...faq.map(g=>g.name)].map(x=><button aria-current={filter===x} key={x} onClick={()=>{show(x);set(x);search('');document.querySelector('.searchbar')?.scrollIntoView()}}>{tr(x||'All questions')}</button>)}</nav><div>{groups.map(g=><section className="chapter" key={g.name}><h2>{g.label}</h2>{g.rows.map(r=><details key={r.q} className="fold"><summary>{r.q}</summary><p>{r.a}</p><ContentLink plain href={r.href} onClick={()=>set(g.name)} className="editorial-link">{tr(actions[r.href]||'Explore guidance')} →</ContentLink>{r.href!=='#request'&&<ContentLink plain className="line" href="#request" onClick={()=>set(g.name)}>{tr("Ask about")} {g.label} →</ContentLink>}</details>)}</section>)}{!groups.length&&<ContentLink plain className="btn btn-primary" href="#request">{tr("No matches. Ask our team →")}</ContentLink>}</div></div>
 <section className="wrap section layout" id="request"><div><h2>{tr("Still have questions?")}<br/>{tr("Let’s talk about what matters to you.")}</h2><p>{tr("Our patient coordinators are here to listen, understand your concerns and help you take the next step.")}</p></div><div className="request-area"><Enquiry source="contact" service="faq" custom context={topic?{topic:[topic]}:{}}><label>{tr("Enquiry category")}<select required value={topic} onChange={e=>set(e.target.value)}><option value="">{tr("Select")}</option>{faq.map(g=><option key={g.name} value={g.name}>{g.label}</option>)}<option value="Other">{tr("Other")}</option></select></label><label className="wide">{tr("Brief non-clinical question")}<textarea required name="question" maxLength={500}/></label></Enquiry></div></section></>
}
