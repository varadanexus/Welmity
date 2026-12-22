'use client';
import {useState,useId} from 'react';
import Link from 'next/link';
import {Icon} from './public-home';
import {specialities,normal,departments,choices,eligibility} from '../lib/specialities';
import {actions,type Service} from '../lib/website-request';
import {purposes} from './preferences';
import AmityLiveEnquiry from './amity-live-enquiry';

function symbol(name:string){
 if(/dent|dont|prostho/i.test(name))return 'tooth';
 if(/kidney|nephro|urolog/i.test(name))return 'kidney';
 if(/lung|pulmo/i.test(name))return 'lungs';
 if(/rehab|physio|therapy/i.test(name))return 'motion';
 if(/robot/i.test(name))return 'robot';
 if(/heart|cardio/i.test(name))return 'heart';
 if(/neuro|brain|psychi/i.test(name))return 'brain';
 if(/ortho|spine|bone|joint|sport/i.test(name))return 'bone';
 if(/gastro|digest|hepato/i.test(name))return 'digest';
 if(/eye|ophth/i.test(name))return 'eye';
 if(/child|paed|fertil|maternal/i.test(name))return 'people';
 if(/derma|cosmetic|wellness/i.test(name))return 'spark';
 if(/oncology|immun|prevent/i.test(name))return 'shield';
 if(/radiol|imaging|pathology/i.test(name))return 'search';
 return 'scope';
}
export function Directory({home=false}){
 const [query,setQuery]=useState(''),[dept,setDept]=useState(''),[limit,setLimit]=useState(12);
 const filtered=specialities.filter(s=>(!dept||s.department===dept)&&normal([s.name,s.department,s.areas].join(' ')).includes(normal(query)));
 const featured=home&&!query&&!dept;
 const items=featured?['cardiology','medical-oncology','orthopaedics-joint-replacement','neurology','gastroenterology','nephrology','robotic-surgery','fertility-ivf-reproductive-medicine','paediatrics','dermatology','dentistry','physical-medicine-rehabilitation'].map(slug=>specialities.find(s=>s.slug===slug)!):filtered.slice(0,home?limit:undefined);
 return <section className="wrap section" id="treatments">
 {home&&<><p className="eyebrow">Specialities</p><h2>Explore care areas</h2></>}
 <div className="filters"><input type="search" aria-label="Search care areas" placeholder="Speciality, department or procedure" value={query} onChange={e=>{setQuery(e.target.value);setLimit(12)}}/>
 <label>Department<select value={dept} onChange={e=>{setDept(e.target.value);setLimit(12)}}><option value="">All departments</option>{departments.map(d=><option key={d}>{d}</option>)}</select></label>
 <button className="btn btn-outline" type="button" onClick={()=>{setQuery('');setDept('')}}>Clear</button></div>
 <div role="status">{featured?'Featured care areas':`${filtered.length} results`}</div>
 <div className="special-grid">{items.map(s=><Link key={s.slug} prefetch={false} href={'/specialities/'+s.slug}><Icon name={symbol(s.name)} size={29}/>{s.name}<Icon name="arrow" size={17}/></Link>)}</div>
 {!items.length&&<p>Try another spelling or <Link href="/plan">plan without a speciality</Link>.</p>}
 {home?<>{!featured&&filtered.length>limit&&<button className="btn btn-outline" onClick={()=>setLimit(limit+12)}>Show more</button>} <Link className="editorial-link" href="/treatments">View all specialities →</Link></>:<Link href="/plan" className="editorial-link">Other speciality or not sure yet? →</Link>}
 </section>;
}
export function Lead({service,initial='',guide='',context}:{service:Service;initial?:string;guide?:string;context?:Record<string,string[]>}){
 const [current,set]=useState(service);
 return <div className="service-lead">
 {service==='speciality'&&<div className="chapter-links" role="group" aria-label="Choose your request">{(['speciality','consult','cost','opinion'] as const).map(k=><button className={current===k?'btn btn-primary':'btn btn-outline'} key={k} aria-pressed={current===k} onClick={()=>set(k)}>{k==='cost'?'Request a cost estimate':actions[k]}</button>)}</div>}
 <div className="request-area"><AmityLiveEnquiry source="contact" service={current} initial={initial} context={guide?{guide:[guide]}:context}/></div></div>;
}
const advice=['Compare the scope of each consultation and ask what could change the proposed plan.','Confirm who will attend, what to prepare and how to arrange an interpreter.','Ask for an itemised estimate, exclusions and the cost of additional nights.','Check entry requirements, accessible accommodation and transfers before booking.','Identify a local clinician and agree how follow-up information will be shared.'];
export function Planner({initial=''}:{initial?:string}){
 const [area,setArea]=useState(initial),[purpose,setPurpose]=useState(''),[created,setCreated]=useState(false);
 const selected=specialities.find(s=>s.name===area);
 return <section className="parchment" id="planner"><div className="wrap section"><div className="planner-surface">
 <h2>Plan your care in India</h2><p>Get a personalised starting point in seconds.</p>
 <div className="plan-inputs"><label><Icon name="search" size={18}/>Select a speciality<select value={area} onChange={e=>setArea(e.target.value)}><option value="">Select</option>{choices.map(v=><option key={v}>{v}</option>)}</select></label>
 <label><Icon name="message" size={18}/>What assistance do you need?<select value={purpose} onChange={e=>setPurpose(e.target.value)}><option value="">Select</option>{purposes.map(v=><option key={v}>{v}</option>)}</select></label>
 <button className="btn btn-primary" onClick={()=>setCreated(true)}>Create my plan →</button></div>
 {created&&<><div aria-live="polite"><h3>{area||'Finding the right care'} · India</h3>{selected&&<p>Start by identifying the relevant area: {selected.areas}.</p>}{selected?.restricted&&<p>{eligibility}</p>}<p>{advice[purposes.indexOf(purpose)]||advice[0]} Ask your treating team about recovery time and follow-up at home.</p></div>
 <details className="fold"><summary>Get my personalised plan</summary><Lead service="plan" context={{speciality:[area||'Not sure yet'],assistance:[purpose||'Not sure yet']}}/></details></>}
 </div></div></section>;
}
const stages=[
 ['Connect','Tell us what you need.','Write down what you want a specialist to clarify.','before'],
 ['Explore','Discover suitable treatment options.','Check provider credentials and compare written proposals.','arrival'],
 ['Plan','Coordinate appointments, travel and accommodation.','Confirm dates, travel requirements and an accessible place to stay.','stay'],
 ['Receive care','Get support throughout your stay.','Ask your care team how long to stay and when you can travel.','return'],
 ['Return home','Plan your recovery and follow-up.','Agree who will arrange follow-up and whom to call with concerns.','home']
];
const trip=[['Prepare','Before departure','Confirm entry documents, insurance and travel suitability with your clinician.'],['Arrive','Airport and hotel','Save the hospital address and check pickup details and step-free access.'],['Stay','During your visit','Confirm appointment times, interpreter availability and charges for extra nights.'],['Return','Preparing to fly','Ask your team when you can travel and request discharge instructions.'],['Follow up','Back home','Arrange local follow-up and agree how doctors will share records securely.']];
export function Milestones({travel=false,detail=false}:{travel?:boolean;detail?:boolean}){
 const [active,set]=useState(0),id=useId(),rows=travel?trip:stages;
 return <><ol className="milestones">{rows.map(([name,detail],i)=><li key={name} id={travel?stages[i][3]:undefined}><button aria-pressed={active===i} aria-controls={id} onClick={()=>set(i)}><span><Icon name={(['message','search','calendar','heart','home'] as const)[i]}/></span><b>0{i+1} · {name.toUpperCase()}</b>{detail}</button></li>)}</ol><div className="route-detail" id={id} aria-live="polite"><p key={active}>{rows[active][2]}</p>{!travel&&<Link href={detail?"/plan":"/how-it-works"} className="editorial-link">{detail?"Plan your journey":"Explore your journey"} →</Link>}</div></>;
}
export function ReviewAction(){return <button className="btn btn-outline" onClick={()=>{const field=document.querySelector<HTMLSelectElement>('[name="Comparison type"]');if(field){field.selectedIndex=2;field.dispatchEvent(new Event('change',{bubbles:true}));field.focus()}else document.getElementById('request')?.scrollIntoView()}}>Get my estimates reviewed →</button>}
