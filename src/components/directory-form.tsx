'use client';
import {useState} from 'react';
import Enquiry from './amity-live-enquiry';
import {directory,mailbox,partners} from '../lib/contacts';
import {Email} from './email';
import {SymbolIcon} from './symbol';
const organisations={
 hospitals:['Hospital relations','hospital','Hospitals, multispeciality institutions and hospital groups interested in international patient coordination partnerships.'],
 doctors:['Doctor relations','stethoscope','Doctors, consultants, surgeons and medical specialists interested in professional collaboration.'],
 referrals:['International referrals','network','Overseas referral organisations, healthcare representatives and international patient referral networks.'],
 insurance:['Insurance and TPA relations','shield-check','Insurers, third-party administrators and organisations exploring healthcare coverage coordination.'],
 international:['International business','globe','International healthcare facilitators, overseas business representatives and cross-border healthcare organisations.'],
 corporate:['Corporate healthcare','building-2','Employers and institutions exploring employee healthcare and wellness programmes.'],
 vendors:['Hospitality and accommodation','hotel','Hotels, serviced apartments, guest accommodation providers and hospitality organisations.'],
 travel:['Travel and transportation','plane','Travel agencies, airport assistance providers, transport companies and mobility services.'],
 diagnostics:['Diagnostics and laboratories','microscope','Diagnostic centres, pathology laboratories, medical imaging facilities and other diagnostic services.'],
 wellness:['Rehabilitation and wellness','activity','Rehabilitation facilities, physiotherapy providers, recovery centres and wellness organisations.'],
 business:['Business development','briefcase-business','Other strategic collaborations, commercial proposals and business development opportunities.']
} as const;
const assistance={
 info:['mail','Questions about WELMITY or help finding a service.'],care:['heart-handshake','Patients and families exploring care in India.'],appointments:['calendar-days','Help discussing consultation availability.'],secondopinion:['messages-square','Guidance on requesting an independent specialist review.'],travel:['plane','Transfers, accessible accommodation and companion arrangements.'],partnerships:['network','Providers and institutions exploring collaboration.'],privacy:['lock-keyhole','Requests concerning personal information or consent.'],grievances:['message-square-warning','Concerns about a service or an unresolved complaint.']
} as const;
export function DirectoryForm({business=false}:{business?:boolean}){
 const [key,set]=useState(''),options=business?partners:directory,entries=Object.entries(options),doctor=key==='doctors';
 const choose=(k:string)=>{
  set(k);
  requestAnimationFrame(()=>{
   const section=document.getElementById('request');
   section?.querySelector<HTMLSelectElement>('.team-select')?.focus({preventScroll:true});
   section?.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
  });
 };
 return <section className="wrap section" id="callback">
 <h2 id="opportunities">Find the right team to connect with.</h2>
 {business&&<p>Explore partnership opportunities and connect directly with the department relevant to your organisation.</p>}
 <div className="teams" id="service">
 <div className="team labels" aria-hidden="true"><b>Department</b><b>Who should contact us</b><b>Official email and action</b></div>
 {entries.map(([k,v],i)=>{
  const [title,icon,text]=business?organisations[k as keyof typeof organisations]:[v,...assistance[k as keyof typeof assistance]] as const;
  return <article className="team" id={k} key={k}>
   <h3><SymbolIcon name={icon}/><span><small>{String(i+1).padStart(2,'0')}</small>{title}</span></h3>
   <p>{text}</p><div><Email box={mailbox(k)}/><button className="edit" aria-label={'Enquire about '+title} onClick={()=>choose(k)}>Enquire →</button></div>
  </article>
 })}</div>
 <div className="layout" id="request"><div className="request-area"><Enquiry source="contact" custom service={business?'partner':'contact'} box={business?(key?mailbox(key):'partnerships'):'enquiries'} context={key?{department:[key]}:{}}>
 <label className="wide">{business?'Partnership category':'Department'}<select className="team-select" required value={key} onChange={e=>set(e.target.value)}><option value="">Select</option>{entries.map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
 {business&&<>{[...(doctor?[]:['Organisation name']),'Country','City','Official website','Services offered','Accreditation or registration (if applicable)',...(doctor?[]:['Designation'])].map(x=><label key={x}>{x}<input type={x==='Official website'?'url':'text'} maxLength={180} name={x} required={!/website|registration/.test(x)}/></label>)}</>}
 <label className="wide">{business?'Brief partnership proposal':'Brief non-clinical enquiry'}<textarea required rows={4} maxLength={600} name="message"/></label><p className="wide">Do not include patient identifiers or medical information.</p>
 </Enquiry></div><div>{business?<><h2>Partnership journey</h2>{['Express interest','Initial discussion','Documentation and verification','Commercial and formal agreement','Onboarding following approval'].map((x,i)=><div key={x} className="line">0{i+1} · {x}</div>)}<Email box="partnerships"/><a href="/partner-planner">Private partnership checklist →</a></>:<><h2>Institutional partnerships</h2><p>Representing a hospital, practice or service provider? Share your proposal with our partnerships team.</p><a className="editorial-link" href="/partners">Partner with WELMITY →</a><p>For emergencies, contact your local emergency service immediately.</p></>}</div></div></section>
}
